begin;

create table public.lead_assessment_emails (
  id uuid primary key,
  lead_id uuid not null,
  assessment_id uuid not null,
  user_id uuid not null,
  from_email text not null check (char_length(from_email) between 3 and 254),
  to_email text not null check (char_length(to_email) between 3 and 254 and to_email = lower(btrim(to_email))),
  reply_to_email text not null check (char_length(reply_to_email) between 3 and 254),
  subject text not null check (char_length(btrim(subject)) between 1 and 200),
  body text not null check (char_length(btrim(body)) between 1 and 8000),
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'delayed', 'delivered', 'failed', 'suppressed', 'bounced', 'complained')),
  attempts integer not null default 0 check (attempts between 0 and 4),
  available_at timestamptz not null default now(),
  lease_id uuid,
  provider_email_id uuid unique,
  provider_event_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  check ((status = 'sending') = (lease_id is not null)),
  foreign key (lead_id, assessment_id, user_id) references public.lead_assessment_leads(id, assessment_id, user_id) on delete cascade
);

create index lead_assessment_emails_lead_idx on public.lead_assessment_emails(lead_id);
create index lead_assessment_emails_contact_idx on public.lead_assessment_emails(assessment_id, user_id, to_email, created_at desc);
create index lead_assessment_emails_due_idx on public.lead_assessment_emails(available_at, id) where status in ('queued', 'sending');

alter table public.lead_assessment_emails enable row level security;
revoke all on public.lead_assessment_emails from public, anon, authenticated;
grant select (id, assessment_id, user_id, from_email, to_email, subject, body, status, last_error, created_at)
  on public.lead_assessment_emails to authenticated;
grant select, insert, update, delete on public.lead_assessment_emails to service_role;
create policy owner_read on public.lead_assessment_emails for select to authenticated using ((select auth.uid()) = user_id);

create function public.bk_queue_lead_email(p_lead uuid, p_user uuid, p_email uuid, p_from text, p_reply_to text, p_subject text, p_body text)
returns boolean language plpgsql set search_path = '' as $$
declare lead public.lead_assessment_leads;
begin
  select latest.* into lead from public.lead_assessment_leads anchor
  join lateral (
    select l.* from public.lead_assessment_leads l
    where (l.assessment_id, l.user_id, l.email) = (anchor.assessment_id, anchor.user_id, anchor.email)
    order by l.created_at desc, l.id desc limit 1
  ) latest on true where anchor.id = p_lead and anchor.user_id = p_user;
  if not found then return false; end if;
  if not lead.consent then raise exception 'Email follow-up requires the lead to agree to contact.'; end if;

  insert into public.lead_assessment_emails(id, lead_id, assessment_id, user_id, from_email, to_email, reply_to_email, subject, body)
  values (p_email, lead.id, lead.assessment_id, lead.user_id, p_from, lead.email, p_reply_to, btrim(p_subject), btrim(p_body))
  on conflict (id) do nothing;
  if not found then
    return exists (select 1 from public.lead_assessment_emails e where e.id = p_email and e.user_id = lead.user_id
      and e.assessment_id = lead.assessment_id and e.to_email = lead.email and e.subject = btrim(p_subject) and e.body = btrim(p_body));
  end if;

  if not public.bk_rate(p_user, 'lead-email', 3600, 30)
    or not public.bk_rate(p_user, 'lead-email-recipient:' || md5(lead.email), 86400, 3) then
    raise exception 'You reached the follow-up email limit. Try again later.';
  end if;
  return true;
end $$;

create function public.bk_claim_lead_emails(p_email uuid)
returns table (id uuid, lease_id uuid, attempts integer, from_email text, to_email text, reply_to_email text, subject text, body text)
language sql set search_path = '' as $$
  with due as (
    select e.id from public.lead_assessment_emails e
    where e.status in ('queued', 'sending') and e.available_at <= now() and (p_email is null or e.id = p_email)
    order by e.available_at, e.id limit 10 for update skip locked
  ), checked as (
    select e.id, case
      -- Keep retries inside the provider's idempotency window.
      when e.attempts >= 4 or e.created_at < now() - interval '6 hours' then 'The provider could not confirm the send within the retry window.'
      when not coalesce((select l.consent from public.lead_assessment_leads l
        where (l.assessment_id, l.user_id, l.email) = (e.assessment_id, e.user_id, e.to_email)
        order by l.created_at desc, l.id desc limit 1), false) then 'The lead withdrew permission to follow up.'
    end as problem from due join public.lead_assessment_emails e on e.id = due.id
  ), claimed as (
    update public.lead_assessment_emails e set
      status = case when c.problem is null then 'sending' else 'failed' end,
      lease_id = case when c.problem is null then gen_random_uuid() end,
      attempts = case when c.problem is null then e.attempts + 1 else e.attempts end,
      available_at = now() + interval '1 minute', last_error = c.problem
    from checked c where e.id = c.id returning e.*
  )
  select c.id, c.lease_id, c.attempts, c.from_email, c.to_email, c.reply_to_email, c.subject, c.body
  from claimed c where c.status = 'sending';
$$;

create function public.bk_record_lead_email_event(p_email uuid, p_provider_email uuid, p_recipient text, p_status text, p_event_at timestamptz)
returns boolean language plpgsql set search_path = '' as $$
declare lifecycle constant text[] := array['sent', 'delayed', 'delivered', 'failed', 'suppressed', 'bounced', 'complained'];
declare rank integer := array_position(lifecycle, p_status);
begin
  if rank is null then return false; end if;

  -- The message tag lets an early webhook reach its email before the send request returns.
  update public.lead_assessment_emails e set status = p_status, provider_email_id = p_provider_email, provider_event_at = p_event_at,
    lease_id = null, last_error = null
  where (e.id = p_email or e.provider_email_id = p_provider_email) and (p_email is null or e.id = p_email)
    and (e.provider_email_id is null or e.provider_email_id = p_provider_email) and e.to_email = lower(btrim(p_recipient))
    and (e.attempts > 0 or e.provider_email_id is not null)
    and (e.provider_event_at is null or (p_event_at >= e.provider_event_at and rank >= array_position(lifecycle, e.status)
      and (p_event_at > e.provider_event_at or rank > array_position(lifecycle, e.status))));
  return found;
end $$;

create function public.bk_crm_lead_history(p_lead uuid)
returns table (id uuid, kind text, body text, created_at timestamptz, subject text, from_email text, to_email text, status text, last_error text)
language sql stable set search_path = '' as $$
  select n.id, 'note', n.body, n.created_at, null, null, null, null, null from public.bk_crm_lead_notes(p_lead) n
  union all
  select e.id, 'email', e.body, e.created_at, e.subject, e.from_email, e.to_email, e.status, e.last_error
  from public.lead_assessment_leads l join public.lead_assessment_emails e
    on (e.assessment_id, e.user_id, e.to_email) = (l.assessment_id, l.user_id, l.email)
  where l.id = p_lead and l.user_id = (select auth.uid());
$$;

revoke all on function public.bk_crm_lead_history(uuid) from public, anon;
grant execute on function public.bk_crm_lead_history(uuid) to authenticated;

revoke all on function public.bk_queue_lead_email(uuid, uuid, uuid, text, text, text, text), public.bk_claim_lead_emails(uuid),
  public.bk_record_lead_email_event(uuid, uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.bk_queue_lead_email(uuid, uuid, uuid, text, text, text, text), public.bk_claim_lead_emails(uuid),
  public.bk_record_lead_email_event(uuid, uuid, text, text, timestamptz) to service_role;

commit;
