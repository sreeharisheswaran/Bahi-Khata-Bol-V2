import { icon } from './icons.js';

export const languages = { hi:'हिन्दी', pa:'ਪੰਜਾਬੀ', mr:'मराठी', ta:'தமிழ்' };
const wording = {
  hi:{ tap:'बोलने के लिए दबाइए', listening:'सुन रहा हूँ…', type:'या यहाँ लिखें', confirm:'पुष्टि करें', cancel:'रद्द करें', samples:['Sharma ji ke 340 likh, Holi tak','Sharma ji ne 200 diye','aaj kitna baaki hai?','galat ho gaya, hata de'] },
  pa:{ tap:'ਬੋਲਣ ਲਈ ਦਬਾਓ', listening:'ਸੁਣ ਰਿਹਾ ਹਾਂ…', type:'ਜਾਂ ਇੱਥੇ ਲਿਖੋ', confirm:'ਪੁਸ਼ਟੀ ਕਰੋ', cancel:'ਰੱਦ ਕਰੋ', samples:['Gurpreet paaji da 500 likh do','ਗੁਰਪ੍ਰੀਤ ਪਾਜੀ ਨੇ 200 ਦਿੱਤੇ','Gurpreet paaji nu yaad karwa de','ajj kinna baaki hai?'] },
  mr:{ tap:'बोलण्यासाठी दाबा', listening:'ऐकत आहे…', type:'किंवा इथे लिहा', confirm:'पुष्टी करा', cancel:'रद्द करा', samples:['Patil kaka yancha 300 liha','Patil kaka kadun 200 aale','Patil kaka yanna aathvan pathav','aaj kiti baaki aahe?'] },
  ta:{ tap:'பேச தொடவும்', listening:'கேட்கிறேன்…', type:'அல்லது இங்கே எழுதுங்கள்', confirm:'உறுதிப்படுத்து', cancel:'ரத்து', samples:['ரவிக்கு 340 எழுது, தீபாவளி வரை','ரவி 200 கட்டினார்','ரவிக்கு ஞாபகப்படுத்து','இன்னைக்கு எவ்வளவு பாக்கி?'] },
};
export function speak(text,lang) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  speechSynthesis.cancel(); const message = new SpeechSynthesisUtterance(text);
  message.lang = lang+'-IN';
  const voice = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(lang));
  if (voice) message.voice = voice;
  speechSynthesis.speak(message);
}

