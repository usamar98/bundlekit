begin;

create table public.lead_assessment_crm_webhooks (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null unique,
  user_id uuid not null,
  provider text not null check (provider in ('make', 'zapier')),
  url text not null check (char_length(url) between 1 and 800),
  make_api_key text check (make_api_key is null or (provider = 'make' and char_length(make_api_key) between 1 and 256)),
  unique (id, assessment_id, user_id),
  foreign key (assessment_id, user_id) references public.lead_assessments(id, user_id) on delete cascade
);

create table public.lead_assessment_crm_deliveries (
  lead_id uuid primary key,
  webhook_id uuid not null,
  assessment_id uuid not null,
  user_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'delivered', 'failed')),
  attempts integer not null default 0 check (attempts between 0 and 4),
  available_at timestamptz not null default now(),
  lease_id uuid,
  http_status integer,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'processing') = (lease_id is not null)),
  foreign key (lead_id, assessment_id, user_id) references public.lead_assessment_leads(id, assessment_id, user_id) on delete cascade,
  foreign key (webhook_id, assessment_id, user_id) references public.lead_assessment_crm_webhooks(id, assessment_id, user_id) on delete cascade
);

create index lead_assessment_crm_deliveries_webhook_idx on public.lead_assessment_crm_deliveries(webhook_id, created_at desc);
create index lead_assessment_crm_deliveries_due_idx on public.lead_assessment_crm_deliveries(available_at, lead_id)
  where status in ('pending', 'processing');

alter table public.lead_assessment_crm_webhooks enable row level security;
alter table public.lead_assessment_crm_deliveries enable row level security;
revoke all on public.lead_assessment_crm_webhooks, public.lead_assessment_crm_deliveries from public, anon, authenticated;
grant select, insert, update, delete on public.lead_assessment_crm_webhooks, public.lead_assessment_crm_deliveries to service_role;

create function public.bk_save_assessment_crm_webhook(p_assessment uuid, p_user uuid, p_provider text, p_url text, p_make_api_key text)
returns boolean language plpgsql set search_path = '' as $$
begin
  -- Serialize destination changes with the assessment row lock held during lead capture.
  perform 1 from public.lead_assessments where id = p_assessment and user_id = p_user for update;
  if not found then return false; end if;

  -- A queued delivery belongs to the destination selected at capture time.
  delete from public.lead_assessment_crm_webhooks where assessment_id = p_assessment and user_id = p_user
    and (p_url is null or url <> p_url or provider <> p_provider or make_api_key is distinct from p_make_api_key);
  if p_url is not null then
    insert into public.lead_assessment_crm_webhooks(assessment_id, user_id, provider, url, make_api_key)
    values (p_assessment, p_user, p_provider, p_url, p_make_api_key) on conflict (assessment_id) do nothing;
  end if;
  return true;
end $$;

create function public.bk_enqueue_assessment_crm_delivery()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.lead_assessment_crm_deliveries(lead_id, webhook_id, assessment_id, user_id)
  select new.id, w.id, new.assessment_id, new.user_id from public.lead_assessment_crm_webhooks w
  where w.assessment_id = new.assessment_id and w.user_id = new.user_id;
  return new;
end $$;

create trigger enqueue_assessment_crm_delivery after insert on public.lead_assessment_leads
  for each row when (new.qualified and new.consent) execute function public.bk_enqueue_assessment_crm_delivery();

