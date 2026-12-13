'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store } = require('../lib/store');
const { handleCommand } = require('../lib/engine');

const today = new Date('2026-11-29T00:00:00Z');
function fresh(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bkb-'));
  const store = new Store(path.join(dir, 'ledger.json'));
  t.after(() => { store.close(); fs.rmSync(dir, { recursive:true, force:true }); });
  return store;
}
// Complete the operator's explicit selection and confirmation in the existing workflow cases.
async function reviewed(store, text, extra = {}, deps = { today, shop: 'Test Store' }) {
  const lang = extra.lang || 'hi';
  let r = await handleCommand(store, { text, lang, ...extra }, deps);
  if (r.pending?.missing === 'customer') {
    assert.equal(r.choices.length, 1);
    r = await handleCommand(store, { text:r.choices[0].id, lang, pending:r.pending }, deps);
  }
  if (r.pending?.missing === 'confirm') r = await handleCommand(store, { text:'confirm', lang, pending:r.pending }, deps);
  return r;
}
const run = reviewed;

test('add -> read back -> pay -> balance -> undo, end to end', async t => {
  const s = fresh(t);
  let r = await run(s, 'Sharma ji ke 340 likh, Diwali tak');
  assert.match(r.say, /340/);
  assert.equal(r.created, true);
  r = await run(s, 'शर्मा जी के 60 लिख');                 // Devanagari spelling matches the same customer
  assert.equal(s.db.customers.length, 1);
  assert.match(r.say, /400/);
  r = await run(s, 'Sharma ji ne 100 diye');
  assert.match(r.say, /300/);
  assert.match((await run(s, 'Sharma ji ka kitna baaki hai')).say, /300/);
  assert.match((await run(s, 'aaj kitna baaki hai')).say, /300/);
  await run(s, 'galat ho gaya');
  assert.match((await run(s, 'Sharma ji ka kitna baaki hai')).say, /400/);
});

test('asks a follow-up question and accepts the answer', async t => {
  const s = fresh(t);
  let r = await run(s, 'Gupta ji ke likh');
  assert.ok(r.pending && r.pending.missing === 'amount');
  r = await run(s, '250', { pending: r.pending });
  assert.match(r.say, /250/);
  assert.equal(s.db.entries.length, 1);
});

test('reminder is written in the customer language, and overdue is computed FIFO', async t => {
  const s = fresh(t);
  const c = s.addCustomer({ name: 'Gurpreet paaji', lang: 'pa', phone: '9876543210' });
  s.addEntry({ customerId: c.id, type: 'udhaar', amount: 500, due: '2026-11-20' });
  s.addEntry({ customerId: c.id, type: 'udhaar', amount: 300, due: '2026-12-20' });
  s.addEntry({ customerId: c.id, type: 'payment', amount: 500 });   // clears the OLD one first
  const pos = s.position(c.id, today);
  assert.deepEqual([pos.balance, pos.overdue], [300, 0]);
  const r = await run(s, 'Gurpreet ji ko yaad dila de');
  assert.equal(r.reminder.lang, 'pa');
  assert.match(r.reminder.text, /ਬਾਕੀ/);
  assert.match(r.reminder.waLink, /^https:\/\/wa\.me\/919876543210\?text=/);
});

test('unknown input never crashes and never writes', async t => {
  const s = fresh(t);
  const r = await run(s, 'blah blah');
  assert.equal(r.intent, 'unknown');
  assert.equal(s.db.entries.length, 0);
});

test('Verma and Sharma are different customers (no silent mis-posting)', async t => {
  const s = fresh(t);
  await run(s, 'Sharma ji ke 340 likh');
  const r = await run(s, 'वर्मा जी के 150 लिख');
  assert.equal(r.created, true);
  assert.equal(s.db.customers.length, 2);
});

test('reminder shop-name default follows the customer language', async t => {
  const s = fresh(t);
  const c = s.addCustomer({ name: 'Patil kaka', lang: 'mr' });
  s.addEntry({ customerId: c.id, type: 'udhaar', amount: 600 });
  const r = await handleCommand(s, { text: 'Patil kaka yanna aathvan pathav', lang: 'mr' }, { today });
  assert.match(r.reminder.text, /आमचे दुकान/);
  assert.doesNotMatch(r.reminder.text, /हमारी/);
});

// ---------------- Tamil ----------------
const runTa = (store, text) => reviewed(store, text, { lang:'ta' }, { today });

test('Tamil end to end: Tanglish add, Tamil-script payment finds the same customer, reminder in Tamil', async t => {
  const s = fresh(t);
  let r = await runTa(s, 'Ravikku 340 ezhuthu');
  assert.equal(r.created, true);
  assert.match(r.say, /340/);
  assert.match(r.say, /எழுதிவிட்டேன்/);
  r = await runTa(s, 'ரவி 100 கட்டினார்');                       // different script, same person
  assert.equal(s.db.customers.length, 1);
  assert.match(r.say, /240/);
  r = await runTa(s, 'ரவிக்கு ஞாபகப்படுத்து');
  assert.equal(r.reminder.lang, 'ta');
  assert.match(r.reminder.text, /பாக்கி/);
  assert.match(r.reminder.text, /எங்கள் கடை/);                 // Tamil shop-name default, not Hindi
  assert.match(r.reminder.waLink, /^https:\/\/wa\.me\//);
});

test('Tamil follow-up question and customer language switching', async t => {
  const s = fresh(t);
  let r = await runTa(s, 'குமாருக்கு எழுது');
  assert.equal(r.pending.missing, 'amount');
  assert.match(r.say, /எவ்வளவு/);
  r = await reviewed(s, 'நூற்று ஐம்பது', { lang: 'ta', pending: r.pending }, { today });
  assert.match(r.say, /150/);
  const c = s.db.customers[0];
  assert.equal(s.updateCustomer(c.id, { lang: 'ta' }).lang, 'ta');
  assert.throws(() => s.updateCustomer(c.id, { lang: 'xx' }), /supported language/);
  assert.equal(s.customer(c.id).lang, 'ta');
});
