-- All public mutations run through service-role RPCs. Authenticated clients have owner-scoped reads.
create schema if not exists bundlekit_internal;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  credits integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.templates (
  id text primary key,
  name text not null,
  min_rank integer not null check (min_rank between 1 and 3)
);

insert into public.templates values
  ('minimal', 'Minimal Professional', 1), ('editorial', 'Modern Editorial', 1),
  ('executive', 'Corporate Executive', 1), ('luxury', 'Premium Luxury', 2),
  ('creative', 'Bold Creative', 2);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index brands_owner_idx on public.brands(user_id, created_at desc);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(user_id) on delete set null,
  plan text not null check (plan in ('starter', 'professional', 'agency')),
  rank integer not null check (rank between 1 and 3),
  credits integer not null check (credits in (1, 5, 15)),
  amount integer not null check (amount in (2900, 7900, 19900)),
  currency text not null default 'usd' check (currency = 'usd'),
  status text not null default 'pending' check (status in ('pending', 'paid', 'partially_refunded', 'refunded', 'expired', 'payment_failed')),
  stripe_session_id text unique,
  stripe_payment_intent text unique,
  refunded_amount integer not null default 0 check (refunded_amount >= 0 and refunded_amount <= amount),
  refunded_credits integer not null default 0 check (refunded_credits >= 0 and refunded_credits <= credits),
  attribution jsonb not null default '{}',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index orders_owner_idx on public.orders(user_id, created_at desc);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  input jsonb not null,
  selected text[] not null check (cardinality(selected) between 1 and 10),
  theme text not null default 'editorial' references public.templates(id),
  paper text not null default 'a4' check (paper in ('a4','letter')),
  brand_id uuid references public.brands(id) on delete set null,
  white_label boolean not null default false,
  preview jsonb,
  outline jsonb,
  plan text check (plan in ('starter', 'professional', 'agency')),
  status text not null default 'draft' check (status in ('draft', 'ready', 'complete')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index projects_owner_idx on public.projects(user_id, updated_at desc);
create index projects_brand_idx on public.projects(brand_id) where brand_id is not null;

create table public.project_sources (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null,
  kind text not null check (kind in ('text', 'website', 'pdf', 'docx')),
  label text not null,
  body text not null check (char_length(body) between 20 and 40000),
  created_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade
);
create index project_sources_owner_idx on public.project_sources(user_id, project_id);
create index project_sources_project_idx on public.project_sources(project_id);

create table public.campaign_briefs (
  project_id uuid primary key,
  user_id uuid not null,
  content jsonb not null,
  approved_at timestamptz,
  updated_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade
);
create index campaign_briefs_owner_idx on public.campaign_briefs(user_id);

create table public.project_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null,
  kind text not null check (kind in ('guide','workbook','checklist','landing','email','promotion','visual','planner','worksheets','listing')),
  content jsonb not null,
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  unique (project_id, kind),
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade
);
create index project_assets_owner_idx on public.project_assets(user_id, project_id);

create table public.asset_versions (
  asset_id uuid not null,
  user_id uuid not null,
  revision integer not null,
  content jsonb not null,
  created_at timestamptz not null default now(),
  primary key (asset_id, revision),
  foreign key (asset_id, user_id) references public.project_assets(id, user_id) on delete cascade
);
create index asset_versions_owner_idx on public.asset_versions(user_id);

create table public.generation_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null,
  kind text not null check (kind in ('brief','preview','campaign','regenerate','export')),
  status text not null default 'queued' check (status in ('queued','processing','completed','partially_completed','failed','cancelled')),
  idempotency_key uuid not null,
  input jsonb not null default '{}',
  progress text not null default 'Waiting for a worker',
  attempts integer not null default 0,
  max_attempts integer not null default 2,
  lease_token uuid,
  lease_until timestamptz,
  error text,
  credit_order_id uuid references public.orders(id),
  reserved_plan text check (reserved_plan in ('starter','professional','agency')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, idempotency_key),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade
);
create unique index jobs_active_project_idx on public.generation_jobs(project_id) where status in ('queued','processing');
create index jobs_owner_idx on public.generation_jobs(user_id, project_id, created_at desc);
create index jobs_queue_idx on public.generation_jobs(created_at) where status in ('queued','processing');

