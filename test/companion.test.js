'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Store}=require('../lib/store'),sync=require('../lib/sync'),counter=require('../lib/counter');
const {Conversation,addressed}=require('../public/conversation.js');
const {istToday,iso,addDays}=require('../lib/parser');
const {DeviceVault,projected}=require('../public/vault.js');

function shop(t,names=[]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-counter-')),s=new Store(path.join(dir,'ledger.json'));
  t.after(()=>{s.close();fs.rmSync(dir,{recursive:true,force:true});});
  const customers=names.map(name=>s.addCustomer({name}));
  const book=()=>({config:sync.identity(s),state:s.snapshot()});
  let offset=0;
  const chat=new Conversation(()=>Date.now()+offset),turn=(text,options={})=>chat.turn(text,{source:'text',lang:'hinglish',...options},book());
  const post=result=>{
    assert.equal(result.kind,'post');
    const record=sync.post(s,{...sync.identity(s),operation:result.op});
    chat.accepted(result.plan,result.op,record.id);return record;
  };
  return {s,book,chat,turn,post,customers,advance:n=>{offset+=n;}};
}
test('a counter sale, partial payment and follow-up credit reach SQLite and each have a receipt',t=>{
  const {s,chat,turn,post,book,customers:[c]}=shop(t,['Ramesh']);
  s.addEntry({customerId:c.id,type:'udhaar',amount:950});
  const credit=turn('Bahi, Ramesh ke naam teen sau likh.',{source:'speech',confidence:.96});
  assert.equal(credit.op.counterMode,'fast');const row=post(credit);
  assert.equal(s.balancePaise(c.id),125000);assert.equal(s.receipt(credit.op.id).result.id,row.id);
  assert.equal(turn('Ramesh ka hisaab bata').plan.customer.balance,1250);
  const payment=turn('Aur 200 diye usne');assert.equal(payment.need,'review');assert.equal(payment.plan.type,'payment');
  post(chat.approve(book()));assert.equal(s.balancePaise(c.id),105000);
  assert.equal(turn('Aur 100 likh').need,'review');post(turn('haan'));assert.equal(s.balancePaise(c.id),115000);
  assert.equal(turn('Uska purana hisaab bata').plan.intent,'history');
  const yesterday=turn('Kal 200 diye the na?');assert.equal(yesterday.kind,'read');assert.equal(yesterday.plan.customer.id,c.id);
  assert.equal(yesterday.plan.intent,'pastPayment');assert.equal(yesterday.plan.amount,200);
  assert.equal(turn('Ramesh ko yaad dila dena').plan.intent,'reminder');
  assert.equal(s.history().length,4);
});

test('the hackathon conversation resolves respectful pronouns and corrects an unsaved partial payment',t=>{
  const {s,turn,post,customers:[c]}=shop(t,['Sharma ji']);
  const credit=turn('Sharma ji ke naam 500 rupaye udhaar likh do.',{strict:true});
  assert.equal(credit.need,'review');post(turn('confirm'));assert.equal(s.balancePaise(c.id),50000);
  const payment=turn('Unhone 200 rupaye de diye.');
  assert.equal(payment.need,'review');assert.equal(payment.plan.customer.id,c.id);assert.equal(payment.plan.type,'payment');
  const correction=turn('Actually 250 diye the.');
  assert.equal(correction.need,'review');assert.equal(correction.plan.type,'payment');assert.equal(correction.plan.amount,250);
  assert.equal(s.entries().length,1,'correction does not post either amount');
  post(turn('confirm'));assert.equal(s.balancePaise(c.id),25000);
  assert.equal(turn('Actually 300 diye the.').kind,'noDraft','a posted entry cannot be changed by a new amount fragment');
  const balance=turn('Ab Sharma ji ka kitna balance hai?');assert.equal(balance.kind,'read');assert.equal(balance.plan.customer.balance,250);
  const reminder=turn('Kal unko payment reminder bhejna.');
  assert.equal(reminder.kind,'read');assert.equal(reminder.plan.intent,'calendar');assert.equal(reminder.plan.customer.id,c.id);
  assert.equal(s.entries().length,2,'a future follow-up is not a posting or a sent message');
});

