-- NIIS Field app, stage 2: county supervisors review the visits (run after docs/sql/field-app.sql).
--
-- How a visit moves:
--   received  the tablet sent it; it waits for the supervisor of its county
--   accepted  the supervisor (or the administrator) accepted it: it goes to NIIS, in the administrator's console
--   flagged   the supervisor flagged it with a note: the administrator gets a review notice
--   returned  the administrator sent it back to the officer's tablet with a note; the officer corrects it and
--             sends it again with the same receipt, and it is "received" once more, one version higher
-- Every decision is kept in history (who, when, what, the note).
--
-- Supervisors are ordinary website accounts. The administrator assigns one account to each county in the
-- console (Field Teams > Supervisors). An account may look after more than one county.
--
-- The browser never reaches these tables: Row Level Security is on with no policies, and the server uses the
-- secret key, as for the other field tables.

begin;

create table if not exists public.field_supervisors (
  county       text primary key check (county in ('Bomi', 'Bong', 'Gbarpolu', 'Grand Bassa', 'Grand Cape Mount', 'Grand Gedeh',
                 'Grand Kru', 'Lofa', 'Margibi', 'Maryland', 'Montserrado', 'Nimba', 'River Cess', 'River Gee', 'Sinoe')),
  user_id      integer not null references public.users (id) on delete cascade,
  assigned_by  text,
  assigned_at  timestamptz not null default now()
);
create index if not exists field_supervisors_user on public.field_supervisors (user_id);
alter table public.field_supervisors enable row level security;

alter table public.field_visits drop constraint if exists field_visits_status_check;
alter table public.field_visits add constraint field_visits_status_check
  check (status in ('received', 'accepted', 'flagged', 'returned'));

-- reviewed_by / reviewed_at / review_note (already there) hold the supervisor's decision
alter table public.field_visits
  add column if not exists admin_by    text,
  add column if not exists admin_at    timestamptz,
  add column if not exists admin_note  text,
  add column if not exists version     integer not null default 1,
  add column if not exists history     jsonb not null default '[]'::jsonb;

create index if not exists field_visits_status on public.field_visits (status, county);

commit;

-- To undo (move any returned visits to another status first):
--   drop table public.field_supervisors;
--   alter table public.field_visits drop column admin_by, drop column admin_at, drop column admin_note,
--     drop column version, drop column history;
--   alter table public.field_visits drop constraint field_visits_status_check;
--   alter table public.field_visits add constraint field_visits_status_check check (status in ('received', 'accepted', 'flagged'));
