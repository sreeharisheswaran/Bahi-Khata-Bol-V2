'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { plan } = require('../fleet');
const { createApp } = require('../server');
const { Store } = require('../lib/store');

function registry(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'bol-fleet-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const env = {}, shops = ['north','south'].map((shopId,i) => {
    const passwordEnv = shopId+'_password', backupKeyEnv = shopId+'_key';
    env[passwordEnv] = randomBytes(24).toString('hex');
    env[backupKeyEnv] = randomBytes(32).toString('hex');
    return {shopId,name:shopId,origin:'https://'+shopId+'.example.test',port:3101+i,dataDir:shopId,passwordEnv,backupKeyEnv};
  });
  const build = () => {
    const file = path.join(root,'registry.json');
    fs.writeFileSync(file,JSON.stringify({shops}));
    return plan(file,env);
  };
  return {env,shops,build};
}
test('a fleet requires disjoint storage, credentials, hosts and ports and limits secret inheritance', t => {
  const {env,shops,build} = registry(t);
  env.WHATSAPP_TOKEN = randomBytes(12).toString('hex');
  env.NORTH_TOKEN = randomBytes(12).toString('hex');
  shops[0].providerEnv = {WHATSAPP_TOKEN:'NORTH_TOKEN'};
  const [north,south] = build();
  assert.equal(north.WHATSAPP_TOKEN,env.NORTH_TOKEN);
  assert.equal(south.WHATSAPP_TOKEN,undefined);
  assert.equal(north.south_password,undefined);
  for (const patch of [{shopId:'north'},{dataDir:'north/subdir'},{dataDir:'north'},
    {origin:shops[0].origin},{origin:'http://south.example.test'},{port:3101},
    {passwordEnv:shops[0].passwordEnv},{backupKeyEnv:shops[0].backupKeyEnv},{providerEnv:{DATA_DIR:'NORTH_TOKEN'}}]) {
    const original=shops[1];
    shops[1]={...original,...patch};
    assert.throws(build);
    shops[1]=original;
  }
});

function call(app,route,body,headers={}) {
  return new Promise((resolve,reject) => {
    const req = http.request({hostname:'127.0.0.1',port:app.port || app.server.address().port,path:'/api/'+route,
      method:body===undefined?'GET':'POST',headers:{Host:new URL(app.config.origin).host,
        'Content-Type':'application/json',Cookie:app.cookie || '',...headers}}, res => {
      const chunks=[];
      res.on('data',chunk=>chunks.push(chunk));
      res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(Buffer.concat(chunks)),headers:res.headers}));
      res.on('error',reject);
    });
    req.on('error',reject);
    req.end(body===undefined?undefined:JSON.stringify(body));
  });
}
test('two authenticated shop servers isolate accounts, sessions, reports, operations and signed recovery',async t=>{
  const {build}=registry(t);
  const [north,south]=build().map(env=>createApp({env}));
  try {
    for(const app of [north,south]) {
      await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
      assert.equal((await call(app,'state')).status,401);
      const login=await call(app,'login',{password:app.config.password});
      assert.equal(login.status,200);
      assert.match(login.headers['set-cookie'][0],/HttpOnly.*SameSite=Strict.*Secure/);
      app.cookie=login.headers['set-cookie'][0].split(';')[0];
    }
    assert.equal((await call(south,'login',{password:north.config.password})).status,401);
    assert.equal((await call(south,'state',undefined,{Cookie:north.cookie})).status,401);
    assert.equal((await call(north,'state',undefined,{Host:'south.example.test'})).status,403);
    assert.equal((await call(north,'state',undefined,{Host:'localhost'})).status,403);
    assert.equal((await call(north,'health',undefined,{Host:'localhost'})).status,200);
    assert.equal((await call(north,'settings',{shop:'Changed'},{Origin:south.config.origin})).status,403);
    const {customer:c}= (await call(north,'customer',{name:'North account'})).data;
    const {entry}= (await call(north,'transactions',{requestId:'invoice-one',type:'udhaar',amount:41,customerId:c.id})).data;
    assert.equal((await call(south,'customer?id='+c.id)).status,404);
    assert.equal((await call(south,'audit?id='+entry.id)).status,404);
    assert.equal((await call(south,'report?customerId='+c.id)).status,404);
    assert.equal((await call(south,'transactions',{requestId:'invoice-one',type:'payment',amount:1,customerId:c.id})).status,404);
    const profile=(await call(north,'settings',{shop:'North books'})).data.config;
    assert.equal((await call(south,'sync',{shopId:profile.shopId,epoch:profile.epoch,operation:{kind:'create',id:'dev',customerId:'person',recordedAt:Date.now(),data:{name:'Device contact'}}})).status,403);
    const data={kind:'product',productId:'north-rice',name:'Rice',sku:'RICE',unit:'kg',threshold:1};
    const preview=(await call(north,'business/preview',{data})).data;
    assert.equal((await call(north,'business',{...preview,requestId:'rice-setup',confirm:true})).status,200);
    assert.deepEqual((await call(south,'business')).data.products,[]);
    assert.equal((await call(south,'report')).data.report.closing,0);
    assert.equal((await call(south,'state')).data.config.shop,'south');
    const backup=(await call(north,'backup')).data;
    assert.match(backup.signature,/^[a-f0-9]{64}$/);
    const restore=(app,archive)=>call(app,'restore',{confirm:'RESTORE',revision:app.store.revision,backup:archive});
    for(const archive of [backup,{...backup,shopId:'south'},{...backup,shopId:'south',signature:undefined}])
      assert.equal((await restore(south,archive)).status,403);
    assert.equal((await restore(north,{...backup,customers:[]})).status,403);
    assert.equal((await call(south,'backup')).data.entries.length,0);
    assert.equal((await call(north,'settings',{shop:'Renamed shop'})).status,200);
    const restored=await restore(north,backup);
    assert.equal(restored.status,200);
    assert.equal(restored.data.config.shop,'North books');
    assert.notEqual(restored.data.config.epoch,profile.epoch);
    assert.equal(restored.data.state.total,41);
    assert.equal((await call(north,'business')).data.products[0].id,'north-rice');
    const file=path.join(north.store.dir,'ledger.json');
    assert.throws(()=>new Store(file,{tenantId:'south',backupKey:south.config.backupKey}),/identity/);
    assert.throws(()=>new Store(file),/identity/);
  } finally {
    await Promise.all([north,south].map(app=>new Promise(resolve=>app.server.close(resolve))));
  }
});

