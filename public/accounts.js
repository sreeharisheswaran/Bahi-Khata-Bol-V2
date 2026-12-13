import { icon } from './icons.js';
import { languages,speak } from './voice.js';
import { vault,deviceWrite } from './device.js';
import { S,el,button,link,select,field,tag,title,panelHead,empty,api,dialog,form,saved,table,customerLink,dueTag,dateLabel,money,notify,avatar } from './components.js';

const langOptions=Object.entries(languages);
function contactPhone(value) {
  const phone=value.trim().replace(/[ ()-]/g,'');
  if(!phone)return '';
  if(/^\d{10}$/.test(phone))return '+91'+phone;
  if(/^91\d{10}$/.test(phone))return '+'+phone;
  if(!/^\+[1-9]\d{7,14}$/.test(phone))throw Error('Use a 10-digit Indian number or include the international dialling code.');
  return phone;
}
export function customerForm(c,after) {
  const expectedRevision=c ? S.data.revision : undefined,requestId=crypto.randomUUID(),customerId=c?.id || crypto.randomUUID(),scope=vault?.key && S.config;
  const {shopId,epoch}=S.config;
  let recordedAt;
  const name=el('input',{required:true,maxLength:120,value:c?.name || '',autocomplete:'off'}), phone=el('input',{type:'tel',maxLength:30,value:c?.phone || '',autocomplete:'off'});
  const lang=select(langOptions,c?.lang || S.config.lang),consent=el('input',{type:'checkbox',checked:c?.consent});
  if (c) phone.oninput=()=>{consent.checked=false;};
  dialog(c?'Edit customer':'Add customer',form([field('Customer name',name),field('Phone number (optional)',phone),field('Reminder language',lang),
    el('label',{class:'checkbox'},consent,'Customer has agreed to WhatsApp reminders at this number.')],'Save customer',async()=>{
    const data={name:name.value.trim(),phone:contactPhone(phone.value),lang:lang.value,consent:consent.checked};
    if(!data.name)throw Error('Enter the customer name.');
    if(data.consent && !data.phone)throw Error('Save a phone number before enabling reminders.');
    const r=scope ? await deviceWrite({id:requestId,kind:c?'contact':'create',customerId,recordedAt:recordedAt??=Date.now(),data,...(c?{before:[c.name,c.phone,c.lang,c.consent]}:{})},scope)
      : await api('customer',{id:c?.id,...data,expectedRevision,requestId,shopId,epoch});
    await saved(r,'Customer saved.');if(after && r.customer && !r.blocked)after(r.customer.id);
  }));
}
export function entryForm(customerId,kind='udhaar') {
  if (!S.data.customers.length) return customerForm(null,id=>entryForm(id,kind));
  const customers=[...S.data.customers].sort((a,b)=>a.name.localeCompare(b.name));
  const who=select([['','Choose a customer'],...customers.map(c=>[c.id,c.name+(c.phone?' · '+c.phone.slice(-4):'')])],customerId || '');
  who.required=true;
  const type=select([['udhaar','Credit issued'],['payment','Payment received']],kind);
  const amount=el('input',{type:'number',min:'0.01',max:'9999999999.99',step:'0.01',inputMode:'decimal',required:true,placeholder:'0.00'});
  const due=el('input',{type:'date'}), note=el('input',{maxLength:500});
  const dateField=field('Due date (optional)',due),balance=el('p',{class:'context-line'}),requestId=crypto.randomUUID(),scope=vault?.key && S.config;
  const {shopId,epoch}=S.config;
  let recordedAt;
  function sync() {
    dateField.hidden=type.value==='payment';
    const c=S.data.customers.find(c=>c.id===who.value);
    balance.textContent=c?'Current balance · '+money(c.balance):'';
    amount.max=type.value==='payment' && c?String(Math.max(0,c.balance)):'9999999999.99';
  }
  type.onchange=sync;who.onchange=sync;sync();
  dialog('New entry',form([field('Entry type',type),field('Customer',who),balance,
    button('Add a new customer',()=>customerForm(null,id=>entryForm(id,type.value)),'text-link','plus'),field('Amount (₹)',amount),dateField,field('Note (optional)',note)],
    'Save entry',async()=>{
      const data={type:type.value,amount:amount.value,due:type.value==='udhaar' && due.value || null,transcript:note.value};
      const r=scope ? await deviceWrite({id:requestId,kind:'entry',customerId:who.value,customerName:customers.find(c=>c.id===who.value).name,recordedAt:recordedAt??=Date.now(),data},scope)
        : await api('transactions',{requestId,customerId:who.value,...data,shopId,epoch});
      await saved(r,'Entry recorded.');
    }));
}

