-- NIIS Staff accounts and the Staff Room (the owner asked for them, 9 December 2026).
--
-- Run once in the Supabase SQL editor. Until it has run the site behaves exactly as before: the NIIS Staff
-- account type, the Staff Room and the staff's console access appear only once the 'staff' role has
-- permissions in role_permissions.
--
-- What it adds
--   * the account type 'staff' (NIIS Staff). Staff accounts are made by an administrator in Users; nobody can
--     request one from the website, so access_requests is unchanged.
--   * two permissions:
--       staff_room    the Staff Room: the shared timeline, staff messages, shared files and the staff list
--       console_work  the console's working tabs: Data Intake, Field Teams (visits), ETL (check and approve,
--                     never release), Data Analytics and ICT Reports (drafts, never publish). Users,
--                     Settings & Audit, Content Studio and the release stay with administrators.
--     Administrators get both. Both stay editable in Settings & Audit > Role permissions.
--   * four tables, row level security on and no policies (the server reads and writes them with the secret
--     key, like every other table since the December lockdown):
--       staff_files     files shared in the Staff Room (kept in the private bucket staff-files)
--       staff_posts     posts on the shared timeline, optionally with a shared file
--       staff_messages  the Team channel (recipient_id null) and direct messages between colleagues
--       staff_reads     when each person last opened the timeline and the Team channel (for the counts)
--   * the private storage bucket staff-files, 4 MB a file (a hosted function refuses bodies over 4.5 MB).

begin;

alter table users drop constraint users_role_check;
alter table users add constraint users_role_check
  check (role = any (array['public', 'researcher', 'stakeholder', 'staff', 'admin']));

insert into role_permissions (role, permission) values
  ('staff', 'view_public'),
  ('staff', 'view_registered_data'),
  ('staff', 'view_stakeholder_data'),
  ('staff', 'download_open_data'),
  ('staff', 'analytics'),
  ('staff', 'messaging'),
  ('staff', 'staff_room'),
  ('staff', 'console_work'),
  ('admin', 'staff_room'),
  ('admin', 'console_work')
on conflict (role, permission) do nothing;

create table if not exists staff_files (
  id          bigserial primary key,
  user_id     integer references users(id) on delete set null,
  folder      text not null default 'General'
              check (folder in ('General', 'Field', 'Data', 'Reports', 'Meetings', 'Administration')),
  name        text not null check (char_length(name) between 1 and 160),
  path        text not null unique,
  mime        text not null,
  size        integer not null check (size > 0 and size <= 4194304),
  note        text check (char_length(note) <= 300),
  deleted     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists staff_files_folder_idx on staff_files (folder, created_at desc) where not deleted;

create table if not exists staff_posts (
  id          bigserial primary key,
  user_id     integer references users(id) on delete set null,
  body        text not null check (char_length(body) between 1 and 2000),
  file_id     bigint references staff_files(id) on delete set null,
  deleted     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists staff_posts_created_idx on staff_posts (created_at desc) where not deleted;

create table if not exists staff_messages (
  id            bigserial primary key,
  sender_id     integer references users(id) on delete set null,
  recipient_id  integer references users(id) on delete cascade,   -- null: the Team channel
  body          text not null check (char_length(body) between 1 and 2000),
  file_id       bigint references staff_files(id) on delete set null,
  read_at       timestamptz,                                       -- direct messages only
  created_at    timestamptz not null default now()
);
create index if not exists staff_messages_team_idx on staff_messages (created_at desc) where recipient_id is null;
create index if not exists staff_messages_direct_idx on staff_messages (recipient_id, sender_id, created_at desc) where recipient_id is not null;

create table if not exists staff_reads (
  user_id      integer primary key references users(id) on delete cascade,
  timeline_at  timestamptz,
  team_at      timestamptz
);

alter table staff_files    enable row level security;
alter table staff_posts    enable row level security;
alter table staff_messages enable row level security;
alter table staff_reads    enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('staff-files', 'staff-files', false, 4194304, array[
    'application/pdf',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg', 'image/png', 'image/webp', 'text/plain'])
on conflict (id) do nothing;

commit;

-- To undo: move every staff account to another role first, empty the staff-files bucket in the dashboard, then
--   drop table staff_messages, staff_posts, staff_reads, staff_files;
--   delete from storage.buckets where id = 'staff-files';
--   delete from role_permissions where role = 'staff' or permission in ('staff_room', 'console_work');
--   and restore users_role_check without 'staff'.
