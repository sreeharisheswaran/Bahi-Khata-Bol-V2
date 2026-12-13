'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Store}=require('../lib/store'),sync=require('../lib/sync');
const {Conversation}=require('../public/conversation.js');
const {classifyIntent,Intent}=require('../public/intelligence.js');

function shop(t,names=[]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-conversation-'));
  const store=new Store(path.join(dir,'ledger.json'));
  t.after(()=>{store.close();fs.rmSync(dir,{recursive:true,force:true});});
  const customers=names.map(name=>store.addCustomer({name}));
  return {store,customers,book:()=>({config:sync.identity(store),state:store.snapshot()})};
}

function turn(chat,text,book,options={}){
  return chat.turn(text,{source:'text',lang:'en',name:'Bahi',...options},book);
}

test('greetings and ordinary shop talk never ask for customer, amount or action',t=>{
  const {store,book}=shop(t,['Ramesh']);
  const messages=[
    'Hello Bahi, how are you?', 'Good morning.', 'Tell me a joke.', 'I\'m tired today.',
    'Business is slow.', 'What can you do?', 'Thank you, Bahi.'
  ];
  for(const text of messages){
    const chat=new Conversation(),before=store.entries().length;
    const result=turn(chat,text,book());
    assert.equal(result.kind,'conversation',text);
    assert.equal(result.need,undefined,text);
    assert.ok(result.reply && result.reply.length>10,text);
    assert.equal(store.entries().length,before,text);
  }
});

test('the original greeting incident receives a natural reply and creates no ledger entry',t=>{
  const {store,book}=shop(t,['Ramesh']),chat=new Conversation(),before=store.entries().length;
  const result=turn(chat,'Hello Bahi, how are you?',book());
  assert.equal(result.intent,Intent.GREETING);
  assert.match(result.reply,/doing great[\s\S]*shop/i);
  assert.doesNotMatch(result.reply,/customer|amount|action|two possibilities/i);
  assert.equal(store.entries().length,before);
});

test('English and Indian-language conversation and financial questions route correctly',t=>{
  const {store,customers:[ramesh],book}=shop(t,['Ramesh']);
  store.addEntry({customerId:ramesh.id,type:'udhaar',amount:500});

  assert.equal(classifyIntent('Hello Bahi.',{customers:store.customers()}).intent,Intent.GREETING);
  assert.equal(classifyIntent('How are you?',{customers:store.customers()}).intent,Intent.CASUAL_CONVERSATION);
  assert.equal(classifyIntent('What should I do to increase sales?',{customers:store.customers()}).intent,Intent.SHOP_ASSISTANCE);

  const greeting=new Conversation(),reply=turn(greeting,'Namaste Bahi, kaise ho?',book(),{lang:'hinglish'});
  assert.equal(reply.kind,'conversation');assert.match(reply.reply,/badhiya|taiyaar/i);

  const balance=new Conversation(),read=turn(balance,'Ramesh ka kitna udhaar hai?',book(),{lang:'hinglish'});
  assert.equal(read.kind,'read');assert.equal(read.plan.intent,'balance');assert.equal(read.plan.customer.id,ramesh.id);

  const payment=new Conversation(),paid=turn(payment,'Ramesh ne 200 rupaye de diye.',book(),{lang:'hinglish'});
  assert.equal(paid.plan.customer.id,ramesh.id);assert.equal(paid.plan.amount,200);assert.equal(paid.plan.type,'payment');
});

test('regional-script greetings stay conversational and use the matching language',t=>{
  const {store,book}=shop(t,['Ramesh']);
  const cases=[
    ['pa','\u0A38\u0A24 \u0A38\u0A4D\u0A30\u0A40 \u0A05\u0A15\u0A3E\u0A32 \u0A2C\u0A3E\u0A39\u0A40, \u0A24\u0A41\u0A38\u0A40\u0A02 \u0A15\u0A3F\u0A35\u0A47\u0A02 \u0A39\u0A4B?'],
    ['mr','\u0928\u092E\u0938\u094D\u0915\u093E\u0930 \u092C\u093E\u0939\u0940, \u0915\u0938\u0947 \u0906\u0939\u093E\u0924?'],
    ['ta','\u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD \u0BAA\u0BBE\u0B95\u0BBF, \u0B8E\u0BAA\u0BCD\u0BAA\u0B9F\u0BBF \u0B87\u0BB0\u0BC1\u0B95\u0BCD\u0B95\u0BBF\u0BB1\u0BC0\u0BB0\u0BCD\u0B95\u0BB3\u0BCD?'],
    ['hi','\u0928\u092E\u0938\u094D\u0924\u0947 \u092C\u093E\u0939\u0940, \u0915\u0948\u0938\u0947 \u0939\u094B?']
  ];
  for(const [lang,text] of cases){
    const before=store.entries().length,result=new Conversation().turn(text,{source:'text',name:'Bahi'},book());
    assert.equal(result.kind,'conversation',lang);
    assert.equal(result.intent,Intent.GREETING,lang);
    assert.equal(result.lang,lang,lang);
    assert.ok(result.reply.length>10,lang);
    assert.equal(store.entries().length,before,lang);
  }
});