function change(e,action) {
  const amount=el('input',{type:'number',step:'0.01',min:'0.01',required:true,value:e.amount}),due=el('input',{type:'date',value:e.due || ''});
  const note=el('input',{maxLength:500,value:e.transcript}),reason=el('input',{maxLength:200,required:true});
  const label={edit:'Edit',reverse:'Reverse',delete:'Delete'}[action];
  dialog(label+' transaction',form([el('p',{class:'context-line'},(S.data.customers.find(c=>c.id===e.customerId)?.name || '')+' · '+money(e.amount)),
    action==='edit'?[field('Amount (₹)',amount),e.type==='udhaar' && field('Due date',due),field('Note',note)]:el('p',{},action==='reverse'?'Post an equal and opposite adjustment today. Earlier statements retain the original entry.':'Remove this entry from balances and statements. The original value and reason stay in the audit history.'),
    field('Reason for this change',reason)],label+' transaction',async()=>saved(await api('transaction',{id:e.id,version:e.version,action,reason:reason.value,
      ...(action==='edit'?{amount:amount.value,due:due.value || null,transcript:note.value}:{})}),'Transaction updated.')));
}
async function transactionDetail(e) {
  const {history}=await api('audit?id='+encodeURIComponent(e.id)),last=history.at(-1),current=last.after;
  const name=S.data.customers.find(c=>c.id===current.customerId)?.name;
  const edits=history.slice().reverse().map(a=>{
    const values=[a.before && a.before.amount!==a.after.amount ? money(a.before.amount)+' → '+money(a.after.amount) : money(a.after.amount)];
    if (a.before?.due!==a.after.due && (a.before?.due || a.after.due)) values.push('Due '+(a.before?.due || '—')+' → '+(a.after.due || '—'));
    if (a.before && a.before.transcript!==a.after.transcript) values.push('Note: '+(a.before.transcript || '—')+' → '+(a.after.transcript || '—'));
    return el('li',{},el('strong',{},a.action),el('span',{},dateLabel(a.ts,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})),el('p',{},values.join(' · ')),a.reason && el('small',{},a.reason));
  });
  dialog('Transaction details',el('div',{class:'stack'},el('div',{class:'detail-amount'},el('div',{},el('strong',{},name),el('p',{},current.type==='payment'?'Payment received':'Credit issued')),el('b',{},money(current.amount))),
    el('p',{class:'context-line'},current.transcript || 'No note recorded.'),current.due && el('p',{},'Due '+dateLabel(current.due)),
    !current.voided && el('div',{class:'actions'},button('Edit',()=>change(current,'edit'),'secondary','edit'),button('Reverse',()=>change(current,'reverse'),'secondary'),button('Delete',()=>change(current,'delete'),'danger-quiet')),
    el('h3',{},'Audit history'),el('ol',{class:'audit-list'},edits)));
}
export function entriesTable(entries,{showCustomer=true,compact=false}={}) {
  if(!entries.length)return empty('No transactions here','Recorded credits and payments will appear here.');
  const names=new Map(S.data.customers.map(c=>[c.id,c]));
  const headers=[...(showCustomer?['Customer']:[]),'Type','Date','Amount',...(compact?[]:['Status']),''];
  return table(headers,entries.map((e,i)=>{
    const c=names.get(e.customerId) || {id:e.customerId,name:e.name || 'Customer'};
    const open=button('',()=>transactionDetail(e),'icon-btn small-btn','chevron');open.setAttribute('aria-label','View transaction for '+c.name+', '+money(e.amount));
    return el('tr',{class:e.voided?'voided':''}, showCustomer && el('td',{},customerLink(c,i)),
      el('td',{},tag(e.type==='payment'?'Payment':'Credit',e.type==='payment'?'green':'violet')),el('td',{class:'nowrap'},dateLabel(e.ts)),
      el('td',{class:'currency'},money(e.amount)),!compact && el('td',{},e.voided?({reverse:'Reversed',delete:'Deleted',undo:'Undone'}[e.endedBy] || 'Voided'):'Posted'),el('td',{},open));
  }));
}

