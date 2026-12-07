// Adds a test field officer to the LOCAL test store (data/field/, never committed), for trying the field app on
// a development computer before docs/sql/field-app.sql has run. It never touches Supabase.
// The PIN is random, or the one given, and is written to data/field/test-officer.txt; it is never printed.
// Run: node field/seed-test.js [OFFICER-ID] [PIN]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const weak = (p) => /^(\d)\1{3}$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);
const dir = path.join(__dirname, '..', 'data', 'field');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'officers.json');
const officers = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
const ID = (process.argv[2] || 'TEST-01').toUpperCase();
let pin = /^\d{4}$/.test(process.argv[3] || '') ? process.argv[3] : '';
while (!pin || weak(pin)) pin = String(crypto.randomInt(0, 10000)).padStart(4, '0');
const salt = crypto.randomBytes(16).toString('hex');
const now = new Date().toISOString();
const row = { id: ID, name: 'Test Officer ' + ID.replace(/^\D+-?/, ''), county: 'Montserrado', pin_hash: `${salt}:${crypto.scryptSync(pin, salt, 64).toString('hex')}`,
  status: 'active', failed_pins: 0, locked_until: null, created_by: 'seed-test', created_at: now, updated_at: now };
const at = officers.findIndex((o) => o.id === ID);
if (at >= 0) officers[at] = row; else officers.push(row);
fs.writeFileSync(file, JSON.stringify(officers, null, 1));
fs.appendFileSync(path.join(dir, 'test-officer.txt'), `Local test officer for the NIIS Field app (test store only)\nOfficer number: ${ID}\nPIN: ${pin}\n\n`);
console.log(`${ID} is in the local test store; its PIN is in data/field/test-officer.txt`);
