'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, scanNumbers, skeleton, normalize, ROMAN_COUNT, DEVA_COUNT } = require('../lib/parser');

const today = new Date('2026-11-29T00:00:00Z');
const nums = s => scanNumbers(normalize(s).split(' ')).map(n => n.value);

test('number word tables are complete (1..99)', () => { assert.equal(ROMAN_COUNT, 99); assert.equal(DEVA_COUNT, 99); });

test('flagship sentence: name, amount and festival due date', () => {
  const p = parse('Sharma ji ke 340 likh, Diwali tak.', today);
  assert.deepEqual([p.intent, p.name, p.amount, p.due.iso], ['add', 'Sharma ji', 340, '2027-10-29']);
});
test('same sentence in Devanagari', () => {
  const p = parse('शर्मा जी के 340 लिख दिवाली तक', today);
  assert.deepEqual([p.intent, p.name, p.amount], ['add', 'शर्मा जी', 340]);
});
test('Punjabi (Gurmukhi) and Marathi (Roman)', () => {
  const a = parse('ਗੁਰਪ੍ਰੀਤ ਪਾਜੀ ਦਾ 500 ਲਿਖ ਦੋ', today);
  assert.deepEqual([a.intent, a.amount], ['add', 500]);
  const b = parse('Patil kaka yancha 300 liha', today);
  assert.deepEqual([b.intent, b.name, b.amount], ['add', 'Patil kaka', 300]);
});
test('"likh do" is not the number 2, and relative due dates are removed from the amount', () => {
  const p = parse('Ramesh bhai ke 1250 likh do 5 din mein', today);
  assert.equal(p.amount, 1250);
  assert.equal(p.due.iso, '2026-12-04');
});
test('spoken number words', () => {
  assert.deepEqual(nums('teen sau chalis'), [340]);
  assert.deepEqual(nums('dhai sau'), [250]);
  assert.deepEqual(nums('saade teen sau'), [350]);
  assert.deepEqual(nums('do hazaar paanch sau'), [2500]);
  assert.deepEqual(nums('सवा सौ'), [125]);
  assert.deepEqual(nums('१२५० रुपये'), [1250]);
});
test('payment, reminder, balance, summary, undo', () => {
  assert.equal(parse('Sharma ji ne 200 diye', today).intent, 'pay');
  assert.equal(parse('Sharma ji ko 200 diye', today).intent, 'add');
  assert.equal(parse('Meena didi se 100 mile', today).intent, 'pay');
  assert.equal(parse('Sharma ji ko yaad dila de', today).intent, 'remind');
  const b = parse('Sharma ji ka kitna baaki hai', today);
  assert.deepEqual([b.intent, b.name], ['balance', 'Sharma ji']);
  assert.equal(parse('aaj kitna baaki hai?', today).intent, 'summary');
  assert.equal(parse('galat ho gaya, hata de', today).intent, 'undo');
});
test('fragments used to answer a clarifying question', () => {
  assert.deepEqual([parse('340', today).intent, parse('340', today).amount], ['unknown', 340]);
  assert.equal(parse('Sharma ji', today).name, 'Sharma ji');
});
test('spelling variants collapse to one skeleton', () => {
  assert.equal(skeleton('Sharma ji'), skeleton('Sarma'));
  assert.equal(skeleton('शर्मा जी'), skeleton('Sharma'));
  assert.equal(skeleton('Rahul'), skeleton('राहुल'));
});
test('garbage stays unknown', () => assert.equal(parse('hmm the weather is nice', today).intent, 'unknown'));

// ---------------- Tamil ----------------
const ta = (s) => parse(s, today, { lang: 'ta' });

