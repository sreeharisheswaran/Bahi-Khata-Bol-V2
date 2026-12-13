import { icon } from './icons.js';
import { tr,deviceLanguage } from './language.js';
export const S={data:null,config:{},refresh:async()=>{},voiceMode:null,reportFilter:{}};
export const $=s=>document.querySelector(s);
export const read=(key,fallback)=>{try{return localStorage.getItem(key) || fallback;}catch{return fallback;}};
export const write=(key,value)=>{try{localStorage.setItem(key,value);}catch{/* Private browsing can disable preferences. */}};
const rupees=new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}),dateFormats=new Map();
export const money=n=>'₹'+rupees.format(n);
export function dateLabel(day,opts={day:'numeric',month:'short',year:'numeric'}) {
  const locale=deviceLanguage()+'-IN',key=locale+JSON.stringify(opts);
  if(!dateFormats.has(key))dateFormats.set(key,new Intl.DateTimeFormat(locale,{timeZone:'Asia/Kolkata',...opts}));
  return dateFormats.get(key).format(typeof day==='string'?new Date(day+'T00:00:00Z'):new Date(day));
}
export const initial=name=>Array.from(name.trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('')).join('').toUpperCase();

export function el(tag,props={},...children) {
  const node=document.createElement(tag);
  for(const [k,v] of Object.entries(props)) {
    if(v==null || v===false) continue;
    if(k==='class') node.className=v;
    else if(k.startsWith('on')) node.addEventListener(k.slice(2),v);
    else if(k in node && !k.startsWith('aria')) node[k]=v;
    else node.setAttribute(k,v===true?'':v);
  }
  for(const x of children.flat(Infinity)) if(x!=null && x!==false) node.append(x);
  return node;
}
export function button(label,action,cls='secondary',symbol) {
  return el('button',{type:'button',class:cls,onclick:async e=>{
    const b=e.currentTarget;
    if (b.dataset.busy) return;
    b.dataset.busy='1';
    try {await action(e);} catch(err){notify(err.message,true);} finally{delete b.dataset.busy;}
  }},symbol && icon(symbol,17),tr(label));
}
export const link=(label,hash,cls='text-link',symbol)=>el('a',{href:'#'+hash,class:cls},tr(label),symbol && icon(symbol,16));
export function select(options,value) {
  const node=el('select',{},options.map(([k,label])=>el('option',{value:k},label)));
  if(value!=null) node.value=value; return node;
}
export const field=(label,control)=>el('label',{class:'field'},el('span',{},tr(label)),control);
export const tag=(text,kind='')=>el('span',{class:'tag '+kind},tr(text));
export const title=(heading,sub,...actions)=>el('div',{class:'page-title'},el('div',{},el('h1',{},tr(heading)),sub && el('p',{},sub)),el('div',{class:'actions'},actions));
export const panelHead=(heading,detail,action)=>el('div',{class:'panel-heading'},el('div',{},el('h2',{},tr(heading)),detail && el('p',{},detail)),action);
export const empty=(heading,detail,action)=>el('div',{class:'empty'},icon('ledger',26),el('strong',{},heading),el('p',{},detail),action);
let noticeTimer;
export function notify(message,error=false) {
  const box=$('#notice');box.hidden=false;box.className=error?'notice-error':'';
  box.textContent=message;window.clearTimeout(noticeTimer);noticeTimer=window.setTimeout(()=>box.hidden=true,error?11000:4500);
}
export async function api(path,body) {
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),path==='restore'?120000:30000);
  let response,data;
  try {
    const options=body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
    if(S.transport){
      const r=await S.transport(path,body);response={status:r.status,ok:r.status>=200 && r.status<300};data=JSON.parse(r.json);
    }else{
      response=await fetch('/api/'+path,{...options,signal:controller.signal});data=await response.json();
    }
  }
  catch {const error=Error('Could not reach the shop server. Reconnect to check the ledger and retry.');error.network=true;throw error;}
  finally {clearTimeout(timer);}
  if(!response.ok || data.ok===false) {
    const error=Error(data.error || 'The request failed.');error.status=response.status;
    if (response.status===401 && path!=='login') window.dispatchEvent(new Event('shop-locked'));
    throw error;
  }
  return data;
}
export function update(result) { if(result.state) S.data=result.state;if(result.config) S.config=result.config; }
export function dialog(heading,content,dismiss=true) {
  const box=$('#dialog');const close=button('',()=>box.close(),'icon-btn','close');close.setAttribute('aria-label','Close dialog');
  box.oncancel=e=>{if(!dismiss)e.preventDefault();};
  $('#dialog-body').replaceChildren(el('div',{class:'dialog-head'},el('h2',{id:'dialog-title'},heading),dismiss && close),content);
  if(!box.open) box.showModal(); return box;
}
export function form(content,submitLabel,save) {
  const error=el('p',{class:'form-error',role:'alert',hidden:true});
  const submit=el('button',{type:'submit',class:'primary'},tr(submitLabel));
  const node=el('form',{class:'editor',onsubmit:async e=>{
    e.preventDefault();if(submit.disabled)return;submit.disabled=true;error.hidden=true;
    try{await save();delete node.dataset.userEdited;}catch(err){
      error.textContent=err.message;error.hidden=false;
      if(err.status===409){try{update(await api('state'));}catch(refreshError){error.textContent+=' '+refreshError.message;}}
    }finally{submit.disabled=false;}
  }},content,error,el('div',{class:'form-actions'},submit)); return node;
}
export async function saved(result,message) {
  update(result);if($('#dialog').open)$('#dialog').close();
  notify(result.blocked?'Saved on this device. Open Device outbox to review the conflict.':result.queued?'Saved on this device. Awaiting shop acknowledgement.':message,!!result.blocked);
  await S.refresh();
}
export function table(head,rows) {
  return el('div',{class:'table-wrap',tabIndex:0,role:'region','aria-label':head.join(', ')},el('table',{},
    el('thead',{},el('tr',{},head.map(t=>el('th',{scope:'col'},tr(t))))),el('tbody',{},rows)));
}
export function download(blob,name) {
  const u=URL.createObjectURL(blob),a=el('a',{href:u,download:name});document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(u),60000);
}
export const avatar=(name,i=0)=>el('span',{class:'person-avatar tone-'+(i%4),'aria-hidden':'true'},initial(name));
export const customerLink=(c,i)=>el('a',{class:'person',href:'#customer/'+encodeURIComponent(c.id)},avatar(c.name,i),el('strong',{},c.name));
export function dueTag(c) {
  if(c.overdue>0) return tag(c.overdueDays+'d overdue','late');
  if(c.dueToday>0) return tag('Due today','amber');
  if(c.balance<=0) return tag(c.balance<0?'Advance':'Settled','green');
  return tag('Open','neutral');
}
