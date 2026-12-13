'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const { JSDOM,VirtualConsole }=require('jsdom');
const { createApp }=require('../server');

test('shop interface against the live HTTP server',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bol-ui-'));
  const password=crypto.randomUUID();
  const {server,store}=createApp({env:{DATA_DIR:dir,SHOP_PASSWORD:password},llm:async()=>null});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port,nativeFetch=global.fetch,errors=[];
  const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM(await(await nativeFetch(base)).text(),{url:base,virtualConsole:vc});
  const window=dom.window,document=window.document;
  const auth=await nativeFetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});
  let cookie=auth.headers.get('set-cookie').split(';')[0],online=true,loseSyncReply=false,failBrief=false;
  const browserFetch=async(input,opts={})=>{
    if(!online)throw new TypeError('Offline');
    if(failBrief && new URL(input,base).pathname==='/api/counter/brief'){
      failBrief=false;return new Response(JSON.stringify({ok:false,error:'Briefing temporarily unavailable.'}),{status:503});
    }
    const res=await nativeFetch(new URL(input,base),{...opts,headers:{Cookie:cookie,...opts.headers}});
    if(loseSyncReply && new URL(input,base).pathname==='/api/sync'){loseSyncReply=false;await res.arrayBuffer();throw Error('lost reply');}
    if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
    return res;
  };
  Object.defineProperty(window.navigator,'onLine',{get:()=>online});
  Object.defineProperty(document,'hidden',{value:false,configurable:true});
  Object.defineProperty(window.crypto,'subtle',{value:crypto.subtle});
  Object.defineProperty(window,'indexedDB',{value:{}});
  const restore=[];
  function bind(key,value){const old=Object.getOwnPropertyDescriptor(global,key);Object.defineProperty(global,key,{value,configurable:true,writable:true});restore.push(()=>old?Object.defineProperty(global,key,old):delete global[key]);}
  const media=()=>({matches:false,addEventListener(){}});
  for(const [k,v] of Object.entries({window,document,location:window.location,localStorage:window.localStorage,Event:window.Event,matchMedia:media,
    fetch:browserFetch}))bind(k,v);
  window.scrollTo=()=>{};window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  t.after(async()=>{window.close();for(const fn of restore.reverse())fn();await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true});});
  const $=s=>document.querySelector(s),all=(s,root=document)=>[...root.querySelectorAll(s)];
  const wait=async(fn,label)=>{for(let i=0;i<250;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}assert.fail('Timed out: '+label);};
  const click=(label,scope=document)=>{const b=all('button,a',scope).find(n=>n.textContent.trim()===label);assert.ok(b,'Missing control '+label);b.click();};
  const field=(label,scope=document)=>{const l=all('label',scope).find(n=>n.querySelector('span')?.textContent===label);assert.ok(l,'Missing field '+label);return l.querySelector('input,select');};
  const fill=(input,value)=>{input.value=value;input.dispatchEvent(new window.Event('input',{bubbles:true}));input.dispatchEvent(new window.Event('change',{bubbles:true}));};
  const submit=scope=>scope.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  const route=async(key,heading)=>{window.location.hash=key;await wait(()=>$('h1')?.textContent===heading,'route '+key);};
  const close=()=>$('#dialog').close();
  // jsdom has no IndexedDB. Exercise the production vault and form logic with a CAS storage adapter.
  const {vault}=await import('../public/device.js');
  let envelope;
  vault.storage={
    async read(){return structuredClone(envelope);},
    async swap(revision,value){if((envelope?.revision || 0)!==revision)return false;envelope=structuredClone(value);return true;}
  };
  await import('../public/app.js');
  let id;
  await t.test('the counter opens first and the dashboard, navigation drawer and theme are one tap away',async()=>{
    await wait(()=>$('h1')?.textContent==='Talk to Bahi','initial counter');
    assert.equal($('.counter-phase').textContent,'Ready');assert.equal($('.counter-totals strong').textContent,'₹0');
    click('Business dashboard',$('#main'));await wait(()=>$('h1')?.textContent==='Business overview','management dashboard');
    assert.equal(all('.metric').length,4);assert.match($('.metrics').textContent,/₹0/);
    $('#menu').click();assert.equal($('#menu').getAttribute('aria-expanded'),'true');$('#scrim').click();
    $('.skip').click();assert.equal(document.activeElement,$('#main'));assert.equal(window.location.hash,'#overview');
    $('#theme').click();assert.equal(document.documentElement.dataset.theme,'dark');assert.equal(window.localStorage.getItem('bol-theme'),'dark');
  });
  await t.test('create customer, search, open details and record partial payments through forms',async()=>{
    await route('customers','Customers');click('Add customer');
    let box=$('#dialog');fill(field('Customer name',box),'QA Rani');fill(field('Phone number (optional)',box),'9999999999');submit(box);
    await wait(()=>!box.open && $('table')?.textContent.includes('QA Rani'),'customer saved');id=store.customers()[0].id;
    fill($('input[type=search]'),'missing');assert.match($('#main').textContent,/No matching/);fill($('input[type=search]'),'999999');
    await route('customer/'+id,'QA Rani');click('New entry');box=$('#dialog');
    fill(field('Amount (₹)',box),'125.50');fill(field('Due date (optional)',box),'2020-01-01');submit(box);
    await wait(()=>!box.open && $('.account-stats')?.textContent.includes('₹125.5'),'credit posted');
    click('Record payment');fill(field('Amount (₹)',box),'25.25');submit(box);
    await wait(()=>!box.open && $('.account-stats')?.textContent.includes('₹100.25'),'payment posted');
    assert.match($('.open-items').textContent,/100\.25/);
  });
  await t.test('transaction detail, correction and audit history are actionable',async()=>{
    await route('transactions','Transaction ledger');const row=all('tbody tr').find(n=>n.textContent.includes('Payment'));row.querySelector('button').click();
    await wait(()=>$('#dialog-title')?.textContent==='Transaction details','audit dialog');click('Edit',$('#dialog'));
    fill(field('Amount (₹)',$('#dialog')),'20.25');fill(field('Reason for this change',$('#dialog')),'Till correction');submit($('#dialog'));
    await wait(()=>!$('#dialog').open && $('table').textContent.includes('₹20.25'),'edit posted');assert.equal(store.balancePaise(id),10525);
    const edited=store.entries(id).find(e=>e.type==='payment');assert.equal(store.history(edited.id).at(-1).reason,'Till correction');
  });
  await t.test('due queue opens the localized WhatsApp preview and recipient link',async()=>{
    await route('reminders','Reminders');await wait(()=>$('tbody button'),'due accounts');click('Preview');
    await wait(()=>$('#dialog-title')?.textContent==='Reminder preview','preview');const a=$('#dialog a[target=_blank]');
    assert.match(a.href,/https:\/\/wa.me\/919999999999/);assert.match($('.message-preview').textContent,/105.25/);close();
  });
  await t.test('microphone fallback, type clarification and confirmation save once',async()=>{
    await route('voice','Voice assistant');$('.record-button').click();assert.match($('.voice-reply').textContent,/Type your command/);
    const voice=async(text,flag)=>{fill($('#voice-text'),text);submit($('.voice-studio'));await wait(()=>$('.review-actions').textContent.includes(flag),'voice '+flag);};
    await voice('QA Rani 10','Credit ·');click('Credit · उधार');await wait(()=>$('.review-actions').textContent.includes('पुष्टि करें'),'review box');
    assert.equal(store.entries(id).length,2);click('पुष्टि करें');await wait(()=>store.entries(id).length===3 && !$('.review-box'),'confirmed');
    assert.equal(store.balancePaise(id),11525);
  });
  await t.test('customer statement, period filters, CSV link and PDF button use the selected report',async()=>{
    await route('customer/'+id,'QA Rani');click('Ledger statement');await wait(()=>$('.report-metrics'),'report');
    assert.equal(field('Customer').value,id);assert.equal(field('Report period').value,'all');
    const csvLink=$('a[download$=".csv"]');assert.match(await(await browserFetch(csvLink.href)).text(),/115.25/);
    const drawn=[];Object.defineProperty(document,'fonts',{value:{ready:Promise.resolve()}});
    window.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},fillText(v){drawn.push(v);},measureText(v){return {width:v.length*12};}});
    window.HTMLCanvasElement.prototype.toBlob=cb=>cb(new Blob([Uint8Array.of(255,216,255,217)],{type:'image/jpeg'}));
    let exported;const original=URL.createObjectURL;URL.createObjectURL=blob=>{exported=blob;return 'blob:'+base+'/test';};
    document.addEventListener('click',e=>{if(e.target.matches('a[download$=".pdf"]'))e.preventDefault();},{capture:true});
    try{click('Download PDF');await wait(()=>exported,'PDF download');assert.equal(exported.type,'application/pdf');
      assert.match(await exported.text(),/^%PDF-1.4/);assert.ok(drawn.some(t=>t.includes('QA Rani')));assert.ok(drawn.some(t=>t.includes('115.25')));
    }finally{URL.createObjectURL=original;}
    fill(field('Report period'),'day');await wait(()=>$('.report-metrics'),'daily report');
  });
  await t.test('shop settings, backups and keyboard-accessible navigation update the workspace',async()=>{
    await route('settings','Settings');fill(field('Shop name'),'QA Kirana');submit($('#main'));
    await wait(()=>$('#shop-card').textContent.includes('QA Kirana'),'shop profile');
    const link=$('a[download$=".json"]'),archive=await(await browserFetch(link.href)).json();assert.equal(archive.customers.length,1);assert.equal(archive.entries.length,3);
    const nav=$('#navigation a[href="#overview"]');nav.click();await wait(()=>$('h1')?.textContent==='Business overview','home');
    assert.match($('.metrics').textContent,/115.25/);assert.deepEqual(errors,[]);
  });
  await t.test('Punjabi ledger labels persist independently of the voice language',async()=>{
    await route('settings','Settings');fill(field('Ledger labels on this device'),'pa');
    await wait(()=>document.documentElement.lang==='pa','Punjabi labels');
    $('#navigation a[href="#overview"]').click();await wait(()=>$('h1')?.textContent==='ਕਾਰੋਬਾਰ ਦਾ ਸਾਰ','localized overview');
    assert.match($('.metrics').textContent,/ਕੁੱਲ ਬਾਕੀ/);assert.equal(window.localStorage.getItem('bol-language'),'pa');
  });
  await t.test('a denied microphone and a final transcript followed by an error never post an entry',async()=>{
    window.localStorage.setItem('bol-language','en');let recognition;
    window.SpeechRecognition=class {constructor(){recognition=this;} start(){this.onstart();} abort(){}};
    Object.defineProperty(window,'isSecureContext',{value:true,configurable:true});
    await route('voice','Voice assistant');$('.record-button').click();assert.equal($('.record-button').getAttribute('aria-pressed'),'true');
    const result=[{transcript:'QA Rani 200 likh'}];result.isFinal=true;
    recognition.onresult({results:[result]});recognition.onerror({error:'not-allowed'});recognition.onend();
    assert.match($('.voice-reply').textContent,/Allow microphone/);assert.equal($('.record-button').getAttribute('aria-pressed'),'false');
    assert.equal(store.entries(id).length,3);assert.equal($('#voice-text').disabled,false);
  });
  await t.test('upload preview and explicit restore recover the selected archive through Settings',async()=>{
    const backup=store.backup();store.updateCustomer(id,{name:'Changed since backup'});
    await route('settings','Settings');
    // Refresh to pick up the concurrent revision, as a shopkeeper reopening the app would.
    const {S}=await import('../public/components.js');await S.refresh();
    const upload=$('input[type=file]'),bytes=JSON.stringify(backup);
    Object.defineProperty(upload,'files',{value:[{size:Buffer.byteLength(bytes),text:async()=>bytes}]});
    upload.dispatchEvent(new window.Event('change',{bubbles:true}));
    await wait(()=>$('#dialog-title')?.textContent==='Restore ledger','restore preview');
    assert.match($('#dialog').textContent,/1 customers and 3 transactions/);
    fill(field('Type RESTORE to continue',$('#dialog')),'RESTORE');submit($('#dialog'));
    await wait(()=>!$('#dialog').open && store.customer(id).name==='QA Rani','restored contact');
    assert.equal(store.balancePaise(id),11525);assert.ok(fs.readdirSync(dir).some(n=>n.startsWith('before-restore-')));
  });
  await t.test('shop and assistant screens review expenses and show calculations from the ledger',async()=>{
    await route('business','Stock & expenses');click('Paid expense');
    fill(field('What was paid for?',$('#dialog')),'Transport');fill(field('Amount paid (₹)',$('#dialog')),'12.75');submit($('#dialog'));
    await wait(()=>$('#dialog-title')?.textContent==='Review shop operation','expense preview');
    assert.equal(store.commerce.events().length,0);submit($('#dialog'));
    await wait(()=>!$('#dialog').open && $('#main').textContent.includes('Transport'),'recorded expense');
    assert.equal(store.commerce.events()[0].impact.cashOut,12.75);
    await route('insights','Business assistant');click('Outstanding credit');
    await wait(()=>$('#main').textContent.includes('₹115.25'),'actual ledger response');
    assert.ok($('#main').textContent.includes('QA Rani'));
  });
  const passphrase='temporary testing passphrase';
  await t.test('offline forms create a customer, credit and partial payment, survive locking, and sync once',async()=>{
    await route('device','Device outbox');fill(field('Device passphrase'),passphrase);submit($('#main'));
    await wait(()=>$('#main').textContent.includes('Sync queue'),'outbox enabled');
    online=false;window.dispatchEvent(new window.Event('offline'));
    await wait(()=>$('#connection').textContent==='Offline','offline indicator');
    click('Add customer',$('#main'));fill(field('Customer name',$('#dialog')),'மீனா');submit($('#dialog'));
    await wait(()=>!$('#dialog').open && $('#main').textContent.includes('1 awaiting acknowledgement'),'offline customer');
    const localId=vault.value.queue[0].op.customerId;
    for(const [type,amount] of [['udhaar','101.50'],['payment','20.25']]){
      click('New entry',$('#main'));fill(field('Customer',$('#dialog')),localId);
      fill(field('Entry type',$('#dialog')),type);fill(field('Amount (₹)',$('#dialog')),amount);submit($('#dialog'));
      await wait(()=>!$('#dialog').open && $('#main').textContent.includes((type==='udhaar'?2:3)+' awaiting acknowledgement'),'queued '+type);
    }
    assert.equal(store.customer(localId),null);
    click('Lock outbox');await wait(()=>$('#main').textContent.includes('Unlock outbox'),'locked offline');
    assert.doesNotMatch(JSON.stringify(envelope),/மீனா/);
    fill(field('Device passphrase'),passphrase);submit($('#main'));
    await wait(()=>$('#main').textContent.includes('3 awaiting acknowledgement'),'unlocked offline');
    online=true;window.dispatchEvent(new window.Event('online'));
    await wait(()=>$('#main').textContent.includes('All device entries have been acknowledged'),'server acknowledged');
    assert.equal(store.entries(localId).length,2);assert.equal(store.balancePaise(localId),8125);
    click('Sync now');await wait(()=>!$('#main button[data-busy]'),'repeat sync');assert.equal(store.entries(localId).length,2);
  });
  await t.test('session expiry after durable payment submission preserves both the sign-in dialog and queued payment',async()=>{
    await route('customer/'+id,'QA Rani');click('Record payment');
    fill(field('Amount (₹)',$('#dialog')),'5.25');
    await browserFetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    submit($('#dialog'));await wait(()=>$('#dialog-title')?.textContent==='Sign in to your shop','expired session');
    assert.ok($('#dialog').open);assert.match($('#dialog').textContent,/1 queued/);assert.equal(vault.key,null);
    await new Promise(resolve=>setTimeout(resolve,30));assert.ok($('#dialog').open);assert.equal(store.balancePaise(id),11525);
    fill(field('Shop password',$('#dialog')),password);submit($('#dialog'));
    await wait(()=>!$('#dialog').open && $('#main').textContent.includes('Unlock outbox'),'authenticated and still locked locally');
    fill(field('Device passphrase'),passphrase);submit($('#main'));
    await wait(()=>$('#main').textContent.includes('All device entries have been acknowledged'),'retried after authentication');
    assert.equal(store.balancePaise(id),11000);assert.equal(vault.value.queue.length,0);assert.deepEqual(errors,[]);
  });
  await t.test('a denied microphone permission keeps Tamil text input available without starting capture',async()=>{
    const permission=new window.EventTarget();permission.state='denied';let starts=0;
    Object.defineProperty(window.navigator,'permissions',{configurable:true,value:{query:async()=>permission}});
    window.SpeechRecognition=class {start(){starts++;}abort(){}};
    await route('voice','Voice assistant');await wait(()=>$('.voice-reply').textContent.includes('Allow microphone'),'permission message');
    fill(field('Recognition language'),'ta');$('.record-button').click();
    assert.equal(starts,0);assert.equal(document.activeElement,$('#voice-text'));assert.equal($('#voice-text').lang,'ta-IN');
    assert.match($('.voice-studio').textContent,/பேச தொடவும்/);assert.equal($('#voice-text').disabled,false);
  });
  const tell=text=>{fill($('.counter-composer input'),text);submit($('.counter-bottom'));};
  const review=()=>$('.counter-review');
  await t.test('companion preferences, amount revision, quiet spoken confirmation, account reports and pinned undo use the live ledger',async()=>{
    vault.lock();const sessions=[];
    const permission=new window.EventTarget();permission.state='granted';
    Object.defineProperty(window.navigator,'permissions',{configurable:true,value:{query:async()=>permission}});
    window.SpeechRecognition=class {
      constructor(){sessions.push(this);}start(){this.onstart?.();}abort(){}stop(){return this.onend?.();}
    };
    await route('counter','Talk to Bahi');assert.equal($('.counter-shop').textContent,'QA Kirana');
    const greetingCount=store.entries().length;
    tell('Hello Bahi, how are you?');
    await wait(()=>$('.conversation-list').textContent.includes('doing great') && !$('.counter-send').disabled,'conversational greeting');
    assert.ok(review().hidden);assert.equal(store.entries().length,greetingCount);
    assert.doesNotMatch($('.conversation-list').textContent,/customer, amount and action|two possibilities/i);
    const initial=store.balancePaise(id),initialCount=store.entries(id).length;
    $('.counter-orb').click();
    const clearCredit=Object.assign([{transcript:'QA Rani ke naam 8 likh',confidence:.97}],{isFinal:true});
    sessions[0].onresult({results:[clearCredit]});sessions[0].onresult({results:[clearCredit]});await sessions[0].onend();
    assert.equal(store.balancePaise(id),initial+800);assert.equal(store.entries(id).length,initialCount+1);
    assert.ok(review().hidden);assert.match($('.conversation-list').textContent,/Server confirmed/);
    click('Undo this entry',$('.conversation-list'));await wait(()=>!review().hidden && !$('.counter-send').disabled,'fast entry undo card');
    click('Confirm',review());await wait(()=>store.balancePaise(id)===initial && !$('.counter-send').disabled,'fast entry undone');
    click('Clear',$('.counter-rail'));click('Preferences');
    fill(field('Assistant name',$('#dialog')),'Munim');fill(field('Conversation language',$('#dialog')),'hinglish');
    const strict=all('label',$('#dialog')).find(l=>l.textContent==='Review every financial entry');strict.querySelector('input').checked=true;
    submit($('#dialog'));await wait(()=>$('h1').textContent==='Talk to Munim','customized name');
    const count=store.entries(id).length,starting=store.balancePaise(id);
    tell('QA Rani ke naam 37.50 likh');await wait(()=>!review().hidden && review().textContent.includes('₹37.5'),'strict review');
    tell('Actually 32.75');await wait(()=>review().textContent.includes('₹32.75'),'revised amount');
    click('Change due date',review());await wait(()=>review().querySelector('input[type=date]'),'edit due date');
    fill(field('Due date',review()),'2028-03-01');click('Use date',review());
    await wait(()=>review().textContent.includes('Due 2028-03-01') && !$('.counter-orb').disabled,'updated review');
    $('.counter-orb').click();const final=Object.assign([{transcript:'haan',confidence:.25}],{isFinal:true});
    sessions.at(-1).onresult({results:[final]});await sessions.at(-1).onend();
    assert.equal(review().hidden,false);assert.equal(store.entries(id).length,count);
    click('Confirm',review());await wait(()=>$('.message-status:last-of-type') && $('.conversation-list').textContent.includes('Server confirmed'),'ack');
    assert.equal(store.balancePaise(id),starting+3275);
    click('Undo this entry',$('.conversation-list'));await wait(()=>!review().hidden && review().textContent.includes('Undo this entry'),'pinned undo review');
    click('Confirm',review());await wait(()=>store.balancePaise(id)===starting && !$('.counter-send').disabled,'undo receipt');
    assert.equal(store.history().at(-1).action,'undo');
    tell('QA Rani se aaj kitna paisa aaya?');await wait(()=>$('.conversation-list details'),'account ledger evidence');
    const today=store.snapshot().today,own=store.report('day',today,id),shop=store.report('day',today);
    assert.notEqual(own.payment,shop.payment);assert.ok($('.counter-transcript').textContent.includes('₹'+own.payment));
    assert.ok($('.counter-transcript').textContent.includes('QA Rani'));
    tell('Monthly summary');await wait(()=>$('.counter-transcript').textContent.includes('Net collections'),'monthly report');
    assert.ok($('.conversation-list').textContent.includes('Ledger revision'));
    click('Start counter session');let r=sessions.at(-1);
    const ambient=Object.assign([{transcript:'QA Rani 60 likh',confidence:.99}],{isFinal:true});
    r.onresult({results:[ambient]});assert.equal($('.counter-transcript').textContent,'');await r.onend();
    assert.ok(review().hidden);assert.equal(store.entries(id).length,count+1);
    await wait(()=>sessions.at(-1)!==r,'foreground recognition resumes');r=sessions.at(-1);
    r.onresult({results:[Object.assign([{transcript:'Munim, QA Rani 60 likh',confidence:.99}],{isFinal:true})]});await r.onend();
    assert.equal(review().hidden,false);click('Stop counter session');click('Cancel',review());
    const orb=$('.counter-orb'),before=sessions.length;
    await wait(()=>!orb.disabled && review().hidden,'ready for next push to talk');
    const pointer=name=>{const e=new window.MouseEvent(name,{bubbles:true,button:0});Object.defineProperties(e,{isPrimary:{value:true},pointerId:{value:1}});orb.dispatchEvent(e);};
    pointer('pointerdown');await wait(()=>sessions.length===before+1,'hold to talk');
    pointer('pointerup');orb.dispatchEvent(new window.MouseEvent('click',{bubbles:true,detail:1}));assert.equal(sessions.length,before+1);
    click('Privacy mode');assert.equal(orb.disabled,true);assert.equal($('.counter-composer input').disabled,false);assert.equal($('.conversation-list').childElementCount,0);
    await wait(()=>!$('.counter-action[data-busy]'),'privacy control ready');
    click('Leave privacy mode');assert.equal(orb.disabled,false);permission.state='denied';permission.dispatchEvent(new window.Event('change'));orb.click();
    assert.equal(sessions.length,before+1);assert.match($('.counter-feedback').textContent,/microphone/i);
  });
  await t.test('a dropped companion HTTP acknowledgement can be retried with the same ID or verified after reopening',async()=>{
    for(const [amount,reopen] of [[9.25,false],[13.5,true]]){
      const before=store.entries(id).length;
      tell('QA Rani ke naam '+amount+' likh');await wait(()=>!review().hidden && review().textContent.includes('Confirm'),'strict card');
      loseSyncReply=true;click('Confirm',review());await wait(()=>review().textContent.includes('Waiting for a verified receipt'),'uncertain receipt');
      assert.equal(store.entries(id).length,before+1);
      const key=Object.keys(window.localStorage).find(k=>k.startsWith('bol-counter-receipt/'));
      assert.ok(key);assert.deepEqual(Object.keys(JSON.parse(window.localStorage.getItem(key))).sort(),['epoch','id','shopId']);
      tell('QA Rani ka hisaab bata');await wait(()=>$('.counter-transcript').textContent.includes('QA Rani') && !$('.counter-send').disabled,'read balance during recovery');
      assert.equal(review().hidden,false);assert.equal(store.entries(id).length,before+1);
      if(reopen){
        await route('overview','Business overview');await route('counter','Talk to Munim');
        await wait(()=>$('.counter-feedback').textContent.includes('Server confirmed the earlier request'),'recovered receipt');
      }else{click('Retry same request',review());await wait(()=>review().hidden && !$('.counter-send').disabled,'same receipt');}
      assert.equal(window.localStorage.getItem(key),null);assert.equal(store.entries(id).length,before+1);
    }
  });
  await t.test('connectivity loss during companion confirmation saves locally and upgrades the same history row after replay',async()=>{
    await route('device','Device outbox');fill(field('Device passphrase'),passphrase);submit($('#main'));
    await wait(()=>$('#main').textContent.includes('Sync queue'),'unlocked');
    await route('counter','Talk to Munim');const original=store.balancePaise(id),count=store.entries(id).length;
    tell('QA Rani ke naam 14.25 likh');await wait(()=>!review().hidden,'review before outage');
    online=false;window.dispatchEvent(new window.Event('offline'));
    await wait(()=>$('.counter-connection').textContent.includes('Offline'),'offline companion');
    assert.equal($('.counter-dashboard').hidden,true);click('Confirm',review());
    await wait(()=>$('.conversation-list').textContent.includes('Saved locally · waiting to sync'),'local receipt');
    const status=all('.message-status').at(-1);assert.equal(store.entries(id).length,count);
    assert.equal(vault.value.queue.length,1);assert.doesNotMatch(JSON.stringify(envelope),/QA Rani|14\.25/);
    assert.equal($('.counter-totals .as-of').textContent.startsWith('Last confirmed'),true);
    tell('Uska hisaab bata');await wait(()=>$('.counter-transcript').textContent.includes('Device balance'),'qualified projected balance');
    assert.ok($('.counter-transcript').textContent.includes('₹'+((original+1425)/100)));
    online=true;window.dispatchEvent(new window.Event('online'));await wait(()=>status.textContent.includes('Server confirmed'),'receipt upgrade');
    assert.equal(vault.value.queue.length,0);assert.equal(store.entries(id).length,count+1);
    assert.equal(store.balancePaise(id),original+1425);assert.deepEqual(errors,[]);
  });
  await t.test('an actual due installment opens a reminder preview and briefing preferences silence the note',async()=>{
    const c=store.addCustomer({name:'Due account'}),today=store.snapshot().today;
    store.addEntry({customerId:c.id,type:'udhaar',amount:48.75,due:today});
    const {S}=await import('../public/components.js');await S.refresh();
    await wait(()=>$('.counter-brief button')?.textContent.includes(c.name),'dated installment');
    click('Preview reminder · '+c.name,$('.counter-brief'));await wait(()=>$('#dialog-title')?.textContent==='Reminder preview','counter reminder');
    assert.match($('.message-preview').textContent,/48.75/);close();click('Preferences');
    for(const box of all('input[type=checkbox]',$('#dialog'))){
      if(/Opening balance|Due-today|Evening collections/.test(box.closest('label').textContent))box.checked=false;
    }
    submit($('#dialog'));await wait(()=>!$('#dialog').open && $('.counter-brief').hidden,'quiet counter');
    assert.equal(store.entries(c.id).length,1);assert.deepEqual(errors,[]);
  });
  await t.test('unreadable preferences default to review and a failed briefing can be retried without posting',async()=>{
    await route('overview','Business overview');
    const key=Object.keys(window.localStorage).find(k=>k.startsWith('bol-counter-prefs/'));
    window.localStorage.setItem(key,'{incomplete');failBrief=true;
    await route('counter','Talk to Bahi');
    await wait(()=>$('.counter-brief').textContent.includes('Retry briefing'),'briefing error');
    click('Retry briefing',$('.counter-brief'));await wait(()=>$('.counter-brief').textContent.includes('Due account'),'briefing recovered');
    const n=store.entries(id).length;tell('QA Rani ke naam 7.25 likh');await wait(()=>!review().hidden,'review by default');
    assert.ok(review().textContent.includes('₹7.25'));assert.equal(store.entries(id).length,n);assert.deepEqual(errors,[]);
  });
  await t.test('Business Brain, Morning Intelligence and speech recovery work across counter and dashboard',async()=>{
    click('Cancel',review());
    await wait(()=>review().hidden && !$('.counter-send').disabled,'review cancelled');
    assert.ok($('.counter-brief')?.textContent.includes('Morning Intelligence'),'prominent top morning intelligence');
    assert.equal(all('.counter-kpi').length,4,'four concise real-data metrics on counter');
    tell('Bahi, aaj ka complete business update do.');
    await wait(()=>$('.counter-brain-card') && $('.counter-brain-followups'),'counter brain card');
    assert.ok($('.conversation-list').textContent.includes('QA Rani'));
    assert.ok($('.message-kind.kind-insight'),'clear insight category separation');
    await route('morning','Morning Intelligence');
    await wait(()=>$('.morning-narrative') && $('#main').textContent.includes('8. Recommended actions'),'morning intelligence page');
    assert.ok($('#main').textContent.includes('Transport'));
    click('Hear briefing');
    await wait(()=>$('#notice:not([hidden])'),'voice unavailable fallback notice');
    await route('insights','Business assistant');
    fill($('#main input[required]'),'Is mahine kitna kharcha hua?');submit($('#main'));
    await wait(()=>$('.brain-narrative')?.textContent.includes('12.75'),'brain expense explanation');
    assert.deepEqual(errors,[]);
  });
  await t.test('dashboard failures are visible and retry restores the business panels',async()=>{
    let fail=true;
    global.fetch=async(input,options)=>{
      if(fail && new URL(input,base).pathname==='/api/business'){
        fail=false;return new Response(JSON.stringify({ok:false,error:'Performance temporarily unavailable.'}),{status:503});
      }
      return browserFetch(input,options);
    };
    try{
      await route('overview','Business overview');
      await wait(()=>$('.dashboard-live')?.textContent.includes('Performance unavailable'),'visible dashboard error');
      click('Retry',$('.dashboard-live'));
      await wait(()=>$('.dashboard-live')?.textContent.includes('Business performance'),'dashboard recovered');
      assert.equal($('.dashboard-live').getAttribute('aria-busy'),'false');
    }finally{global.fetch=browserFetch;}
  });
  await t.test('rapid dashboard period changes discard a slower previous response',async()=>{
    let release,finished;
    global.fetch=async(input,options)=>{
      const response=await browserFetch(input,options),url=new URL(input,base);
      if(url.pathname==='/api/business' && url.searchParams.get('period')==='day'){
        await new Promise(resolve=>{release=resolve;});finished=true;
      }
      return response;
    };
    try{
      fill($('[aria-label="Dashboard period"]'),'day');await wait(()=>release,'held day response');
      fill($('[aria-label="Dashboard period"]'),'week');
      await wait(()=>$('.dashboard-live .range')?.textContent==='This Week','newer week response');
      release();await wait(()=>finished,'older response released');
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal($('.dashboard-live .range').textContent,'This Week');
      assert.equal($('[aria-label="Dashboard period"]').value,'week');
    }finally{release?.();global.fetch=browserFetch;}
  });
  await t.test('briefing language changes keep the newest response and preserve signed corrections in charts',async()=>{
    let release,finished;
    global.fetch=async(input,options)=>{
      const response=await browserFetch(input,options),url=new URL(input,base);
      if(url.pathname==='/api/morning'){
        if(url.searchParams.get('lang')==='en'){
          await new Promise(resolve=>{release=resolve;});finished=true;
        }
        const data=await response.json();data.morning.sections.trends.series7d[0].payment=-50;
        return new Response(JSON.stringify(data),{status:response.status});
      }
      return response;
    };
    try{
      await route('morning','Morning Intelligence');await wait(()=>$('.morning-narrative'),'briefing loaded');
      fill($('[aria-label="Briefing language"]'),'en');await wait(()=>release,'held English briefing');
      fill($('[aria-label="Briefing language"]'),'hi');await wait(()=>$('.morning-narrative')?.lang==='hi','Hindi briefing');
      const latest=$('.morning-narrative').textContent;
      release();await wait(()=>finished,'older briefing released');await new Promise(resolve=>setImmediate(resolve));
      assert.equal($('.morning-narrative').textContent,latest);assert.equal($('.morning-narrative').lang,'hi');
      const negative=all('.morning-chart rect').find(n=>n.querySelector('title')?.textContent.includes('₹-50'));
      assert.ok(negative,'negative collection has a chart bar');assert.ok(Number(negative.getAttribute('height'))>0);
      assert.equal(Number(negative.getAttribute('y')),89,'correction plots below zero');
    }finally{release?.();global.fetch=browserFetch;}
  });
  await t.test('calendar follow-ups download a web reminder without changing the ledger',async()=>{
    await route('counter','Talk to Bahi');const before=store.entries().length;
    tell('kal mujhe QA Rani ko yaad dilana');
    await wait(()=>$('.conversation-list').textContent.includes('Download calendar reminder'),'web calendar action');
    let file;const original=URL.createObjectURL;URL.createObjectURL=blob=>{file=blob;return 'blob:'+base+'/calendar';};
    const prevent=e=>{if(e.target.matches('a[download$=".ics"]'))e.preventDefault();};
    document.addEventListener('click',prevent,{capture:true});
    try{
      click('Download calendar reminder');await wait(()=>file,'calendar file');
      assert.equal(file.type,'text/calendar;charset=utf-8');
      const content=await file.text();assert.match(content,/BEGIN:VCALENDAR\r\nVERSION:2.0/);
      assert.match(content,/DTSTART;VALUE=DATE:\d{8}/);assert.match(content,/SUMMARY:Follow up with QA Rani/);
      assert.equal(store.entries().length,before);
    }finally{URL.createObjectURL=original;document.removeEventListener('click',prevent,{capture:true});}
    assert.deepEqual(errors,[]);
  });
  await t.test('localized examples fill text without posting and the visible account context can be cleared',async()=>{
    const before=store.entries().length,lang=$('[aria-label="Conversation language"]'),original=lang.value;
    for(const code of ['en','hinglish','hi','pa','mr','ta']){
      fill(lang,code);$('.counter-example').click();
      assert.ok($('.counter-composer input').value.includes('500'));assert.equal(store.entries().length,before);
      assert.ok($('.counter-guide-steps').textContent.length>50);
    }
    fill($('.counter-composer input'),'');fill(lang,original);
    tell('QA Rani ka balance bata');await wait(()=>!$('.counter-focus').hidden && !$('.counter-send').disabled,'visible account context');
    assert.ok($('.counter-focus').textContent.includes('QA Rani'));
    click('Clear account');assert.equal($('.counter-focus').hidden,true);
    tell('Unhone 1 rupaye de diye');await wait(()=>!review().hidden && !$('.counter-send').disabled,'missing reference requires a name');
    assert.ok(review().textContent.includes('Customer account'));click('Cancel',review());
    await wait(()=>review().hidden && !$('.counter-send').disabled,'draft cancelled');
    assert.equal(store.entries().length,before);
  });
  await t.test('an app update waits for text, active reviews and dialogs before allowing a deliberate reload',async()=>{
    const {offerAppUpdate}=await import('../public/device.js');let reloads=0;
    offerAppUpdate(()=>reloads++);assert.equal($('#app-update').hidden,false);
    fill($('.counter-composer input'),'Unfinished entry');click('Reload app');assert.equal(reloads,0);
    fill($('.counter-composer input'),'');
    tell('QA Rani ke naam 11.25 likh');await wait(()=>!review().hidden && !$('.counter-send').disabled,'review before update');
    click('Change amount',review());assert.equal($('.counter-composer input').value,'11.25');
    fill($('.counter-composer input'),'12.25');submit($('.counter-bottom'));
    await wait(()=>review().textContent.includes('₹12.25') && !$('.counter-send').disabled,'visible amount correction');
    click('Reload app');assert.equal(reloads,0);assert.equal(review().hidden,false);
    click('Cancel',review());await wait(()=>review().hidden && !$('.counter-send').disabled,'finish before update');
    click('Preferences');fill(field('Assistant name',$('#dialog')),'Bahi');click('Reload app');assert.equal(reloads,0);close();
    click('Reload app');assert.equal(reloads,1);$('#app-update').hidden=true;
    assert.deepEqual(errors,[]);
  });
  await t.test('leaving the business assistant releases recognition and ignores late speech',async()=>{
    const permission=new window.EventTarget();permission.state='granted';let recognizer,aborted=0,requests=0;
    Object.defineProperty(window.navigator,'permissions',{configurable:true,value:{query:async()=>permission}});
    window.SpeechRecognition=class{constructor(){recognizer=this;}start(){this.onstart?.();}abort(){aborted++;}};
    global.fetch=async(input,options)=>{if(new URL(input,base).pathname==='/api/insights')requests++;return browserFetch(input,options);};
    try{
      await route('insights','Business assistant');click('Speak');assert.ok(recognizer);assert.equal($('#main button[aria-pressed=true]').textContent,'Finish speaking');
      const late=recognizer.onresult;await route('overview','Business overview');assert.equal(aborted,1);
      const final=Object.assign([{transcript:'Outstanding credit',confidence:.99}],{isFinal:true});late({results:[final]});
      await new Promise(resolve=>setImmediate(resolve));assert.equal(requests,0,'late speech cannot run a report after navigation');
    }finally{global.fetch=browserFetch;}
    assert.deepEqual(errors,[]);
  });
  await t.test('business question failures can be retried and reads carry their originating shop identity',async()=>{
    const {S}=await import('../public/components.js');let fail=true;
    global.fetch=async(input,options)=>{
      if(new URL(input,base).pathname==='/api/insights'){
        const request=JSON.parse(options.body);assert.equal(request.shopId,S.config.shopId);assert.equal(request.epoch,S.config.epoch);
        if(fail){fail=false;return new Response(JSON.stringify({ok:false,error:'Please retry this report.'}),{status:503});}
      }
      return browserFetch(input,options);
    };
    try{
      await route('insights','Business assistant');click('Outstanding credit');
      await wait(()=>$('.brain-answer').textContent.includes('Retry question'),'report error recovery');
      click('Retry question');await wait(()=>$('.brain-answer .report-metrics'),'report retry');
      assert.ok($('.brain-answer').textContent.includes('Calculated from shop records'));assert.equal($('.brain-answer').getAttribute('aria-busy'),'false');
    }finally{global.fetch=browserFetch;}
    assert.deepEqual(errors,[]);
  });
  await t.test('counter chat supports Jarvis-style offers, customer credit advice and workspace links without mutating the ledger',async()=>{
    await route('counter','Talk to Bahi');
    const entriesBefore=store.entries().length;
    tell('Should I give QA Rani more credit?');
    await wait(()=>$('.conversation-list').textContent.includes('QA Rani') && !$('.counter-send').disabled,'customer credit advice');
    tell('Business is slow today.');
    await wait(()=>$('.conversation-list').textContent.includes('overdue') && !$('.counter-send').disabled,'situational slow-day reply');
    tell('Yes');
    await wait(()=>$('.conversation-list details') && !$('.counter-send').disabled,'accept conversational offer');
    tell('Open morning briefing');
    await wait(()=>$('.conversation-list').textContent.includes('Open Morning Intelligence') && !$('.counter-send').disabled,'navigation button rendered');
    assert.equal(store.entries().length,entriesBefore);
    assert.deepEqual(errors,[]);
  });
  await t.test('phone installation manifest, shortcuts, counter install guide and prompt handling work end to end',async()=>{
    const manifestRes=await nativeFetch(base+'/manifest.webmanifest');
    assert.equal(manifestRes.status,200);
    const manifest=await manifestRes.json();
    assert.equal(manifest.display,'standalone');
    assert.equal(manifest.start_url,'/');
    assert.ok(manifest.icons.some(i=>i.sizes==='192x192' && i.purpose.includes('maskable')));
    assert.ok(manifest.shortcuts.some(s=>s.url==='/#morning'));

    await route('counter','Talk to Bahi');
    click('Install app');
    await wait(()=>$('#dialog').open && $('#dialog-title')?.textContent==='Install on your phone','phone install guide');
    assert.match($('#dialog').textContent,/Add to Home|Install app/i);
    close();

    await route('settings','Settings');
    assert.ok($('#main').textContent.includes('Phone app'));
    assert.ok($('#main').textContent.includes('Install on phone'));

    let prompted=0;
    const installEvent=new window.Event('beforeinstallprompt');
    installEvent.prompt=async()=>{prompted++;};
    installEvent.userChoice=Promise.resolve({outcome:'accepted'});
    window.dispatchEvent(installEvent);
    click('Install on phone');
    await wait(()=>prompted===1,'native beforeinstallprompt invoked');
    assert.deepEqual(errors,[]);
  });
});
