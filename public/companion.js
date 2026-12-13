import {S,el,button,link,field,select,form,dialog,api,update,money,dateLabel,download} from './components.js';
import {icon} from './icons.js';
import {vault,localState,deviceWrite,isSyncing,openInstallFlow,isStandaloneApp} from './device.js';
import {verifiedReceipt} from './vault.js';
import {Conversation,addressed,languageOf} from './conversation.js';
import {conversationalTurn} from './intelligence.js';
import {createCounterSpeech} from './counter-speech.js';
import {words,languageChoices,counterGuide} from './counter-copy.js';
import {istToday,iso,addDays} from './parser.js';
import {showReminder} from './accounts.js';

const defaults={name:'Bahi',lang:'hi',voice:'',rate:1,systemSpeech:false,formal:false,strict:false,spoken:true,private:false,morning:true,dues:true,evening:true};
const choice=(label,checked)=>el('label',{class:'counter-check'},el('input',{type:'checkbox',checked}),label);
const nowTime=()=>new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
const deviceBook=()=>vault?.value && localState();
const currentBook=()=>S.offline?deviceBook():S.data?{state:S.data,config:S.config}:null;

function idleWave(){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 600 84');svg.setAttribute('preserveAspectRatio','none');
  const bars=[];
  for(let x=0;x<=600;x+=6){
    const envelope=Math.sin(Math.PI*x/600)**1.4;
    const h=1.5+envelope*(3+23*Math.abs(Math.sin(x*.032)*Math.cos(x*.11)));
    bars.push('M'+x+' '+(42-h).toFixed(1)+'v'+(2*h).toFixed(1));
  }
  path.setAttribute('d',bars.join(' '));svg.append(path);return svg;
}
export function createCompanion(platform={}){
  const base=currentBook(),scope=JSON.stringify([base?.config.shopId,base?.config.epoch]);
  const prefKey='bol-counter-prefs/'+(base?.config.shopId || 'locked'),receiptKey='bol-counter-receipt/'+(base?.config.shopId || 'locked');
  let stored={},preferencesUnreadable=false;
  try{
    stored=JSON.parse(window.localStorage.getItem(prefKey) || '{}');
    if(!stored || typeof stored!=='object' || Array.isArray(stored) ||
      Object.keys(defaults).some(k=>k in stored && typeof stored[k]!==typeof defaults[k]) ||
      ('rate' in stored && ![0.8,1,1.2].includes(stored.rate)) || ('lang' in stored && !languageChoices.some(([key])=>key===stored.lang)))throw Error();
  }catch{stored={strict:true,spoken:false};preferencesUnreadable=true;}
  const prefs={...defaults,strict:!!platform.requireVault || !!base?.config.demo,lang:base?.config.lang || 'hi',...stored};
  const chat=new Conversation(),lines=[],records=new Map();
  let alive=true,busy=false,unverified=null,receiptRef=null,speech,brief=null,briefKey='',briefError='',lastStatus='idle',generation=0,attempt=null,checking=false,lastAlternatives=[],lastUtterance='';
  const root=el('div',{class:'counter',id:'counter-companion'});
  const transcript=el('p',{class:'counter-transcript','aria-live':'polite'}),note=el('p',{class:'counter-feedback',role:'status'});
  const retryRow=el('div',{class:'counter-retry',hidden:true},
    button('Retry mic',()=>{note.textContent='';retryRow.hidden=true;speech.start(false);},'counter-inline','mic'),
    button('Type below',()=>{retryRow.hidden=true;input.focus();},'counter-inline','keyboard'));
  const showFeedback=(msg,withRetry=false)=>{note.textContent=msg;retryRow.hidden=!msg || !withRetry || prefs.private;};
  if(preferencesUnreadable)note.textContent='Previous preferences could not be read. This session reviews every entry and starts with voice replies off.';
  const title=el('h1'),phase=el('span',{class:'counter-phase','aria-live':'polite'});
  const welcome=el('p',{class:'counter-welcome'},'A little less bookkeeping. A little more business. Speak or type to manage your shop.');
  const exampleName=base?.state.customers[0]?.name || 'Sharma ji';
  const example=button('',()=>{speech.stop();input.value=counterGuide(prefs.lang,exampleName).example;input.focus();},'counter-example');
  const guideSteps=el('ol',{class:'counter-guide-steps'});
  const tapLabel=el('span',{class:'counter-tap-label'},'Tap to talk');
  const language=select(languageChoices,prefs.lang);language.setAttribute('aria-label','Conversation language');
  const langWrap=el('div',{class:'counter-lang-wrap'},icon('globe',15),language);
  const chatStatus=el('span',{class:'counter-chat-status'},'Online'),chatTitle=el('h2',{},prefs.name),chatAvatar=el('span',{class:'counter-chat-avatar','aria-hidden':'true'},Array.from(prefs.name)[0]?.toUpperCase() || 'B');
  const stream=el('ol',{class:'conversation-list','aria-label':'Recent conversation','aria-live':'polite'});
  const focusName=el('strong'),focusBalance=el('small');
  const clearFocus=button('Clear account',()=>{if(busy || chat.pending)return;chat.focus=null;controls();},'counter-inline');
  const focusBox=el('div',{class:'counter-focus','aria-label':'Account in focus',hidden:true},el('div',{},el('small',{},'Account in focus'),focusName,focusBalance),clearFocus);
  const review=el('section',{class:'counter-review','aria-label':'Current request',hidden:true});
  const metrics=el('div',{class:'counter-totals'}),briefBox=el('section',{class:'counter-brief','aria-label':'Morning Intelligence',hidden:true});
  const queriesBox=el('div',{class:'counter-queries'});
  const shopLabel=el('small',{class:'counter-shop'});
  const connectionLink=link('Online','device','counter-connection');connectionLink.setAttribute('aria-label','Connection and device outbox');
  const dashboard=link('Business dashboard','overview','counter-dashboard','overview');
  const input=el('input',{type:'text',maxLength:500,required:true,autocomplete:'off',placeholder:'Type to '+prefs.name+'…','aria-label':'Message to your companion'});
  const submit=el('button',{type:'submit',class:'counter-send','aria-label':'Send message'},icon('arrow',19));
  const composer=el('form',{class:'counter-composer',onsubmit:e=>{e.preventDefault();if(busy || !input.value.trim())return;const text=input.value;input.value='';speech.stop();turn(text,{source:'text'});}},
    icon('keyboard',19),input,submit);
  let pressTimer,held=false,pressId=null;
  const orb=button('',e=>{
    if(held && e.detail){held=false;return;}
    if(lastStatus==='armed')speech.stop();
    else if(lastStatus==='listening')speech.endTurn();
    else if(lastStatus==='starting')return;
    else {note.textContent='';speech.start(false);}
  },'counter-orb','mic');
  orb.addEventListener('contextmenu',e=>e.preventDefault());
  orb.addEventListener('pointerdown',e=>{
    if(e.button!==0 || !e.isPrimary || orb.disabled)return;
    clearTimeout(pressTimer);held=false;pressId=e.pointerId;orb.setPointerCapture?.(pressId);
    pressTimer=setTimeout(()=>{
      if(!alive || document.hidden || prefs.private || busy)return;
      held=true;note.textContent='';speech.start(false);
    },350);
  });
  orb.addEventListener('pointerup',e=>{
    if(pressId!==e.pointerId)return;
    clearTimeout(pressTimer);pressId=null;if(held)speech.endTurn();
  });
  const cancelPress=e=>{
    clearTimeout(pressTimer);
    if(pressId!==null && held){
      if(e?.type==='pointercancel' && lastStatus==='listening')speech.endTurn();
      else if(lastStatus!=='starting')speech.stop();
    }
    held=false;pressId=null;
  };
  orb.addEventListener('pointercancel',cancelPress);orb.addEventListener('lostpointercapture',cancelPress);
  const foreground=button('Start counter session',()=>{if(speech.foreground)speech.stop();else{note.textContent='';speech.start(true);}},'counter-action');
  const audio=button('',()=>{prefs.spoken=!prefs.spoken;if(!prefs.spoken)speech.stop();savePrefs();controls();},'counter-action');
  const privacy=button('',()=>{
    prefs.private=!prefs.private;savePrefs();speech.privacy(prefs.private);
    if(prefs.private){generation++;chat.reset();lines.length=0;records.clear();stream.replaceChildren();review.hidden=true;transcript.textContent='';}
    controls();refresh();
  },'counter-action');
  const wave=el('canvas',{class:'counter-wave',width:600,height:84,'aria-hidden':'true'});
  const waveWrap=el('div',{class:'counter-signal','aria-hidden':'true'},idleWave(),wave);
  function waveform(samples){
    if(!alive)return;
    waveWrap.classList.toggle('has-signal',!!samples);
    if(!samples)return;
    const ctx=wave.getContext('2d');if(!ctx)return;
    ctx.clearRect(0,0,600,84);ctx.lineWidth=2;ctx.strokeStyle='#62bc92';ctx.beginPath();
    samples.forEach((v,i)=>{const x=i*600/(samples.length-1),y=42+(v-128)*0.48;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
    ctx.stroke();
  }
  const levels=[];
  function meterLevel(db){
    if(db===null){levels.length=0;waveform(null);return;}
    levels.push(Math.min(37,Math.max(1,(db+3)*2.3)));if(levels.length>60)levels.shift();
    const ctx=wave.getContext('2d');if(!ctx)return;
    waveWrap.classList.add('has-signal');ctx.clearRect(0,0,600,84);ctx.beginPath();ctx.strokeStyle='#62bc92';ctx.lineWidth=3;
    levels.forEach((level,i)=>{const x=(60-levels.length+i)*10;ctx.moveTo(x,42-level);ctx.lineTo(x,42+level);});ctx.stroke();
  }
  function savePrefs(){
    try{window.localStorage.setItem(prefKey,JSON.stringify(prefs));}
    catch{note.textContent='Preferences apply in this session. Browser storage could not save them for the next visit.';}
  }
  function controls(){
    const state=lastStatus;
    const waiting=state==='idle' && chat.pending ? (chat.pending.need==='review'||chat.pending.need==='overpay'?'confirm':'clarify') : '';
    const visual=waiting || state;
    const guide=counterGuide(prefs.lang,exampleName);
    welcome.textContent=guide.intro;example.textContent='“'+guide.example+'”';example.setAttribute('aria-label','Use example: '+guide.example);
    example.hidden=!!waiting || state!=='idle' || prefs.private;
    guideSteps.replaceChildren(...guide.steps.map(text=>el('li',{},text)));
    const focused=chat.focus && chat.focus.until>Date.now() && currentBook()?.state.customers.find(c=>c.id===chat.focus.id && c.name===chat.focus.name);
    focusBox.hidden=!focused || !!chat.pending || prefs.private;
    if(focused){focusName.textContent=focused.name;focusBalance.textContent=(S.offline || vault?.value?.queue.length?'Device balance · ':'Balance · ')+money(focused.balance);}
    clearFocus.disabled=busy || !!chat.pending;
    root.dataset.state=visual;root.dataset.private=String(prefs.private);
    phase.textContent=prefs.private?'Privacy mode · microphone off':waiting==='confirm'?'Needs your confirmation':waiting==='clarify'?'Needs clarification':({idle:speech?.foreground?'Counter session · waiting':'Ready',starting:'Opening microphone…',listening:'Listening',armed:'Listening for '+prefs.name,transcribing:'Understanding',thinking:'Thinking',speaking:'Speaking'}[state]);
    title.textContent=waiting==='confirm'?'Please confirm':waiting==='clarify'?'Tell me a little more':state==='armed'?'Say “'+prefs.name+'”':state==='listening'?'I’m listening.':state==='thinking'?'One moment…':state==='speaking'?prefs.name+' says…':'Talk to '+prefs.name;
    chatTitle.textContent=prefs.name;chatAvatar.textContent=Array.from(prefs.name)[0]?.toUpperCase() || 'B';
    orb.setAttribute('aria-label',state==='speaking'?'Interrupt and speak':state==='armed'?'Stop listening for '+prefs.name:state==='listening'?'Finish this turn':'Tap to talk');
    orb.setAttribute('aria-pressed',String(state==='listening' || state==='armed'));orb.disabled=prefs.private || busy;
    foreground.textContent=speech?.foreground?'Stop counter session':platform.wakeAvailable?.()===false?'Hands-free unavailable':platform.createSpeech?'Listen for '+prefs.name:'Start counter session';foreground.disabled=prefs.private || platform.wakeAvailable?.()===false || (busy && !speech?.foreground);
    foreground.setAttribute('aria-pressed',String(!!speech?.foreground));
    audio.textContent=prefs.spoken?'Voice replies on':'Voice replies off';audio.setAttribute('aria-pressed',String(prefs.spoken));audio.disabled=prefs.private;
    privacy.textContent=prefs.private?'Leave privacy mode':'Privacy mode';privacy.setAttribute('aria-pressed',String(prefs.private));
    input.placeholder='Try “Ramesh paid 200”';submit.disabled=busy;
    tapLabel.textContent=state==='speaking'?'Tap orb to stop speaking':state==='starting'?'Starting mic…':state==='listening'?'Listening — tap orb when done':state==='thinking'?'Processing…':'Tap to talk';
    briefBox.hidden=!briefBox.childElementCount || prefs.private || (state!=='idle' && state!=='speaking') || !!chat.pending || !!speech?.foreground;
  }
  speech=(platform.createSpeech || createCounterSpeech)({preferences:()=>prefs,awaitingReply:()=>!!chat.pending,addressed,locale:()=>(prefs.lang==='hinglish'?'hi':prefs.lang)+'-IN',onState:(state)=>{if(alive){lastStatus=state;controls();}},
    onTranscript:text=>{transcript.textContent=!speech.foreground || addressed(text,prefs.name).direct?text:'';},
    onMessage:text=>{const blocked=/blocked|denied|unavailable|HTTPS|permission/i.test(text);showFeedback(text,!!text && !blocked);},onSamples:waveform,onLevel:meterLevel,
    onAlternatives:alts=>{lastAlternatives=Array.isArray(alts)?alts:[];},
    onSuspend:()=>{cancelPress();generation++;chat.reset();review.hidden=true;transcript.textContent='';if(unverified)uncertainCard();},
    onTurn:(text,meta)=>{lastUtterance=text;retryRow.hidden=true;return turn(text,meta);}});
  speech.privacy(prefs.private);
  function settings(){
    speech.stop();
    const name=el('input',{value:prefs.name,required:true,maxLength:24}),lang=select(languageChoices,prefs.lang);
    const voices=select([],''),synth=platform.voices || window.speechSynthesis;
    const loadVoices=()=>{const tag=(lang.value==='hinglish'?'hi':lang.value);
      voices.replaceChildren(el('option',{value:''},'Device default'),...(synth?.getVoices() || []).filter(v=>v.lang.toLowerCase().startsWith(tag)).map(v=>el('option',{value:v.voiceURI},v.name)));
      if([...voices.options].some(o=>o.value===prefs.voice))voices.value=prefs.voice;};
    loadVoices();lang.onchange=loadVoices;synth?.addEventListener?.('voiceschanged',loadVoices);
    const checks=[['strict','Review every financial entry'],['formal','Use concise, formal acknowledgements'],['morning','Opening balance note'],['dues','Due-today reminder suggestions'],['evening','Evening collections summary']].map(([key,label])=>[key,choice(label,prefs[key])]);
    const rate=select([['0.8','Slower'],['1','Normal'],['1.2','Faster']],String(prefs.rate));
    const provider=platform.createSpeech && choice('Use the system recognizer for tap-to-talk (it may send audio to its provider)',prefs.systemSpeech);
    const d=dialog('Companion preferences',form([field('Assistant name',name),field('Conversation language',lang),field('Regional voice',voices),field('Speaking speed',rate),provider,...checks.map(x=>x[1]),
      el('p',{class:'muted'},platform.createSpeech?'Hands-free recognition and spoken replies use installed device models.':'These preferences apply to this shop on this device. Speech recognition may use your browser’s speech service.')],
      'Save preferences',async()=>{
        if(!name.value.trim())throw Error('Enter an assistant name.');
        Object.assign(prefs,{name:name.value.trim(),lang:lang.value,voice:voices.value,rate:Number(rate.value),systemSpeech:!!provider && provider.querySelector('input').checked});
        for(const [key,label] of checks)prefs[key]=label.querySelector('input').checked;
        language.value=prefs.lang;savePrefs();chat.pending=null;review.hidden=true;if(unverified)uncertainCard();refresh();d.close();
      }));
    d.addEventListener('close',()=>synth?.removeEventListener?.('voiceschanged',loadVoices),{once:true});
  }
  language.onchange=()=>{speech.stop();prefs.lang=language.value;savePrefs();renderBrief();};
  function line(who,text,status='',extra=null,lang=prefs.lang,category=''){
    if(!alive || (prefs.private && who==='You'))return null;
    if(prefs.private){stream.replaceChildren();lines.length=0;records.clear();}
    const kind=category || (who==='You'?'user':'conversation');
    const tagLabel={financial:'Ledger',insight:'Business Brain',conversation:'Companion'}[kind];
    const meta=el('small',{class:'message-status'},status);
    const row=el('li',{class:(who==='You'?'from-shop':'from-bahi')+' kind-'+kind},
      el('div',{class:'message-head'},el('strong',{},who),tagLabel && el('span',{class:'message-kind kind-'+kind},tagLabel),el('time',{},nowTime())),
      el('p',{lang:lang==='hinglish'?'hi-Latn':lang},text),meta,extra);
    stream.append(row);lines.push(row);
    if(lines.length>12){const oldest=lines.shift();oldest.remove();for(const [id,m] of records)if(oldest.contains(m))records.delete(id);}
    stream.scrollTop=stream.scrollHeight;return meta;
  }
  function reply(text,lang,status='',extra=null,voice=true,category='conversation'){
    const meta=line(prefs.name,text,status,extra,lang,category);
    transcript.textContent=text;
    if(voice && prefs.spoken && !prefs.private)speech.say(text,lang,prefs.voice,prefs.rate);
    return meta;
  }
  const typeWord=(p,l)=>words(p.type==='payment'?'payment':'credit',l);
  function card(result){
    const p=result.plan,l=p.lang || prefs.lang,values={name:p.customer?.name || '',amt:money(p.amount || 0),bal:money(p.customer?.balance || 0),type:typeWord(p,l)};
    const key=result.need==='review' && p.intent==='undo'?'undoReview':result.need;
    const notes=result.need==='review'?[p.newCustomer && words('newAccount',l),p.duplicate && words('duplicate',l),p.due && words('dueOn',l,{day:p.due})]:[];
    reply([...notes,words(key,l,values)].filter(Boolean).join(' '),l,'',null,true,'financial');review.replaceChildren();review.hidden=false;
    const execute=fn=>async()=>{if(busy)return;speech.stop();await perform(fn());};
    if(result.need==='review'){
      review.append(el('strong',{},p.customer.name+' · '+money(p.amount)),el('p',{},[p.intent==='undo'?'Undo this entry · '+typeWord(p,l):p.type==='payment'?'Payment received':'Credit issued',
        p.target?.ts && new Date(p.target.ts).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST',
        p.newCustomer?'Create new customer':'',p.duplicate?'Matching recent entry':'',p.due?'Due '+p.due:''].filter(Boolean).join(' · ')),
        button('Confirm',execute(()=>chat.approve(bookForTurn())),'primary','check'));
      if(p.intent==='entry')review.append(button('Change amount',()=>{if(busy)return;speech.stop();input.value=String(p.amount);input.focus();input.select();},'secondary','edit'));
      if(p.intent==='entry' && p.type==='udhaar')review.append(button('Change due date',execute(()=>{
        chat.enter(bookForTurn());return chat.pending?.plan===p?chat.ask('due',{...p,explicit:false}):{kind:'expired'};
      }),'secondary'));
    } else if(result.need==='customer' || result.need==='name'){
      const who=select([['','Choose a customer'],...result.choices.map(c=>[c.id,c.name+' · '+money(c.balance)+' · '+(c.phone?c.phone.slice(-4):c.id.slice(-6))])],'');
      const use=button('Use account',execute(()=>chat.select(who.value,bookForTurn())),'secondary');
      use.disabled=true;who.onchange=()=>{use.disabled=!who.value;};
      if(result.choices.length)review.append(field('Customer account',who),use);
    } else if(result.need==='type'){
      for(const label of ['Credit','Payment'])review.append(button(label,()=>turn(label,{source:'text'}),'secondary'));
    } else if(result.need==='due'){
      const date=el('input',{type:'date'});review.append(field('Due date',date),button('Use date',()=>turn(date.value,{source:'text'}),'secondary'),button('No due date',()=>turn('none',{source:'text'}),'quiet'));
    } else input.focus();
    review.append(button('Cancel',()=>turn('cancel',{source:'text'}),'quiet'));
    if(window.matchMedia?.('(max-width: 700px)').matches)review.scrollIntoView?.({block:'nearest'});
  }
  function bookForTurn(){
    const book=currentBook();if(!book || !book.config.shopId)throw Error('Connect to your shop or unlock Device outbox to use the ledger.');
    if(JSON.stringify([book.config.shopId,book.config.epoch])!==scope)throw Error('The shop changed. Reopen Counter Companion.');
    const snapshot=vault?.value?.snapshot;
    const current=vault?.value?.queue.length && snapshot.config.shopId===book.config.shopId && snapshot.config.epoch===book.config.epoch?deviceBook():book;
    return {...current,aliases:vault?.aliases(current.config) || []};
  }
  function updateMoney(){
    const book=currentBook(),confirmed=vault?.value && (S.offline || vault.value.queue.length)?vault.value.snapshot:book;
    const pending=vault?.value?.queue || [],blocked=pending.some(i=>i.status==='blocked');
    connectionLink.textContent=(S.offline?'Offline':unverified?'Receipt pending':'Online')+(blocked?' · Review conflict':isSyncing() && pending.length?' · Syncing':pending.length?' · '+pending.length+' waiting':'');
    connectionLink.dataset.offline=String(!!S.offline || blocked);
    chatStatus.textContent=S.offline?'Offline':'Online';
    chatStatus.dataset.offline=String(!!S.offline);
    dashboard.hidden=!!S.offline;
    shopLabel.textContent=book?.config.shop || '';shopLabel.hidden=!shopLabel.textContent || shopLabel.textContent==='Bahi-Khata Bol';
    const day=confirmed?.state.today,collectionLabel=day && day!==iso(istToday())?'Collections · '+day:'Today’s collections';
    const m=brief?.morning?.sections;
    const perf=m && m.expenses.monthProfit!=null
      ? ['Business performance',money(m.expenses.monthProfit),`Sales ${money(m.salesAndCollections.monthSales)} · Exp ${money(m.expenses.monthExpenses)}`]
      : m && m.salesAndCollections.monthSales>0
        ? ['Month cash sales',money(m.salesAndCollections.monthSales),`Collections ${money(m.salesAndCollections.monthCollections)}`]
        : ['Monthly collections',confirmed?.state.monthlyCollections==null?'—':money(confirmed.state.monthlyCollections),(confirmed?.state.owingCount || 0)+' owing accounts'];
    const overdueN=confirmed?.state.overdueCount || 0,lowN=m?.stockWarnings?.lowStockCount || 0,alertTotal=overdueN+lowN;
    const alertTile=['Priority alerts',alertTotal>0?`${alertTotal} alert${alertTotal===1?'':'s'}`:'All clear',alertTotal>0?[overdueN?`${overdueN} overdue`:'',lowN?`${lowN} low stock`:''].filter(Boolean).join(' · '):'No overdue or stock alerts',alertTotal>0];

    metrics.replaceChildren(
      el('div',{class:'counter-kpi'},el('small',{},collectionLabel),el('strong',{},confirmed?.state.todayCollections==null?'—':money(confirmed.state.todayCollections)),
        el('small',{class:'counter-kpi-sub'},confirmed?.state.trend?.at(-1)?.credit?`Credit today ${money(confirmed.state.trend.at(-1).credit)}`:'Payments received')),
      el('div',{class:'counter-kpi'},el('small',{},'Outstanding credit'),el('strong',{},confirmed?.state.total==null?'—':money(confirmed.state.total)),
        el('small',{class:'counter-kpi-sub'},(confirmed?.state.owingCount ?? 0)+' customers with dues')),
      el('div',{class:'counter-kpi'},el('small',{},perf[0]),el('strong',{},perf[1]),el('small',{class:'counter-kpi-sub'},perf[2])),
      el('div',{class:'counter-kpi'+(alertTile[3]?' is-alert':'')},el('small',{},alertTile[0]),el('strong',{},alertTile[1]),el('small',{class:'counter-kpi-sub'},alertTile[2]))
    );
    if(confirmed && (S.offline || pending.length))metrics.append(el('small',{class:'as-of'},'Last confirmed · '+confirmed.state.today+' IST'));
    if(!book)note.textContent='Connect once and unlock Device outbox for offline entries.';
    for(const [id,m] of records){
      const h=vault?.value?.history.find(x=>x.op.id===id),q=pending.find(x=>x.op.id===id);
      if(h){m.textContent=h.status==='posted'?'Server confirmed · '+h.recordId:'Reconciled · '+h.status;records.delete(id);}
      else if(q)m.textContent=q.status==='blocked'?'Conflict · review in Device outbox':isSyncing() && q===pending[0]?'Syncing · awaiting acknowledgement':'Saved locally · waiting to sync';
    }
  }
  function renderQueries(extraFollowUps=[]){
    const m=brief?.morning?.sections;
    const base=[
      ['Today’s collections','Aaj kitna paisa aaya?','collect'],
      ['Highest outstanding','Who owes the most?','wallet'],
    ];
    if(m?.overdueCustomers?.overdueCount>0)base.push(['Overdue ('+m.overdueCustomers.overdueCount+')','Kaunse customers overdue hain?','bell']);
    else base.push(['Overdue','Kaunse customers overdue hain?','bell']);
    if(m?.stockWarnings?.lowStockCount>0)base.push(['Low stock ('+m.stockWarnings.lowStockCount+')','Kaunsa stock jaldi khatam hone wala hai?','shop']);
    else base.push(['Low stock','Kaunsa stock jaldi khatam hone wala hai?','shop']);
    base.push(['Month profit','Is mahine kitna profit hua?','report']);
    const seen=new Set(base.map(x=>x[1]));
    for(const f of extraFollowUps){
      if(f && !seen.has(f)){base.push([f,f,'sparkles']);seen.add(f);}
    }
    const suggestions=extraFollowUps.length?extraFollowUps.slice(0,3).map(q=>[q,q,'sparkles']):base.slice(0,4);
    queriesBox.replaceChildren(...suggestions.map(([label,q,sym])=>button(label,()=>turn(q,{source:'text'}),'counter-prompt',sym)));
  }
  function renderBrief(){
    briefBox.replaceChildren();
    if(brief && !S.offline){
      const enabled=prefs.morning || prefs.dues || prefs.evening;
      if(enabled && brief.morning){
        const m=brief.morning,s=m.sections,ov=s.overdueCustomers,st=s.stockWarnings,obs=m.observations[0],actItem=m.recommendedActions[0];
        const hour=(new Date().getUTCHours()+5+(new Date().getUTCMinutes()>=30?1:0))%24,l=prefs.lang;
        const statusSummary=hour>=18 && prefs.evening?words('daily',l,{amt:money(brief.collections),credit:money(brief.credit)}):
          hour<13 && prefs.morning?words('morning',l,{amt:money(brief.closing)}):m.narrative;
        const duePreview=prefs.dues && brief.due.length?brief.due[0]:null;
        const topOverdue=ov.customers[0],topLow=st.items[0];
        const overdueLine=ov.overdueCount>0?`${ov.overdueCount} overdue (${money(ov.overdueTotal)}) · Top: ${topOverdue.name} (${topOverdue.overdueDays}d)`:
          duePreview?`${brief.due.length} due today · ${duePreview.name} (${money(duePreview.amount)})`:'All dated dues are current';
        const stockLine=!st.hasProducts?'No products tracked yet':st.items.length>0?`${st.items.length} low/out of stock · ${topLow.name} (${topLow.onHand} ${topLow.unit} left)`:`All ${st.productsCount} products stocked`;
        const obsLine=obs?obs.title:(actItem?actItem.title:'Records up to date');

        // Keep Preview reminder first when a due-today installment exists.
        const dueBtn=duePreview && button('Preview reminder · '+duePreview.name,async()=>{
          speech.stop();const r=await api('remind',{id:duePreview.id,shopId:brief.shopId,epoch:brief.epoch});if(alive)(platform.previewReminder || showReminder)(r.reminder);
        },'counter-inline','bell');
        const speakBtn=button('Hear briefing',()=>{
          if(lastStatus==='speaking'){speech.stop();return;}
          speech.stop();speech.say(m.spoken || m.narrative,prefs.lang,prefs.voice,prefs.rate);
        },'counter-inline','sound');

        briefBox.append(
          el('div',{class:'counter-brief-head'},
            el('div',{class:'counter-brief-title'},icon('sparkles',15),el('strong',{},'Morning Intelligence'),el('span',{class:'counter-brief-date'},m.day+' IST')),
            el('div',{class:'counter-brief-badges'},
              ov.overdueCount>0 && el('span',{class:'brief-pill is-late'},ov.overdueCount+' overdue · '+money(ov.overdueTotal)),
              st.lowStockCount>0 && el('span',{class:'brief-pill is-warn'},st.lowStockCount+' low stock'),
              ov.overdueCount===0 && st.lowStockCount===0 && el('span',{class:'brief-pill is-ok'},'Shop clear')
            ),
            el('div',{class:'counter-brief-actions'},dueBtn,speakBtn,!platform.createSpeech && link('Open full briefing','morning','counter-inline','arrow'))
          ),
          el('p',{class:'counter-brief-summary',lang:prefs.lang==='hinglish'?'hi-Latn':prefs.lang},statusSummary),
          el('details',{class:'counter-brief-details'},el('summary',{},'Today’s focus'),el('div',{class:'counter-brief-grid'},
            el('div',{class:'counter-brief-tile'},el('small',{},'Overdue & dues'),el('strong',{},overdueLine)),
            el('div',{class:'counter-brief-tile'},el('small',{},'Stock warnings'),el('strong',{},stockLine)),
            el('div',{class:'counter-brief-tile'},el('small',{},'Observation & action'),el('strong',{},obsLine))
          ))
        );
      }else{
        const hour=(new Date().getUTCHours()+5+(new Date().getUTCMinutes()>=30?1:0))%24,l=prefs.lang;
        if(hour>=18 && prefs.evening)briefBox.append(el('p',{},words('daily',l,{amt:money(brief.collections),credit:money(brief.credit)})));
        else if(hour<13 && prefs.morning)briefBox.append(el('p',{},words('morning',l,{amt:money(brief.closing)})));
        if(prefs.dues && brief.due.length){
          const c=brief.due[0];
          briefBox.append(el('p',{},words('dues',l,{n:brief.due.length})),button('Preview reminder · '+c.name,async()=>{
            speech.stop();const r=await api('remind',{id:c.id,shopId:brief.shopId,epoch:brief.epoch});if(alive)(platform.previewReminder || showReminder)(r.reminder);
          },'counter-inline','bell'));
        }
      }
    }else if(briefError && !S.offline){
      briefBox.append(el('div',{class:'counter-brief-error'},el('p',{},'Shop briefing unavailable. '+briefError),button('Retry briefing',()=>{briefKey='';refresh();},'counter-inline')));
    }
    updateMoney();
    renderQueries();
    controls();
  }
  async function readAnswer(p){
    const book=bookForTurn(),l=p.lang,gen=generation;
    let c=p.customer,s=book.state;
    const stale=S.offline || !!vault?.value?.queue.length;
    let key=p.intent,values={},extra=null;
    const identity={shopId:book.config.shopId,epoch:book.config.epoch};
    const snapshotAnswer=['balance','customerAdvice','top','daily','outstanding','collections'].includes(key);
    if(snapshotAnswer && !stale){
      const fresh=await api('state?'+new URLSearchParams({epoch:identity.epoch,revision:s.revision,day:s.today}));
      if(!alive || gen!==generation)return;
      if(fresh.config.epoch!==identity.epoch || fresh.config.shopId!==identity.shopId){await S.refresh();return;}
      update(fresh);s=fresh.state || s;
      if(c){
        c=s.customers.find(row=>row.id===c.id && row.name===c.name);
        if(!c){chat.reset();reply(words('expired',l),l);return;}
      }
    }
    if(key==='calendar'){
      const day=iso(addDays(istToday(),1));
      const action=platform.calendar && button('Open calendar draft',()=>platform.calendar(c.name,day),'counter-inline');
      const calendarAction=action || button('Download calendar reminder',()=>{
        const date=day.replaceAll('-','');
        const escape=text=>text.replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/[,;]/g,'\\$&');
        const content=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Bahi Khata Bol//Follow-up//EN','BEGIN:VEVENT',
          'UID:'+crypto.randomUUID()+'@bahi.local','DTSTAMP:'+new Date().toISOString().replace(/[-:]|\.\d{3}/g,''),
          'DTSTART;VALUE=DATE:'+date,'SUMMARY:'+escape('Follow up with '+c.name),'END:VEVENT','END:VCALENDAR',''].join('\r\n');
        download(new Blob([content],{type:'text/calendar;charset=utf-8'}),'follow-up-'+day+'.ics');
      },'counter-inline','calendar');
      reply(words('calendar',l,{name:c.name}),l,day+' IST',calendarAction);return;
    }
    if(['history','pastPayment','matchingPayment','reminder','accountCollections'].includes(key)){
      if(S.offline)throw Error('Reconnect to check posted history or prepare a reminder. The device can show its saved balance.');
      if(key==='reminder'){const r=await api('remind',{id:c.id,...identity});values={name:c.name};extra=button('Open reminder',()=>{speech.stop();(platform.previewReminder || showReminder)(r.reminder);},'counter-inline','bell');}
      else{
        const day=key==='pastPayment'?iso(addDays(istToday(),-1)):iso(istToday());
        const period=key==='history' || (key==='matchingPayment' && !p.todayOnly)?'all':'day';
        const {report:r}=await api('report?'+new URLSearchParams({customerId:c.id,period,date:day,...identity}));
        const matching=key==='pastPayment' || key==='matchingPayment';
        const rows=matching?r.rows.filter(e=>e.type==='payment' && !e.reversal && (p.amount==null || p.amount===e.amount)):
          key==='accountCollections'?r.rows.filter(e=>e.type==='payment'):r.rows;
        values={name:c.name,n:rows.length,bal:money(r.closing),amt:money(r.payment),day};
        extra=el('details',{},el('summary',{},'Ledger evidence'),el('p',{},r.to+' IST · opening '+money(r.opening)+' + credit '+money(r.credit)+' − payments '+money(r.payment)+' = closing '+money(r.closing)),
          rows.slice(-5).map(e=>el('small',{},e.day+' · '+e.type+' · '+money(e.amount)+' · '+e.id)));
        if(matching)key=period==='all'?'matches':'past';
      }
    } else if(key==='balance'){if(c.balance<0)key='advance';values={name:c.name,bal:money(c.balance),amt:money(Math.abs(c.balance))};}
    else if(key==='customerAdvice'){
      const cached=stale;
      const qualifier=cached?'Device snapshot. ':'';
      let msg;
      if(c.overdue>0){
        msg=l==='hi'
          ? `बॉस, ${c.name} पर ${money(c.balance)} बाकी है, जिसमें ${money(c.overdue)} ${c.overdueDays} दिन से ओवरड्यू है। नया उधार देने से पहले पुराना हिसाब साफ़ कराना बेहतर रहेगा — याद दिलाने का संदेश तैयार करूँ?`
          : l==='hinglish'
            ? `Boss, ${c.name} par abhi ${money(c.balance)} baaki hai — aur ismein ${money(c.overdue)} ${c.overdueDays} din se overdue hai. Naya udhaar dene se pehle purani vasooli karwana safe rahega. Inko reminder bhejun?`
            : `Boss, ${c.name} currently owes ${money(c.balance)}, with ${money(c.overdue)} overdue by ${c.overdueDays} days. Clearing that overdue amount before adding more credit is safer — want me to prepare a reminder?`;
        if(!S.offline)chat.rememberOffer({kind:'read',intent:'reminder',customer:c,lang:l});
      }else if(c.balance>0){
        msg=l==='hi'
          ? `बॉस, ${c.name} पर ${money(c.balance)} बाकी है लेकिन कोई ओवरड्यू नहीं है — रिकॉर्ड साफ है।`
          : l==='hinglish'
            ? `Boss, ${c.name} par ${money(c.balance)} baaki hai par abhi koi overdue nahi hai — track record clean lag raha hai.`
            : `Boss, ${c.name} owes ${money(c.balance)} with zero overdue installments — their record looks steady right now.`;
      }else{
        msg=l==='hi'
          ? `${c.name} का खाता बिल्कुल साफ है, बॉस (${c.balance<0?money(Math.abs(c.balance))+' अग्रिम':'₹0 बाकी'})।`
          : l==='hinglish'
            ? `${c.name} ka khata bilkul clean hai, boss (${c.balance<0?money(Math.abs(c.balance))+' advance hai':'₹0 baaki'}).`
            : `${c.name}'s account is completely clear, boss (${c.balance<0?money(Math.abs(c.balance))+' in advance':'₹0 owed'}).`;
      }
      const evidenceText='Account balance equals credit issued less payments received; overdue is calculated via FIFO allocation against due dates.';
      const statement=!S.offline && button('View ledger statement',()=>{
        speech.stop();const filter={period:'all',customerId:c.id,date:s.today};
        if(platform.statement)return platform.statement(filter,identity);
        S.reportFilter=filter;location.hash='reports';
      },'counter-inline');
      const remindBtn=!S.offline && c.overdue>0 && button('Remind '+c.name,async()=>{
        speech.stop();const rem=await api('remind',{id:c.id,...identity});if(alive)(platform.previewReminder || showReminder)(rem.reminder);
      },'counter-inline','bell');
      extra=el('div',{class:'counter-brain-card'},
        remindBtn && el('div',{class:'counter-brain-actions'},remindBtn),
        el('details',{},el('summary',{},'Ledger evidence'),el('p',{},evidenceText),el('small',{},s.today+' IST · revision '+s.revision),statement)
      );
      chat.recordTurn('Bahi',msg,'CUSTOMER_ADVICE');
      reply(qualifier+msg,l,cached?'Device snapshot':'Account insight',extra,true,'insight');
      return;
    }
    else {
      const posted=stale && vault?.value?vault.value.snapshot.state:s;
      if(key==='top'){
        const highest=posted.customers.reduce((n,c)=>Math.max(n,c.balance),0);values={name:posted.customers.filter(x=>x.balance===highest).map(x=>x.name).join(', '),amt:money(highest)};
        if(!highest)key='outstanding';
      }else values={amt:money(key==='outstanding'?posted.total:posted.todayCollections),credit:money(posted.trend.at(-1).credit),day:posted.today};
      if(posted.today!==iso(istToday()) && ['collections','daily'].includes(key))key=key==='daily'?'datedDaily':'datedCollections';
    }
    if(!alive || gen!==generation)return;
    if(snapshotAnswer){
      const formula={
        balance:'Account balance equals credit issued less payments received.',
        top:'Rank the positive balances of individual accounts. Accounts with the same highest balance share first place.',
        outstanding:'Add the positive account balances after subtracting posted payments from credit.',
        collections:'Sum payments booked on this IST day, including signed payment reversals.',
        daily:'Sum credit and payments separately for this IST day, including signed reversals.'
      }[p.intent];
      const evidence=el('p',{},formula);
      if(stale && p.intent==='balance')evidence.append(' The device includes queued changes up to the first conflict.');
      const statement=!S.offline && button('View ledger statement',()=>{
        speech.stop();const filter={period:c || ['top','outstanding'].includes(p.intent)?'all':'day',customerId:c?.id || '',date:s.today};
        if(platform.statement)return platform.statement(filter,identity);
        S.reportFilter=filter;location.hash='reports';
      },'counter-inline');
      extra=el('details',{},el('summary',{},'Ledger evidence'),evidence,el('small',{},s.today+' IST · revision '+s.revision),statement);
    }
    const cached=stale && snapshotAnswer;
    const qualifier=cached?(p.intent==='balance'?'Device balance. ':'Last confirmed '+s.today+'. '):'';
    reply(qualifier+words(key,l,values),l,cached?'Device snapshot':'Posted ledger',extra,true,'financial');
  }
  async function businessAnswer(result){
    const book=bookForTurn(),gen=generation;
    if(S.offline)throw Error('Reconnect for that report. Balances and the saved shop totals are available here.');
    const r=await api('insights',{question:result.question,lang:result.lang || prefs.lang,context:result.context || chat.brainContext?.data || null,shopId:book.config.shopId,epoch:book.config.epoch});
    if(!alive || gen!==generation)return;
    if(r.clarify){reply(r.clarify,result.lang);return;}
    if(r.context)chat.rememberBrain(r.context);
    const metricSummary=r.metrics.map(m=>m.label+' '+(m.value==null?'Unavailable':m.unit==='INR'?money(m.value):m.value)).join(' · ');
    const richIntents=new Set(['health','morning_brief','profit','expenses','cashflow','top_products','low_stock','overdue','trends']);
    const text=r.intent==='sales'?words('sales',result.lang,{day:r.to,amt:money(r.metrics[0].value)}):
      richIntents.has(r.intent) && r.answer?r.answer:metricSummary;
    const spokenText=richIntents.has(r.intent) && (r.spoken || r.answer)?(r.spoken || r.answer):text;

    const kpiPills=el('div',{class:'counter-brain-kpis'},r.metrics.slice(0,4).map(m=>
      el('div',{class:'counter-brain-kpi'},el('small',{},m.label),el('strong',{},m.value==null?'Unavailable':m.unit==='INR'?money(m.value):m.value))));
    const obsList=r.observations?.length?el('ul',{class:'counter-brain-obs'},r.observations.slice(0,3).map(o=>el('li',{},o.title))):null;
    const actionButtons=el('div',{class:'counter-brain-actions'},
      !S.offline && !platform.createSpeech && (r.intent==='morning_brief' || r.intent==='health') && link('Open Morning Intelligence','morning','counter-inline','sparkles'),
      !prefs.private && button('Hear summary',()=>{speech.stop();speech.say(spokenText,result.lang || prefs.lang,prefs.voice,prefs.rate);},'counter-inline','sound'),
      ...(r.actions || []).filter(a=>a.kind==='remind' && a.customerId).slice(0,2).map(a=>button('Remind '+a.customerName,async()=>{
        speech.stop();const rem=await api('remind',{id:a.customerId,shopId:book.config.shopId,epoch:book.config.epoch});
        if(alive)(platform.previewReminder || showReminder)(rem.reminder);
      },'counter-inline','bell'))
    );
    const followUps=r.followUps?.length?el('div',{class:'counter-brain-followups'},r.followUps.slice(0,3).map(f=>button(f,()=>turn(f,{source:'text'}),'counter-prompt'))):null;
    const evidence=el('details',{},el('summary',{},'Ledger evidence'),
      el('p',{},r.formula),el('small',{},'Ledger revision '+r.revision),
      r.evidence.slice(0,10).map(e=>el('small',{},[e.name,e.detail,e.amount!=null?money(e.amount):null,e.reference].filter(Boolean).join(' · '))));
    const cardExtra=el('div',{class:'counter-brain-card'},kpiPills,obsList,actionButtons,followUps,evidence);

    const meta=line(prefs.name,text,r.from+' – '+r.to+' IST',cardExtra,result.lang,'insight');
    chat.recordTurn('Bahi',text,r.intent);
    if(r.intent==='overdue' && r.actions?.[0]?.customerId){
      const target=book.state.customers.find(c=>c.id===r.actions[0].customerId);
      if(target)chat.rememberOffer({kind:'read',intent:'reminder',customer:target,lang:result.lang || prefs.lang});
    }
    transcript.textContent=text;
    renderQueries(r.followUps || []);
    if(prefs.spoken && !prefs.private)speech.say(spokenText,result.lang,prefs.voice,prefs.rate);
    return meta;
  }
  function pointer(value){
    if(value){
      try{window.localStorage.setItem(receiptKey+'/'+value.id,JSON.stringify(value));receiptRef=value;}
      catch{throw Error('This browser cannot retain a receipt. Unlock the encrypted Device outbox to record an entry.');}
    }else if(receiptRef){
      window.localStorage.removeItem(receiptKey+'/'+receiptRef.id);receiptRef=null;
    }
  }
  function recoverPointer(){
    if(unverified || !alive)return;
    try{
      const key=Object.keys(window.localStorage).find(k=>k.startsWith(receiptKey+'/'));
      if(!key)return;
      receiptRef=JSON.parse(window.localStorage.getItem(key));unverified=receiptRef.id;
    }catch{return;}
    uncertainCard();checkReceipt();
  }
  async function checkReceipt(){
    const p=receiptRef;if(!p || checking || S.offline || busy)return;checking=true;
    try{
      const r=await api('counter/receipt?'+new URLSearchParams(p));
      if(!alive)return;
      if(r.found && r.acknowledgedId===p.id && r.shopId===p.shopId && r.epoch===p.epoch && r.entry?.id){
        await S.refresh();
        if(!alive)return;
        pointer(null);unverified=null;attempt=null;review.hidden=true;
        const c=bookForTurn().state.customers.find(c=>c.id===r.entry.customerId);
        const target=c && !r.entry.voided && {customer:c,scope,sourceId:p.id,entryId:r.entry.id,type:r.entry.type,amount:r.entry.amount,version:r.entry.version,lang:prefs.lang};
        const action=target && button('Undo this entry',()=>perform(chat.reviewUndo(target,bookForTurn())),'counter-inline');
        note.textContent='Server confirmed the earlier request · '+r.entry.id;
        reply(note.textContent,prefs.lang,'Verified receipt',action,false,'financial');
      }
      else note.textContent='No receipt found yet. Check the ledger before entering the amount again.';
    }catch(e){if(alive)note.textContent=e.message;}finally{checking=false;if(alive && !unverified)recoverPointer();}
  }
  function uncertainCard(){
    review.hidden=false;review.replaceChildren(el('strong',{},'Waiting for a verified receipt'),el('p',{},'The shop may have received this entry. Check its receipt before entering another.'),
      button('Check receipt',checkReceipt,'secondary'),attempt && button('Retry same request',()=>{if(!checking)return perform(attempt);},'secondary'),
      link(S.offline?'Device outbox':'Open ledger',S.offline?'device':'transactions','counter-inline'),button('I checked the ledger',()=>{
        if(checking || busy)return;pointer(null);unverified=null;attempt=null;review.hidden=true;note.textContent='';recoverPointer();updateMoney();
      },'quiet'));
  }
  async function post(result){
    if(unverified && attempt!==result){uncertainCard();return;}
    const book=bookForTurn(),{op,plan}=result,l=plan.lang,identity={shopId:book.config.shopId,epoch:book.config.epoch};
    let queued=false,blocked=false,recordId,confirmed;
    const gen=generation;
    if(platform.requireVault && !vault?.key)throw Error('Open Device outbox and unlock it before recording money.');
    if(vault?.key){
      const r=await deviceWrite(op,identity,()=>{if(alive)note.textContent='Saved locally · waiting for shop acknowledgement';});
      queued=r.queued;blocked=r.blocked;recordId=r.recordId;confirmed=r.confirmedState;
      if(alive)update(r);if(!queued && unverified===op.id){pointer(null);unverified=null;attempt=null;}
    }else{
      if(S.offline)throw Error('Unlock Device outbox before saving offline.');
      pointer({...identity,id:op.id});attempt=result;
      try{
        const r=await api('sync',{...identity,operation:op});
        if(!verifiedReceipt(r,op,identity))
          throw Object.assign(Error('The shop acknowledgement could not be verified.'),{network:true});
        recordId=r.result.id;confirmed=r.state;if(alive){update(r);pointer(null);}unverified=null;attempt=null;
      }catch(e){
        if(e.network || !e.status || e.status>=500 || (unverified && e.status===401)){
          unverified=op.id;if(alive){uncertainCard();note.textContent=e.message;updateMoney();}return;
        }
        pointer(null);unverified=null;attempt=null;
        if(e.status===409 && op.counterMode==='fast' && alive){
          const fresh=await api('state');update(fresh);
          if(fresh.config.shopId!==identity.shopId || fresh.config.epoch!==identity.epoch){await S.refresh();throw e;}
          const retry={...plan,customer:null,name:plan.customer.name,strict:true,explicit:false};
          const same=fresh.state.customers.some(c=>c.id===op.customerId && c.name===op.customerName);
          const next=same?chat.finish(retry,fresh):chat.ask('customer',retry,fresh.state.customers);
          note.textContent=e.message;if(next.kind==='ask'){card(next);return;}
        }
        throw e;
      }
    }
    if(!alive)return;
    if(!blocked && gen===generation)chat.accepted(plan,op,recordId);else chat.reset();
    const target=chat.last,original=confirmed?.customers.find(c=>c.id===op.customerId);
    const postedKey=original?.balance<0?(plan.intent==='undo'?'undoAdvance':'advanceAfter'):(plan.intent==='undo'?'undone':'posted');
    const text=blocked?words('conflict',l):queued?words('local',l):words(postedKey,l,
      {name:plan.customer.name,amt:money(plan.amount),bal:money(Math.abs(original.balance)),type:typeWord(plan,l)},prefs.formal);
    const undo=()=>{
      speech.stop();const current=bookForTurn();
      if(platform.quickUndo && chat.last?.sourceId!==target.sourceId)return perform({kind:'expired'});
      const review=chat.reviewUndo(target,current);
      return perform(platform.quickUndo && review.need==='review'?chat.approve(current):review);
    };
    const undoLabel=platform.quickUndo?'Undo '+money(plan.amount)+' '+typeWord(plan,'en')+' · '+plan.customer.name:'Undo this entry';
    const action=blocked?link('Review conflict','device','counter-inline'):target && button(undoLabel,undo,'counter-inline');
    const meta=reply(text,l,blocked?'Conflict · review required':queued?'Saved locally · waiting to sync':'Server confirmed · '+recordId,action,gen===generation,'financial');
    if(queued && meta)records.set(op.id,meta);note.textContent='';refresh();
  }
  async function conversationAnswer(result){
    let text=result.reply;
    const book=currentBook(),named=book?.state.customers.some(c=>result.text.toLocaleLowerCase().includes(c.name.toLocaleLowerCase()));
    if(S.config?.llm==='enabled' && !S.offline && !prefs.private && !named && !/\d/.test(result.text)){
      try{
        const r=await api('conversation',{text:result.text,intent:result.intent,lang:result.lang,history:chat.safeHistory(book?.state.customers || [])});
        if(r.reply)text=r.reply;
      }catch{}
    }
    if(!alive)return;
    chat.recordTurn('Bahi',text,result.intent || '');
    const navAction=result.openPage && button('Open '+result.openPage.label,()=>{
      speech.stop();S.voiceMode=null;location.hash=result.openPage.id;
    },'counter-inline','arrow');
    const editSpeech=result.extraButton || null;
    const quickBar=(navAction || editSpeech)?el('div',{class:'counter-brain-actions'},navAction,editSpeech):null;
    if(result.followUps?.length)renderQueries(result.followUps);
    reply(text,result.lang || prefs.lang,'',quickBar);
  }
  async function act(result){
    if(result.kind!=='tapConfirm' && (!unverified || result.kind==='post'))review.hidden=true;
    if(result.kind==='ask')card(result);
    else if(result.kind==='read')await readAnswer(result.plan);
    else if(result.kind==='business')await businessAnswer(result);
    else if(result.kind==='post')await post(result);
    else if(result.kind==='conversation')await conversationAnswer(result);
    else if(result.kind==='unknown' && result.needsReminder && !S.offline){
      lastAlternatives=[];
      await businessAnswer({question:'Which customers are overdue?',lang:result.lang || prefs.lang});
    }
    else if(result.kind==='unknown' && result.text && !/\d/.test(result.text)){
      lastAlternatives=[];
      const editBtn=lastUtterance?button('Edit heard text',()=>{input.value=lastUtterance;input.focus();},'counter-inline','edit'):null;
      const fallback=conversationalTurn({intent:'UNKNOWN'},{text:result.text,lang:result.lang || prefs.lang,book:currentBook(),brief});
      await conversationAnswer({intent:'UNKNOWN',text:result.text,lang:result.lang || prefs.lang,reply:fallback.reply,followUps:fallback.followUps,extraButton:editBtn});
    }
    else {
      const recovery=result.kind==='unclearSpeech' && lastAlternatives.length>1
        ? el('div',{class:'counter-recovery'},el('small',{},'Did you mean:'),...lastAlternatives.map(alt=>button(alt,()=>turn(alt,{source:'text'}),'counter-prompt')))
        : (result.kind==='unknown' || result.kind==='unclearSpeech') && lastUtterance
          ? button('Edit heard text',()=>{input.value=lastUtterance;input.focus();},'counter-inline','edit')
          : null;
      lastAlternatives=[];
      reply(words(result.kind,result.lang || prefs.lang,{name:result.name}),result.lang || prefs.lang,'',recovery);
    }
  }
  async function perform(result){
    if(busy || !alive)return;busy=true;lastStatus='thinking';controls();
    try{await act(result);}catch(e){if(alive){note.textContent=e.message;if(unverified)uncertainCard();}}
    finally{busy=false;if(alive){lastStatus=speech.state==='speaking'?'speaking':'idle';controls();}}
  }
  async function turn(text,meta){
    if(busy || !alive || !text.trim())return;
    if(meta.source!=='speech'){lastUtterance='';lastAlternatives=[];}
    if(meta.foreground && !addressed(text,prefs.name).direct){
      transcript.textContent='';note.textContent='Say “'+prefs.name+'” before a counter-session command.';return;
    }
    note.textContent='';line('You',text,'',null,languageOf(text,prefs.lang));
    try{
      const result=chat.turn(text,{...meta,name:prefs.name,lang:prefs.lang,strict:prefs.strict,brief},bookForTurn());
      if(unverified && !['read','business'].includes(result.kind)){chat.pending=null;uncertainCard();return;}
      await perform(result);
    }
    catch(e){if(alive)note.textContent=e.message;}
  }
  const installBtn=button('Install app',openInstallFlow,'counter-settings counter-install','download');
  const syncInstall=()=>{installBtn.hidden=isStandaloneApp() || !!platform.createSpeech;};
  syncInstall();window.addEventListener('install-state',syncInstall);
  const head=el('header',{class:'counter-header'},el('a',{href:'#counter',class:'counter-brand'},el('img',{src:'/mark.svg',alt:'',width:26,height:26}),
    el('span',{},el('span',{class:'counter-brand-name'},'Bahi-Khata Bol'),shopLabel)),
    el('div',{class:'counter-head-actions'},connectionLink,dashboard,installBtn,button('Preferences',settings,'counter-settings','gear')));
  const suggestedCards=el('div',{class:'counter-suggested'},
    button([el('span',{class:'counter-suggest-icon'},icon('trend',16)),el('span',{},'Daily summary')],()=>turn('Bahi, aaj ka complete business update do.',{source:'text'}),'counter-suggest-card'),
    button([el('span',{class:'counter-suggest-icon'},icon('users',16)),el('span',{},'Who owes me?')],()=>turn('Kaunse customers overdue hain?',{source:'text'}),'counter-suggest-card'),
    button([el('span',{class:'counter-suggest-icon'},icon('shop',16)),el('span',{},'Check stock')],()=>turn('Kaunsa stock jaldi khatam hone wala hai?',{source:'text'}),'counter-suggest-card')
  );
  const stage=el('section',{class:'counter-stage','aria-label':'Counter Companion'},
    el('div',{class:'counter-stage-head'},el('span',{class:'counter-kicker'},icon('sparkles',15),'YOUR SHOP, SIMPLIFIED'),langWrap),
    el('div',{class:'counter-center'},phase,title,welcome,example,el('div',{class:'counter-orbit'},waveWrap,orb),tapLabel,transcript,note,retryRow,suggestedCards),
    el('div',{class:'counter-bottom'},el('div',{class:'counter-controls'},foreground,audio,privacy),
      el('details',{class:'mic-help'},el('summary',{},'How voice works'),guideSteps,el('p',{class:'mic-hint'},platform.createSpeech?'Tap or hold to talk. Hands-free listens locally for your assistant’s name for up to one minute.':'Tap or hold to talk. In a counter session, say your assistant’s name first. Your browser may use its online speech service.')),composer,review));
  const recoveredUndo=el('div',{class:'counter-queries',hidden:true});
  let displayedSource='';
  function updateRecoveredUndo(book){
    if(!platform.quickUndo)return;
    const v=vault?.value;
    const last=v && !chat.last && !chat.pending && !prefs.private && !v.queue.length && [...v.history].reverse().find(r=>r.status==='posted' && ['entry','undo'].includes(r.op.kind));
    const op=last?.op,entry=op?.kind==='entry' && last.epoch===book?.config.epoch && book.state.recent.find(e=>e.id===last.recordId && !e.voided && e.version===1 && e.type===op.data.type && e.amount===Number(op.data.amount));
    const c=entry && book.state.customers.find(c=>c.id===entry.customerId && c.id===op.customerId && c.name===op.customerName);
    const source=c?op.id:'';if(displayedSource===source)return;
    displayedSource=source;recoveredUndo.hidden=!c;recoveredUndo.replaceChildren();
    if(c){
      const target={customer:c,sourceId:op.id,entryId:entry.id,type:entry.type,amount:entry.amount,version:entry.version,ts:entry.ts,lang:prefs.lang,scope};
      recoveredUndo.append(button('Undo last '+(entry.type==='payment'?'payment':'credit')+' · '+money(entry.amount)+' · '+c.name,()=>{
        if(busy)return;speech.stop();const current=bookForTurn();const r=chat.reviewUndo(target,current);
        return perform(r.need==='review'?chat.approve(current):r);
      },'counter-inline'));
    }
  }
  const rail=el('section',{class:'counter-rail'},
    el('header',{},el('div',{class:'counter-chat-who'},chatAvatar,el('div',{},chatTitle,chatStatus)),
      button('Clear',()=>{
        if(busy)return;speech.stop();chat.reset();lines.length=0;records.clear();stream.replaceChildren();transcript.textContent='';review.hidden=true;retryRow.hidden=true;if(unverified)uncertainCard();renderQueries();renderBrief();
      },'counter-inline')),
    focusBox,stream,queriesBox,recoveredUndo);
  renderQueries();
  root.append(head,el('footer',{class:'counter-footer'},metrics),el('div',{class:'counter-layout'},stage,rail),briefBox);
  function refresh(){
    updateMoney();controls();
    const book=currentBook();updateRecoveredUndo(book);
    if(!book || S.offline || prefs.private || !(prefs.morning || prefs.dues || prefs.evening)){brief=null;briefKey='';briefError='';renderBrief();return;}
    const key=book.state.today+'/'+book.state.revision+'/'+prefs.lang;
    if(key!==briefKey){briefKey=key;briefError='';
      api('counter/brief?lang='+encodeURIComponent(prefs.lang)).then(b=>{if(alive && key===briefKey && b.shopId===book.config.shopId && b.epoch===book.config.epoch){brief=b;renderBrief();}})
        .catch(e=>{if(alive && key===briefKey){brief=null;briefError=e.message;renderBrief();}});
    }else renderBrief();
  }
  if(base)chat.enter(base);
  recoverPointer();
  refresh();
  return {node:root,scope,refresh,dispose(){alive=false;generation++;window.removeEventListener('install-state',syncInstall);cancelPress();speech.dispose();chat.reset();lines.length=0;records.clear();}};
}
