'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {configuration}=require('./lib/access');
const v=require('./lib/validate');

const secretFields=['ANTHROPIC_API_KEY','LLM_MODEL','WHATSAPP_TOKEN','WHATSAPP_PHONE_NUMBER_ID','WHATSAPP_TEMPLATE'];
function canonicalDir(value) {
  const dir=path.resolve(value);
  if(fs.existsSync(dir))return fs.realpathSync.native(dir);
  return path.join(canonicalDir(path.dirname(dir)),path.basename(dir));
}
function within(a,b) {
  const rel=path.relative(a,b);
  return rel==='' || (!rel.startsWith('..'+path.sep) && rel!=='..' && !path.isAbsolute(rel));
}
function plan(file,env=process.env) {
  const registry=JSON.parse(fs.readFileSync(file,'utf8'));
  v.check(Array.isArray(registry.shops) && registry.shops.length>0,'Configure at least one shop.');
  const plans=[],ids=new Set(),hosts=new Set(),ports=new Set(),passwords=new Set(),keys=new Set();
  for(const spec of registry.shops) {
    const shopId=v.id(spec.shopId),dir=canonicalDir(path.resolve(path.dirname(file),v.string(spec.dataDir,'private data directory',500)));
    const passwordKey=v.string(spec.passwordEnv,'password variable',100);
    const signingKey=env[v.string(spec.backupKeyEnv,'backup key variable',100)];
    v.check(typeof signingKey==='string' && signingKey.length>=32 && !keys.has(signingKey),'Each shop needs a distinct backup signing key of at least 32 characters.');
    keys.add(signingKey);
    const child={NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(v.integer(spec.port,'upstream port')),DATA_DIR:dir,
      SHOP_NAME:v.string(spec.name,'shop name',100),SHOP_ID:shopId,SHOP_BACKUP_KEY:signingKey,PUBLIC_ORIGIN:spec.origin,SHOP_PASSWORD:env[passwordKey] || ''};
    for(const key of ['SystemRoot','WINDIR','PATH','TMP','TEMP','TMPDIR','LANG'])if(env[key])child[key]=env[key];
    for(const [key,source] of Object.entries(spec.providerEnv || {})){
      v.check(secretFields.includes(key) && typeof source==='string' && !!env[source],'Missing or unsupported shop provider setting.');
      child[key]=env[source];
    }
    if(spec.backupHours!==undefined)child.BACKUP_INTERVAL_HOURS=String(spec.backupHours);
    const cfg=configuration(child),host=new URL(cfg.origin).hostname;
    v.check(!ids.has(shopId) && !hosts.has(host) && !ports.has(cfg.port) && !passwords.has(cfg.password),
      'Each shop needs its own identifier, HTTPS hostname, upstream port and password.');
    v.check(!plans.some(p=>within(p.DATA_DIR,dir)||within(dir,p.DATA_DIR)),'Shop data directories must be disjoint.');
    ids.add(shopId);hosts.add(host);ports.add(cfg.port);passwords.add(cfg.password);plans.push(child);
  }
  return plans;
}
function launch(file,environment=process.env) {
  const shops=plan(file,environment).map(env=>({env,child:null,timer:null,attempts:0}));
  let stopping=false,resolveStopped;
  const stopped=new Promise(resolve=>{resolveStopped=resolve;});
  const finished=()=>{if(stopping && shops.every(shop=>!shop.child))resolveStopped();};
  function start(shop) {
    const started=Date.now();
    const child=spawn(process.execPath,[path.join(__dirname,'server.js')],{env:shop.env,stdio:'inherit',windowsHide:true});
    shop.child=child;
    child.on('error',()=>console.error(JSON.stringify({time:new Date().toISOString(),event:'shop_process_failed',shopId:shop.env.SHOP_ID})));
    child.once('close',()=>{
      shop.child=null;
      if(stopping){finished();return;}
      shop.attempts=Date.now()-started>=60000?0:Math.min(6,shop.attempts+1);
      const retryMs=Math.min(60000,1000*2**shop.attempts);
      console.error(JSON.stringify({time:new Date().toISOString(),event:'shop_restarting',shopId:shop.env.SHOP_ID,retryMs}));
      shop.timer=setTimeout(()=>start(shop),retryMs);
    });
  }
  for(const shop of shops)start(shop);
  return {stop(){
    if(!stopping){
      stopping=true;
      for(const shop of shops){clearTimeout(shop.timer);shop.child?.kill('SIGTERM');}
      finished();
    }
    return stopped;
  }};
}
if(require.main===module){
  try{
    v.check(process.argv[2] || process.env.SHOPS_FILE,'Supply a private shop registry file.');
    const fleet=launch(path.resolve(process.argv[2] || process.env.SHOPS_FILE));
    process.once('SIGTERM',fleet.stop);process.once('SIGINT',fleet.stop);
  }
  catch(e){console.error(e instanceof v.AppError?e.message:'Cannot load the shop registry.');process.exitCode=1;}
}
module.exports={plan,launch};
