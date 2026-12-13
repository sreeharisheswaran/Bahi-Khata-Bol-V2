'use strict';

const v = require('./validate');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID,createHmac,timingSafeEqual } = require('node:crypto');
function signature(data,key) {
  const {signature:ignored,...payload}=data;
  return createHmac('sha256',key).update(JSON.stringify(require('./sync').canonical(payload))).digest('hex');
}
function verifySignature(data,key) {
  v.check(typeof data.signature==='string' && /^[0-9a-f]{64}$/.test(data.signature) &&
    timingSafeEqual(Buffer.from(data.signature,'hex'),Buffer.from(signature(data,key),'hex')),'Backup authentication failed for this shop.',403);
}

function writeArchive(folder,prefix,data) {
  const name=prefix+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID()+'.json';
  const file=fs.openSync(path.join(folder,name),'wx',0o600);
  try { fs.writeFileSync(file,JSON.stringify(data)); fs.fsyncSync(file); }
  finally { fs.closeSync(file); }
  if (process.platform!=='win32') {
    const directory=fs.openSync(folder,'r');
    try { fs.fsyncSync(directory); } finally { fs.closeSync(directory); }
  }
  return name;
}

function unique(rows, read) {
  v.check(Array.isArray(rows), 'Backup contains an invalid record list.');
  const seen = new Set();
  return rows.map(row => {
    const record = read(v.object(row));
    v.check(!seen.has(record.id), 'Backup contains duplicate identifiers.');
    seen.add(record.id);
    return record;
  });
}

function customer(row, legacy = false) {
  v.check(typeof row.phone === 'string' && row.phone.length <= 30, 'Invalid saved phone number.');
  // Older versions kept local and partially entered numbers. Preserve them verbatim on import.
  return { id: v.id(row.id), name: v.string(row.name, 'customer name', 120), phone: row.phone,
    lang: v.lang(row.lang), lastTs: v.timestamp(row.lastTs), consent: legacy ? false : v.bool(row.consent) };
}

function entry(row, customerIds, legacy = false) {
  const customerId = v.id(row.customerId), type = v.type(row.type);
  v.check(customerIds.has(customerId), 'An entry refers to a missing customer.');
  v.check(typeof row.transcript === 'string' && row.transcript.length <= 4096, 'Invalid entry note.');
  if (!legacy) v.check(v.version(row.version)>=1,'Invalid entry version.');
  return { id: v.id(row.id), customerId, type, amount: v.money(row.amount) / 100,
    due: row.due == null ? null : v.date(row.due), transcript: row.transcript, ts: v.timestamp(row.ts),
    voided: v.bool(row.voided), version: legacy ? 1 : v.version(row.version) };
}

const defaults = () => ({ shop: '', lang: 'hi', autoRemind: false });
function profile(row) {
  v.object(row);
  return { shop: v.string(row.shop, 'shop name', 100, false), lang: v.lang(row.lang), autoRemind: v.bool(row.autoRemind) };
}

// Normalize and validate the entire archive before any live rows can be replaced.
function unpack(data, legacy = false) {
  v.object(data);
  if (!legacy) v.check(data.format === 'bahi-khata-bol' && [1,3].includes(data.version), 'Unsupported backup format or version.');
  const customers = unique(data.customers, r => customer(r, legacy));
  const ids = new Set(customers.map(c => c.id));
  const entries = unique(data.entries, r => entry(r, ids, legacy));
  if (legacy) return { customers, entries, profile: defaults(), history: [], deliveries: [], receipts: [] };
  const entryIds = new Set(entries.map(e => e.id));
  const history = unique(data.history, r => {
    v.check(entryIds.has(r.entryId) && ['create', 'import', 'edit', 'reverse', 'delete', 'undo'].includes(r.action), 'Invalid audit event.');
    const before = r.before == null ? null : entry(v.object(r.before), ids);
    const after = entry(v.object(r.after), ids);
    v.check(after.id === r.entryId && (!before || before.id === r.entryId), 'Mismatched audit event.');
    return { id: v.id(r.id), entryId: r.entryId, ts: v.timestamp(r.ts), action: r.action, before, after,
      reason: v.string(r.reason, 'audit reason', 200, false) };
  });
  const latest = new Map(), versions = new Map();
  for (const event of history) {
    const previous = latest.get(event.entryId);
    v.check(JSON.stringify(previous || null) === JSON.stringify(event.before), 'Audit chain is incomplete.');
    if (!previous) {
      v.check(['create','import'].includes(event.action) && event.after.version===1,'Invalid initial audit event.');
    } else {
      v.check(['edit','undo','delete','reverse'].includes(event.action) && !previous.voided && event.after.version===previous.version+1
        && event.after.customerId===previous.customerId && event.after.ts===previous.ts && event.after.type===previous.type
        && event.after.voided===(event.action!=='edit'),'Invalid audit transition.');
    }
    latest.set(event.entryId, event.after);
    versions.set(event.entryId+'/'+event.after.version,event.after);
  }
  for (const e of entries) v.check(JSON.stringify(latest.get(e.id)) === JSON.stringify(e), 'Audit history does not match the ledger.');
  const claims=new Set();
  const deliveries = unique(data.deliveries, r => {
    v.check(ids.has(r.customerId) && ['pending', 'accepted', 'failed', 'unknown'].includes(r.status), 'Invalid reminder history.');
    const claim=r.customerId+'/'+r.day;
    v.check(!claims.has(claim),'Duplicate reminder claim.'); claims.add(claim);
    return { id: v.id(r.id), customerId: r.customerId, day: v.date(r.day), status: r.status, ts: v.timestamp(r.ts) };
  });
  function posted(value) {
    const saved=entry(v.object(value),ids);
    v.check(JSON.stringify(versions.get(saved.id+'/'+saved.version))===JSON.stringify(saved),
      'A request receipt refers to an unknown transaction version.');
    return saved;
  }
  const receipts = unique(data.receipts, r => {
    v.check(typeof r.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(r.fingerprint), 'Invalid request receipt.');
    const original=v.object(r.result);
    let result;
    if (original.ok===true) {
      v.check(['add','pay','undo'].includes(original.intent),'Invalid voice receipt.');
      const saved=posted(original.entry);
      v.check(original.intent==='undo' ? saved.voided : !saved.voided && saved.type===(original.intent==='pay'?'payment':'udhaar'),
        'Voice receipt does not match the recorded action.');
      if (original.intent==='undo') saved.name=v.string(original.entry.name,'customer name',120);
      result={ok:true,intent:original.intent,heard:v.string(original.heard,'command',500),say:v.string(original.say,'spoken response',1800),entry:saved};
      if(original.created!==undefined)result.created=v.bool(original.created);
    } else if (original.customerId!==undefined) {
      result=posted(original);
    } else {
      result=customer(original);
      v.check(ids.has(result.id),'A request receipt refers to a missing customer.');
    }
    return { id:v.id(r.id),fingerprint:r.fingerprint,result };
  });
  const business=data.version===3 ? unique(data.business,r=>({id:v.id(r.id),ts:v.timestamp(r.ts),data:require('./commerce').normalize(r.data),impact:v.object(r.impact)})) : [];
  return { customers, entries, history, deliveries, receipts, business,shopId:data.version===3?v.id(data.shopId):null,profile: profile(data.profile) };
}

module.exports = { unpack, defaults, profile, writeArchive,signature,verifySignature };
