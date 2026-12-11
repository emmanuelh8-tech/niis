# NIIS Field app

The field officers' own app for the NIIS Field Interview Form. It runs in the tablet's browser at
`/field/` (for example `https://www.niiplr.org/field/`), installs to the home screen and works with no
signal. ODK Collect stays as the backup: both are built from the same `fieldform/data.js`.

Stage 1: sign-in, the full form, saving on the tablet, sending with receipts, and the console page where
the administrator manages officers and reads the visits. Stage 2: county supervisors accept or flag visits,
the administrator sends flagged visits back to the officer, and the tablet checks the answers and the
location (see Checks below). Stage 3 encrypts everything the tablet keeps, locks the app when it is left
alone, adds a privacy policy, and packages the app for Google Play (`android/`, see its README).

## Files

| File | What it is |
|---|---|
| `fieldform/app/build.js` | Builds the app into `public/field/`: `form.js` (the questions, county list and icons), `geo.js` (the location check), the fonts, the seal icons and `sw.js`. |
| `fieldform/geo.js` | The location check, one copy for the tablet and the server: is the GPS point in the county chosen, and in Liberia? Uses the county outlines in `public/liberia-counties.js`. |
| `field/geo.js` | Loads that check on the server, for the console's Checks panel. |
| `fieldform/app/sw.src.js` | The service worker source (keeps the app on the tablet). Edit this, never `public/field/sw.js`. |
| `public/field/index.html`, `app.css`, `app.js` | The app itself. `app.js` is hand-written; `form.js` and `sw.js` are built. |
| `public/field/console.css` | The Console look (the default since 9 Dec 2026; Settings › Look is a wall light switch: up is NIIS, the dark glass; down is Console). The NIIS Console's Classic look: sidebar keys with Fluent 3D pictures and the cyan glow (tablets), white board pages, bank cards, the red push button, the ID badge, the receipt roll, pinned memos, board tables. Every officer can change it; it is not locked. Home, New Visit, the saved visit, Records and Notifications have their own markup in this look (`conScreen` in `app.js`). |
| `public/field/pics/`, `fonts/` | Built from `public/img/icons/glass/` (Fluent UI Emoji 3D, MIT, licence copied beside them) and `fieldform/app/fonts/` (Poppins, Share Tech Mono, Mozilla Text, Geist: SIL Open Font License). Kept on the tablet by `sw.js`, so both looks work with no signal. |
| `public/field/privacy.html` | The app's privacy policy, linked from sign-in, Settings and the Google Play listing. |
| `public/field/install.html` | The install page (short address www.niiplr.org/app): downloads `public/download/NIIS-Field.apk`, which `android/release.ps1` puts there. Linked from sign-in (not inside the installed app) and from the console's Field officers page. |
| `field/api.js` | The app's server side: `/field/api/signin`, `me`, `photo`, `visits`, `signout`. |
| `field/admin.js` | The console pages: `/admin/field` (visits received) and `/admin/field/officers`. |
| `field/store.js` | Where officers, tablets, visits and photos are kept (Supabase, or a test store on this computer). |
| `field/seed-test.js` | Adds a test officer to the test store on this computer. |
| `docs/sql/field-app.sql` | The tables and the private photo bucket. The owner runs it in Supabase. |
| `docs/sql/field-review.sql` | Stage 2: county supervisors and the review columns (status, notes, version, history). |
| `docs/sql/field-encryption.sql` | Stage 3: the tablet name and the recovery key on `field_devices`. Until it has run, tablets get no recovery key and the rest works as before. |
| `docs/sql/field-settings.sql` | The `can_settings` switch on `field_officers`. Until it has run, every officer's settings stay locked to the NIIS defaults; the colour theme works either way. |
| `android/` | The Android app for Google Play: a Trusted Web Activity that opens `/field/`. `android/release.ps1` signs it. |

## Build

After any change to `data.js`, the version in `xlsform/build_xlsform.py`, `sw.src.js` or the files in
`public/field/`:

```
node fieldform/app/build.js
```

Each build that changes the app gets a new stamp, so tablets pick up the new app the next time it opens with signal. A visit
started on the old version keeps its form version, and the console shows answers in that version's words.

## Before the hosted app can be used

1. Run `docs/sql/field-app.sql` in the Supabase SQL editor (the owner does this, not the assistant).
2. Redeploy, or restart the local server. The server finds the tables by itself.
3. In the console, open Field Teams, then Field officers, and add each officer with a number, name, county
   and a four-digit PIN. Give the PIN to the officer in person.

Until the SQL has run, the hosted site answers the app with "not set up yet", and a local server uses the
test store in `data/field/` (never committed). `NIIS_FIELD_STORE=local` or `NIIS_FIELD_STORE=supabase`
forces one or the other.

## Try it on this computer

```
node field/seed-test.js TEST-03
```

The PIN goes into `data/field/test-officer.txt`; it is never printed. Start the server, open
`http://localhost:4310/field/`, and sign in. Chrome's device toolbar (375 x 812) shows it at phone size.

