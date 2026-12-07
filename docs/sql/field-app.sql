-- NIIS Field app, stage 1: the field officers, their tablets, and the visits they send.
--
-- The owner runs this once in the Supabase SQL editor; nothing runs it by itself. Until it has run,
-- the server keeps the field app on a test store on the development computer (data/field/, which is
-- never committed), and the hosted site answers that the field app is not set up yet.
--
-- The browser never talks to Supabase. The field app talks to server.js (/field/api/...), and the
-- server uses the secret key. Row Level Security is on with no policies, so the public roles
-- (anon, authenticated) can neither read nor write these tables.
--
-- field_visits is the Field Vault: the raw visits as they arrive, with names and GPS. NIIS Core
-- receives county results only, once a supervisor has accepted a visit (stage 2).

begin;

-- One row per field officer. The administrator adds them in the console (/admin/field/officers)
-- and sets each PIN there; the PIN is kept only as a scrypt hash, like the website's passwords.
create table if not exists public.field_officers (
  id            text primary key check (id ~ '^[A-Z0-9-]{2,20}$'),
  name          text not null,
  county        text,
  pin_hash      text not null,
  status        text not null default 'active' check (status in ('active', 'suspended')),
  failed_pins   integer not null default 0,
  locked_until  timestamptz,
  created_by    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- One row per tablet an officer has signed in on. The tablet keeps a random token; only its
-- SHA-256 is stored here. A token can only send visits and photos; it reads nothing back.
create table if not exists public.field_devices (
  token_hash   text primary key,
  officer_id   text not null references public.field_officers (id) on delete cascade,
  label        text,
  created_at   timestamptz not null default now(),
  last_seen    timestamptz,
  expires_at   timestamptz not null,
  revoked_at   timestamptz
);
create index if not exists field_devices_officer on public.field_devices (officer_id);

-- One row per visit. client_id is made on the tablet, so a visit sent twice is kept once.
create table if not exists public.field_visits (
  client_id     uuid primary key,
  receipt       text not null unique,
  officer_id    text not null references public.field_officers (id),
  visit         text not null check (visit in ('home', 'school', 'health', 'business', 'prices')),
  county        text,
  area          text check (area in ('rural', 'urban')),
  ea            text,
  home_no       integer,
  place_name    text,
  lat           double precision,
  lon           double precision,
  accuracy_m    double precision,
  no_location   text,
  consent       boolean,
  form_version  text not null,
  started_at    timestamptz,
  finished_at   timestamptz,
  received_at   timestamptz not null default now(),
  answers       jsonb not null default '{}'::jsonb,
  photos        jsonb not null default '[]'::jsonb,
  device        text,
  status        text not null default 'received' check (status in ('received', 'accepted', 'flagged')),
  review_note   text,
  reviewed_by   text,
  reviewed_at   timestamptz
);
create index if not exists field_visits_received on public.field_visits (received_at desc);
create index if not exists field_visits_officer  on public.field_visits (officer_id);
create index if not exists field_visits_place    on public.field_visits (county, visit);

alter table public.field_officers enable row level security;
alter table public.field_devices  enable row level security;
alter table public.field_visits   enable row level security;

-- The photos taken during visits (speed-test screenshots, price boards). Private: only the
-- server's secret key reads or writes them. 3 MB each; the app sends JPEGs of about 300 KB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('field-photos', 'field-photos', false, 3145728, array['image/jpeg'])
on conflict (id) do nothing;

commit;

-- To undo (empty the field-photos bucket in the dashboard first):
--   drop table public.field_visits; drop table public.field_devices; drop table public.field_officers;
--   delete from storage.buckets where id = 'field-photos';
