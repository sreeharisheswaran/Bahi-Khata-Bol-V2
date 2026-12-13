'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const { Store }=require('../lib/store');
const { istToday }=require('../lib/parser');
const { csv }=require('../lib/analytics');
const { unpack }=require('../lib/backup');

function db(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-store-')),file=path.join(dir,'ledger.json');
  const clients=[];t.after(()=>{for(const s of clients)s.close();fs.rmSync(dir,{recursive:true,force:true});});
  return { file,dir,open:()=>{const s=new Store(file);clients.push(s);return s;} };
}
const day=new Date('2026-12-11T00:00Z'),ts=Date.parse('2026-12-10T18:30Z');
const add=(s,c,type,amount,extra={})=>s.addEntry({customerId:c.id,type,amount,...extra});
test('migration preserves IDs, signed balances, timestamps, voids and the source bytes across starts',t=>{
  const f=db(t),cust={id:'c1',name:'Test',phone:'123',lang:'pa',lastTs:111};
  const row={id:'e1',customerId:'c1',type:'payment',amount:15.25,due:null,transcript:'old',ts:100,voided:false};
  const bytes=Buffer.from(JSON.stringify({customers:[cust],entries:[row,{...row,id:'e2',type:'udhaar',voided:true}]}));
  fs.writeFileSync(f.file,bytes);const s=f.open();assert.equal(s.position('c1',day).balance,-15.25);assert.equal(s.customer('c1').phone,'123');
  assert.deepEqual(s.entry('e2'),{...row,id:'e2',type:'udhaar',voided:true,version:1});
  s.addCustomer({name:'After migration'});const other=f.open();
  assert.equal(other.customers().length,2);assert.equal(other.entries().length,2);
  assert.deepEqual(fs.readFileSync(f.file),bytes);assert.equal(other.history('e2')[0].action,'import');
  assert.equal(unpack(other.backup()).entries.length,2);
});
test('invalid JSON and orphan records fail closed and a repaired source can be retried',t=>{
  const f=db(t);fs.writeFileSync(f.file,'broken');assert.throws(()=>f.open());assert.equal(fs.readFileSync(f.file,'utf8'),'broken');
  const raw={customers:[],entries:[{id:'x',customerId:'missing',type:'payment'}]};
  fs.writeFileSync(f.file,JSON.stringify(raw));assert.throws(()=>f.open(),/missing customer/);
  fs.writeFileSync(f.file,JSON.stringify({...raw,entries:[]}));assert.equal(f.open().customers().length,0);
});
test('partial FIFO settlement uses exact paise and differentiates overdue, due today and future',t=>{
  const s=db(t).open(),c=s.addCustomer({name:'Shop customer'});
  add(s,c,'udhaar',100.35,{due:'2026-12-01',ts});add(s,c,'udhaar',60.10,{due:'2026-12-11',ts:ts+1});add(s,c,'udhaar',8.01,{due:'2026-12-12',ts:ts+2});
  add(s,c,'payment',20.25);let p=s.position(c.id,day);
  assert.deepEqual([p.balance,p.overdue,p.dueToday,p.overdueDays,p.nextDue],[148.21,80.10,60.10,10,'2026-12-11']);
  add(s,c,'payment',80.11);p=s.position(c.id,day);assert.deepEqual([p.balance,p.overdue,p.dueToday],[68.10,0,60.09]);
  assert.throws(()=>add(s,c,'payment',68.11),/exceeds/);assert.equal(s.entries().length,5);
  add(s,c,'payment',68.10);assert.equal(s.position(c.id,day).open.length,0);
});
test('reminders separate overdue installments and the next due date from the full outstanding balance',t=>{
  const {buildReminder}=require('../lib/engine'),s=db(t).open(),c=s.addCustomer({name:'Example'});
  add(s,c,'udhaar',50,{due:'2026-12-01',ts});add(s,c,'udhaar',100,{due:'2026-12-20',ts:ts+1});
  add(s,c,'udhaar',55,{ts:ts+2});add(s,c,'payment',10);
  let r=buildReminder(s,c,day,'');assert.deepEqual([r.amount,r.balance,r.due],[40,195,'2026-12-01']);
  add(s,c,'payment',40);r=buildReminder(s,c,day,'');assert.deepEqual([r.amount,r.balance,r.due],[100,155,'2026-12-20']);
  assert.equal(s.snapshot(day).customers[0].nextDueAmount,100);
});
test('edit, delete, reverse and undo are versioned, audited and never over-allocate payments',t=>{
  const s=db(t).open(),c=s.addCustomer({name:'Sample'}),e=add(s,c,'udhaar',50),p=add(s,c,'payment',20);
  const edited=s.changeEntry(e.id,'edit',{version:1,amount:45.15,reason:'Correct ticket',due:'2027-01-01'});
  assert.equal(edited.version,2);assert.throws(()=>s.changeEntry(e.id,'edit',{version:1,reason:'Stale'}),/changed/);
  assert.throws(()=>s.changeEntry(e.id,'delete',{version:2,reason:'Wrong ticket'}),/above/);
  s.changeEntry(p.id,'reverse',{version:1,reason:'Payment returned'});
  assert.equal(s.position(c.id,day).balance,45.15);s.changeEntry(e.id,'delete',{version:2,reason:'Duplicate'});
  assert.equal(s.undoLast(),null);const h=s.history(e.id);assert.deepEqual(h.map(a=>a.action),['create','edit','delete']);
  assert.equal(h[1].before.amount,50);assert.equal(h[1].after.amount,45.15);assert.equal(s.snapshot(day).total,0);
  const fresh=add(s,c,'udhaar',8.25);assert.equal(s.undoLast().id,fresh.id);assert.equal(s.history(fresh.id).at(-1).action,'undo');
});
test('transaction, request receipt and customer creation roll back together after a disk-write error',t=>{
  const s=db(t).open();s.sql.exec("CREATE TEMP TRIGGER fail_receipt BEFORE INSERT ON receipts BEGIN SELECT RAISE(ABORT,'injected write failure'); END;");
  assert.throws(()=>s.once('retry',['entry'],()=>{const c=s.addCustomer({name:'Temporary'});return add(s,c,'udhaar',10);}),/injected/);
  assert.deepEqual([s.customers().length,s.entries().length,s.history().length,s.revision],[0,0,0,0]);
  s.sql.exec('DROP TRIGGER fail_receipt');const c=s.addCustomer({name:'Customer'});const post=()=>s.once('retry',['entry'],()=>add(s,c,'udhaar',10));
  assert.deepEqual(post(),post());assert.equal(s.entries().length,1);assert.throws(()=>s.once('retry',['different'],()=>{}),/already used/);
});
test('two database connections see committed balances and reject stale changes',t=>{
  const f=db(t),a=f.open(),b=f.open(),c=a.addCustomer({name:'One shop'}),credit=add(a,c,'udhaar',100);
  add(b,c,'payment',80);assert.throws(()=>add(a,c,'payment',30),/exceeds/);
  a.changeEntry(credit.id,'edit',{amount:105,version:1,reason:'Correction'});
  assert.throws(()=>b.changeEntry(credit.id,'edit',{amount:90,version:1,reason:'Out of date'}),/changed/);
  assert.equal(b.position(c.id,day).balance,25);
});
test('IST reports handle midnight, Monday, month boundaries, voids, opening balance and exact collections',t=>{
  const s=db(t).open(),c=s.addCustomer({name:'=Statement'}),other=s.addCustomer({name:'Other'});
  add(s,c,'udhaar',100,{ts:Date.parse('2026-11-30T18:29:59Z')});
  add(s,c,'payment',10.10,{ts:Date.parse('2026-11-30T18:30:00Z')});
  add(s,c,'payment',20.15,{ts:ts-1});add(s,c,'payment',10.25,{ts});
  const cancelled=add(s,other,'udhaar',60,{ts});s.changeEntry(cancelled.id,'delete',{version:1,reason:'Correction'});
  const summary=s.snapshot(day);assert.deepEqual([summary.total,summary.todayCollections,summary.monthlyCollections,summary.customerCount],[59.50,10.25,40.50,2]);
  assert.equal(summary.trend.at(-1).payment,10.25);
  const month=s.report('month','2026-12-11',c.id);assert.deepEqual([month.opening,month.credit,month.payment,month.closing],[100,0,40.50,59.50]);
  assert.deepEqual(s.report('week','2026-12-11').rows.map(e=>e.amount),[20.15,10.25]);
  assert.equal(s.report('week','2026-12-11').from,'2026-12-07');assert.equal(s.report('day','2026-12-11').count,1);
  assert.equal(s.report('all','2026-12-11',other.id).count,0);assert.match(csv(month),/"'=Statement"/);
  assert.equal(istToday(ts).toISOString().slice(0,10),'2026-12-11');
});
test('restore round-trip preserves audit, FIFO, insertion order, receipts and an exclusive recovery backup',t=>{
  const f=db(t),s=f.open(),c=s.addCustomer({name:'Test'});
  add(s,c,'udhaar',120,{ts:ts+5000});const e=s.once('test-key',['post'],()=>add(s,c,'udhaar',20,{ts}));
  s.changeEntry(e.id,'edit',{amount:12.50,reason:'Correct value',version:1});
  s.setProfile({shop:'My test shop',autoRemind:true});
  const backup=s.backup();s.addCustomer({name:'Since backup'});const pre=s.backup(),revision=s.revision;
  assert.throws(()=>s.restore({backup,confirm:'RESTORE',revision:revision-1}),/changed/);
  const file=s.restore({backup,confirm:'RESTORE',revision});const saved=JSON.parse(fs.readFileSync(path.join(f.dir,file)));
  assert.deepEqual(saved.customers,pre.customers);assert.equal(s.profile.autoRemind,false);
  assert.deepEqual(s.history(),backup.history);assert.equal(s.lastEntry().id,e.id);assert.equal(s.receipt('test-key').result.id,e.id);
  assert.equal(s.entries().length,2);assert.equal(f.open().entries().length,2);
});
test('malformed and inconsistent backups cannot change the live ledger',t=>{
  const s=db(t).open(),c=s.addCustomer({name:'Test'});s.once('request',['post'],()=>add(s,c,'udhaar',10));
  const original=s.backup();for(const alter of [
    b=>{b.entries[0].amount=-1;},b=>{b.version=2;},b=>{b.entries[0].customerId='missing';},
    b=>{b.history[0].after.amount=20;},b=>{b.customers.push(b.customers[0]);},b=>{b.history=[];},b=>{b.receipts[0].result.amount=2;},
  ]){
    const backup=structuredClone(original);alter(backup);assert.throws(()=>s.restore({backup,revision:s.revision,confirm:'RESTORE'}));assert.deepEqual(s.backup().entries,original.entries);
  }
});
test('reversals book on the correction day and preserve earlier closing balances',t=>{
  const s=db(t).open(),c=s.addCustomer({name:'Test'}),yesterday=new Date(istToday().getTime()-86400000).toISOString().slice(0,10);
  add(s,c,'udhaar',100,{ts:Date.parse(yesterday+'T02:00Z')});
  const p=add(s,c,'payment',25.40,{ts:Date.parse(yesterday+'T03:00Z')});
  s.changeEntry(p.id,'reverse',{version:1,reason:'Bank payment returned'});
  const earlier=s.report('day',yesterday,c.id),now=s.report('day',istToday().toISOString().slice(0,10),c.id);
  assert.deepEqual([earlier.payment,earlier.closing],[25.4,74.6]);
  assert.deepEqual([now.opening,now.payment,now.closing],[74.6,-25.4,100]);assert.equal(now.rows[0].reversal,true);
  assert.equal(s.snapshot().todayCollections,-25.4);assert.match(csv(now),/Payment reversal/);
});
test('scheduled CLI backup and recovery work on a fresh directory and retain current-day dispatch claims',t=>{
  const {run}=require('../maintenance'),f=db(t),s=f.open(),c=s.addCustomer({name:'Backup test'});add(s,c,'udhaar',19.50);
  const env={DATA_DIR:f.dir},file=run(['backup',path.join(f.dir,'archives')],env);assert.ok(fs.existsSync(file));
  const today=istToday().toISOString().slice(0,10);s.claimDelivery(c.id,today);
  const recovery=run(['restore',file,'--confirm'],env);assert.ok(fs.existsSync(recovery));assert.equal(s.claimDelivery(c.id,today),null);
  const other=db(t);run(['restore',file,'--confirm'],{DATA_DIR:other.dir});assert.equal(other.open().balancePaise(c.id),1950);
  assert.throws(()=>run(['restore',file],env),/confirm/);
});