create table public.generation_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  job_id uuid references public.generation_jobs(id) on delete set null,
  stage text not null,
  model text not null,
  input_tokens integer not null check (input_tokens >= 0),
  output_tokens integer not null check (output_tokens >= 0),
  estimated_usd numeric(14,8) check (estimated_usd >= 0),
  created_at timestamptz not null default now()
);
create index usage_owner_idx on public.generation_usage(user_id, created_at desc);
create index usage_job_idx on public.generation_usage(job_id);
create index usage_project_idx on public.generation_usage(project_id);

create table public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  order_id uuid not null references public.orders(id),
  project_id uuid references public.projects(id) on delete set null,
  dedupe_key text not null unique,
  delta integer not null check (delta <> 0),
  reason text not null check (reason in ('purchase','stripe_refund','reservation','restoration')),
  created_at timestamptz not null default now()
);
create index credits_owner_idx on public.credit_transactions(user_id, created_at desc);
create index credits_order_idx on public.credit_transactions(order_id);
create index credits_project_idx on public.credit_transactions(project_id);

create table public.payment_events (
  stripe_event_id text primary key,
  event_type text not null,
  order_id uuid not null references public.orders(id),
  created_at timestamptz not null default now()
);
create index payment_events_order_idx on public.payment_events(order_id);

create table public.exports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null,
  asset_kind text not null,
  selector text not null,
  revision text not null,
  path text not null unique,
  filename text not null,
  mime text not null,
  bytes integer not null check (bytes > 0),
  created_at timestamptz not null default now(),
  unique (project_id, selector, revision),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade
);
create index exports_owner_idx on public.exports(user_id, created_at desc);

