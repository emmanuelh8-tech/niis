-- NIIS Field app, stage 3: a recovery key for each officer on each tablet (run after docs/sql/field-review.sql).
--
-- The tablet encrypts everything it keeps (answers, photos, the sending token) with a random key of the
-- officer's own. That key is locked twice on the tablet:
--   with the officer's PIN       so the officer can open their visits with no signal
--   with a recovery key          kept here, never on the tablet
-- The server gives the recovery key to the tablet only after a right PIN at an online sign-in. So when the
-- administrator sets a new PIN, or after five wrong PINs on the tablet, the officer signs in once with signal and
-- their unsent visits open again; they are never lost.
--
-- tablet_id is a random name the tablet gives itself; it says nothing about the officer or the device.
-- The browser never reaches this table: Row Level Security is on with no policies, and the server uses the
-- secret key, as for the other field tables. The console never shows the recovery key.

begin;

alter table public.field_devices add column if not exists tablet_id text;
alter table public.field_devices add column if not exists recovery  text;
create index if not exists field_devices_tablet on public.field_devices (officer_id, tablet_id);

commit;

-- To undo: alter table public.field_devices drop column recovery; alter table public.field_devices drop column tablet_id;