test('all six onboarding examples resolve to the selected real customer and require review',t=>{
  const {counterGuide}=require('../public/counter-copy.js');
  for(const [lang,name] of [['en','Sharma ji'],['hinglish','Sharma ji'],['hi','शर्मा जी'],['pa','ਗੁਰਪ੍ਰੀਤ'],['mr','पाटील'],['ta','ரவி']]){
    const {s,turn,customers:[c]}=shop(t,[name]),guide=counterGuide(lang,name);
    const result=turn(guide.example,{lang,strict:true});
    assert.equal(result.need,'review',guide.example);assert.equal(result.plan.customer.id,c.id,guide.example);
    assert.equal(result.plan.amount,500);assert.equal(result.plan.type,'udhaar');assert.equal(s.entries().length,0);
    assert.equal(guide.steps.length,3);
  }
});

test('polite Hindi references require valid context and narrative corrections preserve account, type and safety gates',t=>{
  for(const reference of ['unhone','inhone','उन्होंने','इन्होंने']){
    const {s,turn,post,customers:[c]}=shop(t,['Sharma ji']);s.addEntry({customerId:c.id,type:'udhaar',amount:500});
    assert.equal(turn(reference+' 200 rupaye de diye.').need,'name');
    turn('Sharma ji ka balance bata');
    assert.equal(turn(reference+' 200 rupaye de diye.').plan.customer.id,c.id);
    const revised=turn('Actually 250 rupaye diye the.');assert.equal(revised.plan.amount,250);assert.equal(revised.plan.type,'payment');
    post(turn('yes'));assert.equal(s.balancePaise(c.id),25000);
  }
  const {turn,s,advance,customers:[c]}=shop(t,['Rani']);s.addEntry({customerId:c.id,type:'udhaar',amount:500});
  for(const text of ['Actually 250 diye the?','Actually Raju 250 diye the','Actually 250 or 300 diye the','Actually -250 diye the','Actually 250 nahi diye the']){
    turn('Rani paid 200',{strict:true});const result=turn(text);assert.notEqual(result.kind,'post',text);
    assert.ok(!(result.need==='review' && result.plan.amount===250),text);turn('cancel');
  }
  turn('Rani ka balance bata');advance(300001);
  assert.equal(turn('Unhone 50 rupaye de diye').need,'name');
  assert.equal(turn('Kal unko payment reminder bhejna').need,'name');
  assert.equal(s.entries().length,1);
});
test('similar names require account selection and changed amounts replace the unsaved draft',t=>{
  const {s,chat,turn,post,book,customers:[first,second]}=shop(t,['Ramesh','Ramesh Kumar']);
  const select=turn('Ramesh ke naam 300 likh');assert.equal(select.need,'customer');
  assert.deepEqual(new Set(select.choices.map(c=>c.id)),new Set([first.id,second.id]));
  assert.equal(chat.select(second.id,book()).need,'review');
  const revised=turn('Nahi, 250.50');assert.equal(revised.plan.amount,250.50);
  assert.equal(turn('haan',{source:'speech',confidence:.2}).kind,'tapConfirm');assert.equal(s.entries().length,0);
  post(chat.approve(book()));assert.equal(s.balancePaise(first.id),0);assert.equal(s.balancePaise(second.id),25050);
  assert.equal(turn('Aur 300 diye usne').need,'overpay');
  assert.equal(turn('200').need,'review');post(turn('yes'));assert.equal(s.balancePaise(second.id),5050);
  assert.equal(turn('Ramesh Verma ne 20 diye').need,'customer');
  assert.equal(s.entries(first.id).length,0);
});
test('uncertain speech, implied transaction type and new customers require explicit resolution',t=>{
  const {s,turn,post,customers:[c]}=shop(t,['Rani']);
  assert.equal(turn('Rani ke naam 300 likh',{source:'speech'}).need,'review');
  assert.equal(turn('cancel').kind,'cancel');
  assert.equal(turn('Rani 200').need,'type');assert.equal(turn('credit').need,'review');post(turn('yes'));
  assert.equal(turn('Rani ke 100 or 200 likh').need,'amount');turn('cancel');
  const fresh=turn('Meena ke naam 120 likh');assert.equal(fresh.need,'review');assert.equal(fresh.plan.newCustomer,true);
  assert.equal(s.customers().length,1);
  const row=post(turn('haan'));assert.equal(s.customer(row.customerId).name,'Meena');assert.equal(s.balancePaise(row.customerId),12000);
  const pending=turn('Geeta ke naam 40 likh');assert.equal(pending.plan.newCustomer,true);
  const newOp=turn('yes').op;s.addCustomer({name:'Geeta'});
  assert.throws(()=>sync.post(s,{...sync.identity(s),operation:newOp}),/matching contact/);
  assert.equal(s.customer(newOp.customerId),null);assert.equal(s.receipt(newOp.id),undefined);assert.equal(s.balancePaise(c.id),20000);
});
test('questions, quotations, negation, hypothetical and multi-customer speech cannot post',t=>{
  const {turn,s}=shop(t,['Ramesh','Sita']);
  for(const text of [
    'Did Ramesh pay 300?', 'Ramesh ne 300 diye kya', 'Ramesh ne 300 diye the na', 'Ramesh ko 300 likhu?',
    'Ramesh ne bola 300 likh', 'Ramesh ke naam “300 likh”', 'If Ramesh paid 200', 'Ramesh ko 200 mat likh',
    'Ramesh aur Sita ke naam 300 likh', 'Sita and Mohan paid 300', 'रमेश ने ३०० दिए क्या', 'ਰਮੇਸ਼ ਨੇ ੩੦੦ ਦਿੱਤੇ ਕੀ',
    'रमेशने ३०० दिले का', 'ரவி 300 கட்டினாரா', 'Aaj dukaan kab band hogi?', 'How much rain today?'
  ]){
    const r=turn(text,{source:'speech',confidence:.99});
    assert.notEqual(r.kind,'post',text);assert.notEqual(r.need,'review',text);
    assert.notEqual(turn('yes').kind,'post',text);
  }
  assert.equal(s.entries().length,0);
  assert.equal(turn('Aaj kitna paisa aaya?').plan.intent,'collections');
  const scoped=turn('Ramesh se aaj kitna paisa aaya?');assert.equal(scoped.plan.intent,'accountCollections');
  assert.equal(scoped.plan.customer.name,'Ramesh');assert.equal(turn('Uska collection bata').plan.customer.name,'Ramesh');
  assert.equal(turn('Sabse zyada udhaar kiske paas hai?').plan.intent,'top');
  assert.equal(turn('Monthly summary').kind,'business');
  assert.equal(turn('How much rain?').kind,'business');
  assert.equal(turn('Aur 10 likh').need,'name');
});
test('Hindi, Hinglish, Punjabi, Marathi and Tamil amounts produce the same booking in paise',t=>{
  for(const [name,lang,command] of [
    ['रेखा','hi','रेखा के नाम तीन सौ लिख'],['Rani','hinglish','Rani ke naam teen sau likh'],
    ['ਪ੍ਰੀਤ','pa','ਪ੍ਰੀਤ ਦਾ ਤਿੰਨ ਸੌ ਲਿਖ ਦੋ'],['पाटील','mr','पाटील नावावर तीनशे लिहा'],
    ['ரவி','ta','ரவிக்கு முந்நூறு எழுது']
  ]){
    const {s,turn,post,customers:[c]}=shop(t,[name]);
    const r=turn(command,{lang,source:'speech',confidence:.98});
    assert.equal(r.plan?.amount,300,command);
    post(r.kind==='post'?r:turn('yes'));assert.equal(s.balancePaise(c.id),30000,command);
  }
  assert.deepEqual(addressed('Munim ji, Rani 100 likh','Munim ji'),{direct:true,text:'Rani 100 likh'});
  assert.equal(addressed('Bahi, Rani 100 likh','Munim ji').direct,false);
});
test('scope changes, renamed accounts and session expiry clear unsafe follow-ups',t=>{
  const a=shop(t,['Rekha']),b=shop(t,['Rekha']);
  const known=a.turn('Rekha ka hisaab bata');assert.equal(known.plan.customer.id,a.customers[0].id);
  assert.equal(a.chat.turn('Aur 10 likh',{},b.book()).need,'name');
  assert.equal(a.turn('Aur 10 likh').need,'name');
  a.turn('Rekha ka hisaab bata');a.advance(300001);assert.equal(a.turn('Aur 10 likh').need,'name');
  a.turn('Rekha ke naam 20 likh',{strict:true});a.s.updateCustomer(a.customers[0].id,{name:'Rekha Devi'});
  assert.equal(a.turn('yes').kind,'expired');
  const planned=a.turn('Rekha Devi ke naam 10 likh');assert.equal(planned.kind,'post');
  const before=a.book().config;
  assert.throws(()=>sync.post(b.s,{...before,operation:planned.op}),/another shop/);
  a.s.restore({confirm:'RESTORE',backup:a.s.backup(),revision:a.s.revision});
  assert.throws(()=>sync.post(a.s,{...before,operation:planned.op}),/restored/);
  assert.equal(a.turn('Aur 20 likh').need,'name');assert.equal(b.s.entries().length,0);
});
test('fast posting rechecks simultaneous matches and duplicates, reviewed undo pins a versioned entry',t=>{
  const {s,chat,book,turn,post,customers:[c]}=shop(t,['Rani']);
  const first=turn('Rani ke naam 10 likh'),parallel=turn('Rani ke naam 10 likh');
  const row=post(first),scope=sync.identity(s);
  assert.equal(sync.post(s,{...scope,operation:first.op}).id,row.id);
  assert.throws(()=>sync.post(s,{...scope,operation:parallel.op}),/recently/);
  assert.equal(turn('Rani ke naam 10 likh').plan.duplicate,true);
  const captured=chat.last;
  s.addEntry({customerId:c.id,type:'udhaar',amount:15});
  assert.equal(chat.reviewUndo(captured,book()).need,'review');
  const undo=turn('yes');post(undo);assert.equal(s.balancePaise(c.id),1500);
  assert.equal(sync.post(s,{...scope,operation:undo.op}).id,row.id);
  assert.deepEqual(s.history(row.id).map(e=>e.action),['create','undo']);
  const next=post(turn('Rani ke naam 12 likh'));chat.reviewUndo(chat.last,book());const stale=turn('yes');
  s.changeEntry(next.id,'edit',{version:1,amount:13,reason:'Corrected receipt'});
  assert.throws(()=>post(stale),/verified|changed/);
  const fast=turn('Rani ke naam 16 likh');s.addCustomer({name:'Rani Devi'});
  assert.throws(()=>post(fast),/selection/);
});
test('offline counter requests survive a lost receipt, reopen, and undo the queued source exactly once',async t=>{
  const {s,chat,book,turn,customers:[c]}=shop(t,['Rani']);
  const storage={row:null,async read(){return structuredClone(this.row);},async swap(rev,row){
    if(rev!==(this.row?.revision || 0))return false;this.row=structuredClone(row);return true;
  }};
  const device=new DeviceVault(storage),pass='a private counter passphrase';
  await device.create(pass,book());
  const draft=turn('Rani ke naam 125.50 likh');await device.enqueue(draft.op,book().config);chat.accepted(draft.plan,draft.op);
  assert.equal(projected(device.value)[0].balance,125.5);
  chat.reviewUndo(chat.last,book());const undo=turn('yes');await device.enqueue(undo.op,book().config);
  assert.equal(projected(device.value)[0].balance,0);assert.equal(s.entries().length,0);
  const send=async body=>({result:sync.post(s,body),acknowledgedId:body.operation.id,...book()});
  await assert.rejects(device.drain(async body=>{await send(body);throw Error('connection interrupted');}),/interrupted/);
  assert.equal(device.value.queue.length,2);assert.equal(s.balancePaise(c.id),12550);
  assert.doesNotMatch(JSON.stringify(storage.row),/125\.5|Rani/);device.lock();await device.unlock(pass,book().config.shopId);
  await device.drain(send);await device.drain(send);
  assert.equal(s.entries().length,1);assert.equal(s.balancePaise(c.id),0);assert.equal(device.value.history.length,2);
  assert.equal(s.history().length,2);assert.ok(s.receipt(undo.op.id).result.voided);
});
test('briefing derives closing per account, actual due amounts and daily net collections from the journal',t=>{
  const {s,customers:[c]}=shop(t,['Rani']),today=istToday(),day=iso(today);
  const yesterday=addDays(today,-1).valueOf(),now=today.valueOf();
  s.addEntry({customerId:c.id,type:'udhaar',amount:700.25,due:day,ts:yesterday});
  s.addEntry({customerId:c.id,type:'payment',amount:200.25,ts:yesterday});
  s.addEntry({customerId:c.id,type:'payment',amount:30,ts:now});s.addEntry({customerId:c.id,type:'udhaar',amount:10,ts:now});
  const b=counter.briefing(s,today);
  assert.equal(b.closing,500);assert.equal(b.collections,30);assert.equal(b.credit,10);assert.deepEqual(b.due,[{id:c.id,name:c.name,amount:470}]);
  assert.equal(b.day,day);assert.equal(b.shopId,sync.identity(s).shopId);
});