test('Tamil: dative ending is split off the name; verbs and festival give add + due date', () => {
  const p = ta('ரவிக்கு 340 எழுது, தீபாவளி வரை');
  assert.deepEqual([p.intent, p.name, p.amount, p.due.iso], ['add', 'ரவி', 340, '2027-10-29']);
  const t = ta('Ravikku 340 ezhuthu, pongal varai');             // Tanglish
  assert.deepEqual([t.intent, t.name, t.amount, t.due.iso], ['add', 'Ravi', 340, '2027-01-14']);
});
test('Tamil: verb person decides direction (I gave = udhaar, he gave = payment)', () => {
  assert.equal(ta('ரவிக்கு 200 கொடுத்தேன்').intent, 'add');
  assert.equal(ta('ரவி 200 கொடுத்தார்').intent, 'pay');
  assert.equal(ta('முருகன் 500 கட்டினார்').intent, 'pay');
  assert.equal(ta('ரவி கிட்ட 200 வந்துச்சு').intent, 'pay');
});
test('Tamil: honorific + euphonic endings, glide endings and possessive', () => {
  const a = ta('ரவி அண்ணனுக்கு 200 எழுது 5 நாளில்');
  assert.deepEqual([a.name, a.amount, a.due.iso], ['ரவி அண்ணன்', 200, '2026-12-04']);
  assert.equal(ta('சர்மாவுக்கு 100 எழுது').name, 'சர்மா');
  const b = ta('ரவியோட பாக்கி எவ்வளவு');
  assert.deepEqual([b.intent, b.name], ['balance', 'ரவி']);
});
test('Tamil: reminder, summary, undo, relative dates', () => {
  assert.equal(ta('ரவிக்கு ஞாபகப்படுத்து').intent, 'remind');
  assert.equal(ta('இன்னைக்கு எவ்வளவு பாக்கி?').intent, 'summary');
  assert.equal(ta('தப்பா போச்சு அழிச்சிடு').intent, 'undo');
  assert.equal(ta('ரவிக்கு 200 எழுது நாளைக்கு').due.iso, '2026-11-30');
  assert.equal(ta('ரவிக்கு 200 எழுது நாளை மறுநாள்').due.iso, '2026-12-01');    // day after tomorrow, not tomorrow
  assert.equal(ta('ரவிக்கு 200 எழுது 15ஆம் தேதி வரை').due.iso, '2026-12-15');
});
test('Tamil number words, Tamil digits and rupee words', () => {
  assert.deepEqual(nums('முன்னூற்று நாற்பது'), [340]);
  assert.deepEqual(nums('ஆயிரத்து இருநூறு'), [1200]);
  assert.deepEqual(nums('இரண்டு நூறு'), [200]);
  assert.deepEqual(nums('நூற்று ஐம்பது'), [150]);
  assert.deepEqual(nums('munnooru naarpadhu'), [340]);
  assert.deepEqual(nums('௩௪௦ ரூபாய்'), [340]);
});
test('Tamil names are not corrupted, and Tamil/Roman spellings match', () => {
  assert.equal(ta('கவிதை 100 கட்டினார்').name, 'கவிதை');       // ends in -ை but is a name, not an accusative ending
  assert.equal(skeleton('ரவி'), skeleton('Ravi'));
  assert.equal(skeleton('ரவி அண்ணன்'), skeleton('Ravi'));
});
test('Tanglish endings are only split when the UI language is Tamil', () => {
  assert.equal(parse('Ravikku 340 ezhuthu', today).name, 'Ravikku');
  assert.equal(ta('Ravikku 340 ezhuthu').name, 'Ravi');
});

// ---------------- regression: Hindi behaviour after the write verb/noun split ----------------
test('"udhaar" as a noun asks a question; as part of a statement it writes', () => {
  assert.equal(parse('Sharma ji ka udhaar kitna', today).intent, 'balance');
  assert.equal(parse('Sharma ji ke 340 udhaar', today).intent, 'add');
  const p = parse('Sharma ji ke baaki likh', today);
  assert.deepEqual([p.intent, p.amount], ['add', null]);   // verb present: still asks "kitne rupaye?"
});
