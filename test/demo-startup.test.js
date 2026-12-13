'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const net=require('node:net'),{spawn}=require('node:child_process'),{setTimeout:delay}=require('node:timers/promises');
const {Conversation}=require('../public/conversation.js'),{counterGuide}=require('../public/counter-copy.js'),{verifiedReceipt}=require('../public/vault.js');
const scenario=require('../demo/scenario.json');

test('fresh demo CLI seeds synthetic SQLite, confirms the two-minute workflow and preserves it on restart',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-demo-readiness-'));let child,base;
  async function stop(){if(child && child.exitCode===null){const ended=new Promise(resolve=>child.once('exit',resolve));child.kill();await ended;}child=null;}
  t.after(async()=>{await stop();fs.rmSync(dir,{recursive:true,force:true});});
  async function start(){
    const socket=net.createServer();await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
    const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));base='http://127.0.0.1:'+port;
    child=spawn(process.execPath,[path.join(__dirname,'../server.js'),'--demo'],{windowsHide:true,env:{...process.env,
      HOST:'127.0.0.1',PORT:String(port),DATA_DIR:dir,NODE_ENV:'development',PUBLIC_ORIGIN:'',SHOP_ID:'',SHOP_BACKUP_KEY:'',SHOP_PASSWORD:'',
      BACKUP_INTERVAL_HOURS:'0',ANTHROPIC_API_KEY:'',WHATSAPP_TOKEN:'',WHATSAPP_PHONE_NUMBER_ID:'',WHATSAPP_TEMPLATE:''},stdio:['ignore','pipe','pipe']});
    let ready=false;child.stdout.on('data',bytes=>{if(bytes.toString().includes('server_listening'))ready=true;});child.stderr.resume();
    for(let attempt=0;attempt<200 && !ready;attempt++){assert.equal(child.exitCode,null,'demo server stays running');await delay(25);}
    assert.ok(ready,'actual CLI reached server_listening');
  }
  async function api(route,body){
    const response=await fetch(base+'/api/'+route,{...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),signal:AbortSignal.timeout(5000)});
    assert.equal(response.status,200,route);return response.json();
  }
  await start();let book=await api('state');assert.equal(book.config.demo,true);assert.equal(book.state.customerCount,scenario.freshCustomerCount);
  assert.equal(fs.existsSync(path.join(dir,'ledger.sqlite')),false,'normal data location was not opened');
  assert.ok(fs.existsSync(path.join(dir,'demo/ledger.sqlite')));
  const sharma=book.state.customers.find(c=>c.name===scenario.customer);assert.equal(sharma.balance,scenario.startingBalanceRupees);
  const chat=new Conversation(),turn=text=>chat.turn(text,{source:'text',lang:'hinglish',strict:true},book);
  const scope={shopId:book.config.shopId,epoch:book.config.epoch};
  async function confirm(){
    const approved=chat.approve(book);assert.equal(approved.kind,'post');
    const result=await api('sync',{...scope,operation:approved.op});assert.equal(verifiedReceipt(result,approved.op,scope),true);
    chat.accepted(approved.plan,approved.op,result.result.id);book=result;
    const audit=await api('audit?id='+result.result.id);assert.equal(audit.history.at(-1).action,'create');
    const repeated=await api('sync',{...scope,operation:approved.op});assert.equal(repeated.result.id,result.result.id);
  }
  assert.equal(turn(scenario.commands[0]).need,'review');await confirm();
  assert.equal(turn(scenario.commands[1]).plan.amount,200);const corrected=turn(scenario.commands[2]);assert.equal(corrected.plan.amount,250);
  assert.equal((await api('state')).state.customers.find(c=>c.id===sharma.id).balance,960,'draft payment was not recorded');
  await confirm();const balance=turn(scenario.commands[3]);assert.equal(balance.kind,'read');assert.equal(balance.plan.customer.balance,scenario.finalBalanceRupees);
  const insight=await api('insights',{question:scenario.commands[4],...scope});assert.equal(insight.intent,'low_stock');
  assert.equal(insight.metrics[0].value,scenario.lowStockProducts);assert.ok(insight.evidence.length>=2);assert.ok(insight.formula);
  const revision=book.state.revision;
  for(const lang of ['en','hinglish','hi','pa','mr','ta']){
    const local=new Conversation(),example=counterGuide(lang,sharma.name).example;
    assert.equal(local.turn(example,{source:'text',lang,strict:true},book).need,'review');
  }
  assert.equal((await api('state')).state.revision,revision,'fallback examples do not post');
  await stop();await start();book=await api('state');assert.equal(book.state.revision,revision,'restart does not reseed');
  assert.equal(book.state.customers.find(c=>c.id===sharma.id).balance,scenario.finalBalanceRupees);
});