test('ambiguous currency grouping needs a new amount and full settlement rechecks the reviewed balance',t=>{
  const {s,turn,post,customers:[c]}=shop(t,['Rani']);
  for(const amount of ['12,50','१२,५०','₹.५०','५०%']){
    const prompt=turn('Rani ke naam '+amount+' likh');assert.equal(prompt.need,'amount',amount);turn('cancel');
  }
  post(turn('Rani ke naam 1,200 likh'));
  assert.equal(turn('Rani ne pura chukta').plan.amount,1200);const stale=turn('yes');
  s.addEntry({customerId:c.id,type:'udhaar',amount:25});
  assert.throws(()=>post(stale),/full settlement changed/);assert.equal(s.balancePaise(c.id),122500);
  assert.equal(turn('Rani ne pura chukta').plan.amount,1225);post(turn('yes'));assert.equal(s.balancePaise(c.id),0);
});

test('an unknown or out-of-position name cannot redirect a pronoun or a historical query to the previous customer',t=>{
  const {turn,s,customers:[a,b]}=shop(t,['Ramesh','Sita']);
  s.addEntry({customerId:a.id,type:'udhaar',amount:100});
  turn('Ramesh ka hisaab bata');assert.equal(turn('Aur 100 Mohan ko likh').need,'name');
  turn('Ramesh ka hisaab bata');assert.equal(turn('Aur 100 Sita ke naam likh').plan.customer.id,b.id);
  turn('Ramesh ka hisaab bata');assert.equal(turn('Mohan ne kal 200 diye the na?').need,'name');
  assert.equal(turn('Mohan ke naam pichhli entry hata').kind,'unknown');
  turn('Ramesh ka hisaab bata');assert.equal(turn('Usne aur 50 diye').plan.customer.id,a.id);
  assert.equal(s.entries().length,1);
});
