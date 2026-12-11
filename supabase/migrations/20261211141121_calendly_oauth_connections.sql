begin;

create table public.calendly_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  calendly_user text not null,
  calendly_organization text not null,
  display_name text not null,
  events jsonb not null default '[]' check (jsonb_typeof(events) = 'array'),
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  subscription_uri text,
  lease_id uuid,
  lease_until timestamptz,
  disconnected_at timestamptz,
  unique (user_id, calendly_user, calendly_organization),
  unique (id, user_id),
  check ((lease_id is null) = (lease_until is null)),
  check ((disconnected_at is null) = (access_token is not null and refresh_token is not null and expires_at is not null)),
  check (disconnected_at is null or (access_token is null and refresh_token is null and expires_at is null))
);

alter table public.calendly_connections enable row level security;
revoke all on public.calendly_connections from public, anon, authenticated;
grant select, insert, update, delete on public.calendly_connections to service_role;

alter table public.lead_assessments
  add column draft_calendar_connection_id uuid,
  add column draft_calendar_event_uri text,
  add column published_calendar_connection_id uuid,
  add column published_calendar_event_uri text,
  add foreign key (draft_calendar_connection_id, user_id) references public.calendly_connections(id, user_id)
    on delete set null (draft_calendar_connection_id),
  add foreign key (published_calendar_connection_id, user_id) references public.calendly_connections(id, user_id)
    on delete set null (published_calendar_connection_id);

alter table public.lead_assessment_leads
  add column calendar_connection_id uuid,
  add column calendar_event_uri text,
  add foreign key (calendar_connection_id, user_id) references public.calendly_connections(id, user_id)
    on delete set null (calendar_connection_id);

create index lead_assessments_draft_calendar_idx on public.lead_assessments(draft_calendar_connection_id, user_id)
  where draft_calendar_connection_id is not null;
create index lead_assessments_published_calendar_idx on public.lead_assessments(published_calendar_connection_id, user_id)
  where published_calendar_connection_id is not null;
create index lead_assessment_leads_calendar_idx on public.lead_assessment_leads(calendar_connection_id, user_id)
  where calendar_connection_id is not null;
create index lead_assessment_bookings_invitee_idx on public.lead_assessment_bookings(invitee_uri);

create function public.bk_save_calendly_authorization(p_user uuid, p_calendly_user text, p_organization text,
  p_name text, p_access text, p_refresh text, p_expires timestamptz)
returns uuid language sql set search_path = '' as $$
  insert into public.calendly_connections as connection(user_id, calendly_user, calendly_organization, display_name,
    access_token, refresh_token, expires_at)
  values (p_user, p_calendly_user, p_organization, p_name, p_access, p_refresh, p_expires)
  on conflict (user_id, calendly_user, calendly_organization) do update
  set display_name = excluded.display_name, access_token = excluded.access_token, refresh_token = excluded.refresh_token,
    expires_at = excluded.expires_at, disconnected_at = null, lease_id = null, lease_until = null
  where connection.lease_until is null or connection.lease_until < now()
  returning id;
$$;

