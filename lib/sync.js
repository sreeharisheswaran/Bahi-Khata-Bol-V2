'use strict';

const v = require('./validate');
const { randomUUID } = require('node:crypto');

function migrate(sql,shopId=randomUUID()) {
  sql.exec('CREATE TABLE IF NOT EXISTS workspace (singleton INTEGER PRIMARY KEY CHECK(singleton=1), shopId TEXT NOT NULL, epoch TEXT NOT NULL) STRICT');
  sql.prepare('INSERT OR IGNORE INTO workspace VALUES (1,?,?)').run(shopId,randomUUID());
}
function identity(store) {
  return { ...store.sql.prepare('SELECT shopId,epoch FROM workspace WHERE singleton=1').get() };
}
function rotate(store) { store.sql.prepare('UPDATE workspace SET epoch=?').run(randomUUID()); }
function checkScope(store,body) {
  const space=identity(store);
  v.check(space.shopId===body.shopId,'This request belongs to another shop.',403);
  v.check(space.epoch===body.epoch,'This ledger was restored or reset. Review the current books before posting.',409);
}

function contact(c) { return [c.name,c.phone,c.lang,c.consent]; }
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value==='object') return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
function post(store, body) {
  const op=v.object(body.operation), data=v.object(op.data);
  const key=v.id(op.id), customerId=v.id(op.customerId), recordedAt=v.timestamp(op.recordedAt);
  return store.atomic(()=>{
    checkScope(store,body);
    return store.once(key,['device',body.epoch,canonical(op)],()=>{
      v.check(recordedAt<=Date.now()+300000,'Device time is ahead of server time. Review the recorded time.',409);
      if(op.kind==='create') {
        v.check(!store.customer(customerId),'This customer identifier is already in use. Review the directory.',409);
        v.check(data.separate===true || !store.matches(v.string(data.name,'customer name',120)).rows.length,
          'A similar customer exists. Review before creating a separate account.',409);
        return store.addCustomer(data,customerId);
      }
      if(op.kind==='entry' && data.newCustomer){
        const name=v.string(op.customerName,'customer name',120);
        v.check(op.counterMode==='reviewed' && data.type==='udhaar','Review a new customer before recording credit.');
        v.check(!store.customer(customerId) && !store.matches(name,true).rows.length,'A matching contact now exists. Review this credit.',409);
        store.addCustomer({name,lang:v.lang(data.newCustomer.lang)},customerId);
      }
      const customer=store.requiredCustomer(customerId);
      if(op.kind==='contact') {
        v.check(JSON.stringify(op.before)===JSON.stringify(contact(customer)),'Contact details changed on another device. Review the current contact.',409);
        return store.updateCustomer(customerId,data);
      }
      if(op.kind==='undo'){
        v.check(op.counterMode==='reviewed','Review the exact entry before undo.');
        const source=data.sourceId && store.receipt(v.id(data.sourceId))?.result;
        const target=data.sourceId ? (source?.id && store.entry(source.id)) : store.entry(v.id(data.entryId));
        v.check(target?.customerId===customerId && (!data.entryId || target.id===data.entryId) &&
          customer.name===op.customerName && target.amount===data.amount && target.type===data.type,
          'The original entry could not be verified. Review the posted ledger.',409);
        return store.changeEntry(target.id,'undo',{version:v.version(data.version),reason:'Confirmed undo at the shop counter'});
      }
      v.check(op.kind==='entry','Unknown offline action.');
      if(op.counterMode!==undefined)v.check(['fast','reviewed'].includes(op.counterMode),'Unknown counter confirmation mode.');
      v.check(customer.name===op.customerName,'The customer was renamed. Review the account before posting.',409);
      if(op.counterMode==='fast'){
        v.check(data.due==null && !data.settle,'Review a due date or full settlement before posting.');
        const match=store.matches(customer.name,true);
        v.check(match.exact && match.rows.length===1 && match.rows[0].id===customerId,'The spoken name needs a customer selection.',409);
        const duplicate=store.sql.prepare('SELECT 1 FROM entries WHERE customerId=? AND type=? AND paise=? AND voided=0 AND ts BETWEEN ? AND ?').get(customerId,v.type(data.type),v.money(data.amount),recordedAt-120000,recordedAt+120000);
        v.check(!duplicate,'A matching entry was recorded recently. Review before posting another.',409);
      }
      if(data.type==='payment') {
        // A delayed payment must fit at booking time and after each later posting.
        let balance=0;
        const amount=v.money(data.amount);
        if(data.settle)v.check(op.counterMode==='reviewed' && store.balancePaise(customerId)===amount,'The balance for full settlement changed. Review the current account.',409);
        for(const e of store.journal(store.entries(customerId))) {
          if(e.ts>recordedAt) v.check(balance>=amount,'Payment conflicts with the historical balance. Review this account.',409);
          balance+=Math.round(e.amount*100)*(e.type==='payment'?-1:1);
        }
        v.check(balance>=amount,'Payment exceeds the current balance. Review this account.',409);
      }
      return store.addEntry({ customerId,type:data.type,amount:data.amount,due:data.due,transcript:data.transcript,ts:recordedAt });
    });
  });
}

module.exports={ migrate,identity,rotate,checkScope,post,canonical };
