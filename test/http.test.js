'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const { createApp }=require('../server'),{ configuration }=require('../lib/access');

async function fixture(t,env={},options={}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-http-'));
  const {server,store}=createApp({env:{DATA_DIR:dir,...env},llm:async()=>null,...options});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true});});
  const call=async(route,body,headers={})=>{
    const res=await fetch(base+'/api/'+route,body===undefined?{headers}:{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
    const data=await res.json();return {res,data,code:res.status};
  };
  return {dir,store,base,call};
}
test('all workspace assets and health load with the expected MIME types and browser protections',async t=>{
  const {base,call}=await fixture(t);
  for(const p of ['/','/index.html','/icons.js','/app.js','/components.js','/accounts.js','/reports.js','/voice.js','/pdf.js','/language.js','/mark.svg','/style.css']){
    const r=await fetch(base+p);assert.equal(r.status,200,p);assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.ok((await r.text()).length>50);
  }
  assert.deepEqual((await call('health')).data,{ok:true});assert.equal((await fetch(base+'/server.js')).status,404);
  assert.equal((await call('unknown')).code,404);assert.equal((await fetch(base+'/style.css',{method:'HEAD'})).status,200);
  assert.equal((await fetch(base+'/',{method:'POST'})).status,404);
});
test('conversation endpoint accepts only non-financial text and uses the local fallback without a key',async t=>{
  const old=process.env.ANTHROPIC_API_KEY;delete process.env.ANTHROPIC_API_KEY;
  t.after(()=>{if(old==null)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=old;});
  const {call,base}=await fixture(t);
  const ok=await call('conversation',{text:'Hello Bahi, how are you?',lang:'en'});
  assert.equal(ok.code,200);assert.equal(ok.data.provider,'local');assert.equal(ok.data.reply,null);
  assert.equal((await call('conversation',{text:'Ramesh paid 200'})).code,400);
  assert.equal((await fetch(base+'/intelligence.js')).status,200);
});
test('paged ledger filters, stale contact edits and repeat customer submissions behave consistently',async t=>{
  const {call}=await fixture(t);
  const args={name:'Alpha Customer',requestId:'create-person'};
  const a=await call('customer',args),repeated=await call('customer',args);assert.equal(a.data.customer.id,repeated.data.customer.id);
  const id=a.data.customer.id;
  for(let i=0;i<3;i++)await call('transactions',{customerId:id,type:'udhaar',amount:i+1,requestId:'entry-'+i,transcript:'invoice '+i});
  const page=(await call('transactions?page=2&pageSize=1&type=udhaar&status=active&search=ALPHA')).data;
  assert.deepEqual([page.page,page.pages,page.total,page.entries[0].amount],[2,3,3,2]);
  assert.equal((await call('transactions?page=1&search=invoice%202')).data.total,1);
  assert.equal((await call('transactions?page=1&pageSize=101')).code,422);
  assert.equal((await call('customer',{id,name:'Old form',expectedRevision:a.data.state.revision})).code,409);
});
test('customer, transaction, history and reporting endpoints share balances and idempotency',async t=>{
  const {call,base}=await fixture(t);
  const a=await call('customer',{name:'QA Customer',lang:'mr',phone:'9999999999'});assert.equal(a.code,200);const c=a.data.customer;
  assert.equal(c.phone,'+919999999999');assert.equal((await call('customer',{id:c.id,name:'Q Customer'})).data.customer.name,'Q Customer');
  assert.equal((await call('customers')).data.customers.length,1);
  const args={requestId:'new-entry',customerId:c.id,type:'udhaar',amount:'100.25',due:'2026-01-01'};
  const [first,second]=await Promise.all([call('transactions',args),call('transactions',args)]);
  assert.equal(first.data.entry.id,second.data.entry.id);const e=first.data.entry;
  assert.equal((await call('transactions',{...args,amount:'101'})).code,409);
  assert.equal((await call('transactions',{...args,requestId:'pay',type:'payment',amount:10,due:null})).code,200);
  assert.equal((await call('customer?id='+c.id)).data.customer.balance,90.25);
  assert.equal((await call('transactions?customerId='+c.id)).data.entries.length,2);
  assert.equal((await call('transaction',{id:e.id,action:'edit',version:1,amount:120.25,reason:'Invoice corrected'})).code,200);
  assert.equal((await call('audit?id='+e.id)).data.history.length,2);
  const r=(await call('report?period=all&customerId='+c.id)).data.report;assert.deepEqual([r.credit,r.payment,r.closing],[120.25,10,110.25]);
  const download=await fetch(base+'/api/report.csv?period=all&customerId='+c.id);
  assert.match(download.headers.get('content-disposition'),/attachment/);assert.match(await download.text(),/110\.25/);
  assert.equal((await call('state')).data.state.total,110.25);
});
test('direct entry and contact forms carrying an old restore generation require a fresh review',async t=>{
  const {call}=await fixture(t),c=(await call('customer',{name:'Original'})).data.customer;
  const original=(await call('state')).data,backup=(await call('backup')).data;
  await call('restore',{backup,revision:original.state.revision,confirm:'RESTORE'});
  const scope={shopId:original.config.shopId,epoch:original.config.epoch};
  assert.equal((await call('transactions',{...scope,customerId:c.id,type:'udhaar',amount:2,requestId:'old-form'})).code,409);
  assert.equal((await call('customer',{...scope,id:c.id,name:'Stale contact'})).code,409);
  const {state}= (await call('state')).data;assert.equal(state.total,0);assert.equal(state.customers[0].name,'Original');
});
test('voice endpoint previews, confirms, replays safely and returns localized balances',async t=>{
  const {call}=await fixture(t);
  let r=(await call('command',{text:'Ravikku ௨௦௦ ezhuthu',lang:'ta'})).data;assert.equal(r.state.total,0);assert.equal(r.pending.missing,'confirm');
  const b={text:'ஆம்',lang:'ta',pending:r.pending};r=(await call('command',b)).data;assert.equal(r.entry.amount,200);
  assert.equal((await call('command',b)).data.state.total,200);
  assert.match((await call('command',{text:'இன்னைக்கு எவ்வளவு பாக்கி?',lang:'ta'})).data.say,/200/);
});
test('reminder endpoints exclude settled accounts, preview locally and deduplicate explicit API sends',async t=>{
  let sends=0;const {call}=await fixture(t,{}, {reminders:{config:()=>({whatsapp:'enabled',template:true}),send:async()=>{sends++;return {sent:true};}}});
  const c=(await call('customer',{name:'QA',phone:'9999999999',lang:'pa'})).data.customer;
  assert.equal((await call('remind',{id:c.id})).code,409);assert.equal((await call('reminders')).data.due.length,0);
  await call('transactions',{requestId:'late',customerId:c.id,type:'udhaar',amount:100,due:'2020-01-01'});
  assert.equal((await call('reminders')).data.due.length,1);const r=await call('remind',{id:c.id});
  assert.match(r.data.reminder.text,/ਬਾਕੀ/);assert.equal(sends,0);
  assert.equal((await call('reminders/send',{id:c.id})).code,409);await call('customer',{id:c.id,consent:true});
  assert.equal((await call('reminders/send',{id:c.id})).data.delivery.status,'accepted');
  assert.equal((await call('reminders/send',{id:c.id})).code,409);assert.equal(sends,1);assert.equal((await call('reminders')).data.deliveries.length,1);
});
test('shop configuration, download and restore require a current revision and keep a recovery file',async t=>{
  const {call,dir}=await fixture(t);const c=(await call('customer',{name:'Original'})).data.customer;
  assert.equal((await call('settings',{shop:'A shop',lang:'pa'})).data.config.shop,'A shop');
  const {data:backup,res}=await call('backup');assert.match(res.headers.get('content-disposition'),/attachment/);
  const changed=await call('customer',{id:c.id,name:'Edited'}),revision=changed.data.state.revision;
  assert.equal((await call('restore',{backup,revision,confirm:'NO'})).code,422);
  assert.equal((await call('restore',{backup,revision:revision-1,confirm:'RESTORE'})).code,409);
  const r=await call('restore',{backup,revision,confirm:'RESTORE'});
  assert.equal(r.data.state.customers[0].name,'Original');assert.equal(JSON.parse(fs.readFileSync(path.join(dir,r.data.recoveryFile))).customers[0].name,'Edited');
});
test('demo seed and reset only affect the explicitly isolated demo store',async t=>{
  const live=await fixture(t);
  for(const action of ['seed','reset'])assert.equal((await live.call('demo/'+action,{})).code,403);
  const demo=await fixture(t,{DEMO_MODE:'1'});assert.equal((await demo.call('demo/seed',{})).data.state.customerCount,6);
  assert.ok(fs.existsSync(path.join(demo.dir,'demo','ledger.sqlite')));assert.equal(fs.existsSync(path.join(demo.dir,'ledger.sqlite')),false);
  assert.equal((await demo.call('demo/reset',{})).data.state.customerCount,0);
});
test('invalid inputs, content types, oversized bodies and missing resources produce safe HTTP errors',async t=>{
  const {base,call}=await fixture(t);const customer=(await call('customer',{name:'One'})).data.customer;
  for(const [route,body,expected] of [
    ['customer',{name:' '},422],['customer',{name:'A',phone:'abc'},422],['customer',{id:'missing',lang:'hi'},404],
    ['command',{text:34},422],['customer',{id:customer.id,lang:'xx'},422],['settings',{autoRemind:'on'},422],
    ['transactions',{requestId:'a',customerId:customer.id,type:'udhaar',amount:1.001},422],
    ['transactions',{requestId:'b',customerId:customer.id,type:'payment',amount:1},409],
    ['transactions',{requestId:'c',customerId:customer.id,type:'udhaar',amount:1,due:'2026-02-30'},422],
    ['audit?id=missing',undefined,404],['report?period=invalid',undefined,422],['report?customerId=missing',undefined,404],
    ['command',{text:'x'.repeat(17000)},413],['restore',{backup:{}},422],
  ]){const r=await call(route,body);assert.equal(r.code,expected,route);assert.equal(r.data.ok,false);assert.ok(!('stack' in r.data));}
  for(const [content,type,code] of [['{','application/json',400],['null','application/json',400],['[]','application/json',400],['text','text/plain',415]]){
    const r=await fetch(base+'/api/command',{method:'POST',headers:{'content-type':type},body:content});assert.equal(r.status,code);
  }
  assert.equal((await call('state')).data.state.total,0);
});
test('password sessions protect private endpoints and exports, enforce same-origin writes and expire on logout',async t=>{
  const password=require('node:crypto').randomUUID(),{call,base}=await fixture(t,{SHOP_PASSWORD:password});
  assert.equal((await call('session')).data.authenticated,false);assert.equal((await call('state')).code,401);
  assert.equal((await call('backup')).code,401);assert.equal((await fetch(base+'/api/report.csv')).status,401);
  assert.equal((await call('login',{password:'incorrect'})).code,401);
  const login=await call('login',{password});assert.equal(login.code,200);const header=login.res.headers.get('set-cookie');
  assert.match(header,/HttpOnly/);assert.match(header,/SameSite=Strict/);const cookie=header.split(';')[0];
  assert.equal((await call('session',undefined,{cookie})).data.authenticated,true);
  assert.equal((await call('settings',{shop:'test'},{cookie,origin:'https://another.example'})).code,403);
  assert.equal((await call('settings',{shop:'test'},{cookie,origin:base})).code,200);
  assert.equal((await call('logout',{},{cookie})).code,200);assert.equal((await call('state',undefined,{cookie})).code,401);
  const health=await call('health');assert.deepEqual(Object.keys(health.data),['ok']);
});
test('production configuration, trusted hosts, secure cookies and sign-in rate limits are enforced',async t=>{
  assert.throws(()=>configuration({HOST:'0.0.0.0'}),/SHOP_PASSWORD/);assert.throws(()=>configuration({NODE_ENV:'production',SHOP_PASSWORD:'1234567890123456'}),/PUBLIC_ORIGIN/);
  const password=require('node:crypto').randomUUID(),{call}=await fixture(t,{SHOP_PASSWORD:password,PUBLIC_ORIGIN:'https://shop.example',NODE_ENV:'production'});
  const ok=await call('login',{password});assert.match(ok.res.headers.get('set-cookie'),/Secure/);assert.match(ok.res.headers.get('strict-transport-security'),/max-age/);
  for(let i=0;i<9;i++)assert.equal((await call('login',{password:'wrong'})).code,401);
  assert.equal((await call('login',{password})).code,429);
  const { access }=require('../lib/access');assert.throws(()=>access(configuration({})).verifyOrigin({headers:{host:'unknown.example'},method:'GET'}),/host/);
});
