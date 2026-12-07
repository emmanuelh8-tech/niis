# NIIS Field Interview Form

The enumerators' tablet form. Enumerators ask plain questions and never pick an indicator; every question
is tagged with the indicators it feeds, and NIIS works the figures out. Institutions send their own figures
through their focal points' portal accounts, not through this form.

All 168 indicators are covered: 64 from this form, 93 through the portal, 11 worked out by NIIS.
Wording, routing and every rule are a draft for the statistician to confirm. Five indexes have no method yet.

## Files

| File | What it is |
|---|---|
| `data.js` | The single source: every question, its choices and the indicators it feeds, plus the indicator rules. Both the prototype and the ODK form are built from it. |
| `catalogue.json` | The 168-indicator catalogue (read from the NIIS database on 5 December 2026). |
| `xlsform/build_xlsform.py` | Builds the ODK form and the indicator map from `data.js`. |
| `xlsform/NIIS-Field-Interview-Form.xlsx` | The XLSForm to upload to ODK Central. |
| `xlsform/NIIS-Field-Interview-Form.xml` | The same form converted by pyxform (ODK's converter). |
| `xlsform/NIIS-Field-Interview-Indicator-Map.xlsx` | Which answers feed which indicator, and how NIIS gets every one of the 168. |
| `xlsform/NIIS-Field-Interview-Form-Screens.png` | Three screens of the form in ODK Web Forms. |
| `xlsform/test/` | Fills in the form in ODK's own form engine and checks the logic (64 checks). |
| `prototype/` | The clickable prototype (`node fieldform/prototype/build.js` writes `field-form.html`): sign-in, home menu (Interview, Records, Settings, Log out) and the interview. It takes the form version from `xlsform/build_xlsform.py` and the seal from `public/img/brand`. |
| `app/` | The NIIS Field app (our own tablet app, served at `/field/`): see `app/README.md`. |
| `images/` | Sources of the two infographics (server site, Master Data Mining Form). |

## Change the form

1. Edit the question in `data.js` (wording, choices, indicator tags).
2. Raise `VERSION` in `xlsform/build_xlsform.py` (ODK Central refuses an upload with the same version).
3. `python fieldform/xlsform/build_xlsform.py` (needs `openpyxl` and Node).
4. Convert and check: `xls2xform --skip_validate fieldform/xlsform/NIIS-Field-Interview-Form.xlsx fieldform/xlsform/NIIS-Field-Interview-Form.xml` (from `pip install pyxform`).
5. Test: `cd fieldform/xlsform/test && npm install && npm test`.
6. Rebuild the prototype so it matches: `node fieldform/prototype/build.js`.
7. Rebuild the field app: `node fieldform/app/build.js`.

The build stops if `data.js` and the script disagree on a show-if rule, a limit or the number of choices.

## What the tablet form adds to the prototype

- A start screen: place, county, rural or urban, enumeration area code, home number or place name,
  location, and consent (a separate consent for sellers at a shop or agent).
- The six Washington Group questions in one table instead of the prototype's single summary question.
- Typing-slip limits: at most 50 people in a home, at least 1 teacher, at least 1 worker in a business.
- Camera-only photos for signs, the ICT room and price lists; the speed test screenshot is picked from the tablet.
- Each question carries its indicator codes inside the form (`niis:feeds`), so the NIIS import can read them.
- If the number of people aged 15+ is lowered after a typing slip, the extra people are switched off. NIIS should
  count people only where `person_no` is not more than H2.

## Sign-in and log out on the tablet

ODK Collect has no sign-in page and no log out. Each enumerator gets an app user in ODK Central and scans its QR code
once; the tablet's screen lock acts as the PIN, and the supervisor locks Collect's settings with an admin password.
The prototype's sign-in, Records and Log out screens show what a NIIS Field app built around ODK's form engine would
add. Which way to go is still to decide.
