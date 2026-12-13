'use strict';

const { randomUUID } = require('node:crypto');
const { parse, istToday, iso } = require('./parser');
const { LANGS, say, fmtDate, SHOP } = require('./phrases');
const { waLink } = require('./integrations');
const v = require('./validate');

const prompts = {
  hi: ['उधार या जमा?', 'सही ग्राहक चुनें।', 'तारीख लिखें (YYYY-MM-DD), या बिना तारीख चुनें।', 'सही हो तो पुष्टि करें।', 'एंट्री रद्द कर दी।', 'ऐसी ही एंट्री अभी दर्ज हुई है।'],
  pa: ['ਉਧਾਰ ਜਾਂ ਜਮ੍ਹਾ?', 'ਸਹੀ ਗਾਹਕ ਚੁਣੋ।', 'ਤਾਰੀਖ ਲਿਖੋ (YYYY-MM-DD) ਜਾਂ ਬਿਨਾਂ ਤਾਰੀਖ ਚੁਣੋ।', 'ਸਹੀ ਹੈ ਤਾਂ ਪੁਸ਼ਟੀ ਕਰੋ।', 'ਐਂਟਰੀ ਰੱਦ ਹੋ ਗਈ।', 'ਅਜਿਹੀ ਐਂਟਰੀ ਹੁਣੇ ਦਰਜ ਹੋਈ ਹੈ।'],
  mr: ['उधार की जमा?', 'योग्य ग्राहक निवडा.', 'तारीख लिहा (YYYY-MM-DD) किंवा तारीख नको निवडा.', 'बरोबर असल्यास पुष्टी करा.', 'नोंद रद्द केली.', 'अशीच नोंद नुकतीच झाली आहे.'],
  ta: ['கடனா அல்லது வரவா?', 'சரியான வாடிக்கையாளரைத் தேர்ந்தெடுங்கள்.', 'தேதியை எழுதுங்கள் (YYYY-MM-DD) அல்லது தேதி வேண்டாம் என்பதைத் தேர்ந்தெடுங்கள்.', 'சரியானால் உறுதிப்படுத்துங்கள்.', 'பதிவு ரத்து செய்யப்பட்டது.', 'இதே போன்ற பதிவு சமீபத்தில் சேர்க்கப்பட்டது.'],
};
const labels = { hi: ['उधार','जमा','आख़िरी एंट्री हटाएँ'], pa: ['ਉਧਾਰ','ਜਮ੍ਹਾ','ਆਖ਼ਰੀ ਐਂਟਰੀ ਹਟਾਓ'],
  mr: ['उधार','जमा','शेवटची नोंद काढा'], ta: ['கடன்','வரவு','கடைசிப் பதிவை நீக்கு'] };
const yes = /^(?:confirm|yes|haan|han|हाँ|हां|हो|ਹਾਂ|ஆம்|ஆமாம்|aam)$/iu;
const no = /^(?:cancel|no|nahi|नहीं|नको|ਰੱਦ|ਨਹੀਂ|வேண்டாம்|ரத்து)$/iu;
const sessions = new WeakMap();
function drafts(store) {
  if (!sessions.has(store)) sessions.set(store, new Map());
  const map = sessions.get(store);
  for (const [key, value] of map) if (value.expires <= Date.now()) map.delete(key);
  return map;
}

function buildReminder(store, c, today, shop) {
  const pos = store.position(c.id, today);
  const day=iso(today), payable=pos.open.filter(item=>item.due && item.due<=day);
  const items=payable.length ? payable : pos.nextDue ? pos.open.filter(item=>item.due===pos.nextDue) : pos.open;
  const amount=items.reduce((sum,item)=>sum+Math.round(item.remaining*100),0)/100;
  const dates=new Set(items.map(item=>item.due)), due=dates.size===1 ? items[0].due : null;
  const text = say(c.lang, 'reminder', { name: c.name, shop: shop || SHOP[c.lang], amount, due: due ? fmtDate(due, c.lang) : null });
  return { customerId: c.id, name: c.name, lang: c.lang, phone: c.phone, amount, balance:pos.balance, due, text, waLink: waLink(c.phone, text) };
}

