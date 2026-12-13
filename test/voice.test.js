'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const { Store }=require('../lib/store'),{parse}=require('../lib/parser'),{handleCommand}=require('../lib/engine');
const today=new Date('2028-01-31T00:00:00Z');
function setup(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-voice-')),s=new Store(path.join(dir,'ledger.json'));t.after(()=>{s.close();fs.rmSync(dir,{recursive:true,force:true});});
  return {s,run:(text,pending,lang='hi')=>handleCommand(s,{text,pending,lang},{today})};
}
test('relative months clamp at leap month end, day 31 skips short months and exact dates are validated',()=>{
  const due=(text,date=today)=>parse('Rani ke 200 likh '+text,date).due?.iso;
  assert.equal(due('next month'),'2028-02-29');assert.equal(due('31 tarikh',new Date('2028-02-02Z')),'2028-03-31');
  assert.equal(due('5 days'),'2028-02-05');assert.equal(due('by Friday'),'2028-02-04');assert.equal(due('by 29/02/2028'),'2028-02-29');
  for(const phrase of ['2028-02-30','Holi tak','32 tarikh','5 days or 7 days'])assert.equal(parse('Rani ke 200 likh '+phrase,today).unclearDue,true,phrase);
});
test('currency extraction retains paise, localized digits and Indian grouping and flags multiple amounts',()=>{
  for(const [text,n] of [['₹1,23,456.78',123456.78],['१२.५०',12.5],['੫੦.੨੫',50.25],['௧௨.௫௦',12.5],['two hundred thirty five',235],['ek',1]]) {
    assert.equal(parse('Rani ke '+text+' likh',today).amount,n,text);
  }
  for(const n of ['100 or 200','-500','12.345']) assert.equal(parse('Rani ke '+n+' likh',today).unclearAmount,true,n);
  assert.equal(parse('record payment of 25.50 from Meena',today).intent,'pay');
  assert.equal(parse('Patil kaka यांचे तीनशे पन्नास लिहा',today,{lang:'mr'}).amount,350);
  assert.equal(parse('Gurpreet paaji da panj sau likh',today,{lang:'pa'}).amount,500);
  assert.equal(parse('Rani 250 likh mahine ke end tak',today).name,'Rani');
});
test('bare name and amount, conflicting verbs and ambiguous amounts require decisions before review',async t=>{
  const {s,run}=setup(t);
  let r=await run('Rani 12.50');assert.equal(r.pending.missing,'type');r=await run('credit',r.pending);
  assert.deepEqual([r.pending.missing,r.review.amount,s.customers().length],['confirm',12.5,0]);
  await run('cancel',r.pending);assert.equal(s.entries().length,0);
  r=await run('Rani ke 100 or 200 likh');assert.equal(r.pending.missing,'amount');
  r=await run('12.75',r.pending);assert.equal(r.review.amount,12.75);await run('हाँ',r.pending);
  assert.equal(s.entries()[0].amount,12.75);r=await run('Rani paid and add 1');assert.equal(r.pending.missing,'type');
});
test('customers with the same first name and transliteration candidates must be selected explicitly',async t=>{
  const {s,run}=setup(t);const a=s.addCustomer({name:'Ravi Singh'}),b=s.addCustomer({name:'Ravi Kumar'});
  let r=await run('Ravi ke 70 likh');assert.equal(r.pending.missing,'customer');assert.equal(r.choices.length,2);
  r=await run(b.id,r.pending);assert.equal(r.review.name,b.name);await run('confirm',r.pending);
  assert.equal(s.balancePaise(a.id),0);assert.equal(s.balancePaise(b.id),7000);
  r=await run('Ravi ke 5 likh');r=await run('new',r.pending);assert.equal(r.review.newCustomer,true);await run('confirm',r.pending);
  assert.equal(s.customers().length,3);
});
test('exhausted festival data asks for a date, review allows changing it and confirmed tokens survive retries',async t=>{
  const {s,run}=setup(t);let r=await run('Meena ke 35.25 likh Holi tak');assert.equal(r.pending.missing,'due');
  r=await run('2028-02-30',r.pending);assert.equal(r.pending.missing,'due');
  r=await run('2028-03-20',r.pending);assert.equal(r.review.due,'2028-03-20');
  r=await run('change-date',r.pending);r=await run('none',r.pending);assert.equal(r.review.due,null);
  const p=r.pending,a=await run('confirm',p),b=await run('confirm',p);assert.equal(a.entry.id,b.entry.id);assert.equal(s.entries().length,1);
  r=await run('Meena ke 35.25 likh');assert.equal(r.review.duplicate,true);
});
test('discarded, fabricated and stale confirmations leave the ledger intact',async t=>{
  const {s,run}=setup(t);let r=await run('Rani ke 100 likh');const p=r.pending;
  await run('cancel',p);await assert.rejects(run('confirm',p),/expired/);
  await assert.rejects(run('confirm',{parsed:{amount:100,intent:'add',name:'Stranger'}}),/identifier/);
  r=await run('Rani ke 100 likh');s.addCustomer({name:'Another customer'});
  await assert.rejects(run('confirm',r.pending),/changed/);assert.equal(s.entries().length,0);
});
test('full settlement, read-only reminders and a pinned undo require the intended customer and amount',async t=>{
  const {s,run}=setup(t);const c=s.addCustomer({name:'Meena'});s.addEntry({customerId:c.id,type:'udhaar',amount:10.45});
  const reminder=await run('Meena ko yaad dila');assert.equal(reminder.reminder.amount,10.45);assert.equal(s.entries().length,1);
  let r=await run('Meena ne pura chukta');assert.equal(r.review.amount,10.45);await run('yes',r.pending);
  assert.equal(s.balancePaise(c.id),0);r=await run('undo');assert.equal(r.review.type,'undo');
  s.addEntry({customerId:c.id,type:'udhaar',amount:1});await assert.rejects(run('yes',r.pending),/changed/);
});
test('optional model interpretation still requires operator confirmation',async t=>{
  const {s}=setup(t);const r=await handleCommand(s,{text:'an unfamiliar phrase',lang:'mr'},{today,llm:async()=>({intent:'add',name:'A customer',amount:18.50})});
  assert.equal(r.pending.missing,'confirm');assert.equal(s.entries().length,0);
});
test('reviews expire, and a negated instruction never goes to the optional parser',async t=>{
  const {s,run}=setup(t);const start=Date.now();const r=await run('Rani ke 20 likh');t.mock.method(Date,'now',()=>start+360000);
  await assert.rejects(run('confirm',r.pending),/expired/);
  const denied=await handleCommand(s,{text:'Rani ke 500 मत लिख',lang:'hi'},{today,llm:()=>assert.fail('negated command')});
  assert.equal(denied.intent,'unknown');assert.equal(s.entries().length,0);
});
