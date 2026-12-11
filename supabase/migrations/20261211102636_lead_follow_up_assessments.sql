begin;

create table public.lead_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  draft jsonb not null check (jsonb_typeof(draft) = 'object'),
  published jsonb check (jsonb_typeof(published) = 'object'),
  revision uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((published is null) = (revision is null)),
  unique (id, user_id)
);
create index lead_assessments_owner_idx on public.lead_assessments(user_id, updated_at desc);

create table public.lead_assessment_leads (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null,
  user_id uuid not null,
  revision uuid not null,
  attempt_id uuid not null,
  name text not null check (char_length(name) between 2 and 100),
  email text not null check (char_length(email) between 3 and 254 and email = lower(btrim(email))),
  company text not null check (char_length(company) between 2 and 120),
  consent boolean not null,
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  score smallint not null check (score between 0 and 100),
  qualified boolean not null,
  attribution jsonb not null default '{}' check (jsonb_typeof(attribution) = 'object'),
  created_at timestamptz not null default now(),
  unique (assessment_id, attempt_id),
  unique (id, assessment_id, user_id),
  foreign key (assessment_id, user_id) references public.lead_assessments(id, user_id) on delete cascade
);
create index lead_assessment_leads_recent_idx on public.lead_assessment_leads(user_id, assessment_id, created_at desc);
create index lead_assessment_leads_email_idx on public.lead_assessment_leads(assessment_id, email, created_at desc, id desc);

create table public.lead_assessment_calendars (
  assessment_id uuid primary key references public.lead_assessments(id) on delete cascade,
  calendly_user text not null,
  signing_key text not null,
  subscription_uri text
);

create table public.lead_assessment_bookings (
  assessment_id uuid not null,
  lead_id uuid not null,
  user_id uuid not null,
  invitee_uri text not null check (char_length(invitee_uri) <= 240),
  status text not null check (status in ('confirmed','cancelled')),
  starts_at timestamptz,
  event_at timestamptz not null,
  primary key (assessment_id, invitee_uri),
  foreign key (lead_id, assessment_id, user_id) references public.lead_assessment_leads(id, assessment_id, user_id) on delete cascade
);
create index lead_assessment_bookings_lead_idx on public.lead_assessment_bookings(user_id, lead_id, assessment_id);
create index lead_assessment_bookings_confirmed_idx on public.lead_assessment_bookings(assessment_id, user_id) where status = 'confirmed';

