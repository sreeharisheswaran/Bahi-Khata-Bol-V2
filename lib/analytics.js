'use strict';

const { iso, addDays, istToday } = require('./parser');
const { check, date } = require('./validate');
const cents = amount => Math.round(amount * 100);
const rupees = paise => {
  check(Number.isSafeInteger(paise), 'Ledger total exceeds the supported range.');
  return paise / 100;
};
const dayOf = ts => iso(istToday(ts));
const signed = e => cents(e.amount) * (e.type === 'payment' ? -1 : 1);

// Entries arrive in booking order, with insertion order breaking timestamp ties.
function position(entries, today) {
  const day = iso(today);
  let paid = 0, balance = 0, overdue = 0, dueToday = 0, overdueSince = null, nextDue = null, nextDueAmount = 0;
  for (const e of entries) {
    if (e.voided) continue;
    balance += signed(e);
    if (e.type === 'payment') paid += cents(e.amount);
  }
  const open = [];
  for (const e of entries) {
    if (e.voided || e.type !== 'udhaar') continue;
    const amount = cents(e.amount), settled = Math.min(paid, amount), left = amount - settled;
    paid -= settled;
    if (!left) continue;
    open.push({ id: e.id, due: e.due, remaining: rupees(left) });
    if (!e.due) continue;
    if (e.due < day) {
      overdue += left;
      if (!overdueSince || overdueSince > e.due) overdueSince = e.due;
    } else {
      if (!nextDue || nextDue > e.due) { nextDue = e.due; nextDueAmount = 0; }
      if (nextDue === e.due) nextDueAmount += left;
      if (e.due === day) dueToday += left;
    }
  }
  return { balance: rupees(balance), overdue: rupees(overdue), dueToday: rupees(dueToday), nextDue, nextDueAmount:rupees(nextDueAmount), overdueSince,
    overdueDays: overdueSince ? (today - new Date(overdueSince + 'T00:00Z')) / 86400000 : 0, open };
}

function summarize(customers, entries, today, activity = entries) {
  const byCustomer = new Map(customers.map(c => [c.id, []]));
  let collectedToday = 0, collectedMonth = 0, outstanding = 0;
  const day = iso(today), monthStart = day.slice(0, 8) + '01';
  const trend = Array.from({ length: 7 }, (_, i) => ({ day: iso(addDays(today, i - 6)), credit: 0, payment: 0 }));
  const buckets = new Map(trend.map(b => [b.day, b]));
  for (const e of entries) byCustomer.get(e.customerId).push(e);
  for (const e of activity) {
    if (e.voided) continue;
    const booked = dayOf(e.ts), amount = cents(e.amount);
    if (e.type === 'payment') {
      if (booked === day) collectedToday += amount;
      if (booked >= monthStart && booked <= day) collectedMonth += amount;
    }
    const b = buckets.get(booked);
    if (b) b[e.type === 'payment' ? 'payment' : 'credit'] += amount;
  }
  const rows = customers.map(c => {
    const { open, ...pos } = position(byCustomer.get(c.id), today);
    outstanding += Math.max(0, cents(pos.balance));
    return { ...c, ...pos };
  }).sort((a, b) => b.balance - a.balance || b.lastTs - a.lastTs);
  const names = new Map(customers.map(c => [c.id, c.name]));
  return { customers: rows, total: rupees(outstanding), owingCount: rows.filter(c => c.balance > 0).length,
    overdueCount: rows.filter(c => c.overdue > 0).length, customerCount: rows.length,
    today: day, todayCollections: rupees(collectedToday), monthlyCollections: rupees(collectedMonth),
    trend: trend.map(b => ({ day: b.day, credit: rupees(b.credit), payment: rupees(b.payment) })),
    recent: entries.filter(e => !e.voided).slice(-8).reverse().map(e => ({ ...e, name: names.get(e.customerId) })) };
}

function report(customers, entries, period, asOf, customerId) {
  check(['day', 'week', 'month', 'all'].includes(period), 'Choose day, week, month or all.');
  const to = date(asOf), d = new Date(to + 'T00:00Z');
  const from = { day: to, week: iso(addDays(d, -((d.getUTCDay() + 6) % 7))), month: to.slice(0, 8) + '01', all: null }[period];
  const names = new Map(customers.map(c => [c.id, c.name]));
  if (customerId) check(names.has(customerId), 'Customer not found.', 404);
  let opening = 0, credit = 0, payment = 0;
  const rows = [];
  for (const e of entries) {
    if (e.voided || (customerId && e.customerId !== customerId)) continue;
    const day = dayOf(e.ts);
    if (day > to) continue;
    if (from && day < from) { opening += signed(e); continue; }
    if (e.type === 'payment') payment += cents(e.amount);
    else credit += cents(e.amount);
    rows.push({ id: e.id, day, name: names.get(e.customerId), type: e.type, amount: e.amount, due: e.due, reversal:!!e.reversal,
      balance: rupees(opening + credit - payment) });
  }
  return { period, from, to, customer: customerId ? names.get(customerId) : null, opening: rupees(opening),
    credit: rupees(credit), payment: rupees(payment), closing: rupees(opening + credit - payment), count: rows.length, rows };
}

function csv(r) {
  const quote = value => {
    let s = String(value ?? '');
    if (typeof value === 'string' && /^[\s]*[=+@-]/u.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const lines = [
    ['Date (IST)', 'Customer', 'Description', 'Credit (INR)', 'Payment (INR)', 'Balance (INR)', 'Due date'],
    [r.from || '', r.customer, 'Opening balance', '', '', r.opening, ''],
    ...r.rows.map(e => [e.day, e.name, (e.type === 'payment' ? 'Payment' : 'Credit') + (e.reversal ? ' reversal' : ''), e.type === 'udhaar' ? e.amount : '',
      e.type === 'payment' ? e.amount : '', e.balance, e.due]),
    [r.to, r.customer, 'Closing balance', r.credit, r.payment, r.closing, ''],
  ];
  return '\uFEFF' + lines.map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
}

module.exports = { position, summarize, report, csv, dayOf };