create function public.bk_claim_assessment_crm_deliveries(p_lead uuid)
returns table (lead_id uuid, lease_id uuid, attempts integer, provider text, url text, make_api_key text, payload jsonb)
language plpgsql set search_path = '' as $$
begin
  update public.lead_assessment_crm_deliveries d
  set status = 'failed', lease_id = null, last_error = 'Delivery was interrupted after its final attempt.', updated_at = now()
  where d.status = 'processing' and d.available_at <= now() and d.attempts = 4 and (p_lead is null or d.lead_id = p_lead);

  return query
  with due as (
    select d.lead_id from public.lead_assessment_crm_deliveries d
    where d.status in ('pending', 'processing') and d.available_at <= now() and d.attempts < 4
      and (p_lead is null or d.lead_id = p_lead)
    order by d.available_at, d.lead_id limit 20 for update skip locked
  ), claimed as (
    update public.lead_assessment_crm_deliveries d
    set status = 'processing', attempts = d.attempts + 1, lease_id = gen_random_uuid(),
      available_at = now() + interval '1 minute', updated_at = now()
    from due where d.lead_id = due.lead_id
    returning d.lead_id, d.lease_id, d.attempts, d.webhook_id, d.assessment_id, d.user_id
  )
  select c.lead_id, c.lease_id, c.attempts, w.provider, w.url, w.make_api_key, jsonb_build_object(
    'event', 'lead.qualified', 'event_id', l.id, 'is_test', false, 'occurred_at', l.created_at,
    'assessment', jsonb_build_object('id', a.id, 'title', coalesce(a.published->>'title', a.draft->>'title'),
      'business', coalesce(a.published->>'business', a.draft->>'business')),
    'lead', jsonb_build_object('id', l.id, 'name', l.name, 'email', l.email, 'company', l.company,
      'score', l.score, 'qualified', l.qualified, 'follow_up_consent', l.consent, 'answers', l.answers),
    'attribution', l.attribution
  ) from claimed c
  join public.lead_assessment_crm_webhooks w on (w.id, w.assessment_id, w.user_id) = (c.webhook_id, c.assessment_id, c.user_id)
  join public.lead_assessment_leads l on (l.id, l.assessment_id, l.user_id) = (c.lead_id, c.assessment_id, c.user_id)
  join public.lead_assessments a on (a.id, a.user_id) = (c.assessment_id, c.user_id);
end $$;

create function public.bk_assessment_campaign_report(p_assessment uuid default null)
returns table (assessment_id uuid, assessment_title text, campaign text, leads bigint, qualified bigint, bookings bigint)
language sql stable set search_path = '' as $$
  with attributed as (
    select l.id, l.assessment_id, l.email, l.qualified, l.created_at, coalesce(btrim(l.attribution->>'campaign'), '') as campaign
    from public.lead_assessment_leads l
    where l.user_id = (select auth.uid()) and (p_assessment is null or l.assessment_id = p_assessment)
  ), latest as (
    select distinct on (a.assessment_id, a.campaign, a.email) a.assessment_id, a.campaign, a.qualified
    from attributed a order by a.assessment_id, a.campaign, a.email, a.created_at desc, a.id desc
  ), lead_totals as (
    select l.assessment_id, l.campaign, count(*) as leads, count(*) filter (where l.qualified) as qualified
    from latest l group by l.assessment_id, l.campaign
  ), booking_totals as (
    select a.assessment_id, a.campaign, count(*) as bookings from attributed a
    join public.lead_assessment_bookings b on b.lead_id = a.id and b.assessment_id = a.assessment_id
    where b.user_id = (select auth.uid()) and b.status = 'confirmed'
    group by a.assessment_id, a.campaign
  )
  select t.assessment_id, coalesce(a.published->>'title', a.draft->>'title', 'Assessment'), t.campaign,
    t.leads, t.qualified, coalesce(b.bookings, 0) from lead_totals t
  join public.lead_assessments a on a.id = t.assessment_id and a.user_id = (select auth.uid())
  left join booking_totals b on (b.assessment_id, b.campaign) = (t.assessment_id, t.campaign);
$$;

revoke all on function public.bk_save_assessment_crm_webhook(uuid, uuid, text, text, text),
  public.bk_enqueue_assessment_crm_delivery(), public.bk_claim_assessment_crm_deliveries(uuid) from public, anon, authenticated;
grant execute on function public.bk_save_assessment_crm_webhook(uuid, uuid, text, text, text),
  public.bk_enqueue_assessment_crm_delivery(), public.bk_claim_assessment_crm_deliveries(uuid) to service_role;

revoke all on function public.bk_assessment_campaign_report(uuid) from public, anon;
grant execute on function public.bk_assessment_campaign_report(uuid) to authenticated;

commit;
