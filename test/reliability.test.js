'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {once}=require('node:events');
const {spawn}=require('node:child_process');
const {Worker}=require('node:worker_threads');
const {setTimeout:delay}=require('node:timers/promises');
const {randomUUID}=require('node:crypto');
const {createApp}=require('../server');
const {Store}=require('../lib/store');
const {identity}=require('../lib/sync');
const {scheduler,verify}=require('../lib/recovery');
const {run}=require('../maintenance');

function directory(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-reliability-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function reopen(dir){return new Store(path.join(dir,'ledger.json'));}

test('schema-one WAL migration rolls back an interrupted schema upgrade and preserves every original table on retry',t=>{
  const dir=directory(t),old=reopen(dir);
  try {
    const c=old.addCustomer({name:'Migration fixture'});
    const e=old.once('original-request',['existing entry'],()=>old.addEntry({customerId:c.id,type:'udhaar',amount:40.25}));
    old.changeEntry(e.id,'edit',{version:1,amount:40.75,reason:'Recorded correction'});
    old.setProfile({shop:'Migration shop'});old.claimDelivery(c.id,'2026-01-01');
    old.sql.exec('DROP TABLE stock_lots; DROP TABLE business_events; DROP TABLE products; DROP TABLE workspace; PRAGMA user_version=1;');
    const tables=['customers','entries','history','receipts','deliveries','settings'];
    const records=db=>tables.map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
    const before=records(old.sql);
    // A conflicting object forces the DDL to fail after workspace creation.
    old.sql.exec('CREATE TABLE products (fixture INTEGER)');
    assert.throws(()=>reopen(dir),/already exists/);
    assert.equal(old.sql.prepare('PRAGMA user_version').get().user_version,1);
    assert.equal(old.sql.prepare("SELECT name FROM sqlite_schema WHERE name='workspace'").get(),undefined);
    assert.deepEqual(records(old.sql),before);
    old.sql.exec('DROP TABLE products');
    fs.writeFileSync(path.join(dir,'ledger.json'),'unused legacy source');
    const upgraded=reopen(dir);
    try {
      assert.equal(upgraded.sql.prepare('PRAGMA user_version').get().user_version,3);
      assert.deepEqual(records(upgraded.sql),before);assert.equal(upgraded.balancePaise(c.id),4075);
      assert.equal(upgraded.sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
      assert.equal(fs.readFileSync(path.join(dir,'ledger.json'),'utf8'),'unused legacy source');
    } finally {upgraded.close();}
  } finally {old.close();}
});

test('scheduled worker verifies signed archives, coalesces ticks, rechecks after restart and replaces unreadable generations',async t=>{
  const dir=directory(t),events=[],log=(event,fields)=>events.push({event,...fields});
  const env={DATA_DIR:dir,SHOP_ID:'one',SHOP_BACKUP_KEY:randomUUID(),PUBLIC_ORIGIN:'https://one.example.test',NODE_ENV:'production',SHOP_PASSWORD:randomUUID(),BACKUP_INTERVAL_HOURS:'2'};
  const {store,backups}=createApp({env,log});
  try {
    const c=store.addCustomer({name:'Temporary fixture'});
    store.once('credit',['credit'],()=>store.addEntry({customerId:c.id,type:'udhaar',amount:42.25}));
    store.commerce.commit({...store.commerce.preview({kind:'expense',amount:1.25,note:'Transport'}),requestId:'expense',confirm:true});
    const job=backups.tick();assert.equal(job,backups.tick());
    assert.equal((await job).status,'verified');
    assert.equal(backups.state().intervalHours,2);assert.equal(backups.state().status,'verified');
    const folder=path.join(dir,'verified-backups'),file=path.join(folder,fs.readdirSync(folder)[0]);
    assert.match(run(['verify',file],env),/1 customers, 1 ledger entries and 1 shop events/);
    assert.throws(()=>verify(file,{tenantId:'one',backupKey:randomUUID()}),/authentication/);
    const reopened=scheduler(store,2,log);assert.equal((await reopened.tick()).status,'current');reopened.stop();
    assert.equal(fs.readdirSync(folder).length,1);
    fs.writeFileSync(file,'{"incomplete":true}');
    const next=scheduler(store,2,log);assert.equal((await next.tick()).status,'verified');next.stop();
    assert.ok(events.some(r=>r.event==='backup_previous_invalid'));assert.equal(fs.readdirSync(folder).length,2);
    assert.equal(store.balancePaise(c.id),4225);
  } finally {backups.stop();store.close();}
});

test('a failed backup leaves the live database and unrelated files intact and reports failure',async t=>{
  const dir=directory(t),store=reopen(dir),logs=[];
  try {
    const c=store.addCustomer({name:'Temporary fixture'}),before=store.revision;
    const occupied=path.join(dir,'verified-backups');fs.writeFileSync(occupied,'keep');
    const worker=scheduler(store,1,event=>logs.push(event));
    assert.equal((await worker.tick()).status,'failed');
    assert.equal(worker.state().status,'failed');assert.deepEqual(logs,['backup_failed']);
    assert.equal(fs.readFileSync(occupied,'utf8'),'keep');assert.equal(store.revision,before);assert.ok(store.customer(c.id));
  } finally {store.close();}
});

test('structured request events omit credentials, payloads, raw URLs and customer identifiers',async t=>{
  const dir=directory(t),logs=[],password=randomUUID();
  const {server}=createApp({env:{DATA_DIR:dir,SHOP_PASSWORD:password},log:(event,fields)=>logs.push({event,...fields})});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/api/';
  try {
    const post=(route,body,cookie='')=>fetch(base+route,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const login=await post('login',{password}),cookie=login.headers.get('set-cookie').split(';')[0];
    const name='Private test contact',res=await post('customer',{name},cookie),{customer}=await res.json();
    assert.equal(res.status,200);
    await fetch(base+'not-a-route/private-text?customerId='+customer.id,{headers:{Cookie:cookie}});
    const state=await(await fetch(base+'state',{headers:{Cookie:cookie}})).json();
    const q=new URLSearchParams({revision:state.state.revision,day:state.state.today,epoch:state.config.epoch});
    const poll=await(await fetch(base+'state?'+q,{headers:{Cookie:cookie}})).json();assert.equal(poll.unchanged,true);assert.equal(poll.state,undefined);
    const line=logs.find(r=>r.requestId===res.headers.get('x-request-id'));assert.equal(line.operation,'POST /api/customer');assert.equal(line.status,200);
    assert.ok(logs.some(r=>r.operation==='unknown' && r.status===404));
    for(const secret of [password,cookie,name,customer.id,'private-text'])assert.ok(!JSON.stringify(logs).includes(secret));
  } finally {await new Promise(resolve=>server.close(resolve));}
});

test('killing a writer inside a SQLite transaction retains committed rows and rolls back its entry, audit and receipt',async t=>{
  const dir=directory(t),marker=path.join(dir,'write-open');
  const child=spawn(process.execPath,['-e',`
    const [modulePath,dir,marker]=process.argv.slice(1),{Store}=require(modulePath),fs=require('node:fs'),path=require('node:path');
    const s=new Store(path.join(dir,'ledger.json')),c=s.addCustomer({name:'Interruption test'},'test-customer');
    s.once('credit',['credit'],()=>s.addEntry({customerId:c.id,type:'udhaar',amount:100}));
    s.sql.exec('BEGIN IMMEDIATE');
    s.once('payment',['payment'],()=>s.addEntry({customerId:c.id,type:'payment',amount:40}));
    fs.writeFileSync(marker,'ready');setInterval(()=>{},1000);
  `,require.resolve('../lib/store'),dir,marker],{stdio:'ignore',windowsHide:true});
  const exit=once(child,'exit');
  try {
    for(let i=0;i<250 && !fs.existsSync(marker) && child.exitCode===null;i++)await delay(20);
    assert.ok(fs.existsSync(marker),'writer reached its uncommitted transaction');
  } finally {child.kill('SIGKILL');await exit;}
  const recovered=reopen(dir);
  try {
    assert.equal(recovered.sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    assert.equal(recovered.balancePaise('test-customer'),10000);
    assert.equal(recovered.entries().length,1);assert.equal(recovered.history().length,1);
    assert.equal(recovered.receipt('payment'),undefined);assert.ok(recovered.receipt('credit'));
    const retry=()=>recovered.once('payment',['payment'],()=>recovered.addEntry({customerId:'test-customer',type:'payment',amount:40}));
    assert.deepEqual(retry(),retry());assert.equal(recovered.balancePaise('test-customer'),6000);
  } finally {recovered.close();}
});

test('parallel HTTP servers on independent SQLite connections serialize retries and competing payments',async t=>{
  const dir=directory(t),seed=reopen(dir);
  let c,scope;
  try {c=seed.addCustomer({name:'Concurrency test'});seed.addEntry({customerId:c.id,type:'udhaar',amount:100});scope=identity(seed);}finally{seed.close();}
  const workers=[];
  async function launch() {
    const worker=new Worker(`
      const {workerData,parentPort}=require('node:worker_threads');
      const {server}=require(workerData.server).createApp({env:{DATA_DIR:workerData.dir}});
      server.listen(0,'127.0.0.1',()=>parentPort.postMessage(server.address().port));
      parentPort.once('message',()=>server.close(()=>parentPort.close()));
    `,{eval:true,workerData:{dir,server:require.resolve('../server')}});
    workers.push(worker);return (await once(worker,'message'))[0];
  }
  try {
    const ports=await Promise.all([launch(),launch()]);
    const body=(id,amount)=>({...scope,operation:{id,customerId:c.id,customerName:c.name,kind:'entry',recordedAt:Date.now(),data:{type:'payment',amount}}});
    const same=body('repeat',30);
    const send=(port,b)=>fetch('http://127.0.0.1:'+port+'/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
    const repeats=await Promise.all(Array.from({length:12},(_,i)=>send(ports[i%2],same).then(r=>r.json())));
    assert.ok(repeats.every(r=>r.ok));assert.equal(new Set(repeats.map(r=>r.result.id)).size,1);
    const competing=await Promise.all(ports.map((p,i)=>send(p,body('competitor-'+i,50))));
    assert.deepEqual(competing.map(r=>r.status).sort(),[200,409]);
  } finally {await Promise.all(workers.map(async w=>{const end=once(w,'exit');w.postMessage('stop');await end;}));}
  const audit=reopen(dir);
  try {assert.equal(audit.balancePaise(c.id),2000);assert.equal(audit.entries().length,3);assert.equal(audit.history().length,3);}
  finally {audit.close();}
});
