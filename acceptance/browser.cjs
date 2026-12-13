'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const {createApp}=require('../server');
const {istToday}=require('../lib/parser');

async function until(check,label,ms=12000) {
  const end=Date.now()+ms;
  do{const value=await check();if(value)return value;await delay(80);}while(Date.now()<end);
  throw Error('Timed out waiting for '+label);
}
async function connect(url) {
  const socket=new WebSocket(url),pending=new Map();let serial=0;
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=()=>reject(Error('Browser debugging connection failed.'));});
  socket.onmessage=e=>{
    const msg=JSON.parse(e.data),request=pending.get(msg.id);if(!request)return;
    pending.delete(msg.id);clearTimeout(request.timer);
    if(msg.error)request.reject(Error(msg.error.message));else request.resolve(msg.result);
  };
  socket.onclose=()=>{for(const r of pending.values()){clearTimeout(r.timer);r.reject(Error('Browser tab closed.'));}pending.clear();};
  return {close:()=>socket.close(),send:(method,params={})=>new Promise((resolve,reject)=>{
    const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('Browser did not answer '+method));},15000);
    pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));
  })};
}

// These helpers only run in the isolated acceptance tab, through the debugging protocol.
function controls() {
  const root=selector=>document.querySelector(selector || '#main');
  window.qa={
    click(text,selector){const b=[...root(selector).querySelectorAll('button')].find(n=>n.textContent.trim()===text);b.click();},
    fill(text,value,selector){const l=[...root(selector).querySelectorAll('label')].find(n=>n.querySelector('span')?.textContent===text);
      const input=l.querySelector('input,select');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));},
    submit(selector){root(selector).querySelector('form').requestSubmit();},
    tell(text){const f=root().querySelector('.counter-composer');f.querySelector('input').value=text;f.requestSubmit();},
    shown(text){return !!root()?.textContent.includes(text);}
  };
}
function validPort(value) {
  const port=Number(value);assert.ok(Number.isInteger(port) && port>=1 && port<=65535,'Supply a valid loopback TCP port.');return port;
}
async function run() {
  const external=process.env.BROWSER_DEBUG_PORT;
  if(!external && !process.env.BROWSER_BIN)throw Error('Set BROWSER_BIN to a Chrome or Edge executable, or BROWSER_DEBUG_PORT to a loopback debugging port.');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-browser-'));
  let child,childExit,app,client,tab,debugBase;
  async function start(port,seeded=false) {
    app=createApp({env:{DATA_DIR:path.join(dir,seeded?'seeded-practice':'shop'),DEMO_MODE:'1'}});
    if(seeded)app.store.seedDemo(istToday());
    await new Promise((resolve,reject)=>app.server.once('error',reject).listen(port,'127.0.0.1',resolve));
    return app.server.address().port;
  }
  async function stop() {
    if(app?.server.listening)await new Promise(resolve=>{app.server.close(resolve);app.server.closeAllConnections();});app=null;
  }
  try {
    const shopPort=await start(process.env.BROWSER_TEST_PORT?validPort(process.env.BROWSER_TEST_PORT):0);
    let port;
    if(external)port=validPort(external);
    else {
      const profile=path.join(dir,'profile'),log=path.join(dir,'browser.log'),fd=fs.openSync(log,'w');
      try{child=spawn(process.env.BROWSER_BIN,['--headless','--disable-gpu','--no-first-run','--disable-background-networking',
        '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore',fd,fd],windowsHide:true});}
      finally{fs.closeSync(fd);}
      await once(child,'spawn');childExit=once(child,'exit');
      const portFile=path.join(profile,'DevToolsActivePort');
      port=await until(()=>{
        if(child.exitCode!==null){
          const denied=/access is denied|permission denied|拒绝访问|0x5\b/i.test(fs.readFileSync(log,'utf8'));
          throw Error('Browser exited before opening its debugging port (code '+child.exitCode+').'+(denied?' The browser log reports an OS access denial.':''));
        }
        return fs.existsSync(portFile) && Number(fs.readFileSync(portFile,'utf8').split('\n')[0]);
      },'browser startup');
    }
    debugBase='http://127.0.0.1:'+port;
    tab=await(await fetch(debugBase+'/json/new?about%3Ablank',{method:'PUT',signal:AbortSignal.timeout(5000)})).json();
    client=await connect(tab.webSocketDebuggerUrl);
    const send=client.send,js=async expression=>{
      const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);return r.result.value;
    };
    const wait=expr=>until(()=>js(expr),expr);
    const action=(method,...args)=>js('qa.'+method+'('+args.map(v=>JSON.stringify(v)).join(',')+')');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument',{source:'('+controls.toString()+')()'});
    const origin='http://127.0.0.1:'+shopPort;
    await send('Page.navigate',{url:origin});
    await wait('window.qa && !!document.querySelector("#counter-companion .counter-orb")');
    assert.equal(await js('document.querySelector(".counter-phase").textContent'),'Ready');
    await js('document.querySelector(".counter-dashboard").click()');await wait('qa.shown("Business overview")');
    await js('location.hash="device"');
    await wait('window.qa && qa.shown("Enable offline access")');
    await wait('!!navigator.serviceWorker.controller');
    const manifest=await send('Page.getAppManifest');assert.equal(manifest.errors.length,0);assert.equal(JSON.parse(manifest.data).display,'standalone');
    const install=await send('Page.getInstallabilityErrors');assert.deepEqual(install.installabilityErrors,[]);
    const pass='Acceptance outbox passphrase',name='मीना · ਪੰਜਾਬੀ · தமிழ்';
    await action('fill','Device passphrase',pass);await action('submit');await wait('qa.shown("Sync queue")');
    await stop();await send('Page.reload');await wait('window.qa && qa.shown("Unlock outbox")');
    const unlock=async()=>{await action('fill','Device passphrase',pass);await action('submit');await wait('qa.shown("Sync queue")');};
    await unlock();await action('click','Add customer');await action('fill','Customer name',name,'#dialog');await action('submit','#dialog');
    await wait('qa.shown("1 awaiting acknowledgement")');
    const id=await js('document.querySelector("#main select").value');
    for(const [type,amount,n] of [['udhaar','125.50',2],['payment','25.25',3]]){
      await action('click','New entry');await action('fill','Customer',id,'#dialog');await action('fill','Entry type',type,'#dialog');
      await action('fill','Amount (₹)',amount,'#dialog');await action('submit','#dialog');await wait('qa.shown("'+n+' awaiting acknowledgement")');
    }
    const encrypted=await js('(async()=>{const m=await import("/vault.js");const row=await m.indexedStorage(indexedDB).read();return row.format==="bol-device-1" && !!row.cipher && !JSON.stringify(row).includes("मीना");})()');
    assert.equal(encrypted,true);await send('Page.reload');await wait('window.qa && qa.shown("Unlock outbox")');
    await unlock();await wait('qa.shown("3 awaiting acknowledgement")');
    await start(shopPort);assert.equal(app.store.customers().length,0);
    await js('window.dispatchEvent(new Event("online"))');await wait('qa.shown("All device entries have been acknowledged")');
    assert.equal(app.store.balancePaise(id),10025);assert.equal(app.store.history().length,2);
    await action('click','Sync now');await wait('!document.querySelector("#main button[data-busy]")');assert.equal(app.store.entries().length,2);
    if(!external)await send('Emulation.setDeviceMetricsOverride',{width:360,height:740,deviceScaleFactor:2,mobile:true});
    await action('click','View account');assert.equal(await js('document.querySelector("#dialog-title").textContent'),name);
    assert.ok(await js('document.documentElement.scrollWidth<=window.innerWidth'));
    await send('DOM.enable');await send('CSS.enable');
    const doc=await send('DOM.getDocument'),node=await send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#dialog-title'});
    const fonts=await send('CSS.getPlatformFontsForNode',{nodeId:node.nodeId});
    assert.ok(fonts.fonts.some(f=>f.glyphCount>0));
    await js('document.querySelector("#dialog").close();location.hash="counter"');await wait('!!document.querySelector(".counter-composer")');
    await action('tell','Rekha ke naam 20 likh');await wait('!document.querySelector(".counter-review").hidden');
    assert.equal(app.store.customers().length,1);
    assert.ok(await js('document.documentElement.scrollWidth<=window.innerWidth'));
    await action('click','Confirm','.counter-review');await wait('qa.shown("Server confirmed")');
    const account=app.store.customers().find(c=>c.name==='Rekha');assert.equal(app.store.balancePaise(account.id),2000);
    await action('click','Undo this entry','.conversation-list');await wait('!document.querySelector(".counter-review").hidden');
    await action('click','Confirm','.counter-review');await until(()=>app.store.balancePaise(account.id)===0,'pinned undo');
    await wait('!document.querySelector(".counter-send").disabled');
    await action('tell','Sharma ji ke naam 500 rupaye udhaar likh do.');
    await wait('!document.querySelector(".counter-review").hidden && document.querySelector(".counter-review").textContent.includes("₹500")');
    await action('click','Confirm','.counter-review');
    await until(()=>app.store.customers().some(c=>c.name==='Sharma ji' && app.store.balancePaise(c.id)===50000),'demo credit');
    const sharma=app.store.customers().find(c=>c.name==='Sharma ji');
    await wait('!document.querySelector(".counter-send").disabled');
    await action('tell','Unhone 200 rupaye de diye.');
    await wait('!document.querySelector(".counter-review").hidden && document.querySelector(".counter-review").textContent.includes("₹200") && !document.querySelector(".counter-send").disabled');
    await action('tell','Actually 250 diye the.');
    await wait('document.querySelector(".counter-review").textContent.includes("₹250") && !document.querySelector(".counter-send").disabled');
    assert.equal(app.store.entries(sharma.id).length,1,'draft correction creates no posting');
    await action('click','Confirm','.counter-review');await until(()=>app.store.balancePaise(sharma.id)===25000,'corrected partial payment');
    await wait('!document.querySelector(".counter-send").disabled');await action('tell','Ab Sharma ji ka kitna balance hai?');
    await wait('!document.querySelector(".counter-focus").hidden && document.querySelector(".counter-focus").textContent.includes("Sharma ji") && !document.querySelector(".counter-send").disabled');
    await action('tell','Kal unko payment reminder bhejna.');await wait('qa.shown("Download calendar reminder") && !document.querySelector(".counter-send").disabled');
    assert.equal(app.store.entries(sharma.id).length,2);
    await action('tell','Sharma ji ke naam 5 likh');
    await wait('!document.querySelector(".counter-review").hidden && !document.querySelector(".counter-send").disabled');
    assert.equal(app.store.balancePaise(sharma.id),25000,'fresh demo profiles review even a clear named command');
    await action('click','Cancel','.counter-review');await wait('document.querySelector(".counter-review").hidden && !document.querySelector(".counter-send").disabled');
    const viewports=external?[await js('window.innerWidth')]:[360,390,1280];
    for(const width of viewports){
      if(!external)await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<600});
      assert.ok(await js('document.documentElement.scrollWidth<=window.innerWidth'),'counter fits '+width+'px');
    }
    await js('document.querySelector(".counter-composer input").value="Unfinished practice entry";navigator.serviceWorker.dispatchEvent(new Event("controllerchange"));');
    await wait('!document.querySelector("#app-update").hidden');await action('click','Reload app','body');
    assert.equal(await js('document.querySelector(".counter-composer input").value'),'Unfinished practice entry','update preserves typed input');
    await js('document.querySelector(".counter-composer input").value=""');await action('click','Reload app','body');
    await wait('!!document.querySelector(".counter-composer") && document.querySelector("#app-update").hidden');
    assert.equal(app.store.balancePaise(sharma.id),25000);
    if(!external){
      await send('Browser.setPermission',{permission:{name:'microphone'},setting:'denied',origin});
      await js('document.querySelector(".counter-orb").click()');
      await wait('!!document.querySelector(".counter-feedback").textContent');
      assert.equal(await js('document.querySelector(".counter-composer input").disabled'),false);
    }
    const version=await send('Browser.getVersion');
    await stop();const practicePort=await start(0,true);
    await send('Page.navigate',{url:'http://127.0.0.1:'+practicePort});await wait('!!document.querySelector(".counter-composer")');
    await action('click','Voice replies on');
    const practiceCustomer=app.store.customers().find(c=>c.name==='Sharma ji');assert.equal(app.store.balancePaise(practiceCustomer.id),46000);
    await action('tell','Sharma ji ke naam 500 rupaye udhaar likh do.');
    await wait('!document.querySelector(".counter-review").hidden && !document.querySelector(".counter-send").disabled');
    await action('click','Confirm','.counter-review');await until(()=>app.store.balancePaise(practiceCustomer.id)===96000,'seeded practice credit');
    await wait('!document.querySelector(".counter-send").disabled');await action('tell','Unhone 200 rupaye de diye.');
    await wait('!document.querySelector(".counter-review").hidden && !document.querySelector(".counter-send").disabled');
    await action('tell','Actually 250 diye the.');await wait('document.querySelector(".counter-review").textContent.includes("₹250") && !document.querySelector(".counter-send").disabled');
    assert.equal(app.store.balancePaise(practiceCustomer.id),96000);
    await action('click','Confirm','.counter-review');await until(()=>app.store.balancePaise(practiceCustomer.id)===71000,'seeded corrected payment');
    await wait('!document.querySelector(".counter-send").disabled');await action('tell','Ab Sharma ji ka kitna balance hai?');
    await wait('document.querySelector(".counter-focus").textContent.includes("₹710") && !document.querySelector(".counter-send").disabled');
    await action('tell','Kaunsa stock jaldi khatam hone wala hai?');
    await wait('!!document.querySelector(".counter-brain-card") && !document.querySelector(".counter-send").disabled');
    assert.ok(await js('document.querySelector(".counter-brain-card").textContent.includes("Mustard Oil")'));
    const count=app.store.entries().length;
    await js('const language=document.querySelector(".counter-stage select");language.value="ta";language.dispatchEvent(new Event("change"));');
    await js('document.querySelector(".counter-example").click()');
    assert.ok(await js('document.querySelector(".counter-composer input").value.includes("எழுது")'));
    assert.equal(app.store.entries().length,count,'multilingual fallback does not create a posting');
    console.log(JSON.stringify({browser:version.product,platform:await js('navigator.platform'),viewport:await js('window.innerWidth'),
      viewports,fonts:fonts.fonts.map(f=>f.familyName),installability:'passed',offlineReload:'passed',indexedDB:'passed',sync:'passed',companion:'posted and undone',demoConversation:'credit, corrected payment, balance and calendar follow-up',safeUpdate:'preserved unfinished input',seededDemo:'460 -> 960 -> 710; real low-stock evidence; Tamil text fallback'}));
  } finally {
    if(tab)await fetch(debugBase+'/json/close/'+tab.id,{signal:AbortSignal.timeout(3000)}).catch(()=>{});
    client?.close();await stop();
    if(child && child.exitCode===null){child.kill();if(childExit)await childExit;}
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:150});
  }
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
