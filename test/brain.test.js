'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../lib/store');
const { insights } = require('../lib/insights');
const { istToday, iso, addDays } = require('../lib/parser');
const counter = require('../lib/counter');
const sync = require('../lib/sync');
const { createApp } = require('../server');
const { Conversation } = require('../public/conversation.js');
const { interpretBusinessQuestion, explainBusinessFacts } = require('../lib/integrations');

function makeLedger(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bol-brain-'));
  const s = new Store(path.join(dir, 'ledger.json'));
  t.after(() => { s.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { s, dir };
}

function seedShop(s, today) {
  const commit = data => s.commerce.commit({ ...s.commerce.preview(data), requestId: crypto.randomUUID(), confirm: true });
  const ramesh = s.addCustomer({ name: 'Ramesh', lang: 'hi', phone: '9876543210', consent: true });
  const raju = s.addCustomer({ name: 'Raju bhai', lang: 'hi', phone: '9811111111' });
  const meena = s.addCustomer({ name: 'Meena didi', lang: 'hi' });

  const tsNow = today.getTime() + 10 * 3600 * 1000;
  const tsYesterday = tsNow - 86400000;
  const tsOld = tsNow - 10 * 86400000;

  s.addEntry({ customerId: ramesh.id, type: 'udhaar', amount: 1200, due: iso(addDays(today, -10)), ts: tsOld });
  s.addEntry({ customerId: ramesh.id, type: 'payment', amount: 400, ts: tsYesterday });
  s.addEntry({ customerId: raju.id, type: 'udhaar', amount: 2500, due: iso(addDays(today, -9)), ts: tsOld });
  s.addEntry({ customerId: meena.id, type: 'udhaar', amount: 300, due: iso(today), ts: tsNow });
  s.addEntry({ customerId: meena.id, type: 'payment', amount: 100, ts: tsNow });

  commit({ kind: 'product', productId: 'rice', sku: 'RICE1', name: 'Basmati Rice', unit: 'bag', threshold: 3 });
  commit({ kind: 'product', productId: 'sugar', sku: 'SUG1', name: 'Sugar 5kg', unit: 'pack', threshold: 5 });
  commit({ kind: 'purchase', productId: 'rice', quantity: 5, unitCost: 800 });
  commit({ kind: 'purchase', productId: 'sugar', quantity: 6, unitCost: 200 });
  commit({ kind: 'sale', productId: 'rice', quantity: 3, unitPrice: 1100 }); // rev 3300, cost 2400, left 2 (<=3 low)
  commit({ kind: 'sale', productId: 'sugar', quantity: 6, unitPrice: 260 }); // rev 1560, cost 1200, left 0 (out of stock)
  commit({ kind: 'expense', note: 'Shop electricity', amount: 250 });

  return { ramesh, raju, meena };
}

test('Business Brain answers all Hinglish/Hindi shopkeeper questions accurately without modifying ledger', t => {
  const { s } = makeLedger(t);
  const today = istToday();
  seedShop(s, today);
  const revBefore = s.revision;
  const entriesBefore = s.entries().length;

  const health = insights(s, { question: 'Bahi, mera business kaisa chal raha hai?' }, today);
  assert.equal(health.intent, 'health');
  assert.equal(health.metrics[0].value, 500);
  assert.equal(health.metrics[1].value, 3500);
  assert.ok(health.answer.includes('3,500'));
  assert.ok(health.followUps.length > 0);

  const profit = insights(s, { question: 'Is mahine kitna profit hua?' }, today);
  assert.equal(profit.intent, 'profit');
  assert.equal(profit.metrics[0].value, 1010);
  assert.ok(profit.answer.includes('1,010'));

  const udhaar = insights(s, { question: 'Kitna udhaar abhi baaki hai?' }, today);
  assert.equal(udhaar.intent, 'outstanding');
  assert.equal(udhaar.metrics[0].value, 3500);

  const overdue = insights(s, { question: 'Kaunse customers overdue hain?' }, today);
  assert.equal(overdue.intent, 'overdue');
  assert.equal(overdue.metrics[0].value, 3300);
  assert.equal(overdue.evidence[0].name, 'Raju bhai');

  const topProd = insights(s, { question: 'Sabse zyada bikne wala product kaunsa hai?' }, today);
  assert.equal(topProd.intent, 'top_products');
  assert.equal(topProd.metrics[0].value, 3300);
  assert.equal(topProd.evidence[0].name, 'Basmati Rice');

  const lowStock = insights(s, { question: 'Kaunsa stock jaldi khatam hone wala hai?' }, today);
  assert.equal(lowStock.intent, 'low_stock');
  assert.equal(lowStock.metrics[0].value, 2);
  assert.equal(lowStock.metrics[1].value, 1);
  assert.equal(lowStock.evidence[0].name, 'Sugar 5kg');

  const expenses = insights(s, { question: 'Is mahine kitna kharcha hua?' }, today);
  assert.equal(expenses.intent, 'expenses');
  assert.equal(expenses.metrics[0].value, 250);

  const morning = insights(s, { question: 'Bahi, aaj ka complete business update do.' }, today);
  assert.equal(morning.intent, 'morning_brief');
  assert.ok(morning.morning);
  assert.equal(morning.morning.sections.overdueCustomers.overdueCount, 2);
  assert.equal(morning.morning.sections.stockWarnings.lowStockCount, 2);

  const follow = insights(s, { question: 'Aur pichhle mahine?', context: profit.context }, today);
  assert.equal(follow.intent, 'profit');
  assert.equal(follow.period, 'previousMonth');
  assert.equal(follow.metrics[0].value, 0);

  const followOverdue = insights(s, { question: 'Unme se kaun overdue hai?', context: udhaar.context }, today);
  assert.equal(followOverdue.intent, 'overdue');
  assert.equal(followOverdue.metrics[0].value, 3300);

  const hisaab = insights(s, { question: 'Ramesh ka hisaab bata' }, today);
  assert.equal(hisaab.intent, 'outstanding');
  assert.equal(hisaab.customer, 'Ramesh');
  assert.equal(hisaab.metrics[0].value, 800);

  assert.equal(s.revision, revBefore);
  assert.equal(s.entries().length, entriesBefore);
});

test('Business Brain honestly distinguishes missing data and uncosted stock from zero', t => {
  const { s } = makeLedger(t);
  const today = istToday();
  const c = s.addCustomer({ name: 'Asha' });
  s.addEntry({ customerId: c.id, type: 'udhaar', amount: 500, ts: today.getTime() });

  const noProdProfit = insights(s, { question: 'Is mahine kitna profit hua?' }, today);
  assert.equal(noProdProfit.intent, 'profit');
  assert.match(noProdProfit.answer, /koi cash product sale|no merchandise|available nahi/i);

  const noProdStock = insights(s, { question: 'Kaunsa stock jaldi khatam hone wala hai?' }, today);
  assert.equal(noProdStock.intent, 'low_stock');
  assert.equal(noProdStock.dataAvailability.hasProducts, false);
  assert.match(noProdStock.answer, /missing|koi product/i);

  const brief = counter.briefing(s, today, 'en');
  assert.equal(brief.morning.dataSufficiency.sufficientHistory, false);
  assert.ok(brief.morning.dataSufficiency.notices.some(n => /No products/i.test(n)));
  assert.ok(brief.morning.dataSufficiency.notices.some(n => /1 active day/i.test(n)));

  const commit = data => s.commerce.commit({ ...s.commerce.preview(data), requestId: crypto.randomUUID(), confirm: true });
  commit({ kind: 'product', productId: 'dal', sku: 'DAL1', name: 'Dal', unit: 'kg', threshold: 2 });
  commit({ kind: 'in', productId: 'dal', quantity: 5, unitCost: null });
  commit({ kind: 'sale', productId: 'dal', quantity: 2, unitPrice: 120 });

  const uncosted = insights(s, { question: 'How much profit this month?' }, today);
  assert.equal(uncosted.metrics[0].value, null);
  assert.equal(uncosted.metrics[0].unit, 'unavailable');
  assert.match(uncosted.answer, /unavailable|lack a recorded unit cost/i);
});

test('Conversation router routes Business Brain questions and follow-ups safely', t => {
  const { s } = makeLedger(t);
  const today = istToday();
  seedShop(s, today);
  const book = { config: sync.identity(s), state: s.snapshot(today) };
  const chat = new Conversation();

  for (const q of [
    'Bahi, mera business kaisa chal raha hai?',
    'Is mahine kitna profit hua?',
    'Kaunse customers overdue hain?',
    'Sabse zyada bikne wala product kaunsa hai?',
    'Kaunsa stock jaldi khatam hone wala hai?',
    'Bahi, aaj ka complete business update do.',
  ]) {
    const r = chat.turn(q, { source: 'text', lang: 'hinglish', name: 'Bahi' }, book);
    assert.equal(r.kind, 'business', q);
  }

  chat.rememberBrain({ lastIntent: 'profit', period: 'month' });
  const follow = chat.turn('Aur pichhle mahine?', { source: 'text', lang: 'hinglish', name: 'Bahi' }, book);
  assert.equal(follow.kind, 'business');
  assert.equal(follow.context.lastIntent, 'profit');

  const pay = chat.turn('Ramesh ne 200 diye', { source: 'text', lang: 'hinglish', name: 'Bahi' }, book);
  assert.notEqual(pay.kind, 'business');
  assert.equal(pay.plan.type, 'payment');
});

test('Optional AI Business Brain helpers validate intents, preserve numbers, and degrade silently', async t => {
  const old = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'test-brain-key';
  t.after(() => { if (old == null) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = old; });

  const mock = t.mock.method(global, 'fetch', async () => Response.json({
    content: [{ text: JSON.stringify({ intent: 'profit', period: 'month' }) }],
  }));
  const mapped = await interpretBusinessQuestion('Kya kamai rahi is mahine?');
  assert.deepEqual(mapped, { intent: 'profit', period: 'month' });

  mock.mock.mockImplementation(async () => new Response('error', { status: 503 }));
  assert.equal(await interpretBusinessQuestion('anything'), null);
  assert.equal(await explainBusinessFacts('profit?', { profit: 100 }, 'hinglish'), null);
});

test('Morning Intelligence and Business Brain HTTP endpoints return consistent deterministic data', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bol-brain-http-'));
  const { server, store } = createApp({ env: { DATA_DIR: dir }, llm: async () => null });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => { await new Promise(r => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = 'http://127.0.0.1:' + server.address().port;
  seedShop(store, istToday());

  const morning = await (await fetch(base + '/api/morning?lang=hi')).json();
  assert.equal(morning.ok, true);
  assert.equal(morning.morning.sections.overdueCustomers.overdueCount, 2);
  assert.equal(morning.morning.sections.stockWarnings.lowStockCount, 2);
  assert.ok(morning.morning.narrative.includes('बॉस'));
  assert.ok(morning.morning.recommendedActions.length > 0);

  const brief = await (await fetch(base + '/api/counter/brief?lang=hinglish')).json();
  assert.equal(brief.ok, true);
  assert.equal(brief.morning.sections.expenses.monthProfit, 1010);

  const brainRes = await (await fetch(base + '/api/insights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'Is mahine kitna profit hua?' }),
  })).json();
  assert.equal(brainRes.ok, true);
  assert.equal(brainRes.intent, 'profit');
  assert.equal(brainRes.metrics[0].value, 1010);

  const followRes = await (await fetch(base + '/api/insights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'Aur pichhle mahine?', context: brainRes.context }),
  })).json();
  assert.equal(followRes.ok, true);
  assert.equal(followRes.period, 'previousMonth');
});

test('Demo shop seed powers all Business Brain and Morning Intelligence sections immediately', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bol-demo-brain-'));
  const { server } = createApp({ env: { DATA_DIR: dir, DEMO_MODE: '1' }, llm: async () => null });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => { await new Promise(r => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = 'http://127.0.0.1:' + server.address().port;

  await fetch(base + '/api/demo/seed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const morning = await (await fetch(base + '/api/morning?lang=hinglish')).json();
  assert.equal(morning.ok, true);
  assert.equal(morning.morning.sections.outstandingUdhaar.customerCount, 6);
  assert.ok(morning.morning.sections.overdueCustomers.overdueCount >= 3);
  assert.ok(morning.morning.sections.salesAndCollections.monthSales > 0);
  assert.ok(morning.morning.sections.expenses.monthExpenses > 0);
  assert.ok(morning.morning.sections.expenses.monthProfit > 0);
  assert.ok(morning.morning.sections.stockWarnings.lowStockCount >= 2);
  assert.ok(morning.morning.sections.trends.topProductsMonth.length >= 3);
});

test('Business Brain recognizes mobile Hindi speech transcripts without Devanagari nuqta', t => {
  const { s } = makeLedger(t);
  const today = istToday();
  seedShop(s, today);
  for (const [q, expected] of [
    ['मेरा बिजनेस कैसा चल रहा है?', 'health'],
    ['सबसे ज्यादा बिकने वाला प्रोडक्ट कौन सा है?', 'top_products'],
    ['कौन से कस्टमर ओवरड्यू हैं?', 'overdue'],
  ]) {
    const res = insights(s, { question: q }, today);
    assert.equal(res.intent, expected, q);
  }
});
