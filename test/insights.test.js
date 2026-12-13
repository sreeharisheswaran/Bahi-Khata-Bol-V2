'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Store}=require('../lib/store'),{insights}=require('../lib/insights');
function ledger(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-insight-')),s=new Store(path.join(dir,'ledger.json'));
  t.after(()=>{s.close();fs.rmSync(dir,{recursive:true,force:true});});return s;
}
test('business answers reconcile to actual records, period boundaries and partial overdue amounts',t=>{
  const s=ledger(t),c=s.addCustomer({name:'Rani'}),today=new Date('2026-12-11T00:00Z');
  const entry=(type,amount,time,due)=>s.addEntry({type,amount,customerId:c.id,ts:Date.parse(time),due});
  entry('udhaar',125.55,'2026-12-01T05:00Z','2026-12-02');entry('payment',20,'2026-12-10T18:29Z');entry('payment',5.25,'2026-12-10T18:30Z');
  const rev=s.revision,ask=question=>insights(s,{question},today);
  assert.equal(ask('How much did I collect today?').metrics[0].value,5.25);
  assert.equal(ask('What did Rani pay this month?').metrics[0].value,25.25);
  for(const q of ['Outstanding credit','Who is overdue?'])assert.equal(ask(q).metrics[0].value,100.30);
  const month=ask('Give me a monthly summary');assert.equal(month.from,'2026-12-01');assert.equal(month.metrics[2].value,100.30);
  assert.equal(month.evidence.length,3);assert.equal(ask('Most active customers this month').evidence[0].count,3);
  for(const q of ['Give Meena 500','What did Unknown pay today?','Collections next year','Outstanding last month'])assert.ok(ask(q).clarify);
  assert.equal(s.revision,rev);
});
test('unusual patterns cite repeated records and a five-entry historical median',t=>{
  const s=ledger(t),c=s.addCustomer({name:'Arun'}),base=Date.parse('2026-06-10T06:00Z');
  const ids=[];for(const [i,amount] of [10,10,10,10,10,100,100].entries())ids.push(s.addEntry({type:'udhaar',customerId:c.id,amount,ts:base+i*60001}).id);
  const r=insights(s,{question:'Anything unusual this month?'},new Date('2026-06-11T00:00Z'));
  assert.ok(r.evidence.some(e=>e.reference===ids[5] && e.detail.includes('median ₹10') && e.detail.includes(ids[0])));
  assert.ok(r.evidence.some(e=>e.reference===ids[6] && e.detail.includes(ids[5])));
});
