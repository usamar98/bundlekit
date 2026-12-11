begin;

create table public.lead_assessment_crm_records (
  assessment_id uuid not null,
  user_id uuid not null,
  email text not null check (char_length(email) between 3 and 254 and email = lower(btrim(email))),
  stage text not null default 'new' check (stage in ('new', 'contacted', 'in_progress', 'won', 'lost')),
  follow_up_on date,
  last_follow_up_at timestamptz,
  primary key (assessment_id, email),
  foreign key (assessment_id, user_id) references public.lead_assessments(id, user_id) on delete cascade
);

create table public.lead_assessment_crm_notes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null,
  assessment_id uuid not null,
  user_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key (lead_id, assessment_id, user_id) references public.lead_assessment_leads(id, assessment_id, user_id) on delete cascade
);

create index lead_assessment_crm_notes_lead_idx on public.lead_assessment_crm_notes(lead_id, created_at desc, id desc);

alter table public.lead_assessment_crm_records enable row level security;
alter table public.lead_assessment_crm_notes enable row level security;
revoke all on public.lead_assessment_crm_records, public.lead_assessment_crm_notes from public, anon, authenticated;
grant select on public.lead_assessment_crm_records, public.lead_assessment_crm_notes to authenticated;
grant select, insert, update, delete on public.lead_assessment_crm_records, public.lead_assessment_crm_notes to service_role;
create policy owner_read on public.lead_assessment_crm_records for select to authenticated using ((select auth.uid()) = user_id);
create policy owner_read on public.lead_assessment_crm_notes for select to authenticated using ((select auth.uid()) = user_id);

create view public.lead_crm_contacts with (security_invoker = true) as
  select l.id, l.assessment_id, l.user_id, l.name, l.email, l.company, l.consent, l.score, l.qualified, l.attribution, l.answers,
    l.created_at as submitted_at, coalesce(a.published->>'title', a.draft->>'title', 'Assessment') as assessment_title,
    coalesce(c.stage, 'new') as stage, c.follow_up_on, c.last_follow_up_at,
    exists (
      select 1 from public.lead_assessment_leads previous
      join public.lead_assessment_bookings b on (b.lead_id, b.assessment_id, b.user_id) = (previous.id, previous.assessment_id, previous.user_id)
      where previous.assessment_id = l.assessment_id and previous.user_id = l.user_id and previous.email = l.email
        and b.status = 'confirmed'
    ) as booked
  from (
    select distinct on (l.assessment_id, l.email) l.* from public.lead_assessment_leads l
    where l.user_id = (select auth.uid()) order by l.assessment_id, l.email, l.created_at desc, l.id desc
  ) l
  join public.lead_assessments a on (a.id, a.user_id) = (l.assessment_id, l.user_id)
  left join public.lead_assessment_crm_records c on (c.assessment_id, c.user_id, c.email) = (l.assessment_id, l.user_id, l.email);

revoke all on public.lead_crm_contacts from public, anon, authenticated;
grant select on public.lead_crm_contacts to authenticated;

create function public.bk_crm_leads(p_search text, p_stage text, p_scheduled boolean, p_assessment uuid)
returns setof public.lead_crm_contacts language sql stable set search_path = '' as $$
  select c.* from public.lead_crm_contacts c
  where (p_assessment is null or c.assessment_id = p_assessment)
    and (p_stage is null or c.stage = p_stage)
    and (not p_scheduled or c.follow_up_on is not null)
    and (p_search = '' or strpos(lower(concat_ws(' ', c.name, c.email, c.company, c.assessment_title)), lower(p_search)) > 0);
$$;

create function public.bk_crm_lead(p_lead uuid)
returns setof public.lead_crm_contacts language sql stable set search_path = '' as $$
  select c.* from public.lead_assessment_leads l
  join public.lead_crm_contacts c on (c.assessment_id, c.user_id, c.email) = (l.assessment_id, l.user_id, l.email)
  where l.id = p_lead and l.user_id = (select auth.uid());
$$;

create function public.bk_crm_lead_notes(p_lead uuid)
returns table (id uuid, body text, created_at timestamptz) language sql stable set search_path = '' as $$
  select n.id, n.body, n.created_at from public.lead_assessment_leads l
  join public.lead_assessment_leads related on (related.assessment_id, related.user_id, related.email) = (l.assessment_id, l.user_id, l.email)
  join public.lead_assessment_crm_notes n on (n.lead_id, n.assessment_id, n.user_id) = (related.id, related.assessment_id, related.user_id)
  where l.id = p_lead and l.user_id = (select auth.uid());
$$;

create function public.bk_update_crm_lead(p_lead uuid, p_user uuid, p_stage text, p_follow_up_on date)
returns boolean language sql set search_path = '' as $$
  with saved as (
    insert into public.lead_assessment_crm_records(assessment_id, user_id, email, stage, follow_up_on)
    select assessment_id, user_id, email, p_stage, p_follow_up_on from public.lead_assessment_leads where id = p_lead and user_id = p_user
    on conflict (assessment_id, email) do update set stage = excluded.stage, follow_up_on = excluded.follow_up_on
    returning 1
  ) select exists(select from saved);
$$;

create function public.bk_complete_crm_follow_up(p_lead uuid, p_user uuid, p_follow_up_on date)
returns boolean language sql set search_path = '' as $$
  with completed as (
    update public.lead_assessment_crm_records c set follow_up_on = null, last_follow_up_at = now()
    from public.lead_assessment_leads l
    where l.id = p_lead and l.user_id = p_user
      and (c.assessment_id, c.user_id, c.email) = (l.assessment_id, l.user_id, l.email) and c.follow_up_on = p_follow_up_on
    returning 1
  ) select exists(select from completed);
$$;

create function public.bk_add_crm_lead_note(p_lead uuid, p_user uuid, p_note uuid, p_body text)
returns boolean language sql set search_path = '' as $$
  with saved as (
    insert into public.lead_assessment_crm_notes as note(id, lead_id, assessment_id, user_id, body)
    select p_note, id, assessment_id, user_id, btrim(p_body) from public.lead_assessment_leads where id = p_lead and user_id = p_user
    on conflict (id) do update set body = excluded.body
    where (note.lead_id, note.assessment_id, note.user_id, note.body) = (excluded.lead_id, excluded.assessment_id, excluded.user_id, excluded.body)
    returning 1
  ) select exists(select from saved);
$$;

revoke all on function public.bk_crm_leads(text, text, boolean, uuid), public.bk_crm_lead(uuid), public.bk_crm_lead_notes(uuid)
from public, anon;
grant execute on function public.bk_crm_leads(text, text, boolean, uuid), public.bk_crm_lead(uuid), public.bk_crm_lead_notes(uuid)
to authenticated;

revoke all on function public.bk_update_crm_lead(uuid, uuid, text, date),
  public.bk_complete_crm_follow_up(uuid, uuid, date), public.bk_add_crm_lead_note(uuid, uuid, uuid, text)
from public, anon, authenticated;
grant execute on function public.bk_update_crm_lead(uuid, uuid, text, date),
  public.bk_complete_crm_follow_up(uuid, uuid, date), public.bk_add_crm_lead_note(uuid, uuid, uuid, text)
to service_role;

commit;