## How it works

- Sign-in: officer number and PIN, checked by the server the first time on a tablet. The tablet gets a
  token for 60 days (only its hash is stored). After that the PIN opens the officer's data on the tablet
  (see Encryption below), so the officer can sign in again with no signal. Five wrong PINs in a row on the
  server lock the officer for 15 minutes, then longer each time, up to a day.
- Saving: every answer is saved on the tablet as it is given (IndexedDB, encrypted), photos included,
  shrunk to 1600 px. Drafts can be carried on or deleted from Records.
- Sending: finished visits go when there is signal, while the app is open: photos first (checked by
  SHA-256), then the answers. Each visit has its own ID, so a visit sent twice is kept once and gets the
  same receipt (`F-yymmdd-XXXXXX`). After the server confirms, the tablet deletes the answers and photos
  and keeps only the receipt. Only the signed-in officer's visits are sent; another officer's wait for
  that officer's next sign-in.
- Refusals: if the person does not agree, the visit ends and is still sent, so response rates can be
  counted.
- The console: every visit is in the Field Vault (`field_visits`), with its photos in the private
  `field-photos` bucket. Nothing there is published; only accepted visits will feed NIIS (stage 2).

## Look and settings

The app is called NIIS on screen. It comes in three colour themes, Navy (the default), Royal Blue and Red.
Each officer picks one in Settings; the choice is kept on that tablet and stays after Log out.

Every other setting is locked to the NIIS defaults: normal text size, the light screen, and sending
finished visits by themselves. An administrator can open them for one officer in the console (Field
Teams, Field officers, the App settings column, Open or Lock). The tablet learns of the change at the
officer's next sign-in with signal, or within about a minute when the app next sends or checks for
sent-back visits. When an officer is locked again, their tablet goes back to the defaults; their chosen
theme stays. This needs `docs/sql/field-settings.sql`; before it has run, the column shows Locked and the
button is not offered.

## Encryption

Each officer on a tablet has a random 256-bit data key. Their visits, photos, name, county and sending
token are kept only as AES-GCM ciphertext under that key; IndexedDB holds no answer, place name or picture
in the clear. The data key itself is stored twice, each time locked:

- with the PIN (PBKDF2-SHA256, 310,000 rounds, a random salt per officer and tablet), so the PIN opens it
  with no signal;
- with a recovery key the server keeps for that officer and tablet (`field_devices.recovery`, 32 random
  bytes). The server gives it to the tablet only after a correct PIN at an online sign-in.

The key lives only in memory while the officer is signed in. The app locks itself after ten minutes
without use, and after a reload or an update; the PIN brings the officer back to the same question.

- Five wrong PINs on the tablet throw away the PIN lock. The next sign-in needs signal, and the recovery
  key opens the data again.
- When the administrator gives an officer a new PIN, the first sign-in with the new PIN on each tablet
  needs signal: the server checks it, the recovery key opens the data, and the data is locked again with
  the new PIN. Drafts are kept. Until then, the old PIN still opens what is on that tablet, because the
  tablet cannot know about the change without signal.
- Data saved by a stage 1 or 2 version of the app is encrypted at the officer's first sign-in with this one.
- Log out keeps the officer's locked data on the tablet; only their PIN, or the recovery key, opens it.

## Checks

All of them come from `fieldform/data.js`, next to the question they belong to.

- Hard limits (`min`, `hi`, `max` and the `limit` message): the answer cannot be used, so Next stays off
  until it is fixed. For example: a home has at least 1 person; female teachers cannot be more than
  teachers. The ODK form gets the same limits, with the same message, from `xlsform/build_xlsform.py`.
- Warnings (`warn`): the answer is possible but odd, such as more devices than pupils, a price that looks
  like the wrong currency, or 0 pupils. The officer sees the warning and Next reads "Checked, next"; they
  can keep the answer after checking it with the person. These are in the app only (ODK has no
  "warn but allow").
- Location: if the GPS point is more than 5 km outside the county chosen at the start, or more than 10 km
  outside Liberia, the location question warns, and the GPS box no longer says Good.
- Duplicates: at the end, if this tablet already has a visit of the same kind for the same place in the
  same EA, the officer is asked to make sure it is a different one.
- The console: each visit page has a Checks panel with the same location and answer warnings, so the
  supervisor and administrator see what the officer saw. Warnings never stop a visit from being sent.

## Limits

- A four-digit PIN is short. Offline, only five tries are allowed before the tablet needs the server, and
  PBKDF2 makes each guess slow, but someone who copies the tablet's storage could still try all 10,000
  PINs on another computer. A lost tablet should be signed out from the console straight away (Field
  officers, then Sign out of tablets); that stops its token, and its recovery key is never given out
  again without the PIN.
- Sending happens only while the app is open. Officers should open it once they have signal at the end
  of the day.
- Android tablets with Chrome are the target. On iPhone and iPad, add it to the home screen first: Safari
  clears a website's saved data after seven days without a visit.
