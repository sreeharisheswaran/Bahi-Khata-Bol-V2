'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Store}=require('../lib/store'),{istToday,iso}=require('../lib/parser');
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-stock-')),s=new Store(path.join(dir,'ledger.json'));
  t.after(()=>{s.close();fs.rmSync(dir,{recursive:true,force:true});});
  const preview=data=>({...s.commerce.preview(data),requestId:crypto.randomUUID(),confirm:true});
  const record=data=>s.commerce.commit(preview(data));
  const create=()=>record({kind:'product',productId:'rice',sku:'rice1',name:'Rice',unit:'bag',threshold:2});
  const report=()=>s.commerce.report('all',iso(istToday()));
  return {s,dir,preview,record,create,report};
}
test('paid purchases, FIFO cash sales, cash expenses and customer collections reconcile independently',t=>{
  const {s,record,create,report}=fixture(t);create();
  record({kind:'purchase',productId:'rice',quantity:3,unitCost:10.25});record({kind:'purchase',productId:'rice',quantity:3,unitCost:12});
  const sale=record({kind:'sale',productId:'rice',quantity:4,unitPrice:16.50});assert.equal(sale.impact.cost,42.75);
  assert.deepEqual(sale.impact.lots.map(l=>l.quantity),[3,1]);assert.ok(s.commerce.products()[0].low);
  record({kind:'expense',amount:5.25,note:'Transport'});record({kind:'out',quantity:1,productId:'rice',note:'Damaged'});
  assert.equal(s.entries().length,0);
  const c=s.addCustomer({name:'QA'});s.addEntry({customerId:c.id,type:'udhaar',amount:100});s.addEntry({customerId:c.id,type:'payment',amount:25});
  const r=report();assert.deepEqual([r.sales,r.saleCost,r.purchases,r.writeOff,r.expenses,r.profit,r.collections,r.cashFlow],[66,42.75,66.75,12,5.25,6,25,19]);
  assert.equal(s.balancePaise(c.id),7500);assert.equal(s.commerce.products()[0].onHand,1);
});
test('unknown unit cost suppresses profit and idempotency, version and stock checks protect inventory',t=>{
  const {s,create,record,preview,report}=fixture(t);create();record({kind:'in',quantity:3,unitCost:null,productId:'rice'});
  const req=preview({kind:'sale',quantity:1,unitPrice:9,productId:'rice'}),stale={...req,requestId:crypto.randomUUID()};
  assert.throws(()=>s.commerce.commit({...req,confirm:false}),/Confirm/);
  const sold=s.commerce.commit(req);assert.deepEqual(s.commerce.commit(req),sold);
  assert.throws(()=>s.commerce.commit(stale),/changed/);assert.throws(()=>record({kind:'out',quantity:3,productId:'rice'}),/Insufficient/);
  assert.throws(()=>record({kind:'edit',productId:'rice',name:'Rice',sku:'rice1',unit:'kg',threshold:2}),/unit/);
  const r=report();assert.equal(r.profit,null);assert.equal(r.missingCost[0],sold.id);assert.equal(r.cashFlow,9);
});
test('backup rebuilds exact stock lots, retains journal receipts and rolls back a tampered costing',t=>{
  const {s,dir,create,record,preview}=fixture(t);create();const buy=preview({kind:'purchase',quantity:3,unitCost:9.99,productId:'rice'});s.commerce.commit(buy);
  record({kind:'sale',quantity:2,unitPrice:15,productId:'rice'});const b=s.backup(),orig=s.commerce.events();
  s.restore({confirm:'RESTORE',revision:s.revision,backup:b});assert.deepEqual(s.commerce.events(),orig);
  assert.throws(()=>s.commerce.commit(buy),/restored/);
  assert.equal(s.commerce.commit({...preview(buy.data),requestId:buy.requestId}).id,buy.requestId);
  const damaged=structuredClone(b);damaged.business.at(-1).impact.cost=1;
  assert.throws(()=>s.restore({confirm:'RESTORE',revision:s.revision,backup:damaged}),/costs/);assert.deepEqual(s.commerce.events(),orig);
  const second=new Store(path.join(dir,'ledger.json'));try{assert.equal(second.commerce.products()[0].onHand,1);}finally{second.close();}
});
test('interrupted stock write rolls back both the financial event and the lot allocation',t=>{
  const {s,record,create}=fixture(t);create();record({kind:'purchase',quantity:3,unitCost:10,productId:'rice'});
  s.sql.exec("CREATE TEMP TRIGGER fail_stock BEFORE UPDATE ON products BEGIN SELECT RAISE(ABORT,'injected interruption'); END;");
  assert.throws(()=>record({kind:'sale',quantity:1,unitPrice:20,productId:'rice'}),/interruption/);
  assert.equal(s.commerce.events().length,2);assert.equal(s.sql.prepare('SELECT remaining FROM stock_lots').get().remaining,3);
});
test('extended costs and prices above a single-input limit retain paise in cash flow and trading profit',t=>{
  const {record,create,report}=fixture(t);create();
  record({kind:'purchase',productId:'rice',quantity:3,unitCost:5000000000.21});
  record({kind:'sale',productId:'rice',quantity:3,unitPrice:5000000000.32});
  const r=report();assert.deepEqual([r.purchases,r.sales,r.saleCost,r.profit,r.cashFlow],[15000000000.63,15000000000.96,15000000000.63,0.33,0.33]);
});
test('paged shop evidence retains complete financial totals and stable journal order',t=>{
  const {s,record}=fixture(t),day=iso(istToday());
  const c=s.addCustomer({name:'Report fixture'});
  s.addEntry({customerId:c.id,type:'udhaar',amount:26});
  for(let i=0;i<26;i++){
    record({kind:'expense',note:'Receipt '+i,amount:1});
    s.addEntry({customerId:c.id,type:'payment',amount:1});
  }
  const first=s.commerce.report('day',day,{page:1,collectionPage:1}),last=s.commerce.report('day',day,{page:2,collectionPage:2});
  assert.equal(first.events.length,25);assert.equal(first.events[0].data.note,'Receipt 25');
  assert.equal(last.events.length,1);assert.equal(last.events[0].data.note,'Receipt 0');assert.equal(last.collectionRows.length,1);
  assert.equal(last.collectionCount,26);assert.equal(last.cashFlow,0);assert.equal(last.profit,-26);
  assert.throws(()=>s.commerce.report('day',day,{page:-1,collectionPage:1}),/page/);
});
