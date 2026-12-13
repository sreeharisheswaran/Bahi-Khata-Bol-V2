// Only the encrypted envelope is written to disk. The decryption key stays in this tab.
const encoder=new TextEncoder(),decoder=new TextDecoder();
function base64(bytes) {
  let s='';
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
}
const bytes=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
async function derive(pass,salt) {
  const raw=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:bytes(salt),iterations:310000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export function indexedStorage(factory) {
  let opening;
  function open() {
    if(!opening)opening=new Promise((resolve,reject)=>{
      const req=factory.open('bahi-khata-device',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('private');
      req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();opening=null;};resolve(req.result);};
      req.onerror=()=>{opening=null;reject(req.error);};
    });
    return opening;
  }
  return {
    async exists() {
      const db=await open();
      return new Promise((resolve,reject)=>{
        const req=db.transaction('private').objectStore('private').count('vault');
        req.onsuccess=()=>resolve(req.result>0);req.onerror=()=>reject(req.error);
      });
    },
    async read() {
      const db=await open();
      return new Promise((resolve,reject)=>{
        const req=db.transaction('private').objectStore('private').get('vault');
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      });
    },
    async swap(expected,value) {
      const db=await open();
      return new Promise((resolve,reject)=>{
        const tx=db.transaction('private','readwrite',{durability:'strict'}),store=tx.objectStore('private');
        let changed=false;
        const req=store.get('vault');
        req.onsuccess=()=>{if((req.result?.revision || 0)===expected){store.put(value,'vault');changed=true;}};
        tx.oncomplete=()=>resolve(changed);
        tx.onabort=tx.onerror=()=>reject(tx.error || Error('Device storage could not commit this change.'));
      });
    }
  };
}
function header(e) {return encoder.encode([e.format,e.salt,e.revision].join('/'));}
async function seal(key,salt,revision,value) {
  const iv=crypto.getRandomValues(new Uint8Array(12)),envelope={format:'bol-device-1',salt,revision};
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header(envelope)},key,encoder.encode(JSON.stringify(value)));
  return {...envelope,iv:base64(iv),cipher:base64(new Uint8Array(encrypted))};
}
async function unseal(key,e) {
  if(e?.format!=='bol-device-1')throw Error('Unrecognized device backup.');
  try {
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(e.iv),additionalData:header(e)},key,bytes(e.cipher));
    return JSON.parse(decoder.decode(raw));
  } catch {throw Error('Could not unlock the outbox. Check the passphrase and backup file.');}
}
export function verifiedReceipt(reply,op,{shopId,epoch}) {
  const r=reply?.result;
  if(reply?.acknowledgedId!==op.id || reply.config?.shopId!==shopId || reply.config?.epoch!==epoch ||
    !r?.id || !reply.state?.customers?.some(c=>c.id===op.customerId))return false;
  if(op.kind==='create' || op.kind==='contact')return r.id===op.customerId;
  return r.customerId===op.customerId && r.amount===Number(op.data.amount) && r.type===op.data.type &&
    r.voided===(op.kind==='undo') && (!op.data.entryId || r.id===op.data.entryId);
}
export class DeviceVault {
  constructor(storage){this.storage=storage;this.key=null;this.value=null;}
  lock(){this.key=null;this.value=null;}
  async create(pass,snapshot) {
    if(pass.length<10)throw Error('Choose a device passphrase of at least 10 characters.');
    const salt=base64(crypto.getRandomValues(new Uint8Array(16))),key=await derive(pass,salt);
    const value={shopId:snapshot.config.shopId,snapshot,queue:[],history:[]};
    if(!await this.storage.swap(0,await seal(key,salt,1,value)))throw Error('An outbox already exists. Unlock it to continue.');
    this.key=key;this.value=value;
  }
  async unlock(pass,expectedShop) {
    const envelope=await this.storage.read();if(!envelope)throw Error('Set up offline access while connected first.');
    const key=await derive(pass,envelope.salt),value=await unseal(key,envelope);
    if(expectedShop && value.shopId!==expectedShop)throw Error('This encrypted outbox belongs to another shop.');
    this.key=key;this.value=value;return value;
  }
  async import(pass,envelope,expectedShop) {
    const key=await derive(pass,envelope.salt),value=await unseal(key,envelope);
    if(!expectedShop || value.shopId!==expectedShop)throw Error('Sign in to the originating shop to recover this outbox.');
    if(!await this.storage.swap(0,envelope))throw Error('Recover into a browser profile without an existing outbox.');
    this.key=key;this.value=value;
  }
  async change(edit) {
    const key=this.key;if(!key)throw Error('Unlock device access first.');
    for(let i=0;i<8;i++){
      const last=await this.storage.read(),value=await unseal(key,last);
      const result=edit(value);
      const next=await seal(key,last.salt,last.revision+1,value);
      if(key!==this.key)throw Error('Device locked. Unlock it to continue.');
      if(await this.storage.swap(last.revision,next)){if(key===this.key)this.value=value;return result;}
    }
    throw Error('Another tab is updating this outbox. Try again.');
  }
  async reload(){const key=this.key;if(key){const value=await unseal(key,await this.storage.read());if(key===this.key)this.value=value;}return this.value;}
  aliases(scope) {
    const v=this.value;
    return v && v.shopId===scope.shopId && v.aliasEpoch===scope.epoch ? v.aliases || [] : [];
  }
  async setAliases(customer,names,scope) {
    const clean=[...new Set(names.map(n=>n.normalize('NFC').trim()).filter(Boolean))];
    if(clean.length>5 || clean.some(n=>n.length>48 || !/^[\p{L}\p{M}]+(?:[ '-][\p{L}\p{M}]+)*$/u.test(n)))throw Error('Use up to five names of 48 letters or fewer.');
    await this.change(v=>{
      if(v.shopId!==scope.shopId || v.snapshot.config.epoch!==scope.epoch || !v.snapshot.state.customers.some(c=>c.id===customer.id && c.name===customer.name))
        throw Error('Reopen the posted account before editing spoken names.');
      v.aliases=(v.aliasEpoch===scope.epoch?v.aliases || []:[]).filter(a=>a.id!==customer.id);
      v.aliasEpoch=scope.epoch;
      if(clean.length)v.aliases.push({id:customer.id,name:customer.name,names:clean});
    });
  }
  async enqueue(op,scope) {
    return this.change(value=>{
      const old=[...value.queue,...value.history].find(i=>i.op.id===op.id);
      if(old){if(JSON.stringify(old.op)!==JSON.stringify(op))throw Error('This request already has different details. Reopen the form.');return;}
      if(scope && (value.shopId!==scope.shopId || value.snapshot.config.epoch!==scope.epoch))
        throw Error('The shop ledger changed since this form opened. Review the current account before saving.');
      value.queue.push({op,epoch:value.snapshot.config.epoch,status:'waiting'});
    });
  }
  async snapshot(fresh) {
    if(fresh.config.shopId!==this.value?.shopId)throw Error('Shop identity changed. The original outbox is retained.');
    if(this.value.queue.length)return;
    const current=this.value.snapshot;
    if(current.config.epoch===fresh.config.epoch && current.state.revision===fresh.state.revision && current.state.today===fresh.state.today)return;
    await this.change(v=>{if(!v.queue.length && (fresh.config.epoch!==v.snapshot.config.epoch || fresh.state.revision>=v.snapshot.state.revision))v.snapshot=fresh;});
  }
  async drain(send) {
    await this.reload();
    while(this.key && this.value.queue.length){
      const {shopId,queue}=this.value,item=queue[0];
      if(item.status==='blocked')return;
      let reply;
      try {reply=await send({shopId,epoch:item.epoch,operation:item.op});}
      catch(e){
        if([400,403,404,409,413,422].includes(e.status))await this.change(v=>{
          const row=v.queue.find(i=>i.op.id===item.op.id);
          if(row){row.status='blocked';row.reason=e.message;}
        });
        throw e;
      }
      if(!verifiedReceipt(reply,item.op,{shopId,epoch:item.epoch}))
        throw Error('Unverified sync acknowledgement. The request is retained.');
      await this.change(v=>{
        const i=v.queue.findIndex(r=>r.op.id===item.op.id);
        if(i<0)return;
        v.history.push({...v.queue.splice(i,1)[0],status:'posted',recordId:reply.result.id});
        if(v.snapshot.config.epoch!==reply.config.epoch || reply.state.revision>=v.snapshot.state.revision)v.snapshot={state:reply.state,config:reply.config};
      });
    }
  }
  async reconcile(id,reason,fresh,replacement) {
    if(!reason.trim())throw Error('Record a reconciliation note.');
    await this.change(v=>{
      const i=v.queue.findIndex(row=>row.op.id===id && row.status==='blocked');
      if(i<0 || fresh.config.shopId!==v.shopId)throw Error('Refresh this shop and review the blocked item.');
      const original=v.queue.splice(i,1)[0];
      v.history.push({...original,status:replacement?'superseded':'handled',reason});
      if(replacement)v.queue.splice(i,0,{op:{...replacement,id:crypto.randomUUID()},epoch:fresh.config.epoch,status:'waiting'});
      v.snapshot=fresh;
    });
  }
}
export function projected(v) {
  const rows=new Map(v.snapshot.state.customers.map(c=>[c.id,{...c}]));
  for(const {op,status,epoch} of v.queue){
    if(status==='blocked' || epoch!==v.snapshot.config.epoch)break;
    if(op.kind==='create' && !rows.has(op.customerId))rows.set(op.customerId,{id:op.customerId,balance:0,phone:'',...op.data});
    if(op.kind==='entry' && op.data.newCustomer && !rows.has(op.customerId))
      rows.set(op.customerId,{id:op.customerId,name:op.customerName,balance:0,phone:'',consent:false,lang:op.data.newCustomer.lang});
    const c=rows.get(op.customerId);
    if(c && op.kind==='contact')Object.assign(c,op.data);
    if(c && ['entry','undo'].includes(op.kind))c.balance=(Math.round(c.balance*100)+(op.kind==='undo'?-1:1)*(op.data.type==='payment'?-1:1)*Math.round(Number(op.data.amount)*100))/100;
  }
  return [...rows.values()];
}
