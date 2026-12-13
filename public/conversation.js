import {parse,normalize,scanNumbers,unclearMoney,istToday} from './parser.js';
import {canonical,matches} from './matching.js';
import {Intent,CONVERSATIONAL_INTENTS,classifyIntent,conversationalTurn} from './intelligence.js';

const ttl=5*60000;
const offerAccept=/^(?:yes|yes\s+please|haan|han|hanji|ji|ok|okay|sure|theek\s+hai|thik\s+hai|bilkul|kar\s+do|dikhao|dikha\s+do|batao|bata\s+do|nikalo|chalo|go\s+ahead|please|haan\s+boss|हाँ|हां|जी\s+हाँ|ठीक\s+है|बताओ|दिखाओ|कर\s+दो)[.!।?]?$/iu;
const reminderContextCue=/^(?:(?:bahi|ok|please|ab|then|acha)[,\s]+)*(?:remind\s+(?:him|her|them|that\s+(?:customer|one|account)|the\s+(?:first|top)\s+one)|(?:usko|unko|inko|pehle\s+wale\s+ko|sabse\s+pehle\s+wale\s+ko|top\s+wale\s+ko)\s*(?:payment\s+)?(?:remind(?:er)?|yaad\s+dila(?:o|na| dena)|whatsapp)(?:\s+(?:bhej(?:o| do)?|tayyar\s+kar(?:o)?|kar(?:o| do)?))?|(?:prepare|send)\s+(?:a\s+|the\s+)?reminder)[.!।?]?$/iu;
const references=new Set('uska uski uske usko usne iska isne woh vo wo usse unhone inhone unko inko unka unki unke उनका उनकी उनके उनको उन्होंने इनको इन्होंने उसका उसकी उसके उसको उसने वो वह ਉਸਦਾ ਉਸਦੀ ਉਹਨੇ ਉਸਨੇ ohda ohne tyacha tyane त्याचा त्याने त्याचे அவன் அவங்க அவரு அவர் அவரது அவருக்கு அவனுக்கு avan avar avaroda him her he she his'.split(' '));
const continuations=new Set('aur और hor ਹੋਰ आणखी ajun अजून आणि இன்னும் innum மேலும் another'.split(' '));
const shopBalanceWords=new Set('aaj आज अब अभी abhi total kul कुल ਕੁੱਲ ekun एकूण மொத்த kitna कितना किती ਕਿੰਨਾ how much is credit udhaar उधार bata बताओ hai है baaki baki बाकी ਬਾਕੀ பாக்கி outstanding balance'.split(' '));
const analyticsRequest=/cash sales|bikri|बिक्री|विक्री|ਵਿਕਰੀ|விற்பனை|overdue|customer activity|active customers|unusual (?:transactions|activity|patterns)|possible duplicates|सारांश|अतिदेय|थकीत|ग्राहक गतिविधि|தாமதமான கணக்குகள்|ਬਕਾਇਆ ਗਾਹਕ|profit|munafa|fayda|kamai|kharcha|expense|expenses|cash ?flow|cashflow|top selling|best selling|sabse zyada bikne|low stock|stock khatam|jaldi khatam|reorder|complete.*update|morning.*brief|business health|business kaisa|trends?|लाभ|मुनाफा|खर्च|खर्चा|स्टॉक|बिज़नेस कैसा|धंधा कैसा/iu;
const brainFollowup=/^(?:(?:aur|and|what about|about)\s+)?(?:last|previous|this|is|pichhle|pichle)\s+(?:week|month|mahine|hafte|din|day)|^(?:aaj|kal|yesterday|today|all time)(?:\s+ka)?\??$|^(?:details?(?:\s+dikhao|\s+batao)?|breakdown|aur\s+batao|why|kyun|kyon|unme\s+se\s+(?:sabse\s+zyada|kaun|highest))$/iu;
const questionTerms=new Set('kya kyun kyon kaise kab kis kiska kiske kitna kitne kitni kaun क्या क्यों कैसे कब किस किसका किसके कितना कितने कितनी कौन ਕਿ ਕੀ ਕੌਣ ਕਿੰਨਾ ਕਦੋਂ kinna kinne kadon kon kiti किती कोण कधी कसे எவ்வளவு யார் எப்போது ஏன் என்ன எத்தனை evlo evvalavu yaar eppo did does has have how who what when why would could should whether'.split(' '));
const past=new Set('kal yesterday कल ਕੱਲ੍ਹ काल कालच्या நேத்து நேற்று netru nethu'.split(' '));
// An amount-first reference may hide an unparsed name later in the sentence. Only
// reuse the previous customer when every remaining word belongs to a known follow-up.
const followupWords=new Set((
  'rupaye rupay rupees रुपये रुपए de ka ke ki ko ne se naam mein khate likh likho jod udhaar udhar jama diya diye the tha thi na hai purana puraana hisab hisaab bata batao paisa paise aaya aaye mila mile baaki baki '+
  'का के की को ने से नाम में खाते लिख लिखो जोड़ उधार जमा दिया दिए दिये थे था थी ना है पुराना हिसाब बता बताओ बाकी '+
  'da di nu likh ditte si na purana dass kinna ਦੇ ਦਾ ਦੀ ਨੂੰ ਨੇ ਲਿਖ ਦਿੱਤੇ ਸੀ ਨਾ ਪੁਰਾਣਾ ਹਿਸਾਬ ਦੱਸ ਬਾਕੀ ਜਮ੍ਹਾ '+
  'liha kadun aale dile sang kiti नावावर लिहा कडून दिले जमा आले मिळाले होते ना जुना हिशेब सांग बाकी '+
  'kanakku sollu varavu ezhuthu kattinaar koduthaar கணக்கு சொல் வரவு பாக்கி பழைய கடன் எழுது கட்டினார் கொடுத்தார் '+
  'another balance history statement payment payments paid credit add received collections collection today yesterday record previous ledger account outstanding '+
  'galti galat ho gaya gayi pichhla pichla pichhli entry hata hatao de undo last remove delete गलत गलती हो गया गई पिछली पिछला एंट्री हटा दो '+
  'ਗਲਤੀ ਹੋ ਗਈ ਪਿਛਲੀ ਐਂਟਰੀ ਹਟਾ ਚੁੱਕ चूक झाली मागची नोंद काढा தவறு கடைசி பதிவு அழி நீக்கு'
).split(' '));
function knownFollowup(body){
  const tokens=normalize(body).split(' '),numbers=scanNumbers(tokens);
  return tokens.every((t,i)=>followupWords.has(t) || questionTerms.has(t) || past.has(t) ||
    numbers.some(n=>n.start<=i && i<n.end));
}
const questionEnd=/(?:[?？])|(?:^|\s)(?:na|naa|ka|ना|का|si na|ਸੀ ਨਾ|ਨਾ|தானே|thaane|right|isnt it)\s*[.।!]?$/iu;
const nonDirective=/(?:^|\s)(?:if|maybe|perhaps|suppose|said|asked|example|will|might|agar|shayad|bola|bole|kaha|mat|never|not|nahi|nahin|अगर|शायद|कहा|बोला|मत|नहीं|ਜੇ|ਨਹੀਂ|ਕਿਹਾ|जर|नको|नाही|म्हणाला|இல்லை|வேண்டாம்|சொன்னார்|என்றால்)(?:\s|$)/iu;
const quoted=/["“”«»‘’]|(?:^|\s)'[^']+'/u;
const joinedAccounts=/(?:^|\s)(?:aur|or|and|ya|और|या|ਜਾਂ|ਅਤੇ|ਤੇ|आणि|किंवा|மற்றும்|அல்லது)(?:\s|$)/iu;
// Only these complete, affirmative account-first forms qualify for immediate posting.
const fastCredit=/^(?:(?:(?:ke naam|ke|ko|के नाम|के|को|ਦਾ|ਨੂੰ|de|da|nu|यांच्या नावावर|नावावर|க்கு|kku) )?# (?:likh(?: do| dena|o)?|लिख(?: दो| देना|ो)?|ਲਿਖ(?: ਦੋ)?|liha|लिहा|लिही|எழுது|ezhuthu)|(?:udhaar|credit|उधार|கடன்) #)$/u;
const fastPayment=/^(?:(?:ne|ने|ਨੇ) # (?:diye|diya|दिए|दिये|दिया|ditte|ਦਿੱਤੇ)|(?:se|से|kadun|कडून) # (?:mile|मिले|aale|आले|मिळाले)|paid #|# (?:paid|கட்டினார்|கொடுத்தார்|kattinaar|koduthaar))$/u;
const yes=/^(?:confirm|save|yes|haan|han|हाँ|हां|ਜੀ ਹਾਂ|ਹਾਂ|हो|ஆம்|சரி|aam)$/iu;
const cancel=/^(?:cancel|stop|never mind|nahi|रद्द|रद्द करो|नहीं|ਰੱਦ|ਨको|रद्द करा|ரத்து|வேண்டாம்)$/iu;
const credit=/^(?:credit|udhaar|udhar|उधार|ਉਧਾਰ|கடன்|kadan)$/iu;
const payment=/^(?:payment|paid|jama|जमा|ਜਮ੍ਹਾ|வரவு|varavu)$/iu;
const moneyOK=n=>typeof n==='number' && /^\d{1,10}(?:\.\d{1,2})?$/.test(String(n)) && n>0;
const named=(text,name)=>(' '+text+' ').includes(' '+normalize(name)+' ');

export function languageOf(text,preferred) {
  if(/\p{Script=Tamil}/u.test(text))return 'ta';
  if(/\p{Script=Gurmukhi}/u.test(text))return 'pa';
  if(/\p{Script=Devanagari}/u.test(text) && /\u0915\u0938\u0947|\u0906\u0939\u093E\u0924/u.test(text))return 'mr';
  if(/\p{Script=Devanagari}/u.test(text))return /कडून|लिहा|त्याने|किती|मिळाले|आले|आणखी|सांग|यांचा|त्याचा/u.test(text)?'mr':preferred==='mr'?'mr':'hi';
  if(/\b(?:kadun|yancha|liha|tyane|kiti|aale)\b/i.test(text))return 'mr';
  if(/\b(?:paaji|ditte|kinna|ohda|ohne)\b/i.test(text))return 'pa';
  if(/\b(?:ezhuthu|kattinaar|evlo|varavu|avan|kanakku)\b/i.test(text))return 'ta';
  if(/\b(?:namaste|kaise|kaisa|badhiya|dukaan|aaj business|dhanda|jarvis|dukaan band|shubh ratri|shabash|zabardast|dikhao|batao|kholo|abhi kya|kaun hai)\b/i.test(text) && preferred!=='pa')return 'hinglish';
  if(/\b(?:uska|usne|kitna|hisaab|diye|ke naam|paisa|likh|karun|doon|khatam|udhaar)\b/i.test(text) && preferred!=='pa')return 'hinglish';
  if(/\b(?:hello|hi|hey|good morning|good night|how are you|tell me a joke|what can you do|thank you|business is|i am tired|i'm tired|what should i do|who are you|are you jarvis|paid|what is|how much|who owes|cash sales|what did|yesterday|remind me|open dashboard|open morning|open daily|open stock|open customers|open reports|open reminders|open settings)\b/i.test(text))return 'en';
  return preferred || 'hi';
}
export function addressed(text,name) {
  const cleaned=text.trim();
  // Custom names can contain spaces. Only strip a complete direct address.
  const aliases=!name || name.toLowerCase()==='bahi'?['Bahi','बही','ਬਹੀ','பஹி']:[name];
  for(const alias of aliases){
    if(cleaned.slice(0,alias.length).toLocaleLowerCase()!==alias.toLocaleLowerCase())continue;
    const tail=cleaned.slice(alias.length);
    if(!tail || /^[\s,，:।!]/u.test(tail))return {direct:true,text:tail.replace(/^[\s,，:।!]+/u,'')};
  }
  return {direct:false,text:cleaned};
}
function quantityOnly(text) {
  const tokens=normalize(text).split(' '),numbers=scanNumbers(tokens);
  if(numbers.length!==1 || numbers[0].start!==0 || numbers[0].end!==tokens.length || unclearMoney(text) || /[-−+?%/]/u.test(text))return null;
  return moneyOK(numbers[0].value)?numbers[0].value:null;
}
function fastSyntax(original,customer,type) {
  const base=normalize(original),name=normalize(customer.name);
  if(!base.startsWith(name+' ') || /[^\p{L}\p{M}\p{N}\s₹.,।!]/u.test(original))return false;
  const words=base.slice(name.length).trim().split(' '),numbers=scanNumbers(words);
  if(numbers.length!==1)return false;
  const {start,end}=numbers[0];
  words.splice(start,end-start,'#');
  return (type==='payment'?fastPayment:fastCredit).test(words.join(' '));
}
const isQuestion=(raw,tokens)=>questionEnd.test(raw) || tokens.some(t=>questionTerms.has(t)) ||
  /(?:தானா|னாரா|ட்டாரா|தாரா|செய்தாரா|ல்லையா)(?:\s|$)/u.test(raw) || /^(?:can|will|do|is|are)\s/i.test(raw);
function readIntent(text,tokens,p,question) {
  if(/(?:sabse (?:zyada|jada)|सबसे (?:ज़्यादा|ज्यादा)|ਸਭ ਤੋਂ|सर्वाधिक|सगळ्यात जास्त|அதிக).*(?:udhaar|baaki|उधार|बाकी|ਬਾਕੀ|ਕਰਜ਼|கடன்)|highest outstanding|top debtor|owes (?:the )?most/iu.test(text))return 'top';
  if(tokens.some(t=>past.has(t)) && /diye|paid|payment|दिए|दिये|ਦਿੱਤੇ|दिले|கட்டி|கொடுத்த|kattin/iu.test(text) && !p.due)return 'pastPayment';
  if(/collection|वसूली|वसुली|ਵਸੂਲੀ|வசூல்|(?:paisa|paise) (?:aaya|aya|aaye)|पैसा आया|पैसे आए|पैसे आले|ਪੈਸੇ ਆਏ|பணம் வந்த|kitna jama hua|कितना जमा हुआ|किती जमा झाले/iu.test(text))return 'collections';
  if(question && /(?:^|\s)(?:pay|paid|diye|diya|दिए|दिये|दिया|ਦਿੱਤੇ|दिले|கட்டினார்)(?:\s|$)/u.test(text) && p.amount!=null)return 'matchingPayment';
  if(/purana|puraana|पुराना|ਪੁਰਾਣਾ|जुना|பழைய|history|statement/iu.test(text))return 'history';
  if(/summary|din ka hisaab|दिन का हिसाब|आजचा सारांश|சுருக்கம்|ਸਾਰਾਂਸ਼/iu.test(text))return 'daily';
  if((question || !['add','pay','remind','undo'].includes(p.intent)) && /hisa+b|hisab|हिसाब|हिशेब|ਹਿਸਾਬ|kanakku|கணக்|baaki|baki|बाकी|ਬਾਕੀ|பாக்கி|balance|outstanding|owes?|बकाया|நிலுவை|udhaar|udhar|उधार|ਉਧਾਰ|கடன்/iu.test(text))
    return p.name?'balance':'outstanding';
  if(p.intent==='remind')return 'reminder';
  return null;
}
export class Conversation {
  constructor(clock=Date.now){this.clock=clock;this.scope='';this.reset();}
  reset(){this.focus=null;this.pending=null;this.last=null;this.brainContext=null;this.offer=null;this.turns=[];this.turnCount=0;this.memory={lastIntent:'',lastAt:0};}
  enter(book){
    const key=JSON.stringify([book.config.shopId,book.config.epoch]);
    if(key!==this.scope){this.reset();this.scope=key;}
    if(this.focus?.until<=this.clock())this.focus=null;
    if(this.pending?.until<=this.clock())this.pending=null;
    if(this.last?.until<=this.clock())this.last=null;
    if(this.brainContext?.until<=this.clock())this.brainContext=null;
    if(this.offer?.until<=this.clock())this.offer=null;
    if(this.memory.lastAt && this.memory.lastAt+ttl<=this.clock())this.memory={lastIntent:'',lastAt:0};
  }
  remember(c){if(c)this.focus={id:c.id,name:c.name,until:this.clock()+ttl};}
  rememberBrain(data){if(data)this.brainContext={data,until:this.clock()+ttl};}
  rememberOffer(offer){this.offer=offer?{...offer,until:this.clock()+ttl}:null;}
  recordTurn(role,text,intent=''){
    const cleaned=String(text || '').replace(/\s+/g,' ').trim().slice(0,260);
    if(!cleaned)return;
    this.turns.push({role,text:cleaned,intent,ts:this.clock()});
    if(this.turns.length>10)this.turns.shift();
  }
  safeHistory(customers=[]){
    const names=customers.map(c=>normalize(c.name)).filter(Boolean);
    return this.turns.slice(-7,-1).filter(t=>{
      const norm=normalize(t.text);
      return !/\d/.test(t.text) && !/customerId|balance|shopId|amount/i.test(t.text) && !names.some(n=>(' '+norm+' ').includes(' '+n+' '));
    }).slice(-4).map(t=>({role:t.role==='You'?'user':'assistant',text:t.text}));
  }
  ask(need,plan,choices=[]) {
    this.pending={need,plan,choices,until:this.clock()+ttl};
    return {kind:'ask',need,plan,choices};
  }
  select(id,book) {
    this.enter(book);const pending=this.pending;
    if(!pending || !['customer','name'].includes(pending.need))return {kind:'expired'};
    const c=book.state.customers.find(c=>c.id===id);
    if(!c || !pending.choices.some(row=>row.id===id && row.name===c.name))return {kind:'expired'};
    return this.finish({...pending.plan,customer:c,newCustomer:false,explicit:false},book);
  }
  reviewUndo(target,book){
    this.enter(book);
    if(!target || target.scope!==this.scope || target.until<=this.clock())return {kind:'nothing'};
    return this.ask('review',{intent:'undo',customer:target.customer,amount:target.amount,type:target.type,target,lang:target.lang});
  }
  accepted(plan,op,recordId) {
    this.pending=null;
    if(plan.intent==='undo'){this.last=null;this.focus=null;return;}
    this.remember(plan.customer);
    this.last={customer:plan.customer,sourceId:op.id,entryId:recordId,amount:op.data.amount,type:op.data.type,ts:op.recordedAt,
      version:1,lang:plan.lang,scope:this.scope,until:this.clock()+ttl};
  }
  approve(book) {
    this.enter(book);const p=this.pending;
    if(p?.need!=='review')return {kind:'expired'};
    if(p.plan.intent==='entry' && !p.plan.newCustomer){
      const current=book.state.customers.find(c=>c.id===p.plan.customer.id);
      if(!current || current.name!==p.plan.customer.name){
        this.pending=null;this.focus=null;return {kind:'expired'};
      }
      if(p.plan.type==='payment' && p.plan.amount>current.balance)return this.ask('overpay',{...p.plan,customer:current});
    }
    this.pending=null;return this.post(p.plan,true);
  }
  post(plan,reviewed) {
    const {customer,type,amount,target}=plan;
    const data=target?{sourceId:target.sourceId,entryId:target.entryId,version:target.version,type,amount}:
      {type,amount,due:type==='udhaar'?plan.due || null:null,transcript:'Counter Companion'};
    if(plan.newCustomer)data.newCustomer={lang:['en','hinglish'].includes(plan.lang)?'hi':plan.lang};
    if(plan.settle)data.settle=true;
    return {kind:'post',plan,op:{id:crypto.randomUUID(),kind:target?'undo':'entry',customerId:customer.id,customerName:customer.name,
      recordedAt:this.clock(),counterMode:reviewed?'reviewed':'fast',data}};
  }
  finish(p,book) {
    this.pending=null;
    if(!p.customer && p.name){
      const m=matches(book.state.customers,p.name,true);
      const aliases=(book.aliases || []).filter(a=>a.names.some(n=>canonical(n)===canonical(p.name)));
      const candidates=book.state.customers.filter(c=>aliases.some(a=>a.id===c.id && a.name===c.name));
      if(candidates.length){
        p.explicit=false;
        m.rows=[...new Map([...m.rows,...candidates].map(c=>[c.id,c])).values()];m.exact=true;
      }
      if(m.rows.length>1 || (m.rows.length && !m.exact)){this.focus=null;return this.ask('customer',p,m.rows);}
      if(m.rows.length)p.customer=m.rows[0];
      else if(p.intent==='entry' && p.type==='udhaar') {
        p.newCustomer=true;p.customer={id:crypto.randomUUID(),name:p.name,balance:0};
      } else if(!p.type && p.intent==='entry')return this.ask('type',p);
      else {this.focus=null;return {kind:'notFound',name:p.name};}
    }
    if(!p.customer)return this.ask('name',p,book.state.customers);
    if(p.intent!=='entry'){this.remember(p.customer);return {kind:'read',plan:p};}
    if(!p.type)return this.ask('type',p);
    if(p.settle && p.type==='payment' && p.amount==null){
      if(p.customer.balance<=0){this.remember(p.customer);return {kind:'read',plan:{...p,intent:'balance'}};}
      p.amount=p.customer.balance;p.explicit=false;
    }
    if(!moneyOK(p.amount))return this.ask('amount',p);
    if(p.badDue)return this.ask('due',p);
    if(p.type==='payment' && p.amount>p.customer.balance)return this.ask('overpay',p);
    const duplicate=book.state.recent.some(e=>!e.voided && e.customerId===p.customer.id && e.type===p.type && e.amount===p.amount && e.ts>=this.clock()-120000);
    p.duplicate=duplicate;
    if(!p.strict && p.explicit && !p.newCustomer && !p.due && !duplicate && !p.uncertain && fastSyntax(p.raw,p.customer,p.type))return this.post(p,false);
    return this.ask('review',p);
  }
  turn(text,options,book) {
    this.enter(book);
    // Normalize an English possessive only in a complete read-only account question.
    const raw=addressed(text,options.name).text.trim().replace(/^(?:what(?: is|'s|’s)|show(?: me)?) ([\p{L}\p{M} -]+)['’]s (balance|statement)[?.!]?$/iu,'$1 $2?');
    const norm=normalize(raw),tokens=norm.split(' ');
    if(!raw || raw.length>500)return {kind:'unknown'};
    const lang=languageOf(raw,options.lang),mode=lang==='hinglish'?'hi':lang;
    const pending=this.pending,prior=this.focus;
    const uncertain=options.source==='speech' && !(Number.isFinite(options.confidence) && options.confidence>=0.85);
    if(cancel.test(raw)){this.pending=null;this.focus=null;this.offer=null;return {kind:'cancel'};}
    if(!pending && this.offer && offerAccept.test(raw)){
      const accepted=this.offer;this.offer=null;this.turnCount++;
      this.recordTurn('You',raw,'OFFER_ACCEPT');
      if(accepted.kind==='business')return {kind:'business',question:accepted.question,lang:accepted.lang || lang,context:this.brainContext?.data || null};
      if(accepted.kind==='read')return {kind:'read',plan:{intent:accepted.intent,customer:accepted.customer || null,lang:accepted.lang || lang}};
    }
    if(yes.test(raw)){this.offer=null;return pending?.need==='review' && uncertain?{kind:'tapConfirm'}:this.approve(book);}
    this.offer=null;
    const revising=/^(?:actually|change (?:it )?to|make it)[,\s]+/iu.test(raw);
    if(revising && !pending){this.focus=null;return {kind:'noDraft',lang};}
    const question=isQuestion(raw,tokens);
    const route=classifyIntent(raw,{normalized:norm,customers:book.state.customers,aliases:book.aliases,focusName:prior?.name || null});
    if(pending && !question){
      const p={...pending.plan,explicit:false};
      if(pending.need==='type' && (credit.test(raw)||payment.test(raw))){p.type=credit.test(raw)?'udhaar':'payment';return this.finish(p,book);}
      if(pending.need==='due'){
        const date=new Date(raw+'T00:00Z');
        if(raw==='none' || (/^\d{4}-\d{2}-\d{2}$/.test(raw) && Number.isFinite(+date) && date.toISOString().startsWith(raw)))
          return this.finish({...p,badDue:false,due:raw==='none'?null:raw},book);
      }
      const correction=raw.match(/^(?:nahi|nahin|नहीं|नाही|ਨਹੀਂ|இல்லை|no)[,\s]+(.+?)\s+(?:nahi|nahin|नहीं|नाही|ਨਹੀਂ|இல்லை|no|instead of)[,\s]+(.+?)(?:\s+(likh(?:o)?|लिखो|लिहा|ਲਿਖੋ|எழுது|credit|jama|जमा|payment))?[.!।]?$/iu);
      if(correction && p.intent==='entry' && ['review','overpay','amount'].includes(pending.need)){
        const previous=quantityOnly(correction[1]),replacement=quantityOnly(correction[2]);
        const verb=correction[3],type=verb?(/^(jama|जमा|payment)$/iu.test(verb)?'payment':'udhaar'):p.type;
        if(previous!==null && previous===p.amount && replacement!==null && type===p.type)
          return this.finish({...p,amount:replacement,settle:false},book);
        return this.ask('amount',{...p,amount:null,settle:false});
      }
      const revised=raw.replace(/^(?:actually|nahi|nahin|नहीं|नको|ਨਹੀਂ|இல்லை|change (?:it )?to|make it)[,\s]+/iu,'')
        .replace(/\s+(?:kar do|कर दो|करा|ਕਰ ਦੋ|ஆக்கு)$/iu,'');
      const narrative=revised!==raw && p.type==='payment' && revised.match(/^(.+?)\s+(?:(?:de|दे)\s+)?(?:diye|diya|दिए|दिये|दिया|paid)(?:\s+(?:the|tha|थे|था))?[.!।]?$/iu);
      const correctionText=narrative?narrative[1].replace(/\s+(?:rupaye|rupay|rupees?|रुपये|रुपए)$/iu,''):revised;
      const amount=quantityOnly(correctionText);
      if(['amount','overpay','review'].includes(pending.need) && p.intent==='entry' && amount!==null)return this.finish({...p,amount,settle:false},book);
      if(revising && p.intent==='entry')return this.ask('amount',{...p,amount:null,settle:false});
      if(['name','customer'].includes(pending.need)){
        const choice=pending.choices.filter(c=>canonical(c.name)===canonical(raw));
        if(choice.length===1)return this.select(choice[0].id,book);
        const fragment=parse(raw,istToday(this.clock()),{lang:mode});
        if(fragment.intent==='unknown' && fragment.name && fragment.amount===null && !readIntent(norm,tokens,fragment,false) &&
          !nonDirective.test(norm) && !quoted.test(raw) && !tokens.some(t=>references.has(t)))
          return this.finish({...p,customer:null,name:fragment.name},book);
      }
    }
    if(!route.financial && CONVERSATIONAL_INTENTS.has(route.intent)){
      this.pending=null;this.turnCount++;
      if([Intent.UNKNOWN,Intent.CLARIFICATION,Intent.CUSTOMER_MANAGEMENT].includes(route.intent))this.focus=null;
      this.memory={lastIntent:route.intent,lastAt:this.clock()};
      const convo=conversationalTurn(route,{text:raw,lang,name:options.name,book,brief:options.brief || null,seed:this.turnCount,now:this.clock()});
      this.rememberOffer(convo.offer);
      this.recordTurn('You',raw,route.intent);
      return {kind:'conversation',intent:route.intent,topic:route.topic || null,openPage:convo.openPage || null,
        followUps:convo.followUps || [],text:raw,lang,financial:false,reply:convo.reply};
    }
    if(route.financial && options.source==='speech' && options.competing){
      this.focus=null;this.pending=null;return {kind:'unclearSpeech',lang};
    }
    if(!pending && reminderContextCue.test(raw)){
      const targetCustomer=(prior && book.state.customers.find(c=>c.id===prior.id && c.name===prior.name)) ||
        (this.brainContext?.data?.topOverdueId && book.state.customers.find(c=>c.id===this.brainContext.data.topOverdueId));
      if(targetCustomer){this.pending=null;this.remember(targetCustomer);return {kind:'read',plan:{intent:'reminder',customer:targetCustomer,lang}};}
    }
    this.pending=null;
    const business=()=>({kind:'business',question:raw,lang,context:this.brainContext?.data || null});
    if(route.intent===Intent.BUSINESS_INTELLIGENCE){
      this.focus=null;return business();
    }
    if(route.intent===Intent.BALANCE_QUERY && route.advice){
      if(route.customerName){
        const matched=matches(book.state.customers,route.customerName,true);
        if(matched.rows.length===1){const who=matched.rows[0];this.remember(who);return {kind:'read',plan:{intent:'customerAdvice',customer:who,lang}};}
        if(matched.rows.length>1){this.focus=null;return this.ask('customer',{intent:'customerAdvice',lang,raw,name:route.customerName},matched.rows);}
      }
      const focused=prior && book.state.customers.find(c=>c.id===prior.id && c.name===prior.name);
      if(focused)return {kind:'read',plan:{intent:'customerAdvice',customer:focused,lang}};
    }
    if(this.brainContext && (brainFollowup.test(norm) || (/^(?:aur|and|what about)\s+/iu.test(norm) && route.customerName && !/\d/.test(norm)))){
      this.focus=null;return business();
    }
    const refers=tokens.some(t=>references.has(t)) || continuations.has(tokens[0]);
    const subject=tokens.some(t=>['usne','isne','unhone','inhone','उन्होंने','इन्होंने','उसने','इसने','ਉਸਨੇ','ਉਹਨੇ','ohne','tyane','त्याने'].includes(t));
    // Keep signs, dates and punctuation for the financial parser. Normalize only complete reference words.
    const clause=raw.split(/\s+/u).filter(w=>!references.has(normalize(w)));
    while(clause.length && continuations.has(normalize(clause[0])))clause.shift();
    const body=clause.join(' ');
    const p=parse(body,istToday(this.clock()),{lang:mode});
    if(quoted.test(raw) || nonDirective.test(norm) || p.negated){this.focus=null;return {kind:'unknown'};}
    const mentioned=book.state.customers.filter(c=>named(norm,c.name));
    const aliasLabels=(book.aliases || []).filter(a=>book.state.customers.some(c=>c.id===a.id && c.name===a.name))
      .flatMap(a=>a.names.filter(n=>named(norm,n)));
    const labels=[...new Set([...mentioned.map(c=>c.name),...aliasLabels].map(canonical))];
    const names=labels.filter(n=>!labels.some(other=>other!==n && named(other,n)));
    let read=readIntent(norm,tokens,p,question);
    if(!read && route.intent===Intent.CUSTOMER_LOOKUP)read='balance';
    const calendar=raw.match(/^(?:kal (?:mujhe )?(.+?) (?:ko )?(?:payment )?(?:reminder (?:bhejna|bhej dena)|yaad dila(?:na| dena))|कल (?:मुझे )?(.+?) (?:को )?(?:पेमेंट )?(?:रिमाइंडर (?:भेजना|भेज देना)|याद दिलाना)|remind me to (?:contact|remind) (.+?) tomorrow)[.!।]?$/iu);
    const calendarName=calendar && (calendar[1] || calendar[2] || calendar[3]);
    const calendarReference=calendarName && normalize(calendarName).split(' ').every(t=>references.has(t));
    if(calendar && !question){p.name=calendarReference?null:calendarName;read='calendar';}
    if(names.length>1 || (joinedAccounts.test(normalize(body)) && (names.length || !p.name) && !p.unclearAmount)){
      this.focus=null;return {kind:'oneAccount'};
    }
    const focused=prior && book.state.customers.find(c=>c.id===prior.id && c.name===prior.name);
    const explicitName=names.length?(mentioned.find(c=>canonical(c.name)===names[0])?.name || aliasLabels.find(n=>canonical(n)===names[0])):null;
    if(route.intent===Intent.DAILY_REPORT && !explicitName && !refers && !/cash sales|bikri|बिक्री|ਵਿਕਰੀ|விற்பனை/iu.test(norm)){
      this.focus=null;return {kind:'read',plan:{intent:route.report || 'collections',lang,routerIntent:route.intent}};
    }
    // Relative history and aggregate questions must keep their customer and period qualifiers.
    const otherPeriod=/last |this (?:week|month|year)|week|month|weekly|monthly|yesterday|tomorrow|mahine|hafte|महीने|हफ्ते|महिन|மாதம்|மாதத்த|வாரம்|ਹਫ਼ਤੇ|ਮਹੀਨੇ/u.test(norm);
    if((read || question) && (otherPeriod || tokens.some(t=>past.has(t))) && read!=='pastPayment' && read!=='calendar'){this.focus=null;return business();}
    const genericCollection=/^(?:(?:aaj|आज|ਅੱਜ|today|आजचा|இன்று) )?(?:(?:kitna|kitne|कितना|कितने|किती|ਕਿੰਨੇ|எவ்வளவு) )?(?:paisa aaya|paisa aya|paise aaye|पैसा आया|पैसे आए|पैसे आले|ਪੈਸੇ ਆਏ|பணம் வந்தது|jama hua|जमा हुआ|जमा झाले|collections?|वसूली|वसुली|ਵਸੂਲੀ|வசூல்)(?: (?:hai|है|today))?$/u;
    let intent=read,accountName=p.name;
    if(read==='collections'){
      if(explicitName || refers || (p.name && !genericCollection.test(norm)))intent='accountCollections';
      else if(!genericCollection.test(norm)){this.focus=null;return business();}
    }
    if(read==='outstanding' && (explicitName || refers))intent='balance';
    if(['daily','top'].includes(intent) && (explicitName || refers)){this.focus=null;return business();}
    if(intent==='daily' && !/^(?:(?:aaj|आज|today|daily|shop|business) )?(?:summary|din ka hisaab|दिन का हिसाब|आजचा सारांश|சுருக்கம்|ਸਾਰਾਂਸ਼)(?: bata| बताओ)?$/u.test(norm)){this.focus=null;return business();}
    if(intent==='outstanding' && !tokens.every(t=>shopBalanceWords.has(t))){this.focus=null;return business();}
    if(['collections','daily','top','outstanding'].includes(intent)){
      this.focus=null;return {kind:'read',plan:{intent,lang}};
    }
    const isPast=intent==='pastPayment',isRead=!!intent;
    if(!isRead && (question || analyticsRequest.test(norm))){this.focus=null;return business();}
    const implicit=(refers || isPast) && !explicitName && (knownFollowup(body) || (read==='calendar' && calendarReference));
    if(p.intent==='undo' && !question){
      const target=this.last || null,e=book.state.recent.find(e=>!e.voided),c=e && book.state.customers.find(c=>c.id===e.customerId);
      const item=target || (c && {customer:c,entryId:e.id,sourceId:e.sourceId,version:e.version,type:e.type,amount:e.amount,ts:e.ts,lang,scope:this.scope});
      if((!explicitName && !knownFollowup(body)) ||
        (explicitName && (canonical(explicitName)!==canonical(item?.customer.name || '') || matches(book.state.customers,explicitName,true).rows.length!==1)) ||
        (refers && focused?.id!==item?.customer.id) || (p.amount!=null && p.amount!==item?.amount))
        return {kind:'unknown'};
      return this.reviewUndo(item,book);
    }
    if(!isRead && !['add','pay'].includes(p.intent) && !(refers && p.amount!=null)){
      this.focus=null;return {kind:'unknown',text:raw,lang,needsReminder:!!route.needsReminder};
    }
    if(tokens.some(t=>references.has(t)) && explicitName && focused?.name!==explicitName){
      this.focus=null;return {kind:'oneAccount'};
    }
    if(isRead){
      const longer=explicitName && p.name && canonical(p.name).startsWith(canonical(explicitName)+' ');
      accountName=longer?p.name:explicitName || (implicit || isPast || intent==='matchingPayment'?null:p.name);
    }else accountName=explicitName || accountName;
    const name=accountName;
    const customer=!name && implicit && focused || null;
    if(!customer)this.focus=null;
    let type=p.unclearType?null:p.intent==='add'?'udhaar':p.intent==='pay'?'payment':null;
    if(!type && implicit && (subject || continuations.has(tokens[0]))){
      const followup=normalize(p.heard).split(' '),numbers=scanNumbers(followup);
      if(numbers.length===1 && numbers[0].start===0 && /^(?:(?:de |दे )?(?:diye|दिए|दिये)|ਦਿੱਤੇ|दिले)$/u.test(followup.slice(numbers[0].end).join(' ')))type='payment';
    }
    return this.finish({intent:isRead?intent:'entry',lang,raw,name,customer,todayOnly:tokens.some(t=>['today','aaj','आज','ਅੱਜ','இன்று'].includes(t)),
      amount:p.amount,type,
      due:p.due?.iso,badDue:p.unclearDue && !isRead,settle:!isRead && p.settle && p.intent==='pay' && !p.unclearAmount && p.amount==null,
      explicit:!refers && !question,strict:options.strict,uncertain},book);
  }
}
