'use strict';

const { istToday } = require('./parser');
const sync = require('./sync');
const v = require('./validate');
const brain = require('./brain');

function briefing(store, today = istToday(), lang = 'hinglish') {
  return brain.buildMorningIntelligence(store, today, lang);
}

function receipt(store, q) {
  return store.atomic(() => {
    const scope = { shopId: q.get('shopId'), epoch: q.get('epoch') };
    sync.checkScope(store, scope);
    const id = v.id(q.get('id')), result = store.receipt(id)?.result;
    const entry = result?.customerId ? { id: result.id, customerId: result.customerId, type: result.type, amount: result.amount, voided: result.voided, version: result.version } : null;
    return { ok: true, ...scope, acknowledgedId: id, found: !!entry, entry };
  }, true);
}

module.exports = { briefing, receipt };
