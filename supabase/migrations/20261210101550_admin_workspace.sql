-- Add administrator testing and operational views to an existing BundleKit database.
begin;

create or replace function public.bk_create_project(p_user uuid, p_input jsonb, p_selected text[], p_source jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare project_id uuid;
begin
  if not exists(select 1 from public.admin_roles where user_id = p_user)
    and not public.bk_rate(p_user, 'project', 86400, 20) then
    raise exception 'Daily project creation limit reached.';
  end if;
  insert into public.projects(user_id, input, selected)
  values (p_user, p_input, p_selected) returning id into project_id;
  if p_source is not null then
    insert into public.project_sources(project_id, user_id, kind, label, body)
    values (project_id, p_user, p_source->>'kind', p_source->>'label', p_source->>'text');
  end if;
  insert into public.audit_logs(user_id, event, data)
  values (p_user, 'project_created', jsonb_build_object('mode',p_input->>'mode'));
  return project_id;
end $$;

create or replace function public.bk_save_brand(p_user uuid, p_id uuid, p_brand jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare brand_limit integer; result uuid;
begin
  perform 1 from public.profiles where user_id = p_user for update;
  if p_id is not null then
    update public.brands set data = p_brand, updated_at = now() where id = p_id and user_id = p_user returning id into result;
    if not found then raise exception 'Brand kit not found.'; end if;
    return result;
  end if;
  if exists(select 1 from public.admin_roles where user_id = p_user) then
    brand_limit := 15;
  else
    select case coalesce(max(rank),1) when 3 then 15 when 2 then 3 else 1 end into brand_limit
    from public.orders where user_id = p_user and status in ('paid','partially_refunded');
  end if;
  if (select count(*) from public.brands where user_id = p_user) >= brand_limit then raise exception 'Your brand kit limit has been reached.'; end if;
  insert into public.brands(user_id,data) values (p_user,p_brand) returning id into result;
  return result;
end $$;

create or replace function public.bk_enqueue(p_user uuid, p_project uuid, p_kind text, p_key uuid, p_input jsonb,
  p_brief_limit integer, p_preview_limit integer, p_regen_limit integer)
returns uuid language plpgsql set search_path = '' as $$
declare
  project public.projects;
  job public.generation_jobs;
  balance integer;
  minimum_rank integer;
  purchase public.orders;
  administrator boolean;
  project_plan text;
begin
  select credits into balance from public.profiles where user_id = p_user for update;
  select * into project from public.projects where id = p_project and user_id = p_user for update;
  if not found then raise exception 'Project not found.'; end if;
  select * into job from public.generation_jobs where project_id = p_project and idempotency_key = p_key;
  if found then return job.id; end if;
  select * into job from public.generation_jobs where project_id = p_project and status in ('queued','processing');
  if found then
    if job.kind = p_kind and job.input = p_input then return job.id; end if;
    raise exception 'This project already has an active job.';
  end if;
  administrator := exists(select 1 from public.admin_roles where user_id = p_user);
  case p_kind
    when 'brief' then
      if exists(select 1 from public.campaign_briefs where project_id = p_project) then raise exception 'This project already has a brief.'; end if;
      if not administrator and not public.bk_rate(p_user, 'brief', 86400, p_brief_limit) then raise exception 'Daily campaign brief limit reached.'; end if;
    when 'preview' then
      if project.preview is not null then raise exception 'This project already has a preview.'; end if;
      if not exists(select 1 from public.campaign_briefs where project_id = p_project and approved_at is not null)
        then raise exception 'Approve the campaign brief first.'; end if;
      if not administrator and not public.bk_rate(p_user, 'preview', 86400, p_preview_limit) then raise exception 'Daily preview limit reached.'; end if;
    when 'campaign' then
      if project.plan is not null then raise exception 'This project is already unlocked.'; end if;
      if project.preview is null then raise exception 'Generate the free preview first.'; end if;
      if administrator then
        project_plan := 'agency';
      else
        if balance < 1 then raise exception 'You need a project credit.'; end if;
        if not public.bk_rate(p_user, 'campaign', 86400, 20) then raise exception 'Daily campaign limit reached.'; end if;
        select min_rank into strict minimum_rank from public.templates where id = project.theme;
        if project.white_label then minimum_rank := 3; end if;
        select o.* into purchase from public.orders o where o.user_id = p_user and o.rank >= minimum_rank
          and o.status in ('paid','partially_refunded')
          and (select coalesce(sum(c.delta),0) from public.credit_transactions c where c.order_id = o.id) > 0
        order by o.rank, o.paid_at, o.id limit 1;
        if not found then raise exception 'Choose a design covered by your available credits or buy a compatible package.'; end if;
        project_plan := purchase.plan;
      end if;
    when 'regenerate' then
      if project.plan is null then raise exception 'Unlock the campaign first.'; end if;
      if not exists(select 1 from public.project_assets where project_id = p_project and kind = p_input->>'asset')
        then raise exception 'Asset not found.'; end if;
      if not administrator and (select count(*) from public.generation_jobs where project_id = p_project and kind = 'regenerate') >= p_regen_limit
        then raise exception 'This project reached its AI regeneration limit.'; end if;
    when 'export' then
      if project.plan is null then raise exception 'Unlock the campaign first.'; end if;
      if not administrator and not public.bk_rate(p_user, 'export', 3600, 65) then raise exception 'Hourly export limit reached.'; end if;
    else raise exception 'Invalid job type.';
  end case;

  insert into public.generation_jobs(user_id, project_id, kind, idempotency_key, input, credit_order_id, reserved_plan)
  values (p_user,p_project,p_kind,p_key,p_input,purchase.id,project_plan) returning * into job;
  if p_kind = 'campaign' and purchase.id is not null then
    insert into public.credit_transactions(user_id, order_id, project_id, dedupe_key, delta, reason)
    values (p_user,purchase.id,p_project,'reserve:' || job.id,-1,'reservation');
    update public.profiles set credits = credits - 1 where user_id = p_user;
  elsif p_kind = 'campaign' then
    insert into public.audit_logs(user_id,event,data)
    values (p_user,'admin_test_campaign_queued',jsonb_build_object('project_id',p_project,'job_id',job.id));
  end if;
  return job.id;
end $$;

create or replace function bundlekit_internal.admin_users(p_admin uuid, p_query text, p_offset integer, p_limit integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  term text := lower(left(btrim(coalesce(p_query,'')), 150));
  members jsonb;
begin
  if not exists(select 1 from public.admin_roles where user_id = p_admin) then raise exception 'Administrator access required.'; end if;
  select coalesce(jsonb_agg(to_jsonb(record) order by record.created_at desc, record.id desc),'[]'::jsonb)
  into members
  from (
    select u.id, u.email, u.created_at, u.email_confirmed_at, u.last_sign_in_at, u.banned_until,
      coalesce(u.banned_until > now(),false) as suspended,
      coalesce(p.credits,0) as credits, a.user_id is not null as administrator
    from auth.users u
    left join public.profiles p on p.user_id = u.id
    left join public.admin_roles a on a.user_id = u.id
    where term = '' or position(term in lower(coalesce(u.email,''))) > 0 or u.id::text = term
    order by u.created_at desc, u.id desc
    limit least(greatest(coalesce(p_limit,26),1),51) offset greatest(coalesce(p_offset,0),0)
  ) record;
  return members;
end $$;

create or replace function bundlekit_internal.admin_user_details(p_admin uuid, p_subject uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare account jsonb;
begin
  if not exists(select 1 from public.admin_roles where user_id = p_admin) then raise exception 'Administrator access required.'; end if;
  select jsonb_build_object(
    'id',u.id,'email',u.email,'created_at',u.created_at,'email_confirmed_at',u.email_confirmed_at,
    'last_sign_in_at',u.last_sign_in_at,'banned_until',u.banned_until,'suspended',coalesce(u.banned_until > now(),false),
    'provider',u.raw_app_meta_data->>'provider',
    'credits',coalesce(p.credits,0),'administrator',a.user_id is not null
  ) into account
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  left join public.admin_roles a on a.user_id = u.id
  where u.id = p_subject;
  if not found then return null; end if;

  return jsonb_build_object(
    'account', account,
    'project_count', (select count(*) from public.projects where user_id = p_subject),
    'brand_count', (select count(*) from public.brands where user_id = p_subject),
    'download_count', (select count(*) from public.exports where user_id = p_subject),
    'ai_calls', (select count(*) from public.generation_usage where user_id = p_subject),
    'projects', coalesce((select jsonb_agg(to_jsonb(record) order by record.updated_at desc) from (
      select id, input->>'topic' as title, input->>'mode' as mode, status, plan, updated_at,
        exists(select 1 from public.generation_jobs j where j.project_id = p.id and j.kind = 'campaign'
          and j.status = 'completed' and j.reserved_plan = 'agency' and j.credit_order_id is null) as complimentary
      from public.projects p where user_id = p_subject order by updated_at desc limit 25
    ) record),'[]'::jsonb),
    'orders', coalesce((select jsonb_agg(to_jsonb(record) order by record.created_at desc) from (
      select id, plan, status, amount, currency, refunded_amount, credits, refunded_credits, created_at, paid_at
      from public.orders where user_id = p_subject order by created_at desc limit 25
    ) record),'[]'::jsonb),
    'credit_activity', coalesce((select jsonb_agg(to_jsonb(record) order by record.created_at desc) from (
      select id, delta, reason, order_id, project_id, created_at
      from public.credit_transactions where user_id = p_subject order by created_at desc limit 25
    ) record),'[]'::jsonb),
    'jobs', coalesce((select jsonb_agg(to_jsonb(record) order by record.updated_at desc) from (
      select id, kind, status, attempts, updated_at
      from public.generation_jobs where user_id = p_subject order by updated_at desc limit 25
    ) record),'[]'::jsonb)
  );
end $$;

create or replace function public.bk_admin_users(p_admin uuid, p_query text, p_offset integer, p_limit integer)
returns jsonb language sql stable set search_path = '' as $$
  select bundlekit_internal.admin_users(p_admin,p_query,p_offset,p_limit);
$$;

create or replace function public.bk_admin_user_details(p_admin uuid, p_subject uuid)
returns jsonb language sql stable set search_path = '' as $$
  select bundlekit_internal.admin_user_details(p_admin,p_subject);
$$;

create or replace function public.bk_enqueue_admin_test(p_user uuid, p_project uuid, p_key uuid)
returns uuid language plpgsql set search_path = '' as $$
begin
  perform 1 from public.profiles where user_id = p_user for update;
  perform 1 from public.admin_roles where user_id = p_user for key share;
  if not found then raise exception 'Administrator access required.'; end if;
  return public.bk_enqueue(p_user,p_project,'campaign',p_key,'{}'::jsonb,0,0,0);
end $$;

create or replace function public.bk_admin_metrics(p_user uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not exists(select 1 from public.admin_roles where user_id = p_user) then raise exception 'Administrator access required.'; end if;
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'new_users', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'paying_customers', (select count(distinct user_id) from public.orders where paid_at is not null),
    'revenue_cents', (select coalesce(sum(amount - refunded_amount),0) from public.orders where paid_at is not null),
    'refunded_cents', (select coalesce(sum(refunded_amount),0) from public.orders),
    'projects', (select count(*) from public.projects),
    'generated', (select count(*) from public.generation_jobs where kind = 'campaign' and status = 'completed' and credit_order_id is not null),
    'failed', (select count(*) from public.generation_jobs where kind = 'campaign' and status = 'failed' and credit_order_id is not null),
    'test_campaigns', (select count(*) from public.generation_jobs where kind = 'campaign' and status = 'completed' and reserved_plan = 'agency' and credit_order_id is null),
    'estimated_usd', (select sum(estimated_usd) from public.generation_usage),
    'ai_calls', (select count(*) from public.generation_usage),
    'ai_unpriced', (select count(*) from public.generation_usage where estimated_usd is null),
    'transactions', coalesce((select jsonb_agg(to_jsonb(record) order by record.created_at desc) from (
      select id, user_id, plan, amount, status, refunded_amount, created_at
      from public.orders order by created_at desc limit 20
    ) record), '[]'::jsonb),
    'active_jobs', coalesce((select jsonb_agg(to_jsonb(record) order by record.updated_at desc) from (
      select id, user_id, kind, status, progress, attempts, updated_at
      from public.generation_jobs where status in ('queued','processing') order by updated_at desc limit 20
    ) record), '[]'::jsonb),
    'system_errors', coalesce((select jsonb_agg(to_jsonb(record) order by record.updated_at desc) from (
      select id, user_id, kind, status, attempts, updated_at
      from public.generation_jobs where status = 'failed' order by updated_at desc limit 20
    ) record), '[]'::jsonb)
  );
end $$;

revoke execute on function bundlekit_internal.admin_users(uuid,text,integer,integer),
  bundlekit_internal.admin_user_details(uuid,uuid),
  public.bk_admin_users(uuid,text,integer,integer),
  public.bk_admin_user_details(uuid,uuid),
  public.bk_enqueue_admin_test(uuid,uuid,uuid)
  from public, anon, authenticated;
grant execute on function bundlekit_internal.admin_users(uuid,text,integer,integer),
  bundlekit_internal.admin_user_details(uuid,uuid),
  public.bk_admin_users(uuid,text,integer,integer),
  public.bk_admin_user_details(uuid,uuid),
  public.bk_enqueue_admin_test(uuid,uuid,uuid)
  to service_role;

notify pgrst, 'reload schema';

commit;