create or replace function public.bk_publish_assessment(p_assessment uuid, p_user uuid, p_publish boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.lead_assessments
  set published = case when p_publish then draft end,
      published_calendar_connection_id = case when p_publish then draft_calendar_connection_id end,
      published_calendar_event_uri = case when p_publish then draft_calendar_event_uri end,
      revision = case when p_publish then gen_random_uuid() end,
      updated_at = now()
  where id = p_assessment and user_id = p_user;
  return found;
end $$;

create or replace function public.bk_capture_assessment_lead(p_assessment uuid, p_revision uuid, p_attempt uuid, p_name text,
  p_email text, p_company text, p_consent boolean, p_answers jsonb, p_score integer, p_qualified boolean, p_attribution jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare assessment public.lead_assessments; captured_id uuid;
begin
  select * into assessment from public.lead_assessments
  where id = p_assessment and revision = p_revision and published is not null for share;
  if not found then return null; end if;

  select id into captured_id from public.lead_assessment_leads
  where assessment_id = p_assessment and attempt_id = p_attempt and revision = p_revision
    and email = p_email and answers = p_answers;
  if found then return captured_id; end if;

  if not public.bk_rate(assessment.user_id, 'assessment:' || p_assessment, 60, 60) then
    raise exception 'This assessment is receiving too many submissions. Try again in a minute.';
  end if;

  insert into public.lead_assessment_leads(assessment_id, user_id, revision, attempt_id, name, email, company,
    consent, answers, score, qualified, attribution, calendar_connection_id, calendar_event_uri)
  values (p_assessment, assessment.user_id, p_revision, p_attempt, p_name, p_email, p_company,
    p_consent, p_answers, p_score, p_qualified, p_attribution, assessment.published_calendar_connection_id,
    assessment.published_calendar_event_uri)
  on conflict (assessment_id, attempt_id) do nothing returning id into captured_id;

  if captured_id is null then
    select id into captured_id from public.lead_assessment_leads
    where assessment_id = p_assessment and attempt_id = p_attempt and revision = p_revision
      and email = p_email and answers = p_answers;
  end if;
  return captured_id;
end $$;

create function public.bk_write_assessment_booking(p_assessment uuid, p_lead uuid, p_user uuid, p_invitee text,
  p_previous_invitee text, p_status text, p_starts_at timestamptz, p_event_at timestamptz)
returns boolean language plpgsql set search_path = '' as $$
begin
  -- The replacement can arrive before the original appointment's cancellation.
  if p_status = 'confirmed' and p_previous_invitee is not null and p_previous_invitee <> p_invitee then
    insert into public.lead_assessment_bookings as booking(assessment_id, lead_id, user_id, invitee_uri, status, event_at)
    values (p_assessment, p_lead, p_user, p_previous_invitee, 'cancelled', p_event_at)
    on conflict (assessment_id, invitee_uri) do update set status = excluded.status, event_at = excluded.event_at
    where booking.lead_id = excluded.lead_id and booking.event_at <= excluded.event_at;
  end if;

  insert into public.lead_assessment_bookings as booking(assessment_id, lead_id, user_id, invitee_uri, status, starts_at, event_at)
  values (p_assessment, p_lead, p_user, p_invitee, p_status, p_starts_at, p_event_at)
  on conflict (assessment_id, invitee_uri) do update set status = excluded.status, event_at = excluded.event_at,
    starts_at = coalesce(excluded.starts_at, booking.starts_at)
  where booking.lead_id = excluded.lead_id and (booking.event_at < excluded.event_at
    or (booking.event_at = excluded.event_at and booking.status = 'confirmed' and excluded.status = 'cancelled'));
  return true;
end $$;

create or replace function public.bk_record_assessment_booking(p_assessment uuid, p_invitee text, p_lead uuid,
  p_previous_invitee text, p_status text, p_starts_at timestamptz, p_event_at timestamptz)
returns boolean language plpgsql set search_path = '' as $$
declare lead_record public.lead_assessment_leads;
begin
  select l.* into lead_record from public.lead_assessment_bookings b join public.lead_assessment_leads l on l.id = b.lead_id
  where b.assessment_id = p_assessment and b.invitee_uri in (p_invitee, p_previous_invitee) and l.calendar_connection_id is null
  order by (b.invitee_uri = p_invitee) desc limit 1;
  if not found then
    select * into lead_record from public.lead_assessment_leads
    where assessment_id = p_assessment and id = p_lead and calendar_connection_id is null;
  end if;
  if lead_record.id is null then return false; end if;
  return public.bk_write_assessment_booking(p_assessment, lead_record.id, lead_record.user_id, p_invitee,
    p_previous_invitee, p_status, p_starts_at, p_event_at);
end $$;

create function public.bk_record_calendly_oauth_booking(p_connection uuid, p_invitee text, p_lead uuid,
  p_previous_invitee text, p_status text, p_starts_at timestamptz, p_event_at timestamptz, p_event_type text)
returns boolean language plpgsql set search_path = '' as $$
declare lead_record public.lead_assessment_leads;
begin
  perform 1 from public.calendly_connections where id = p_connection and disconnected_at is null for share;
  if not found then return false; end if;

  -- Cancellations and reschedules may omit the tracking parameter.
  select l.* into lead_record from public.lead_assessment_bookings b join public.lead_assessment_leads l on l.id = b.lead_id
  where b.invitee_uri in (p_invitee, p_previous_invitee) and l.calendar_connection_id = p_connection
    and (p_event_type is null or l.calendar_event_uri = p_event_type)
  order by (b.invitee_uri = p_invitee) desc limit 1;
  if not found then
    select * into lead_record from public.lead_assessment_leads
    where id = p_lead and calendar_connection_id = p_connection and calendar_event_uri = p_event_type;
  end if;
  if lead_record.id is null then return false; end if;
  return public.bk_write_assessment_booking(lead_record.assessment_id, lead_record.id, lead_record.user_id, p_invitee,
    p_previous_invitee, p_status, p_starts_at, p_event_at);
end $$;

revoke all on function public.bk_save_calendly_authorization(uuid, text, text, text, text, text, timestamptz),
  public.bk_write_assessment_booking(uuid, uuid, uuid, text, text, text, timestamptz, timestamptz),
  public.bk_record_calendly_oauth_booking(uuid, text, uuid, text, text, timestamptz, timestamptz, text)
from public, anon, authenticated;

grant execute on function public.bk_save_calendly_authorization(uuid, text, text, text, text, text, timestamptz),
  public.bk_write_assessment_booking(uuid, uuid, uuid, text, text, text, timestamptz, timestamptz),
  public.bk_record_calendly_oauth_booking(uuid, text, uuid, text, text, timestamptz, timestamptz, text)
to service_role;

commit;