test('financial commands retain review, read and posting behaviour',t=>{
  const {store,customers:[ramesh],book}=shop(t,['Ramesh']);
  const chat=new Conversation();
  const credit=turn(chat,'Write 300 on Ramesh.',book());
  assert.equal(credit.plan.customer.id,ramesh.id);assert.equal(credit.plan.amount,300);assert.equal(credit.plan.type,'udhaar');
  if(credit.need==='review')assert.equal(chat.approve(book()).kind,'post');

  const read=turn(new Conversation(),'How much does Ramesh owe?',book());
  assert.equal(read.kind,'read');assert.equal(read.plan.intent,'balance');assert.equal(read.plan.customer.id,ramesh.id);

  const report=turn(new Conversation(),'Show today\'s collection.',book());
  assert.equal(report.kind,'read');assert.equal(report.plan.intent,'collections');
  const collected=turn(new Conversation(),'How much money did I collect today?',book());
  assert.equal(collected.kind,'read');assert.equal(collected.plan.intent,'collections');

  const payment=turn(new Conversation(),'Ramesh paid 200.',book());
  assert.equal(payment.plan.customer.id,ramesh.id);assert.equal(payment.plan.amount,200);assert.equal(payment.plan.type,'payment');
});

test('a pronoun resolves to the active customer and the resulting balance is authoritative',t=>{
  const {store,customers:[ramesh,other],book}=shop(t,['Ramesh','Sita']);
  store.addEntry({customerId:ramesh.id,type:'udhaar',amount:500});
  store.addEntry({customerId:other.id,type:'udhaar',amount:80});
  const chat=new Conversation();
  const balance=turn(chat,'How much does Ramesh owe?',book());
  assert.equal(balance.plan.customer.id,ramesh.id);assert.equal(balance.plan.customer.balance,500);
  const followup=turn(chat,'He paid 200.',book());
  assert.equal(followup.plan.customer.id,ramesh.id,'pronoun must stay on Ramesh');
  assert.equal(followup.plan.amount,200);
  assert.notEqual(followup.plan.customer.id,other.id);
  const approved=chat.approve(book());
  assert.equal(approved.kind,'post');
  sync.post(store,{...sync.identity(store),operation:approved.op});
  assert.equal(store.balancePaise(ramesh.id),30000);
  assert.equal(store.balancePaise(other.id),8000);
});

test('conversational statements cannot create a payment even when the ledger contains a customer',t=>{
  const {store,customers:[ramesh],book}=shop(t,['Ramesh']);
  store.addEntry({customerId:ramesh.id,type:'udhaar',amount:500});
  for(const text of ['Business is slow today.','Hello Bahi.','How are you?','Tell me a joke.']){
    const result=turn(new Conversation(),text,book());
    assert.equal(result.kind,'conversation',text);
    assert.equal(result.op,undefined,text);
    assert.equal(store.entries().length,1,text);
  }
  assert.equal(store.balancePaise(ramesh.id),50000);
});

test('a compound credit-and-payment statement needs clarification before any posting',t=>{
  const {store,customers:[ramesh],book}=shop(t,['Ramesh']);
  const before=store.entries().length,result=turn(new Conversation(),'Ramesh bought groceries for 300 and paid 100.',book());
  assert.equal(result.kind,'ask');
  assert.equal(result.need,'amount');
  assert.equal(result.plan.customer.id,ramesh.id);
  assert.equal(result.op,undefined);
  assert.equal(store.entries().length,before);
  assert.equal(store.balancePaise(ramesh.id),0);
});

test('a failed financial replay throws without changing the ledger, so success cannot be claimed',t=>{
  const {store,customers:[ramesh],book}=shop(t,['Ramesh']);
  const chat=new Conversation(),credit=turn(chat,'Write 300 on Ramesh.',book());
  const approved=credit.need==='review'?chat.approve(book()):credit;
  assert.equal(approved.kind,'post');
  const tampered={...approved.op,customerName:'Someone else'};
  assert.throws(()=>sync.post(store,{...sync.identity(store),operation:tampered}));
  assert.equal(store.balancePaise(ramesh.id),0);
  assert.equal(store.entries().length,0);
});

test('Jarvis conversational offers, account credit advice, contextual reminders and navigation work safely',t=>{
  const {store,customers:[ramesh],book}=shop(t,['Ramesh']);
  store.addEntry({customerId:ramesh.id,type:'udhaar',amount:600,due:'2020-01-01'});
  const chat=new Conversation();

  const slow=turn(chat,'Business is slow today.',book());
  assert.equal(slow.kind,'conversation');
  assert.ok(slow.reply.toLowerCase().includes('overdue'));
  assert.ok(chat.offer);

  const accept=turn(chat,'Yes',book());
  assert.equal(accept.kind,'business');
  assert.match(accept.question,/overdue/i);

  const advice=turn(chat,'Should I give Ramesh more credit?',book(),{lang:'hinglish'});
  assert.equal(advice.kind,'read');
  assert.equal(advice.plan.intent,'customerAdvice');
  assert.equal(advice.plan.customer.id,ramesh.id);

  const remind=turn(chat,'Remind him',book(),{lang:'en'});
  assert.equal(remind.kind,'read');
  assert.equal(remind.plan.intent,'reminder');
  assert.equal(remind.plan.customer.id,ramesh.id);

  const who=turn(chat,'Who are you?',book(),{lang:'en'});
  assert.equal(who.kind,'conversation');
  assert.match(who.reply,/Jarvis/i);

  const nav=turn(chat,'Open dashboard',book(),{lang:'en'});
  assert.equal(nav.kind,'conversation');
  assert.equal(nav.openPage.id,'overview');

  assert.equal(store.entries().length,1,'conversational intelligence never creates ledger postings');
});
