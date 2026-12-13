'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const { Store }=require('../lib/store'),{createReminders}=require('../lib/reminders');
const {envSet,status,llmParse,conversationReply,sendWhatsApp,waLink}=require('../lib/integrations');
function env(t,values) {
  for(const [key,value] of Object.entries(values)){
    const old=process.env[key];if(value==null)delete process.env[key];else process.env[key]=value;
    t.after(()=>{if(old==null)delete process.env[key];else process.env[key]=old;});
  }
}
test('disabled integrations and placeholders stay local; share links encode multilingual text and Indian numbers',async t=>{
  env(t,{ANTHROPIC_API_KEY:'your_example',WHATSAPP_TOKEN:'  ',WHATSAPP_PHONE_NUMBER_ID:null});
  t.mock.method(global,'fetch',()=>assert.fail('unexpected network request'));
  assert.equal(envSet('WHATSAPP_TOKEN'),false);assert.equal(status().llm,'key not set');assert.equal(await llmParse('something'),null);
  assert.equal(await conversationReply('Hello Bahi',{intent:'GREETING',lang:'en'}),null);
  assert.equal((await sendWhatsApp('9999999999','hello')).sent,false);
  const link=new URL(waLink('9999999999','₹12.50 ਬਾਕੀ'));assert.equal(link.pathname,'/919999999999');assert.equal(link.searchParams.get('text'),'₹12.50 ਬਾਕੀ');
});
test('optional parser limits input and dates, retains paise and reports service errors safely',async t=>{
  env(t,{ANTHROPIC_API_KEY:'test-only'});let response={content:[{text:JSON.stringify({intent:'add',name:'Example',amount:33.75,due_in_days:99999})}]},code=200,request;
  t.mock.method(global,'fetch',async(url,options)=>{request=JSON.parse(options.body);return Response.json(response,{status:code});});
  const p=await llmParse('x'.repeat(600));assert.equal(request.messages[0].content.length,500);assert.equal(p.amount,33.75);assert.equal(p.due,null);
  response={content:[{text:'{"intent":"unknown"}'}]};assert.equal(await llmParse('something'),null);
  code=500;await assert.rejects(llmParse('something'),e=>e.status===503 && !e.message.includes('test-only'));
});
test('optional conversation polish is bounded, sends no ledger fields and silently falls back on failure',async t=>{
  env(t,{ANTHROPIC_API_KEY:'test-only'});let request,code=200;
  const mock=t.mock.method(global,'fetch',async(url,options)=>{request=JSON.parse(options.body);return Response.json({content:[{text:'  Hello boss!  Ready for the shop.  '}]},{status:code});});
  const reply=await conversationReply('Hello Bahi, how are you?',{intent:'GREETING',lang:'en'});
  assert.equal(reply,'Hello boss! Ready for the shop.');
  assert.equal(request.system.includes('Never say a financial entry'),true);
  assert.equal(request.messages[0].content.includes('Shopkeeper: Hello Bahi'),true);
  assert.equal(/customerId|balance|shopId|amount/.test(request.messages[0].content),false);
  code=500;assert.equal(await conversationReply('Hello Bahi',{intent:'GREETING'}),null);
  mock.mock.mockImplementation(async()=>{throw Error('private provider detail');});
  assert.equal(await conversationReply('Hello Bahi',{intent:'GREETING'}),null);

  mock.mock.mockImplementation(async(url,options)=>{request=JSON.parse(options.body);return Response.json({content:[{text:'Focus on today\'s overdue accounts, boss.'}]},{status:200});});
  const contextual=await conversationReply('What else?',{intent:'CASUAL_CONVERSATION',lang:'en',history:[{role:'user',text:'Business is slow'},{role:'assistant',text:'Checking pulse'}],shopPulse:'overdue dues present'});
  assert.equal(contextual,'Focus on today\'s overdue accounts, boss.');
  assert.equal(request.messages.length,3);
  assert.match(request.system,/Shop pulse \(qualitative only\)/);
});
test('WhatsApp adapter builds template and session payloads and distinguishes rejection from uncertain delivery',async t=>{
  env(t,{WHATSAPP_TOKEN:'test-only',WHATSAPP_PHONE_NUMBER_ID:'123',WHATSAPP_TEMPLATE:'balance_notice'});let request;
  const mock=t.mock.method(global,'fetch',async(url,opts)=>{request=JSON.parse(opts.body);return Response.json({messages:[{id:'sample'}]});});
  assert.equal((await sendWhatsApp('9999999999','hello')).sent,true);assert.deepEqual(request.text,{body:'hello'});assert.equal(request.to,'919999999999');
  await sendWhatsApp('+919999999999','hello',{lang:'pa',values:['Name','Shop','20.25']});assert.equal(request.type,'template');assert.equal(request.template.components[0].parameters[2].text,'20.25');
  mock.mock.mockImplementation(async()=>new Response(null,{status:400}));assert.equal((await sendWhatsApp('9999999999','hello')).uncertain,false);
  mock.mock.mockImplementation(async()=>{throw Error('private provider details');});const failed=await sendWhatsApp('9999999999','hello');
  assert.equal(failed.uncertain,true);assert.doesNotMatch(failed.reason,/private/);
});
test('scheduler respects IST hours, consent and cleared debt, and claims each customer once across ticks',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-queue-')),s=new Store(path.join(dir,'ledger.json'));t.after(()=>{s.close();fs.rmSync(dir,{recursive:true,force:true});});
  let now=Date.parse('2026-12-11T03:00Z');const sent=[];
  const jobs=createReminders(s,{clock:()=>now,config:()=>({whatsapp:'enabled',template:true}),send:async(phone,text,template)=>{sent.push(template);return {sent:true};}});
  function account(name,consent,due){
    const c=s.addCustomer({name,phone:'9999999999',consent,lang:'mr'});s.addEntry({customerId:c.id,type:'udhaar',amount:32.50,due});return c;}
  const due=account('One',true,'2026-12-11');account('No consent',false,'2026-12-10');account('Future',true,'2026-12-12');
  const paid=account('Settled',true,'2026-12-01');s.addEntry({customerId:paid.id,type:'payment',amount:32.50});
  s.setProfile({shop:'Shop',autoRemind:true});await jobs.tick();assert.equal(sent.length,0);
  now=Date.parse('2026-12-11T03:30Z');await Promise.all([jobs.tick(),jobs.tick()]);await jobs.tick();
  assert.equal(sent.length,1);assert.deepEqual(sent[0],{lang:'mr',values:['One','Shop','32.5']});
  assert.equal(s.deliveries()[0].customerId,due.id);assert.equal(s.deliveries()[0].status,'accepted');
  s.updateCustomer(due.id,{phone:'8888888888'});assert.equal(s.customer(due.id).consent,false);
});
test('a transport timeout or an interrupted dispatch cannot be automatically sent again',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-delivery-')),s=new Store(path.join(dir,'ledger.json'));t.after(()=>{s.close();fs.rmSync(dir,{recursive:true,force:true});});
  const c=s.addCustomer({name:'QA',consent:true,phone:'9999999999'});s.addEntry({customerId:c.id,type:'udhaar',amount:5});
  const jobs=createReminders(s,{clock:()=>Date.parse('2026-12-11T04:00Z'),config:()=>({whatsapp:'enabled'}),send:async()=>{throw Error('timeout');}});
  assert.equal((await jobs.deliver(c.id)).status,'unknown');await assert.rejects(jobs.deliver(c.id),/already attempted/);
  assert.equal(s.claimDelivery(c.id,'2026-12-12')!=null,true);assert.equal(s.claimDelivery(c.id,'2026-12-12'),null);
});
