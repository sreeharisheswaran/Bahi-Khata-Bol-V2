'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {Store}=require('../lib/store'),sync=require('../lib/sync');
function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-offline-')),s=new Store(path.join(dir,'ledger.json'));
  t.after(()=>{s.close();fs.rmSync(dir,{recursive:true,force:true});});
  const snapshot=()=>({state:s.snapshot(),config:sync.identity(s)});
  const send=async b=>({result:sync.post(s,b),acknowledgedId:b.operation.id,...snapshot()});
  const storage={row:null,async read(){return structuredClone(this.row);},async swap(rev,v){if((this.row?.revision||0)!==rev)return false;this.row=structuredClone(v);return true;}};
  const op=(kind,customerId,data,rest={})=>({id:crypto.randomUUID(),kind,customerId,recordedAt:Date.now(),data,...rest});
  return {s,send,storage,snapshot,op};
}
test('approved offline customer and dependent credit survive a lost HTTP acknowledgement, reopening and concurrent drains',async t=>{
  const {s,send,storage,snapshot,op}=fixture(t),{DeviceVault,projected}=await import('../public/vault.js');
  const one=new DeviceVault(storage),two=new DeviceVault(storage),id=crypto.randomUUID(),pass='an offline test passphrase';
  await one.create(pass,snapshot());await two.unlock(pass);
  await one.enqueue(op('create',id,{name:'Offline QA',lang:'hi',phone:'',consent:false}));
  await two.enqueue(op('entry',id,{type:'udhaar',amount:'123.45'},{customerName:'Offline QA'}));
  assert.equal(projected(await one.reload())[0].balance,123.45);assert.equal(s.entries().length,0);
  await assert.rejects(one.drain(async b=>{await send(b);throw Error('ack lost');}),/ack lost/);
  assert.equal(s.customers().length,1);assert.equal(one.value.queue.length,2);
  assert.doesNotMatch(JSON.stringify(await storage.read()),/Offline QA|123\.45|passphrase/);
  one.lock();await assert.rejects(one.unlock('bad passphrase'),/unlock/);
  await one.unlock(pass);await Promise.all([one.drain(send),two.drain(send)]);
  assert.equal(s.entries().length,1);assert.equal(s.balancePaise(id),12345);assert.equal((await one.reload()).history.length,2);
});
test('offline conflicts retain the original operation, require explicit reconciliation and fence restored shops',async t=>{
  const {s,snapshot,send,storage,op}=fixture(t),{DeviceVault}=await import('../public/vault.js');
  const c=s.addCustomer({name:'QA'});s.addEntry({customerId:c.id,type:'udhaar',amount:5});const vault=new DeviceVault(storage);
  await vault.create('test-passphrase',snapshot());const payment=op('entry',c.id,{type:'payment',amount:8},{customerName:c.name});
  await vault.enqueue(payment);await assert.rejects(vault.drain(send),/balance/);assert.equal(vault.value.queue[0].status,'blocked');
  await vault.reconcile(payment.id,'Reviewed till slip',snapshot(),{...payment,data:{...payment.data,amount:3}});await vault.drain(send);
  assert.equal(s.balancePaise(c.id),200);assert.equal(vault.value.history[0].op.data.amount,8);
  const b={...sync.identity(s),operation:op('entry',c.id,{type:'udhaar',amount:1},{customerName:c.name})};
  s.restore({backup:s.backup(),revision:s.revision,confirm:'RESTORE'});assert.throws(()=>sync.post(s,b),/restored/);
  assert.throws(()=>sync.post(s,{...b,shopId:'other'}),/another shop/);
});
test('a mismatched acknowledgement keeps the approved operation until its exact receipt is returned',async t=>{
  const {s,storage,snapshot,op,send}=fixture(t),{DeviceVault}=await import('../public/vault.js'),v=new DeviceVault(storage);
  await v.create('private test passphrase',snapshot());
  await v.enqueue(op('create','contact',{name:'Receipt test'}));
  await assert.rejects(v.drain(async b=>({...await send(b),acknowledgedId:'unrelated'})),/retained/);
  assert.equal(v.value.queue.length,1);await v.drain(send);
  assert.equal(s.customers().length,1);assert.equal(v.value.queue.length,0);assert.equal(v.value.history[0].recordId,'contact');
});
test('a counter receipt must match the financial details and a blocked repeat stays outside projected balances',async t=>{
  const {s,storage,snapshot,op,send}=fixture(t),{DeviceVault,projected}=await import('../public/vault.js');
  const c=s.addCustomer({name:'Receipt check'}),v=new DeviceVault(storage);
  await v.create('counter test passphrase',snapshot());
  const make=()=>op('entry',c.id,{type:'udhaar',amount:15},{customerName:c.name,counterMode:'fast'});
  await v.enqueue(make());await assert.rejects(v.drain(async b=>{
    const reply=await send(b);return {...reply,result:{...reply.result,amount:16}};
  }),/Unverified/);
  assert.equal(v.value.queue.length,1);assert.equal(s.entries().length,1);
  await v.drain(send);assert.equal(v.value.queue.length,0);
  const repeat=make();await v.enqueue(repeat);await assert.rejects(v.drain(send),/recently/);
  assert.equal(v.value.queue[0].status,'blocked');assert.equal(projected(v.value)[0].balance,15);
  await v.reconcile(repeat.id,'Operator checked the second sale',snapshot(),{...repeat,counterMode:'reviewed'});
  await v.drain(send);assert.equal(s.balancePaise(c.id),3000);assert.equal(v.value.history[1].op.id,repeat.id);
  assert.equal(v.value.history[1].status,'superseded');
});
test('outbox storage failure never acknowledges a financial write; authenticated encrypted backups recover without replacing a queue',async t=>{
  const {storage,snapshot,op}=fixture(t),{DeviceVault}=await import('../public/vault.js'),v=new DeviceVault(storage);
  await v.create('device passphrase',snapshot());const save=storage.swap;storage.swap=async()=>{throw Error('Storage full');};
  await assert.rejects(v.enqueue(op('create','x',{name:'QA'})),/Storage full/);storage.swap=save;
  assert.equal((await v.reload()).queue.length,0);const backup=await storage.read();await assert.rejects(v.import('device passphrase',backup,'wrong'),/originating/);
  const fresh={...storage,row:null},recover=new DeviceVault(fresh);await recover.import('device passphrase',backup,snapshot().config.shopId);
  await assert.rejects(recover.import('device passphrase',backup,snapshot().config.shopId),/existing outbox/);
});
test('a payment must fit the historical balance and outdated device forms cannot enqueue against a restored ledger',async t=>{
  const {s,storage,snapshot,op}=fixture(t),{DeviceVault}=await import('../public/vault.js'),v=new DeviceVault(storage);
  const c=s.addCustomer({name:'Historical balance'}),now=Date.now();
  s.addEntry({customerId:c.id,type:'udhaar',amount:100,ts:now-2000});
  s.addEntry({customerId:c.id,type:'payment',amount:90,ts:now-1000});
  s.addEntry({customerId:c.id,type:'udhaar',amount:100,ts:now});
  const payment={...op('entry',c.id,{type:'payment',amount:15},{customerName:c.name}),recordedAt:now-1500};
  const scope=sync.identity(s);assert.throws(()=>sync.post(s,{...scope,operation:payment}),/historical balance/);
  assert.equal(s.balancePaise(c.id),11000);
  await v.create('test passphrase',snapshot());
  s.restore({backup:s.backup(),revision:s.revision,confirm:'RESTORE'});await v.snapshot(snapshot());
  await assert.rejects(v.enqueue(payment,scope),/form opened/);assert.equal((await v.reload()).queue.length,0);
});
test('service worker precaches only the installable shell and leaves authenticated API traffic to the network',async t=>{
  const {s}=fixture(t),{server}=require('../server').createApp({store:s,env:{}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
  const origin='http://127.0.0.1:'+server.address().port,manifest=await(await fetch(origin+'/manifest.webmanifest')).json();
  for(const i of manifest.icons){const buf=Buffer.from(await(await fetch(origin+i.src)).arrayBuffer());assert.equal(buf.readUInt32BE(16),Number(i.sizes.split('x')[0]));}
  const code=await(await fetch(origin+'/sw.js')).text(),events={},cache=new Map();
  const bucket={addAll:async urls=>{for(const url of urls){assert.ok(!url.startsWith('/api'));const res=await fetch(origin+url);assert.equal(res.status,200);cache.set(url,await res.text());}},match:url=>cache.get(url)};
  vm.runInNewContext(code,{URL,self:{location:{origin},addEventListener:(n,f)=>events[n]=f},caches:{open:async()=>bucket}});
  let pending;events.install({waitUntil:p=>pending=p});await pending;
  let response;const request=url=>({request:{url:origin+url,method:'GET'},respondWith:p=>response=p});
  events.fetch(request('/api/backup'));assert.equal(response,undefined);events.fetch(request('/'));assert.match(await response,/Device|Bahi-Khata/);
});