export function createVoice(ctx) {
  const { el,button,api,field,select,money,read,write } = ctx;
  let lang = read('lang',ctx.config.lang), pending = null, rec = null, busy = false, active = true;
  if (!languages[lang]) lang = 'hi';
  const ui = () => wording[lang];
  const sr = window.SpeechRecognition || window.webkitSpeechRecognition;
  let permission;
  const deniedMessage='Allow microphone access in this site’s browser settings, then try again. You can type below.';
  const permissionChanged=()=>{
    if(active && permission?.state==='denied'){stop();reply.textContent=deniedMessage;}
  };
  const heard = el('p',{class:'transcript'}), reply = el('p',{'aria-live':'polite',class:'voice-reply'});
  const actions = el('div',{class:'review-actions'}), examples = el('div',{class:'samples'});
  const input = el('input',{type:'text',required:true,maxLength:500,autocomplete:'off',id:'voice-text'});
  const typedLabel = el('label',{htmlFor:'voice-text'}), micLabel = el('strong');
  const mic = button('',() => start(),'record-button','mic');
  mic.setAttribute('aria-label','Start or stop listening'); mic.setAttribute('aria-pressed','false');
  const language = select(Object.entries(languages),lang);
  const audio = el('input',{type:'checkbox',checked:read('voice-feedback','on') === 'on'});
  audio.onchange = () => { write('voice-feedback',audio.checked ? 'on' : 'off'); if (!audio.checked) window.speechSynthesis?.cancel(); };
  function showLang() {
    const labels = ui(); micLabel.textContent = labels.tap; typedLabel.textContent = labels.type;
    for(const item of [micLabel,typedLabel,input,examples,heard])item.lang=lang+'-IN';
    input.placeholder = labels.samples[0]; examples.replaceChildren(...labels.samples.map(s => button(s,() => { input.value=s; input.focus(); },'sample')));
  }
  function reset() {
    pending=null; actions.replaceChildren(); heard.textContent=''; reply.textContent='';
    input.value=''; input.type='text'; input.placeholder=ui().samples[0];
  }
  language.onchange = () => { stop(); lang=language.value; write('lang',lang); reset(); showLang(); };
  function stop() {
    if (rec) { const old=rec; rec=null; old.onend=null; old.onresult=null; old.onerror=null; try{old.abort();}catch{/* Already stopped. */} }
    mic.setAttribute('aria-pressed','false'); micLabel.textContent=ui().tap;
  }
  function renderActions(r) {
    actions.replaceChildren();
    input.type = pending?.missing === 'due' ? 'date' : 'text';
    if (r.reminder) actions.append(button('Open reminder',() => ctx.showReminder(r.reminder),'secondary','bell'));
    if (!pending) return;
    const add = (label,value,kind='secondary') => actions.append(button(label,() => send(value),kind));
    if (pending.missing === 'confirm') {
      const v=r.review;
      actions.append(el('div',{class:'review-box'},el('span',{class:'tag'},v.type==='undo'?'Undo':v.type==='payment'?'Payment':'Credit'),
        el('strong',{},v.name), el('b',{},money(v.amount)),el('small',{},[v.newCustomer?'New customer':'',v.due?'Due '+v.due:'',v.festival?'Check the local festival date':'',v.duplicate?'Similar recent entry':''].filter(Boolean).join(' · '))));
      add(ui().confirm,'confirm','primary');
      if (v.type==='udhaar') add('Change due date','change-date');
    }
    if (pending.missing === 'type') {
      const terms={hi:['उधार','जमा'],pa:['ਉਧਾਰ','ਜਮ੍ਹਾ'],mr:['उधार','जमा'],ta:['கடன்','வரவு']}[lang];
      add('Credit · '+terms[0],'credit'); add('Payment · '+terms[1],'payment');
    }
    if (pending.missing === 'due') add('No due date','none');
    if (pending.missing === 'customer') {
      for (const c of r.choices) add(c.name+' · '+money(c.balance)+(c.suffix?' · ••'+c.suffix:''),c.id);
      if (r.intent==='add') add('Create a separate customer','new');
    }
    add(ui().cancel,'cancel','quiet');
    if (['amount','name','due'].includes(pending.missing)) input.focus();
  }
  async function send(text) {
    if (busy || !active || !text.trim()) return;
    busy = true; language.disabled=true; mic.disabled=true; submit.disabled=true; actions.inert=true; input.disabled=true;
    heard.textContent='“'+text+'”'; reply.classList.remove('error');
    try {
      const r=await api('command',{ text,lang,pending });
      if (!active) return;
      pending=r.pending || null; reply.textContent=r.say; input.value='';
      ctx.update(r); renderActions(r); if (audio.checked) speak(r.say,lang);
    } catch (e) {
      if (!active) return;
      if (e.status===409) reset();
      reply.classList.add('error'); reply.textContent=e.message;
    } finally { busy=false; language.disabled=false; mic.disabled=false; submit.disabled=false; actions.inert=false; input.disabled=false; }
  }
  function start() {
    if (busy || !active) return;
    if (rec) {try{rec.stop();}catch{stop();}return;}
    if (!sr || !window.isSecureContext) { reply.textContent='Microphone recognition is unavailable here. Type your command below.'; input.focus(); return; }
    if(permission?.state==='denied'){reply.textContent=deniedMessage;input.focus();return;}
    window.speechSynthesis?.cancel();
    const errors={'not-allowed':deniedMessage,'service-not-allowed':'Speech recognition permission was denied. Type below.',
      'language-not-supported':'The speech service does not support this language here. Type in the selected language below.',
      'audio-capture':'No microphone is available. Type below.','no-speech':'No speech was heard. Try again or type below.',network:'The speech service is offline. Type your command below.'};
    try {
      const session=new sr(); rec=session; session.lang=lang+'-IN'; session.interimResults=true; session.continuous=false;
      let final='', failed=false;
      session.onstart=() => { if(!active || rec!==session)return;mic.setAttribute('aria-pressed','true'); micLabel.textContent=ui().listening; reply.textContent=''; };
      session.onresult=e => {
        if(!active || rec!==session)return;
        const list=Array.from(e.results); heard.textContent=list.map(x => x[0].transcript).join(' ');
        final=list.filter(x=>x.isFinal).map(x=>x[0].transcript).join(' ');
      };
      session.onerror=e => {
        if(!active || rec!==session)return;
        failed=true;rec=null;mic.setAttribute('aria-pressed','false');micLabel.textContent=ui().tap;
        reply.textContent=errors[e.error] || 'Recognition stopped. Try again or type below.';input.focus();
      };
      session.onend=() => { if (rec!==session || !active) return; rec=null; mic.setAttribute('aria-pressed','false'); micLabel.textContent=ui().tap;
        if (!failed && final.trim()) send(final); else if (!failed) reply.textContent=errors['no-speech']; };
      session.start();
    } catch(e) { stop(); reply.textContent=e.name==='NotAllowedError'?deniedMessage:'The microphone could not start. Type your command below.'; input.focus(); }
  }
  const submit=el('button',{type:'submit',class:'primary'},icon('arrow',17),'Submit');
  const form=el('form',{class:'typed-command',onsubmit:e => { e.preventDefault(); send(input.value); }},typedLabel,el('div',{class:'input-row'},input,submit));
  const node=el('div',{class:'voice-layout'},el('section',{class:'panel voice-studio'},
    el('div',{class:'panel-heading'},el('h2',{},'Speak or type'),field('Recognition language',language)),mic,micLabel,heard,reply,actions,form,
    el('label',{class:'checkbox'},audio,'Read replies aloud')),el('section',{class:'panel'},el('h2',{},'Try a command'),examples));
  showLang();
  if(sr && window.navigator.permissions) {
    Promise.resolve().then(()=>window.navigator.permissions.query({name:'microphone'})).then(status=>{
      if(!active)return;permission=status;permission.addEventListener?.('change',permissionChanged);permissionChanged();
    }).catch(()=>{}); // Some speech-capable browsers do not expose microphone permission queries.
  }
  return { node,start,focus:()=>input.focus(),dispose:()=>{active=false;permission?.removeEventListener?.('change',permissionChanged);stop();window.speechSynthesis?.cancel();} };
}