create table public.file_cleanup (
  path text primary key,
  not_before timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index file_cleanup_due_idx on public.file_cleanup(not_before);

create table public.admin_roles (
  user_id uuid primary key references public.profiles(user_id) on delete cascade
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(user_id) on delete set null,
  event text not null,
  dedupe_key text unique,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_event_idx on public.audit_logs(event, created_at desc);

create table public.rate_limits (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (user_id, action, window_start)
);

do $$
declare relation text;
begin
  foreach relation in array array['profiles','brands','projects','project_sources','campaign_briefs','project_assets','asset_versions','generation_jobs','generation_usage','credit_transactions','orders','payment_events','exports','admin_roles','audit_logs','templates','rate_limits','file_cleanup'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select, insert, update, delete on public.%I to service_role', relation);
  end loop;
  foreach relation in array array['profiles','brands','projects','project_sources','campaign_briefs','project_assets','asset_versions','generation_jobs','generation_usage','credit_transactions','exports'] loop
    execute format('grant select on public.%I to authenticated', relation);
    execute format('create policy owner_read on public.%I for select to authenticated using ((select auth.uid()) = user_id)', relation);
  end loop;
end $$;
-- Order attribution and provider identifiers remain server-only.
grant select (id, user_id, plan, rank, credits, amount, currency, status, refunded_amount, refunded_credits, created_at, paid_at) on public.orders to authenticated;
create policy owner_orders on public.orders for select to authenticated using ((select auth.uid()) = user_id);
grant usage, select on sequence public.audit_logs_id_seq to service_role;
grant select on public.templates to anon, authenticated;
create policy read_templates on public.templates for select to anon, authenticated using (true);

insert into storage.buckets(id, name, public, file_size_limit)
values ('bundlekit-exports','bundlekit-exports',false,52428800);

create function bundlekit_internal.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke execute on function bundlekit_internal.create_profile() from public, anon, authenticated;
create trigger bundlekit_create_profile after insert on auth.users
for each row execute function bundlekit_internal.create_profile();

insert into public.profiles(user_id) select id from auth.users on conflict do nothing;

create function bundlekit_internal.version_asset() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.asset_versions(asset_id, user_id, revision, content)
  values (new.id, new.user_id, new.revision, new.content);
  return new;
end $$;
create trigger bundlekit_version_asset after insert or update of content on public.project_assets
for each row execute function bundlekit_internal.version_asset();

create function bundlekit_internal.enqueue_cleanup() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.file_cleanup(path) values (old.path) on conflict do nothing;
  return old;
end $$;
create trigger bundlekit_cleanup_file after delete on public.exports
for each row execute function bundlekit_internal.enqueue_cleanup();

create function bundlekit_internal.scrub_order_attribution() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.attribution := '{}'::jsonb;
  return new;
end $$;
create trigger bundlekit_scrub_order_attribution before update of user_id on public.orders
for each row when (old.user_id is not null and new.user_id is null)
execute function bundlekit_internal.scrub_order_attribution();

grant usage on schema bundlekit_internal to service_role;

create function public.bk_rate(p_user uuid, p_action text, p_seconds integer, p_limit integer)
returns boolean language plpgsql set search_path = '' as $$
declare used integer;
begin
  insert into public.rate_limits(user_id, action, window_start)
  values (p_user, p_action, to_timestamp(floor(extract(epoch from now()) / p_seconds) * p_seconds))
  on conflict (user_id, action, window_start) do update set hits = public.rate_limits.hits + 1
  where public.rate_limits.hits < p_limit
  returning hits into used;
  return used is not null;
end $$;

create function public.bk_create_project(p_user uuid, p_input jsonb, p_selected text[], p_source jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare project_id uuid;
begin
  if not public.bk_rate(p_user, 'project', 86400, 20) then raise exception 'Daily project creation limit reached.'; end if;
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

create function public.bk_new_order(p_user uuid, p_plan text, p_attribution jsonb)
returns public.orders language plpgsql set search_path = '' as $$
declare purchase public.orders;
begin
  perform 1 from public.profiles where user_id = p_user for update;
  select * into purchase from public.orders where user_id = p_user and plan = p_plan
    and status = 'pending' and created_at > now() - interval '3 hours'
    order by created_at desc limit 1;
  if found then return purchase; end if;
  if not public.bk_rate(p_user, 'checkout', 3600, 8) then raise exception 'Checkout limit reached. Try again in an hour.'; end if;
  insert into public.orders(user_id, plan, rank, credits, amount, attribution)
  select p_user, choice.plan, choice.rank, choice.credits, choice.amount, p_attribution
  from (values ('starter',1,1,2900), ('professional',2,5,7900), ('agency',3,15,19900)) as choice(plan,rank,credits,amount)
  where choice.plan = p_plan returning * into purchase;
  if not found then raise exception 'Unknown package.'; end if;
  insert into public.audit_logs(user_id, event, dedupe_key, data)
  values (p_user, 'checkout_started', 'checkout:' || purchase.id, jsonb_build_object('plan',p_plan));
  return purchase;
end $$;

create function public.bk_payment(p_event text, p_type text, p_order uuid, p_session text,
  p_intent text, p_amount integer, p_currency text, p_refund integer, p_paid boolean)
returns boolean language plpgsql set search_path = '' as $$
declare purchase public.orders; owner_id uuid; revoked integer; new_refund integer;
begin
  select user_id into owner_id from public.orders where id = p_order;
  if not found then raise exception 'Payment order was not found.'; end if;
  if owner_id is not null then perform 1 from public.profiles where user_id = owner_id for update; end if;
  select * into strict purchase from public.orders where id = p_order for update;

  insert into public.payment_events(stripe_event_id, event_type, order_id) values (p_event,p_type,p_order)
  on conflict do nothing;
  if not found then return false; end if;
  if purchase.stripe_session_id is not null and p_session is not null and purchase.stripe_session_id <> p_session then
    raise exception 'Checkout session mismatch.';
  end if;
  if p_type in ('checkout.session.expired','checkout.session.async_payment_failed') then
    update public.orders set status = case when p_type = 'checkout.session.expired' then 'expired' else 'payment_failed' end
    where id = p_order and status = 'pending';
    return true;
  end if;
  if not p_paid then return false; end if;
  if p_amount is distinct from purchase.amount or lower(p_currency) is distinct from purchase.currency or p_intent is null
    or (purchase.stripe_payment_intent is not null and p_intent <> purchase.stripe_payment_intent) then
    raise exception 'Payment amount, currency, or intent mismatch.';
  end if;
  if p_refund < 0 or p_refund > purchase.amount then raise exception 'Invalid refund value.'; end if;
  new_refund := greatest(p_refund, purchase.refunded_amount);
  revoked := ceil(new_refund::numeric * purchase.credits / purchase.amount)::integer;
  if purchase.paid_at is null then
    if purchase.user_id is not null then
      insert into public.credit_transactions(user_id, order_id, dedupe_key, delta, reason)
      values (purchase.user_id, p_order, 'purchase:' || p_order, purchase.credits, 'purchase');
      update public.profiles set credits = credits + purchase.credits where user_id = purchase.user_id;
    end if;
    insert into public.audit_logs(user_id, event, dedupe_key, data)
    values (purchase.user_id, 'purchase_completed', 'purchase:' || p_order,
      jsonb_build_object('order_id',p_order,'plan',purchase.plan,'amount',purchase.amount,'currency',purchase.currency));
  end if;
  if purchase.user_id is not null and revoked > purchase.refunded_credits then
    insert into public.credit_transactions(user_id, order_id, dedupe_key, delta, reason)
    values (purchase.user_id, p_order, 'refund:' || p_event, purchase.refunded_credits - revoked, 'stripe_refund');
    update public.profiles set credits = credits + purchase.refunded_credits - revoked where user_id = purchase.user_id;
  end if;
  update public.orders set stripe_session_id = coalesce(stripe_session_id,p_session), stripe_payment_intent = p_intent,
    paid_at = coalesce(paid_at,now()), refunded_amount = new_refund, refunded_credits = revoked,
    status = case when new_refund = amount then 'refunded' when new_refund > 0 then 'partially_refunded' else 'paid' end
  where id = p_order;
  return true;
end $$;

create function public.bk_save_brand(p_user uuid, p_id uuid, p_brand jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare brand_limit integer; result uuid;
begin
  perform 1 from public.profiles where user_id = p_user for update;
  if p_id is not null then
    update public.brands set data = p_brand, updated_at = now() where id = p_id and user_id = p_user returning id into result;
    if not found then raise exception 'Brand kit not found.'; end if;
    return result;
  end if;
  select case coalesce(max(rank),1) when 3 then 15 when 2 then 3 else 1 end into brand_limit
  from public.orders where user_id = p_user and status in ('paid','partially_refunded');
  if (select count(*) from public.brands where user_id = p_user) >= brand_limit then raise exception 'Your brand kit limit has been reached.'; end if;
  insert into public.brands(user_id,data) values (p_user,p_brand) returning id into result;
  return result;
end $$;

create function public.bk_configure(p_user uuid, p_project uuid, p_theme text, p_paper text,
  p_brand uuid, p_white_label boolean, p_selected text[])
returns void language plpgsql set search_path = '' as $$
declare project public.projects; theme_rank integer; project_rank integer;
begin
  select * into project from public.projects where id = p_project and user_id = p_user for update;
  if not found then raise exception 'Project not found.'; end if;
  if exists (select 1 from public.generation_jobs where project_id = p_project and status in ('queued','processing')) then
    raise exception 'Wait for the active job to finish.';
  end if;
  if p_brand is not null and not exists(select 1 from public.brands where id = p_brand and user_id = p_user) then
    raise exception 'Brand kit not found.';
  end if;
  select min_rank into strict theme_rank from public.templates where id = p_theme;
  project_rank := case project.plan when 'agency' then 3 when 'professional' then 2 when 'starter' then 1 else 3 end;
  if theme_rank > project_rank or (p_white_label and project_rank < 3) then raise exception 'This design requires a higher package.'; end if;
  update public.projects set theme = p_theme, paper = p_paper, brand_id = p_brand,
    white_label = p_white_label, selected = case when plan is null then p_selected else selected end,
    updated_at = now() where id = p_project;
end $$;

create function public.bk_approve(p_user uuid, p_project uuid, p_brief jsonb)
returns void language plpgsql set search_path = '' as $$
declare project public.projects; previous_brief jsonb;
begin
  select * into project from public.projects where id = p_project and user_id = p_user for update;
  if not found then raise exception 'Project not found.'; end if;
  if project.plan is not null then raise exception 'The approved brief stays attached to the completed campaign.'; end if;
  if exists (select 1 from public.generation_jobs where project_id = p_project and status in ('queued','processing')) then
    raise exception 'Wait for the active job to finish.';
  end if;
  select content into previous_brief from public.campaign_briefs where project_id = p_project;
  update public.campaign_briefs set approved_at = now(), content = p_brief, updated_at = now()
  where project_id = p_project;
  if not found then raise exception 'Generate a campaign brief first.'; end if;
  update public.projects set preview = case when p_brief = previous_brief then preview else null end,
    status = 'ready', updated_at = now() where id = p_project;
end $$;

create function public.bk_edit_asset(p_user uuid, p_project uuid, p_kind text, p_revision integer, p_content jsonb)
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.projects where id = p_project and user_id = p_user for update;
  if not found then raise exception 'Project not found.'; end if;
  if exists(select 1 from public.generation_jobs where project_id = p_project and status in ('queued','processing'))
    then raise exception 'Wait for the active job to finish.'; end if;
  update public.project_assets set revision = revision + 1, content = p_content, updated_at = now()
  where project_id = p_project and user_id = p_user and kind = p_kind and revision = p_revision;
  if not found then raise exception 'This asset changed. Refresh before saving again.'; end if;
  update public.projects set updated_at = now() where id = p_project;
end $$;

create function public.bk_enqueue(p_user uuid, p_project uuid, p_kind text, p_key uuid, p_input jsonb,
  p_brief_limit integer, p_preview_limit integer, p_regen_limit integer)
returns uuid language plpgsql set search_path = '' as $$
declare project public.projects; job public.generation_jobs; balance integer; minimum_rank integer; purchase public.orders;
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
  case p_kind
    when 'brief' then
      if exists(select 1 from public.campaign_briefs where project_id = p_project) then raise exception 'This project already has a brief.'; end if;
      if not public.bk_rate(p_user, 'brief', 86400, p_brief_limit) then raise exception 'Daily campaign brief limit reached.'; end if;
    when 'preview' then
      if project.preview is not null then raise exception 'This project already has a preview.'; end if;
      if not exists(select 1 from public.campaign_briefs where project_id = p_project and approved_at is not null)
        then raise exception 'Approve the campaign brief first.'; end if;
      if not public.bk_rate(p_user, 'preview', 86400, p_preview_limit) then raise exception 'Daily preview limit reached.'; end if;
    when 'campaign' then
      if project.plan is not null then raise exception 'This project is already unlocked.'; end if;
      if project.preview is null then raise exception 'Generate the free preview first.'; end if;
      if balance < 1 then raise exception 'You need a project credit.'; end if;
      if not public.bk_rate(p_user, 'campaign', 86400, 20) then raise exception 'Daily campaign limit reached.'; end if;
      select min_rank into strict minimum_rank from public.templates where id = project.theme;
      if project.white_label then minimum_rank := 3; end if;
      select o.* into purchase from public.orders o where o.user_id = p_user and o.rank >= minimum_rank
        and o.status in ('paid','partially_refunded')
        and (select coalesce(sum(c.delta),0) from public.credit_transactions c where c.order_id = o.id) > 0
      order by o.rank, o.paid_at, o.id limit 1;
      if not found then raise exception 'Choose a design covered by your available credits or buy a compatible package.'; end if;
    when 'regenerate' then
      if project.plan is null then raise exception 'Unlock the campaign first.'; end if;
      if not exists(select 1 from public.project_assets where project_id = p_project and kind = p_input->>'asset')
        then raise exception 'Asset not found.'; end if;
      if (select count(*) from public.generation_jobs where project_id = p_project and kind = 'regenerate') >= p_regen_limit
        then raise exception 'This project reached its AI regeneration limit.'; end if;
    when 'export' then
      if project.plan is null then raise exception 'Unlock the campaign first.'; end if;
      if not public.bk_rate(p_user, 'export', 3600, 65) then raise exception 'Hourly export limit reached.'; end if;
    else raise exception 'Invalid job type.';
  end case;
  insert into public.generation_jobs(user_id, project_id, kind, idempotency_key, input, credit_order_id, reserved_plan)
  values (p_user,p_project,p_kind,p_key,p_input,purchase.id,purchase.plan) returning * into job;
  if p_kind = 'campaign' then
    insert into public.credit_transactions(user_id, order_id, project_id, dedupe_key, delta, reason)
    values (p_user,purchase.id,p_project,'reserve:' || job.id,-1,'reservation');
    update public.profiles set credits = credits - 1 where user_id = p_user;
  end if;
  return job.id;
end $$;

create function public.bk_claim() returns setof public.generation_jobs
language sql set search_path = '' as $$
  with next_job as (
    select id from public.generation_jobs where attempts < max_attempts
      and (status = 'queued' or (status = 'processing' and lease_until < now()))
    order by created_at for update skip locked limit 1
  )
  update public.generation_jobs as j set status = 'processing', attempts = j.attempts + 1,
    lease_token = gen_random_uuid(), lease_until = now() + interval '3 minutes',
    progress = 'Preparing the project', error = null, updated_at = now()
  from next_job where next_job.id = j.id returning j.*;
$$;

create function public.bk_heartbeat(p_job uuid, p_lease uuid, p_progress text)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.generation_jobs set lease_until = now() + interval '3 minutes',
    updated_at = now(), progress = coalesce(p_progress,progress)
  where id = p_job and lease_token = p_lease and status = 'processing' and lease_until >= now();
  return found;
end $$;

create function public.bk_fail(p_job uuid, p_lease uuid, p_error text, p_retry boolean, p_cancel_user uuid default null)
returns boolean language plpgsql set search_path = '' as $$
declare job public.generation_jobs;
begin
  select * into job from public.generation_jobs where id = p_job;
  if not found then return false; end if;
  perform 1 from public.profiles where user_id = job.user_id for update;
  perform 1 from public.projects where id = job.project_id for update;
  select * into job from public.generation_jobs where id = p_job for update;
  if not found then return false; end if;
  if p_cancel_user is not null then
    if job.user_id <> p_cancel_user or job.status not in ('queued','processing') then return false; end if;
  elsif job.status <> 'processing' or job.lease_token is distinct from p_lease then
    return false;
  end if;
  if p_cancel_user is null and p_retry and job.attempts < job.max_attempts then
    update public.generation_jobs set status = 'queued', progress = 'Retry scheduled', error = p_error,
      lease_token = null, lease_until = null, updated_at = now() where id = p_job;
    return true;
  end if;
  if job.credit_order_id is not null then
    insert into public.credit_transactions(user_id,order_id,project_id,dedupe_key,delta,reason)
    values (job.user_id,job.credit_order_id,job.project_id,'restore:' || p_job,1,'restoration') on conflict do nothing;
    if found then update public.profiles set credits = credits + 1 where user_id = job.user_id; end if;
  end if;
  update public.generation_jobs set status = case when p_cancel_user is null then 'failed' else 'cancelled' end,
    progress = case when p_cancel_user is null then 'Stopped' else 'Cancelled' end,
    lease_token = null, lease_until = null, error = p_error, updated_at = now() where id = p_job;
  if p_cancel_user is null then
    insert into public.audit_logs(user_id,event,data)
    values (job.user_id,'generation_failed',jsonb_build_object('job_kind',job.kind));
  end if;
  return true;
end $$;

create function public.bk_finish(p_job uuid, p_lease uuid, p_result jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare job public.generation_jobs; output jsonb; item jsonb;
begin
  select * into job from public.generation_jobs where id = p_job;
  if not found then return false; end if;
  perform 1 from public.profiles where user_id = job.user_id for key share;
  perform 1 from public.projects where id = job.project_id for update;
  select * into job from public.generation_jobs where id = p_job for update;
  if not found or job.status <> 'processing' or job.lease_token is distinct from p_lease or job.lease_until < now() then return false; end if;
  case job.kind
    when 'brief' then
      insert into public.campaign_briefs(project_id,user_id,content)
      values (job.project_id,job.user_id,p_result->'brief');
    when 'preview' then
      update public.projects set preview = p_result->'preview', updated_at = now() where id = job.project_id;
      insert into public.audit_logs(user_id,event) values (job.user_id,'preview_generated');
    when 'campaign' then
      for item in select * from jsonb_array_elements(p_result->'assets') loop
        insert into public.project_assets(project_id,user_id,kind,content)
        values (job.project_id,job.user_id,item->>'kind',item->'content');
      end loop;
      update public.projects set plan = job.reserved_plan, status = 'complete', outline = p_result->'outline',
        updated_at = now() where id = job.project_id;
      insert into public.audit_logs(user_id,event) values (job.user_id,'campaign_generated');
    when 'regenerate' then
      update public.project_assets set content = p_result->'content', revision = revision + 1, updated_at = now()
      where project_id = job.project_id and kind = job.input->>'asset';
      if not found then raise exception 'Asset was removed.'; end if;
    when 'export' then null;
  end case;
  for output in select * from jsonb_array_elements(coalesce(p_result->'files','[]'::jsonb)) loop
    insert into public.exports(user_id,project_id,asset_kind,selector,revision,path,filename,mime,bytes)
    values (job.user_id,job.project_id,output->>'asset_kind',output->>'selector',output->>'revision',
      output->>'path',output->>'filename',output->>'mime',(output->>'bytes')::integer)
    on conflict (project_id,selector,revision) do nothing;
    if found then
      delete from public.file_cleanup where path = output->>'path';
    else
      insert into public.file_cleanup(path) values (output->>'path') on conflict (path) do update set not_before = now();
    end if;
  end loop;
  update public.generation_jobs set status = 'completed', progress = 'Complete', error = null,
    lease_token = null, lease_until = null, updated_at = now() where id = p_job;
  return true;
end $$;

create function public.bk_delete_project(p_user uuid, p_project uuid)
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.projects where id = p_project and user_id = p_user for update;
  if not found then raise exception 'Project not found.'; end if;
  if exists(select 1 from public.generation_jobs where project_id = p_project and status in ('queued','processing'))
    then raise exception 'Cancel the active job before deleting this project.'; end if;
  delete from public.projects where id = p_project;
end $$;

create function public.bk_delete_asset(p_user uuid, p_project uuid, p_kind text)
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.projects where id = p_project and user_id = p_user for update;
  if not found then raise exception 'Project not found.'; end if;
  if exists(select 1 from public.generation_jobs where project_id = p_project and status in ('queued','processing'))
    then raise exception 'Cancel the active job before deleting this asset.'; end if;
  if p_kind = 'guide' and exists(select 1 from public.project_assets where project_id = p_project and kind = 'visual')
    then raise exception 'Delete the mockup asset before deleting the guide it uses.'; end if;
  delete from public.project_assets where project_id = p_project and kind = p_kind;
  delete from public.exports where project_id = p_project and asset_kind in (p_kind,'all');
end $$;

create function public.bk_admin_metrics(p_user uuid)
returns jsonb language plpgsql set search_path = '' as $$
begin
  if not exists(select 1 from public.admin_roles where user_id = p_user) then raise exception 'Administrator access required.'; end if;
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'paying_customers', (select count(distinct user_id) from public.orders where paid_at is not null),
    'revenue_cents', (select coalesce(sum(amount - refunded_amount),0) from public.orders where paid_at is not null),
    'refunded_cents', (select coalesce(sum(refunded_amount),0) from public.orders),
    'projects', (select count(*) from public.projects),
    'generated', (select count(*) from public.generation_jobs where kind = 'campaign' and status = 'completed'),
    'failed', (select count(*) from public.generation_jobs where kind = 'campaign' and status = 'failed'),
    'estimated_usd', (select sum(estimated_usd) from public.generation_usage),
    'ai_calls', (select count(*) from public.generation_usage),
    'ai_unpriced', (select count(*) from public.generation_usage where estimated_usd is null),
    'transactions', coalesce((select jsonb_agg(to_jsonb(record)) from (
      select id,plan,amount,status,refunded_amount,created_at from public.orders order by created_at desc limit 20
    ) record), '[]'::jsonb),
    'system_errors', coalesce((select jsonb_agg(to_jsonb(record)) from (
      select id,kind,attempts,updated_at from public.generation_jobs where status = 'failed' order by updated_at desc limit 20
    ) record), '[]'::jsonb)
  );
end $$;

do $$
declare signature regprocedure;
begin
  for signature in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'bk\_%' escape '\'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to service_role', signature);
  end loop;
end $$;