do $$
declare relation text;
begin
  foreach relation in array array['lead_assessments','lead_assessment_leads','lead_assessment_calendars','lead_assessment_bookings'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select, insert, update, delete on public.%I to service_role', relation);
  end loop;
  foreach relation in array array['lead_assessments','lead_assessment_leads','lead_assessment_bookings'] loop
    execute format('grant select on public.%I to authenticated', relation);
    execute format('create policy owner_read on public.%I for select to authenticated using ((select auth.uid()) = user_id)', relation);
  end loop;
end $$;

create function public.bk_publish_assessment(p_assessment uuid, p_user uuid, p_publish boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.lead_assessments
  set published = case when p_publish then draft end,
      revision = case when p_publish then gen_random_uuid() end,
      updated_at = now()
  where id = p_assessment and user_id = p_user;
  return found;
end $$;

create function public.bk_capture_assessment_lead(p_assessment uuid, p_revision uuid, p_attempt uuid, p_name text,
  p_email text, p_company text, p_consent boolean, p_answers jsonb, p_score integer, p_qualified boolean, p_attribution jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare owner_id uuid; captured_id uuid;
begin
  select user_id into owner_id from public.lead_assessments
  where id = p_assessment and revision = p_revision and published is not null for share;
  if not found then return null; end if;

  -- Return the same result for a retry that submitted the same answers.
  select id into captured_id from public.lead_assessment_leads
  where assessment_id = p_assessment and attempt_id = p_attempt and revision = p_revision
    and email = p_email and answers = p_answers;
  if found then return captured_id; end if;

  if not public.bk_rate(owner_id, 'assessment:' || p_assessment, 60, 60) then
    raise exception 'This assessment is receiving too many submissions. Try again in a minute.';
  end if;

  insert into public.lead_assessment_leads(assessment_id, user_id, revision, attempt_id, name, email, company,
    consent, answers, score, qualified, attribution)
  values (p_assessment, owner_id, p_revision, p_attempt, p_name, p_email, p_company,
    p_consent, p_answers, p_score, p_qualified, p_attribution)
  on conflict (assessment_id, attempt_id) do nothing returning id into captured_id;

  if captured_id is null then
    select id into captured_id from public.lead_assessment_leads
    where assessment_id = p_assessment and attempt_id = p_attempt and revision = p_revision
      and email = p_email and answers = p_answers;
  end if;
  return captured_id;
end $$;

create function public.bk_record_assessment_booking(p_assessment uuid, p_invitee text, p_lead uuid,
  p_previous_invitee text, p_status text, p_starts_at timestamptz, p_event_at timestamptz)
returns boolean language plpgsql set search_path = '' as $$
declare lead_record public.lead_assessment_leads;
begin
  -- Keep the lead association on an existing booking, including cancellations without tracking parameters.
  select l.* into lead_record from public.lead_assessment_bookings b
    join public.lead_assessment_leads l on l.id = b.lead_id
  where b.assessment_id = p_assessment and b.invitee_uri = p_invitee;
  if not found and p_previous_invitee is not null then
    select l.* into lead_record from public.lead_assessment_bookings b
      join public.lead_assessment_leads l on l.id = b.lead_id
    where b.assessment_id = p_assessment and b.invitee_uri = p_previous_invitee;
  end if;
  if lead_record.id is null and p_lead is not null then
    select * into lead_record from public.lead_assessment_leads where assessment_id = p_assessment and id = p_lead;
  end if;
  if lead_record.id is null then return false; end if;

  -- Calendly can deliver the replacement before the cancellation of the original appointment.
  if p_status = 'confirmed' and p_previous_invitee is not null and p_previous_invitee <> p_invitee then
    insert into public.lead_assessment_bookings as booking(assessment_id, lead_id, user_id, invitee_uri, status, event_at)
    values (p_assessment, lead_record.id, lead_record.user_id, p_previous_invitee, 'cancelled', p_event_at)
    on conflict (assessment_id, invitee_uri) do update set status = excluded.status, event_at = excluded.event_at
    where booking.lead_id = excluded.lead_id and booking.event_at <= excluded.event_at;
  end if;

  insert into public.lead_assessment_bookings as booking(assessment_id, lead_id, user_id, invitee_uri, status, starts_at, event_at)
  values (p_assessment, lead_record.id, lead_record.user_id, p_invitee, p_status, p_starts_at, p_event_at)
  on conflict (assessment_id, invitee_uri) do update set status = excluded.status, event_at = excluded.event_at,
    starts_at = coalesce(excluded.starts_at, booking.starts_at)
  where booking.lead_id = excluded.lead_id and (booking.event_at < excluded.event_at
    or (booking.event_at = excluded.event_at and booking.status = 'confirmed' and excluded.status = 'cancelled'));
  return true;
end $$;

create function public.bk_assessment_totals(p_assessment uuid)
returns jsonb language sql stable set search_path = '' as $$
  with latest as (
    select distinct on (email) email, qualified
    from public.lead_assessment_leads where assessment_id = p_assessment
    order by email, created_at desc, id desc
  )
  select jsonb_build_object(
    'leads', (select count(*) from latest),
    'qualified', (select count(*) from latest where qualified),
    'bookings', (select count(*) from public.lead_assessment_bookings where assessment_id = p_assessment and status = 'confirmed')
  ) from public.lead_assessments where id = p_assessment and user_id = (select auth.uid());
$$;

revoke all on function public.bk_publish_assessment(uuid, uuid, boolean),
  public.bk_capture_assessment_lead(uuid, uuid, uuid, text, text, text, boolean, jsonb, integer, boolean, jsonb),
  public.bk_record_assessment_booking(uuid, text, uuid, text, text, timestamptz, timestamptz)
from public, anon, authenticated;
grant execute on function public.bk_publish_assessment(uuid, uuid, boolean),
  public.bk_capture_assessment_lead(uuid, uuid, uuid, text, text, text, boolean, jsonb, integer, boolean, jsonb),
  public.bk_record_assessment_booking(uuid, text, uuid, text, text, timestamptz, timestamptz)
to service_role;

revoke all on function public.bk_assessment_totals(uuid) from public, anon;
grant execute on function public.bk_assessment_totals(uuid) to authenticated;

commit;
