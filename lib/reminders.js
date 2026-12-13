'use strict';

const { istToday, iso } = require('./parser');
const { SHOP } = require('./phrases');
const { buildReminder } = require('./engine');
const { status, sendWhatsApp } = require('./integrations');
const v = require('./validate');

function createReminders(store, { config = status, send = sendWhatsApp, shop = () => store.profile.shop, clock = Date.now } = {}) {
  let running = false, stopped=false;
  function preview(id) {
    const c = store.requiredCustomer(id);
    const reminder = buildReminder(store,c,istToday(clock()),shop());
    v.check(reminder.amount > 0, 'This customer has no outstanding credit.', 409);
    return reminder;
  }
  async function deliver(id, automatic = false) {
    const day = iso(istToday(clock()));
    const job = store.atomic(() => {
      v.check(config().whatsapp === 'enabled', 'WhatsApp API is unavailable. Use the WhatsApp link.', 409);
      const c = store.requiredCustomer(id);
      v.check(c.consent && v.phone(c.phone), 'A saved phone number and customer consent are required.', 409);
      const r = preview(id), pos = store.position(id,istToday(clock()));
      if (automatic) v.check(store.profile.autoRemind && config().template && (pos.overdue || pos.dueToday), 'Automatic reminder is no longer due.', 409);
      const claim = store.claimDelivery(id,day);
      v.check(claim, 'A send was already attempted for this customer today. Check the reminder history.', 409);
      return { claim, r, template:config().template ? { lang:c.lang, values:[c.name,shop() || SHOP[c.lang],String(r.amount)] } : null };
    });
    let response;
    try { response = await send(job.r.phone,job.r.text,job.template); }
    catch { response = { sent:false, uncertain:true, reason:'WhatsApp delivery could not be verified.' }; }
    const state = response.sent ? 'accepted' : response.uncertain ? 'unknown' : 'failed';
    store.finishDelivery(job.claim,state);
    return { sent:response.sent, status:state, note:response.reason || 'WhatsApp accepted the message.' };
  }
  async function tick() {
    const hour = new Date(clock()+19800000).getUTCHours();
    if (running || stopped || hour < 9 || hour >= 20 || !store.profile.autoRemind || !config().template || config().whatsapp !== 'enabled') return;
    running = true;
    try {
      const s = store.snapshot(istToday(clock())), attempted = new Set(store.deliveries(s.today).map(r => r.customerId));
      const due = s.customers.filter(c => (c.overdue > 0 || c.dueToday > 0) && c.consent && c.phone && !attempted.has(c.id));
      for (const c of due.slice(0,20)) {
        if (stopped) break;
        try { await deliver(c.id,true); } catch (error) { if (!(error instanceof v.AppError)) throw error; }
      }
    } finally { running = false; }
  }
  return { preview, deliver, tick, stop:()=>{stopped=true;} };
}
module.exports = { createReminders };
