# Database Security: What Is Done and What Is Left

## Done (8 December 2026)

- The live server (Vercel) runs with the secret key `SUPABASE_SECRET_KEY`.
- `docs/sql/rls-lockdown.sql` is applied (migration `niis_rls_lockdown`):
  - Row Level Security is on for every table, with no public policies.
  - The database functions can be called only by the server.
  - The public key now sees nothing.
- Undo, if ever needed: run `docs/sql/rls-rollback.sql` in the Supabase SQL editor.
- This computer has its own secret key (`local_computer`) in `supabase-config.json`.
- The old publishable key is deleted, and the 19 old website sessions were cleared.

All three steps below were finished on 8 December 2026. They stay here as a record.

## Left to Do (in this order)

### Step 1. Give This Computer the Secret Key

The preview server on this computer still uses the public key, so it now gets no data.

1. Open the Supabase dashboard: **Project Settings → API Keys**
   (https://supabase.com/dashboard/project/oevhlfgitajhzgqajzua/settings/api-keys).
2. Under **Secret keys**, copy the key you made for the server. It starts with `sb_secret_`.
   You can also make a new one there.
3. Open `supabase-config.json` in the project folder. It has an empty line ready:

   ```json
   "secretKey": ""
   ```

4. Paste the key between the two quotes and save. Never paste it into chat. This file is never committed (it is in `.gitignore`).
5. Ask Claude to restart the preview. It is working when the server stops printing `[supadb] Using the publishable key`.

### Step 2. Clear the Old Website Sessions

While the tables were open, the saved sign-in sessions could be read with the public key, so treat them as exposed.

- Run this line in the Supabase **SQL Editor**, or ask Claude to run it:

  ```sql
  delete from public.sessions;
  ```

- Everyone is signed out of the website once and signs in again with the same email and password. Field app tablets are not affected.

### Step 3. Turn Off the Old Public Key

Do this only after Step 1, or the preview on this computer stops working.

- In **Project Settings → API Keys**, disable (or delete) the old publishable key, the one starting with `sb_publishable_`.
- The live site does not use it, so nothing changes there.

## For Every New Table

Each new SQL file must turn on Row Level Security for its tables (`alter table … enable row level security;`). Do not add public policies: the server's secret key gets in without them.

## Still to Do Before a Public Launch

- Delete `docs/USER-CREDENTIALS.md` once real passwords are handed out, and rotate the demo accounts.
- Add CSRF tokens, rate limiting on login, a password reset flow and an admin audit log (see `docs/ASSUMPTIONS.md`).
