-- NIIS Field app: which officers may change the app's settings (run after docs/sql/field-app.sql).
--
-- Every officer can pick the app's colour theme (Navy, Royal Blue or Red). The other settings on the tablet
-- (text size, light or dark screen, sending finished visits by themselves) stay at the NIIS defaults unless
-- an administrator opens them for that officer in the console: Field Teams, Field officers, App settings.
-- The tablet learns the change at its next sign-in with signal, or the next time it checks for visits sent back.
--
-- Until this has run, every officer's settings stay locked and the console says so. Nothing else changes.

begin;

alter table public.field_officers add column if not exists can_settings boolean not null default false;

commit;