test('independent shop processes fence companion sessions, receipts, reports and briefings',async t=>{
  const {spawn}=require('node:child_process'),{once}=require('node:events'),{setTimeout:delay}=require('node:timers/promises');
  const configs=registry(t).build(),children=[],apps=[];
  try{
    for(const env of configs){
      const marker=path.join(path.dirname(env.DATA_DIR),env.SHOP_ID+'.port');
      const child=spawn(process.execPath,['-e',`
        const app=require(process.argv[1]).createApp();
        app.server.listen(0,'127.0.0.1',()=>require('node:fs').writeFileSync(process.argv[2],String(app.server.address().port)));
      `,require.resolve('../server'),marker],{env,stdio:'ignore',windowsHide:true});
      await once(child,'spawn');children.push({child,end:once(child,'exit')});
      for(let i=0;i<250 && !fs.existsSync(marker) && child.exitCode===null;i++)await delay(20);
      assert.ok(fs.existsSync(marker),'shop process started');
      const app={port:Number(fs.readFileSync(marker,'utf8')),config:{origin:env.PUBLIC_ORIGIN}};
      assert.equal((await call(app,'counter/brief')).status,401);
      const login=await call(app,'login',{password:env.SHOP_PASSWORD});assert.equal(login.status,200);
      app.cookie=login.headers['set-cookie'][0].split(';')[0];app.scope=(await call(app,'state')).data.config;apps.push(app);
    }
    const [north,south]=apps;
    const c=(await call(north,'customer',{name:'Process test'})).data.customer;
    const operation={id:'counter-request',kind:'entry',customerId:c.id,customerName:c.name,counterMode:'fast',
      recordedAt:Date.now(),data:{amount:120.25,type:'udhaar'}};
    const body={shopId:north.scope.shopId,epoch:north.scope.epoch,operation};
    const ack=await call(north,'sync',body);assert.equal(ack.status,200);assert.equal(ack.data.result.amount,120.25);
    assert.equal((await call(south,'sync',body)).status,403);
    const query=app=>new URLSearchParams({shopId:app.scope.shopId,epoch:app.scope.epoch,id:operation.id});
    const receipt=await call(north,'counter/receipt?'+query(north));assert.equal(receipt.data.entry.id,ack.data.result.id);
    assert.equal(receipt.data.entry.transcript,undefined);assert.equal((await call(south,'counter/receipt?'+query(north))).status,403);
    assert.equal((await call(south,'counter/receipt?'+query(south))).data.found,false);
    assert.equal((await call(north,'counter/receipt?'+query(north),undefined,{Cookie:south.cookie})).status,401);
    assert.equal((await call(north,'counter/brief')).data.credit,120.25);assert.equal((await call(south,'counter/brief')).data.credit,0);
    const stale={shopId:north.scope.shopId,epoch:'prior-generation'};
    assert.equal((await call(north,'report?'+new URLSearchParams(stale))).status,409);
    assert.equal((await call(north,'insights',{question:'Monthly summary',...stale})).status,409);
    assert.equal((await call(north,'remind',{id:c.id,...stale})).status,409);
  }finally{
    await Promise.all(children.map(async({child,end})=>{if(child.exitCode===null)child.kill();await end;}));
  }
});