async function handleCommand(store, body, deps = {}) {
  v.object(body);
  const text = v.string(body.text, 'command', 500);
  const lang = v.lang(body.lang ?? 'hi'), today = deps.today || istToday(), ui = prompts[lang];
  const tokens = drafts(store), pendingId = body.pending && v.id(body.pending.token);
  let draft, p;
  const result = (message, extra = {}) => ({ ok: true, intent: p?.intent || 'unknown', heard: text, say: message, ...extra });
  const done = (key, vars, extra) => result(say(lang,key,vars), extra);
  function ask(missing, message, extra = {}) {
    if (pendingId) tokens.delete(pendingId);
    while (tokens.size >= 1000) tokens.delete(tokens.keys().next().value);
    const token = randomUUID();
    tokens.set(token, { ...draft, p, missing, lang, expires: Date.now()+300000, revision: store.revision });
    return result(message, { pending: { missing, token }, ...extra });
  }
  if (pendingId) {
    const saved = store.receipt(pendingId);
    if (saved && yes.test(text)) return store.once(pendingId, ['voice',pendingId], () => {});
    draft = tokens.get(pendingId);
    v.check(draft && draft.lang === lang, 'The review expired. Enter the command again.', 409);
    p = { ...draft.p }; draft = { ...draft, p };
    if (no.test(text)) { tokens.delete(pendingId); return result(ui[4]); }
    if (draft.missing === 'confirm') {
      if (text === 'change-date' && p.intent === 'add') return ask('due',ui[2]);
      v.check(yes.test(text), 'Confirm or cancel the reviewed entry.');
      const response = store.once(pendingId, ['voice',pendingId], () => {
        v.check(store.revision === draft.revision, 'The ledger changed after this review. Enter the command again.', 409);
        if (p.intent === 'undo') {
          const e = store.undoLast();
          return done('undone', { name:e.name, amount:e.amount }, { entry:e });
        }
        const created = !draft.customerId;
        const c = created ? store.addCustomer({ name:p.name,lang }) : store.requiredCustomer(draft.customerId);
        const entry = store.addEntry({ customerId:c.id, type:p.intent === 'add' ? 'udhaar' : 'payment', amount:p.amount,
          due:p.intent === 'add' ? p.due?.iso : null, transcript:draft.original });
        return done(p.intent === 'add' ? 'added' : 'paid', { name:c.name, amount:p.amount, total:store.balancePaise(c.id)/100,
          due:entry.due && fmtDate(entry.due,lang) }, { entry, created });
      });
      tokens.delete(pendingId); return response;
    }
    if (draft.missing === 'customer') {
      const chosen = draft.choices.find(c => c.id === text) ||
        (draft.choices.filter(c => c.name.toLowerCase() === text.toLowerCase()).length === 1 && draft.choices.find(c => c.name.toLowerCase() === text.toLowerCase()));
      if (!chosen && !(text === 'new' && p.intent === 'add')) return ask('customer', ui[1], { choices:draft.choices });
      draft.customerId = chosen?.id; draft.selected = true; draft.forceNew = !chosen;
    } else if (draft.missing === 'amount') {
      const a = parse(text,today,{lang});
      p.amount = a.intent === 'unknown' && !a.name && !a.unclearAmount ? a.amount : null;
      p.unclearAmount = false;
    } else if (draft.missing === 'name') {
      const a = parse(text,today,{lang});
      p.name = a.intent === 'unknown' && a.amount == null ? a.name : null;
    } else if (draft.missing === 'due') {
      if (text === 'none') p.due = null;
      else { try { p.due = { iso:v.date(text) }; } catch { return ask('due',ui[2]); } }
      p.unclearDue = false;
    } else if (draft.missing === 'type') {
      if (['credit','udhaar',labels[lang][0]].includes(text.toLowerCase())) p.intent = 'add';
      else if (['payment','jama',labels[lang][1]].includes(text.toLowerCase())) p.intent = 'pay';
      else return ask('type',ui[0]);
      p.unclearType = false;
    }
  } else {
    p = parse(text,today,{lang});
    if (p.intent === 'unknown' && !p.negated && deps.llm) {
      const answer = await deps.llm(text,lang);
      if (answer) p = { ...p, ...answer };
    }
    draft = { original:text };
  }

  if (p.intent === 'summary') {
    const s = store.snapshot(today);
    return s.owingCount ? done('summary', { count:s.owingCount,total:s.total,topName:s.customers[0].name,topAmt:s.customers[0].balance }) : done('summaryZero');
  }
  if (p.intent === 'undo') {
    const e = store.lastEntry();
    if (!e) return done('nothingToUndo');
    const name = store.requiredCustomer(e.customerId).name;
    return ask('confirm', `${labels[lang][2]} · ${name} · ₹${e.amount}. ${ui[3]}`, { review:{ name, amount:e.amount, type:'undo', entryId:e.id } });
  }
  if (!['add','pay','balance','remind'].includes(p.intent)) return done('unknown');
  if (p.unclearType) return ask('type',ui[0]);
  if (!p.name) return ask('name',say(lang,'needName'));
  if (!draft.selected || (!draft.customerId && !draft.forceNew)) {
    const { exact, rows } = store.matches(p.name);
    if (rows.length > 1 || (rows.length && !exact)) {
      draft.choices = rows.map(c => ({ id:c.id, name:c.name, suffix:c.phone.slice(-4), balance:store.balancePaise(c.id)/100 }));
      return ask('customer',ui[1],{ choices:draft.choices });
    }
    draft.customerId = rows[0]?.id;
    draft.selected = true;
  }
  const c = draft.customerId ? store.requiredCustomer(draft.customerId) : null;
  if (!c && p.intent !== 'add') return done('notFound',{ name:p.name });
  const balance = c ? store.balancePaise(c.id)/100 : 0;
  if (p.intent === 'balance') return done(balance > 0 ? 'balance' : 'balanceZero',{name:c.name,total:balance});
  if (p.intent === 'remind') {
    if (balance <= 0) return done('balanceZero',{name:c.name});
    return done('remindReady',{name:c.name},{reminder:buildReminder(store,c,today,deps.shop),delivery:{mode:'link',sent:false}});
  }
  if (p.intent === 'pay' && p.settle && p.amount == null && !p.unclearAmount) p.amount = balance;
  if (p.amount == null || p.amount <= 0 || p.unclearAmount) return ask('amount',say(lang,'needAmount'));
  v.money(p.amount);
  if (p.intent === 'pay') v.check(p.amount <= balance, 'Payment exceeds this customer’s outstanding balance.', 409);
  if (p.intent === 'add' && p.unclearDue) return ask('due',ui[2]);
  const name = c?.name || p.name, type = p.intent === 'add' ? 'udhaar' : 'payment';
  const due = type === 'udhaar' ? p.due?.iso || null : null;
  const duplicate = !!c && store.entries(c.id).some(e => !e.voided && e.ts >= Date.now()-120000 && e.type === type && e.amount === p.amount);
  const festival=['diwali','holi','rakhi','pongal','puthandu'].includes(p.due?.label) ? p.due.label : null;
  const review = { name, type, amount:p.amount, due, festival, newCustomer:!c, duplicate };
  return ask('confirm', `${duplicate ? ui[5]+' ' : ''}${labels[lang][type === 'payment' ? 1 : 0]} · ${name} · ₹${p.amount}${due ? ' · '+due : ''}. ${ui[3]}`, { review });
}
module.exports = { handleCommand, buildReminder };
