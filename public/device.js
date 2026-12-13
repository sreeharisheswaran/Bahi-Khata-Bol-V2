import { DeviceVault,indexedStorage,projected } from './vault.js';
import { S,$,el,button,field,form,dialog,api,download,money,title,notify,select } from './components.js';

function openVault() {
  try {return window.indexedDB && window.crypto?.subtle ? new DeviceVault(indexedStorage(window.indexedDB)) : null;}
  catch {return null;}
}
export const vault=openVault();
let sending,installer,lastError='',shellReady=false,hasEnvelope=false;
export function isStandaloneApp() {
  try {return !!(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone === true);}
  catch {return false;}
}
export function installStatus() {
  if(isStandaloneApp())return 'installed';
  if(installer)return 'prompt';
  if(typeof window!=='undefined' && window.isSecureContext===false)return 'insecure';
  const ua=window.navigator?.userAgent || '';
  if(/iPhone|iPad|iPod/i.test(ua))return 'ios';
  return 'manual';
}
export async function openInstallFlow() {
  if(installer){
    const prompt=installer;
    try{
      await prompt.prompt();
      const choice=await prompt.userChoice;
      if(choice?.outcome==='accepted'){installer=null;const slot=$('#install-app');if(slot)slot.hidden=true;notify('Bahi-Khata Bol added to your home screen.');}
    }catch{}
    window.dispatchEvent(new Event('install-state'));
    return;
  }
  const status=installStatus(),ua=window.navigator?.userAgent || '',ios=/iPhone|iPad|iPod/i.test(ua);
  dialog('Install on your phone',el('div',{class:'stack'},
    status==='installed' && el('p',{},'This app is already running as an installed home-screen app.'),
    status==='insecure' && el('p',{class:'form-error'},'This browser opened a non-HTTPS network URL. Phones require HTTPS (or localhost via USB adb reverse) before showing Install App or microphone permissions.'),
    el('div',{class:'message-preview stack'},
      el('strong',{},ios?'iPhone / iPad (Safari)':'Android (Chrome / Edge)'),
      el('p',{},ios
        ? '1. Open this shop address in Safari.\n2. Tap the Share button at the bottom.\n3. Scroll down and tap “Add to Home Screen”, then “Add”.'
        : '1. Tap the browser ⋮ menu in the top-right corner.\n2. Choose “Install app” (or “Add to Home screen”).\n3. Launch anytime from your home screen with offline support.')
    ),
    el('p',{class:'muted'},ios
      ? 'Also works on Android Chrome: tap ⋮ menu → Install app.'
      : 'On iPhone / iPad Safari: tap Share → Add to Home Screen.'),
    el('p',{class:'muted'},'Tip: After installing, open Device outbox once while connected so offline entries work if mobile data drops.')
  ));
}
export function offerAppUpdate(reload=()=>window.location.reload()) {
  const banner=$('#app-update'),reloadButton=$('#reload-app');
  if(!banner || !reloadButton)return;
  banner.hidden=false;
  reloadButton.onclick=()=>{
    const counter=$('.counter'),state=counter?.dataset.state;
    const unfinished=$('#dialog')?.open || $('.counter-review:not([hidden])') || $('.review-box') ||
      $('.counter-composer input')?.value.trim() || $('#voice-text')?.value.trim() ||
      $('#main form[data-user-edited="true"]:not(.counter-composer)') || (state && state!=='idle');
    if(unfinished || isSyncing()){
      notify('Finish or cancel the current entry before reloading. Your saved outbox will be kept.',true);return;
    }
    reload();
  };
}
export function connection(offline=S.offline) {
  const count=vault?.value?.queue.length || 0;
  const blocked=vault?.value?.queue[0]?.status==='blocked';
  const label=offline?'Offline':S.data || offline===false?'Online':'Connecting…';
  const suffix=blocked?'Review queue':count?count+' queued':hasEnvelope && !vault?.key?'Unlock outbox':'';
  const node=$('#connection');node.textContent=label+(suffix?' · '+suffix:'');node.dataset.offline=String(!!offline || blocked);
  const side=$('#sidebar-status');if(side){side.textContent=label+(suffix?' · '+suffix:'');side.dataset.offline=node.dataset.offline;}
}
export function setupDevice({packaged=false}={}) {
  shellReady=packaged;
  const nav=window.navigator;
  if(vault?.storage.exists)vault.storage.exists().then(found=>{hasEnvelope ||= found;connection();}).catch(()=>{lastError='Device storage is unavailable. Check the browser’s storage settings.';});
  if(!packaged && nav.serviceWorker){
    const hadController=!!nav.serviceWorker.controller;
    if(hadController)nav.serviceWorker.addEventListener('controllerchange',()=>offerAppUpdate());
    nav.serviceWorker.register('/sw.js').then(reg=>{reg?.update?.().catch(()=>{});return nav.serviceWorker.ready;}).then(()=>{
      shellReady=true;const hint=$('.shell-status');if(hint)hint.textContent='App shell ready for offline reopening.';
    }).catch(()=>{lastError='The app shell could not be installed. Reconnect and reload.';const hint=$('.shell-status');if(hint)hint.textContent=lastError;});
  }
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installer=e;const slot=$('#install-app');if(slot)slot.hidden=false;window.dispatchEvent(new Event('install-state'));});
  window.addEventListener('appinstalled',()=>{installer=null;const slot=$('#install-app');if(slot)slot.hidden=true;window.dispatchEvent(new Event('install-state'));});
  const markEdited=e=>{const editor=e.target.closest?.('form:not(.counter-composer)');if(editor)editor.dataset.userEdited='true';};
  document.addEventListener('input',markEdited);document.addEventListener('change',markEdited);
}
export function localState() {
  const v=vault?.value;
  if(!v)return null;
  let recent=[...v.snapshot.state.recent];
  for(const {op,status,epoch} of v.queue){
    if(status==='blocked' || epoch!==v.snapshot.config.epoch)break;
    if(op.kind==='entry')recent.unshift({sourceId:op.id,customerId:op.customerId,name:op.customerName,type:op.data.type,
      amount:Number(op.data.amount),ts:op.recordedAt,version:1});
    if(op.kind==='undo')recent=recent.filter(e=>!(op.data.sourceId && e.sourceId===op.data.sourceId) && !(op.data.entryId && e.id===op.data.entryId));
  }
  return {state:{...v.snapshot.state,customers:projected(v),recent},config:v.snapshot.config};
}
export const isSyncing=()=>!!sending;
export async function flush() {
  if(!vault?.key || S.offline)return;
  if(sending)return sending;
  sending=vault.drain(b=>api('sync',b)).then(()=>{lastError='';}).catch(e=>{lastError=e.message;if(e.network)S.offline=true;})
    .finally(()=>{sending=null;connection();window.dispatchEvent(new Event('outbox-progress'));});
  window.dispatchEvent(new Event('outbox-progress'));
  return sending;
}
export async function deviceWrite(op,scope,onQueued) {
  if(!vault?.value || vault.value.shopId!==S.config.shopId)throw Error('Unlock the outbox for this shop.');
  await vault.enqueue(op,scope); // The operation is durable before any HTTP request.
  onQueued?.();
  await flush();
  if(!vault.key)throw Error('Saved on this device. Sign in and unlock the outbox to sync.');
  const posted=vault.value.history.find(i=>i.op.id===op.id && i.status==='posted');
  const local=localState();
  return {...local,recordId:posted?.recordId,confirmedState:vault.value.snapshot.state,customer:local?.state.customers.find(c=>c.id===op.customerId),queued:!posted,blocked:vault.value.queue.some(i=>i.op.id===op.id && i.status==='blocked')};
}
function details(op) {
  if(op.kind==='undo')return 'Undo · '+money(op.data.amount)+' · '+op.customerName;
  if(op.kind==='entry')return (op.data.type==='payment'?'Payment':'Credit')+' · '+money(op.data.amount)+' · '+op.customerName;
  return (op.kind==='create'?'Add customer':'Edit contact')+' · '+op.data.name;
}
async function review(item) {
  const fresh=await api('state');
  if(fresh.config.shopId!==vault.value.shopId)throw Error('Reconnect to the originating shop.');
  const op=item.op, current=fresh.state.customers.find(c=>c.id===op.customerId);
  const note=el('input',{required:true,maxLength:200});
  const decision=select([['','Choose an action'],['retry','Approve a revised request'],['handled','Already handled or cancel with a reason']],'');
  decision.required=true;
  const amount=el('input',{type:'number',min:'0.01',step:'0.01',value:op.data.amount});
  const name=el('input',{maxLength:120,value:op.data.name || ''});
  const target=select(fresh.state.customers.map(c=>[c.id,c.name+' · '+money(c.balance)]),current?.id || '');
  dialog('Reconcile queued item',form([
    el('p',{},details(op)),el('p',{class:'form-error'},item.reason),el('p',{},'Check the posted ledger before approving a replacement. The original request and your decision stay in device history.'),
    field('Decision',decision),op.kind==='entry' && [field('Customer for replacement',target),field('Revised amount (₹)',amount)],
    ['create','contact'].includes(op.kind) && field('Name for replacement',name),
    field('Reconciliation note',note)
  ],'Confirm decision',async()=>{
    let replacement;
    if(decision.value==='retry'){
      replacement={...op,data:{...op.data}};
      if(op.kind==='entry'){
        const c=fresh.state.customers.find(c=>c.id===target.value);
        if(!c || !amount.value || !amount.validity.valid)throw Error('Choose a customer and valid amount.');
        Object.assign(replacement,{customerId:c.id,customerName:c.name});replacement.data.amount=amount.value;
        delete replacement.data.newCustomer;
        delete replacement.data.settle;
        if(op.counterMode)replacement.counterMode='reviewed';
      } else if(op.kind!=='undo') {
        replacement.data.name=name.value;
        if(op.kind==='create')replacement.data.separate=true;
        else {
          if(!current)throw Error('Contact no longer exists. Reconcile this item and create the intended customer separately.');
          replacement.before=[current.name,current.phone,current.lang,current.consent];
        }
      }
    }
    await vault.reconcile(op.id,note.value,fresh,replacement);$('#dialog').close();await flush();await S.refresh();
  }));
}
export async function devicePage({entryForm,customerForm,refresh,authenticated}) {
  const heading=title('Device outbox','Approved offline records stay on this device until the shop acknowledges them.');
  const panel=(...children)=>el('section',{class:'panel stack'},children);
  const page=el('div',{class:'device-page'},heading);
  const install=panel(
    el('p',{class:'muted'},'Install Bahi-Khata Bol on your phone home screen for one-tap opening and offline counter use.'),
    button('Install application',openInstallFlow,'primary','download')
  );
  install.id='install-app';install.hidden=isStandaloneApp() && !installer;page.append(install);
  if(!vault){page.append(panel('Offline storage requires IndexedDB and Web Crypto in a secure browser context. Online ledger access is available when connected.'));return page;}
  const envelope=await vault.storage.read();
  hasEnvelope=!!envelope;
  if(!vault.value){
    const pass=el('input',{type:'password',required:true,minLength:envelope?1:10,autocomplete:envelope?'current-password':'new-password'});
    if(!envelope && (!authenticated || S.offline)){page.append(panel('Connect and sign in once to prepare offline access on this device.'));return page;}
    page.append(panel(form([field('Device passphrase',pass),el('p',{class:'muted'},envelope?'Unlock the private copy and queued work on this device.':
      'Use a trusted device. Keep this passphrase and encrypted outbox exports safe. Clearing browser storage removes local records.'),
      !envelope && el('p',{class:'muted shell-status'},shellReady?'Offline app shell installed.':lastError || 'Keep this page online until the app shell is installed.')],envelope?'Unlock outbox':'Enable offline access',async()=>{
      if(envelope)await vault.unlock(pass.value,authenticated?S.config.shopId:undefined);
      else {
        const fresh=await api('state');await vault.create(pass.value,fresh);
        try{await window.navigator.storage?.persist?.();}catch{}
      }
      hasEnvelope=true;pass.value='';await refresh();
    })));
    if(!envelope) {
      const file=el('input',{type:'file',accept:'.json',required:true}),password=el('input',{type:'password',required:true});
      page.append(panel(el('h2',{},'Recover an encrypted outbox'),form([field('Export file',file),field('Original passphrase',password)],'Recover outbox',async()=>{
        await vault.import(password.value,JSON.parse(await file.files[0].text()),S.config.shopId);await refresh();
      })));
    }
    return page;
  }
  await vault.reload();
  const v=vault.value,pending=v.queue,rows=projected(v),customer=select(rows.map(c=>[c.id,c.name]),rows[0]?.id);
  page.append(panel(el('h2',{},v.snapshot.config.shop || 'Shop ledger'),el('p',{},'Last confirmed ledger revision '+v.snapshot.state.revision+' · '+v.snapshot.state.today+' IST. '+pending.length+' awaiting acknowledgement.'),
    el('p',{class:'muted shell-status'},shellReady?'App shell ready for offline reopening.':'Offline reopening requires an installed app shell.'),
    el('div',{class:'actions'},button('New entry',()=>entryForm(),'primary','plus'),button('Add customer',()=>customerForm(),'secondary','users'),
    !S.offline && button('Sync now',async()=>{await flush();await refresh();},'secondary'),
    button('Export encrypted outbox',async()=>{const envelope=JSON.stringify(await vault.storage.read());
      if(S.exportOutbox)await S.exportOutbox(envelope);else download(new Blob([envelope],{type:'application/json'}),'bahi-khata-device.json');},'secondary','download'),
    button('Lock outbox',async()=>{vault.lock();await refresh();},'quiet'))));
  if(lastError)page.append(el('p',{class:'form-error',role:'status'},lastError));
  if(rows.length)page.append(panel(el('h2',{},'Customer balances'),el('p',{class:'muted'},'Projected balances include queued entries up to the first conflict. Reconcile it to continue synchronization.'),field('Customer',customer),
    button('View account',()=>{
      const c=rows.find(r=>r.id===customer.value),old=v.snapshot.state.customers.find(r=>r.id===c.id);
      dialog(c.name,el('div',{class:'stack'},el('p',{},'Last confirmed '+money(old?.balance || 0)+' · Projected '+money(c.balance)),
        button('Record payment',()=>entryForm(c.id,'payment'),'primary'),button('Edit contact',()=>customerForm(c),'secondary')));
    },'secondary')));
  const line=item=>el('div',{class:'outbox-item'},el('strong',{},details(item.op)),el('small',{},new Date(item.op.recordedAt).toLocaleString('en-IN')+' · '+item.status),
    item.reason && el('p',{},item.reason),item.recordId && el('small',{},'Record '+item.recordId),item.status==='blocked' && !S.offline && button('Review conflict',()=>review(item),'secondary'));
  page.append(panel(el('h2',{},'Sync queue'),pending.length?pending.map(line):el('p',{},'All device entries have been acknowledged.')));
  if(v.history.length)page.append(panel(el('h2',{},'Recent device decisions'),v.history.slice(-20).reverse().map(line)));
  return page;
}
