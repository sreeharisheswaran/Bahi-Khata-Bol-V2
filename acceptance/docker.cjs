'use strict';
// Exercise the release image using a unique Compose project and a disposable named volume.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const net=require('node:net');
const os=require('node:os');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {spawn}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');

async function check() {
  const portProbe=net.createServer();
  await new Promise((resolve,reject)=>portProbe.once('error',reject).listen(0,'127.0.0.1',resolve));
  const port=portProbe.address().port;await new Promise(r=>portProbe.close(r));
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-container-')),root=path.resolve(__dirname,'..');
  const project='bol-check-'+randomUUID(),overlay=path.join(dir,'volume.yml'),envFile=path.join(dir,'empty.env');
  fs.writeFileSync(overlay,'services:\n  app:\n    volumes:\n      - scratch:/app/data\nvolumes:\n  scratch: {}\n');
  fs.writeFileSync(envFile,'');
  const env={...process.env,PORT:String(port),SHOP_DATA_PATH:dir,NODE_ENV:'development',SHOP_PASSWORD:randomUUID(),PUBLIC_ORIGIN:'',
    SHOP_ID:'',SHOP_BACKUP_KEY:'',BACKUP_INTERVAL_HOURS:'0',DEMO_MODE:'0',WHATSAPP_TOKEN:'',WHATSAPP_PHONE_NUMBER_ID:'',WHATSAPP_TEMPLATE:'',ANTHROPIC_API_KEY:''};
  const compose=args=>new Promise((resolve,reject)=>{
    const child=spawn('docker',['compose','--project-name',project,'--env-file',envFile,'-f',path.join(root,'docker-compose.yml'),'-f',overlay,...args],
      {cwd:root,env,stdio:'inherit',windowsHide:true});
    child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error('Compose '+args[0]+' failed.')));
  });
  let attempted=false,cookie='',failure;
  const call=async(route,body)=>{
    const res=await fetch('http://127.0.0.1:'+port+'/api/'+route,{method:body===undefined?'GET':'POST',
      headers:{Cookie:cookie,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
    assert.equal(res.status,200,route);
    if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
    return res.json();
  };
  async function ready(){
    for(let i=0;i<100;i++){try{if((await call('health')).ok)return;}catch{}await delay(300);}
    throw Error('Container did not reach HTTP readiness.');
  }
  try{
    await compose(['config','--quiet']);
    attempted=true;await compose(['up','--build','-d']);await ready();
    await call('login',{password:env.SHOP_PASSWORD});const c=(await call('customer',{name:'Container acceptance'})).customer;
    const data={customerId:c.id,type:'udhaar',amount:'36.15',requestId:randomUUID()};
    const first=(await call('transactions',data)).entry;
    await compose(['restart','app']);await ready();await call('login',{password:env.SHOP_PASSWORD});
    assert.equal((await call('transactions',data)).entry.id,first.id);
    assert.equal((await call('state')).state.total,36.15);assert.equal((await call('backup')).history.length,1);
    console.log('Container health, login, posting, restart, receipt replay and backup passed.');
  } catch(error){failure=error;throw error;}
  finally{
    try{if(attempted)await compose(['down','--volumes','--rmi','local']);}
    catch(error){if(!failure)throw error;console.error('Cleanup of the disposable Compose project also failed.');}
    finally{fs.rmSync(dir,{recursive:true,force:true});}
  }
}
check().catch(e=>{console.error(e.message);process.exitCode=1;});