function searchable(placeholder) {
  const input=el('input',{type:'search',placeholder,'aria-label':placeholder});
  return {input,node:el('div',{class:'search'},icon('search',17),input)};
}
function listPages(list,render,size=20) {
  let page=0; const host=el('div');
  function draw() {
    const items=list(),pages=Math.max(1,Math.ceil(items.length/size)); page=Math.min(page,pages-1);
    const prev=button('Previous',()=>{page--;draw();},'secondary small'),next=button('Next',()=>{page++;draw();},'secondary small');
    prev.disabled=page===0;next.disabled=page===pages-1;
    host.replaceChildren(render(items.slice(page*size,(page+1)*size)));
    if(items.length>size)host.append(el('div',{class:'pagination'},prev,el('span',{},'Page '+(page+1)+' of '+pages),next));
  }
  draw();return {node:host,reset:()=>{page=0;draw();}};
}

export function customersPage() {
  const search=searchable('Search name or phone'),filter=select([['all','All customers'],['open','Outstanding'],['late','Overdue'],['clear','Settled']], 'all');
  const sort=select([['balance','Highest balance'],['name','Name A–Z'],['recent','Recently active']],'balance');
  filter.setAttribute('aria-label','Customer filter');sort.setAttribute('aria-label','Sort customers');
  const pages=listPages(()=>{
    const q=search.input.value.trim().toLowerCase();
    const rows=S.data.customers.filter(c=>(c.name.toLowerCase().includes(q) || c.phone.includes(q)) &&
      (filter.value==='all' || (filter.value==='open'?c.balance>0:filter.value==='late'?c.overdue>0:c.balance<=0)));
    return rows.sort((a,b)=>sort.value==='name'?a.name.localeCompare(b.name):sort.value==='recent'?b.lastTs-a.lastTs:b.balance-a.balance);
  },rows=>rows.length?table(['Customer','Phone','Balance','Status','Next due'],rows.map((c,i)=>el('tr',{},el('td',{},customerLink(c,i)),el('td',{},c.phone || '—'),
    el('td',{class:'currency'},money(c.balance)),el('td',{},dueTag(c)),el('td',{},c.nextDue?dateLabel(c.nextDue):'—')))):empty('No matching customers','Add a customer or change your search.'));
  search.input.oninput=pages.reset;filter.onchange=pages.reset;sort.onchange=pages.reset;
  return el('div',{},title('Customers','Contact details, outstanding balances and payment schedules.',button('Add customer',()=>customerForm(),'primary','plus')),
    el('section',{class:'panel flush'},el('div',{class:'filters'},search.node,filter,sort),pages.node));
}
export async function customerPage(id) {
  const {customer:c}=await api('customer?history=0&id='+encodeURIComponent(id)),pos=c.open;
  const history=await ledgerPages(()=>({customerId:id}),false);
  return el('div',{},link('Back to customers','customers','back-link','back'),title(el('span',{},c.name),[languages[c.lang],c.phone].filter(Boolean).join(' · '),
    button('Edit customer',()=>customerForm(c),'secondary','edit'),button('New entry',()=>entryForm(id),'primary','plus')),
    el('div',{class:'account-stats'},el('div',{class:'panel'},el('small',{},'Outstanding balance'),el('h2',{},money(c.balance))),el('div',{class:'panel'},el('small',{},'Overdue'),el('h2',{},money(c.overdue))),
      el('div',{class:'panel'},el('small',{},'Next due date'),el('h2',{},c.nextDue?dateLabel(c.nextDue):'—'))),
    el('section',{class:'panel'},panelHead('Open credit','Payments settle the oldest credit first.',dueTag(c)),
      pos.length?el('div',{class:'open-items'},pos.map(x=>el('div',{},el('span',{},x.due?'Due '+dateLabel(x.due):'No due date'),el('strong',{},money(x.remaining))))):el('p',{class:'muted'},'All credit has been settled.'),
      el('div',{class:'actions'},c.balance>0 && button('Record payment',()=>entryForm(id,'payment'),'secondary','collect'),
        c.balance>0 && button('Prepare reminder',()=>remind(id),'secondary','bell'),button('Ledger statement',()=>{S.reportFilter={customerId:id,period:'all'};location.hash='reports';},'secondary','report'))),
    el('section',{class:'panel flush section-space'},el('div',{class:'inset'},panelHead('Transaction history')),history.node));
}
async function ledgerPages(filters,showCustomer=true) {
  let sequence=0;
  const node=el('div',{'aria-live':'polite'});
  async function load(page=1) {
    const request=++sequence;
    try {
      const params=new URLSearchParams({...filters(),page,pageSize:20});
      const result=await api('transactions?'+params);
      if(request!==sequence)return;
      node.replaceChildren(entriesTable(result.entries,{showCustomer}));
      if(result.pages>1){
        const prev=button('Previous',()=>load(result.page-1),'secondary small'),next=button('Next',()=>load(result.page+1),'secondary small');
        prev.disabled=result.page===1;next.disabled=result.page===result.pages;
        node.append(el('div',{class:'pagination'},prev,el('span',{},'Page '+result.page+' of '+result.pages),next));
      }
    }catch(e){if(request===sequence)node.replaceChildren(empty('Could not load transactions',e.message,button('Retry',()=>load(page))));}
  }
  await load();return { node,reset:()=>load(1) };
}
export async function transactionsPage() {
  const search=searchable('Search customer or note'),kind=select([['all','All types'],['udhaar','Credit'],['payment','Payment']],'all'),status=select([['all','All statuses'],['active','Posted'],['void','Voided']],'all');
  kind.setAttribute('aria-label','Transaction type');status.setAttribute('aria-label','Transaction status');
  const pages=await ledgerPages(()=>({search:search.input.value.trim(),type:kind.value==='all'?'':kind.value,status:status.value==='all'?'':status.value}));
  let timer;
  search.input.oninput=()=>{window.clearTimeout(timer);timer=window.setTimeout(pages.reset,180);};kind.onchange=pages.reset;status.onchange=pages.reset;
  return el('div',{},title('Transaction ledger','Credits, payments and the history of every correction.',button('New entry',()=>entryForm(),'primary','plus')),
    el('section',{class:'panel flush'},el('div',{class:'filters'},search.node,kind,status),pages.node));
}
export async function remind(id) {const r=await api('remind',{id});return showReminder(r.reminder);}
export function showReminder(r) {
  const c=S.data.customers.find(c=>c.id===r.customerId),outcome=el('p',{role:'status',class:'context-line'});
  const direct=button('Send via WhatsApp API',async()=>{
    direct.disabled=true;
    try{const result=await api('reminders/send',{id:c.id});outcome.textContent=result.delivery.note;}
    catch(e){outcome.textContent=e.message;}
  },'primary','arrow');
  const target=new URL(r.waLink);
  if(target.origin!=='https://wa.me')throw Error('Invalid WhatsApp reminder link.');
  const addressed=target.pathname!=='/';
  const actions=el('div',{class:'actions'},el('a',{href:r.waLink,target:'_blank',rel:'noopener noreferrer',class:'secondary'},addressed?'Open WhatsApp':'Choose recipient in WhatsApp',icon('diagonal',15)),
    button('Read aloud',()=>speak(r.text,r.lang),'secondary','sound'),S.config.whatsapp==='enabled' && c.consent && c.phone && direct);
  dialog('Reminder preview',el('div',{class:'stack'},el('div',{class:'person'},avatar(r.name),el('div',{},el('strong',{},r.name),el('p',{},r.phone || 'No saved phone number'))),
    el('p',{class:'context-line'},'Reminder amount '+money(r.amount)+' · Account balance '+money(r.balance)),
    el('div',{class:'message-preview',lang:r.lang},r.text),S.config.template && el('p',{class:'context-line'},'API sends use your approved template with the customer name, shop name and reminder amount.'),actions,outcome,button('Edit contact details',()=>customerForm(c,()=>remind(c.id)),'text-link','edit')));
}
export async function remindersPage() {
  const {due,deliveries}=await api('reminders'),delivered=new Map(deliveries.map(d=>[d.customerId,d.status]));
  return el('div',{},title('Reminders','Due today and overdue accounts, updated from open credit.'),
    el('section',{class:'panel flush'},el('div',{class:'inset'},panelHead('Due reminders',due.length+' customers',link('Reminder settings','settings','text-link','arrow'))),
    due.length?table(['Customer','Due amount','Due status','Today’s send',''],due.map((c,i)=>el('tr',{},el('td',{},customerLink(c,i)),
      el('td',{class:'currency'},money((Math.round(c.overdue*100)+Math.round(c.dueToday*100))/100)),el('td',{},dueTag(c)),el('td',{},delivered.get(c.id) || 'Available'),
      el('td',{},button('Preview',()=>remind(c.id),'secondary small'))))):empty('No reminders due','Unpaid credit appears here when its due date arrives.')),
    deliveries.length>0 && el('section',{class:'panel flush section-space'},el('div',{class:'inset'},panelHead('Today’s API attempts')),table(['Customer','Time (IST)','Status'],deliveries.map(d=>{
      const c=S.data.customers.find(c=>c.id===d.customerId);return el('tr',{},el('td',{},c.name),el('td',{},dateLabel(d.ts,{hour:'2-digit',minute:'2-digit'})),el('td',{},tag(d.status)));}))));
}
