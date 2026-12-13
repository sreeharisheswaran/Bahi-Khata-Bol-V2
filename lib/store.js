'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { istToday, iso, addDays } = require('./parser');
const {matches}=require('../public/matching.js');
const v = require('./validate');
const archive = require('./backup');
const analytics = require('./analytics');
const sync = require('./sync');
const commerce = require('./commerce');

const schema = `
  CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, profile TEXT NOT NULL) STRICT;
  CREATE TABLE customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, lang TEXT NOT NULL, phone TEXT NOT NULL,
    lastTs INTEGER NOT NULL, consent INTEGER NOT NULL CHECK(consent IN (0,1))) STRICT;
  CREATE TABLE entries (id TEXT PRIMARY KEY, customerId TEXT NOT NULL REFERENCES customers(id), type TEXT NOT NULL CHECK(type IN ('udhaar','payment')),
    paise INTEGER NOT NULL CHECK(paise>0), due TEXT, transcript TEXT NOT NULL, ts INTEGER NOT NULL, voided INTEGER NOT NULL CHECK(voided IN (0,1)),
    version INTEGER NOT NULL CHECK(version>=1)) STRICT;
  CREATE INDEX customer_entries ON entries(customerId,ts);
  CREATE INDEX booked_entries ON entries(ts);
  CREATE TABLE history (id TEXT PRIMARY KEY, entryId TEXT NOT NULL REFERENCES entries(id), ts INTEGER NOT NULL, action TEXT NOT NULL,
    previous TEXT, updated TEXT NOT NULL, reason TEXT NOT NULL) STRICT;
  CREATE INDEX entry_history ON history(entryId);
  CREATE TABLE deliveries (id TEXT PRIMARY KEY, customerId TEXT NOT NULL REFERENCES customers(id), day TEXT NOT NULL, status TEXT NOT NULL,
    ts INTEGER NOT NULL, UNIQUE(customerId,day)) STRICT;
  CREATE TABLE receipts (id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, result TEXT NOT NULL) STRICT;
`;
const entryFields = 'id,customerId,type,paise,due,transcript,ts,voided,version';
const asEntry = row => row && ({ id: row.id, customerId: row.customerId, type: row.type, amount: row.paise / 100, due: row.due,
  transcript: row.transcript, ts: row.ts, voided: Boolean(row.voided), version: row.version });
const asCustomer = row => row && ({ ...row, consent: Boolean(row.consent) });

class Store {
  constructor(file, options = {}) {
    this.dir = path.dirname(file);
    this.demo = options.demo === true;
    this.tenantId=options.tenantId ? v.id(options.tenantId) : undefined;
    this.backupKey=options.backupKey;
    if(this.tenantId)v.check(typeof this.backupKey==='string' && this.backupKey.length>=32,'Configure a private shop backup signing key of at least 32 characters.',500);
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const filename = path.join(this.dir, 'ledger.sqlite');
    this.sql = new DatabaseSync(filename);
    this.commerce=new commerce.Commerce(this);
    try {
      fs.chmodSync(filename, 0o600);
      this.sql.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
      this.atomic(() => {
        const version = this.sql.prepare('PRAGMA user_version').get().user_version;
        const bound = this.sql.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='shop_binding'").get();
        if (bound) {
          const binding = this.sql.prepare('SELECT shopId FROM shop_binding WHERE singleton=1').get();
          v.check(binding && binding.shopId === this.tenantId, 'Configured shop identity does not match this database.', 403);
        }
        if ([1,2,3].includes(version)) {
          v.check(this.sql.prepare('PRAGMA quick_check(1)').get().quick_check==='ok' && !this.sql.prepare('PRAGMA foreign_key_check').get(),
            'Database integrity check failed. Recover using a verified backup.',503);
          archive.profile(this.profile);
          if(version===1)sync.migrate(this.sql,this.tenantId);
          if(this.tenantId && !bound)this.bindShop();
          if(version<3){commerce.install(this.sql);this.sql.exec('PRAGMA user_version=3');}
          return;
        }
        v.check(version === 0, 'Unsupported database version.', 503);
        this.sql.exec(schema);
        this.sql.prepare('INSERT INTO settings VALUES (1,0,?)').run(JSON.stringify(archive.defaults()));
        let raw;
        try { raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); }
        catch (e) { if (e.code !== 'ENOENT') throw e; }
        if (raw !== undefined) {
          const data = archive.unpack(JSON.parse(raw), true);
          this.importRows(data);
          for (const e of data.entries) this.audit(e.voided ? 'import' : 'create', null, e, 'Imported from the original ledger.');
        }
        sync.migrate(this.sql,this.tenantId);
        if (this.tenantId) this.bindShop();
        commerce.install(this.sql);
        this.sql.exec('PRAGMA user_version=3');
      });
    } catch (error) { this.sql.close(); throw error; }
  }

  bindShop() {
    v.check(sync.identity(this).shopId===this.tenantId,'Configured shop identity does not match this database.',403);
    this.sql.exec('CREATE TABLE shop_binding (singleton INTEGER PRIMARY KEY CHECK(singleton=1), shopId TEXT NOT NULL) STRICT');
    this.sql.prepare('INSERT INTO shop_binding VALUES (1,?)').run(this.tenantId);
  }

  atomic(fn, read = false) {
    if (this.sql.isTransaction) return fn();
    this.sql.exec(read ? 'BEGIN' : 'BEGIN IMMEDIATE');
    try { const result = fn(); this.sql.exec('COMMIT'); return result; }
    catch (error) { this.sql.exec('ROLLBACK'); throw error; }
  }
  close() { this.sql.close(); }
  get revision() { return this.sql.prepare('SELECT revision FROM settings').get().revision; }
  touch() { this.sql.exec('UPDATE settings SET revision=revision+1'); }
  get profile() { return JSON.parse(this.sql.prepare('SELECT profile FROM settings').get().profile); }
  setProfile(patch) {
    return this.atomic(() => {
      const profile = archive.profile({ ...this.profile, ...patch });
      this.sql.prepare('UPDATE settings SET profile=?,revision=revision+1').run(JSON.stringify(profile));
      return profile;
    });
  }
  customers() { return this.sql.prepare('SELECT * FROM customers ORDER BY rowid').all().map(asCustomer); }
  customer(id) { return asCustomer(this.sql.prepare('SELECT * FROM customers WHERE id=?').get(v.id(id))) || null; }
  requiredCustomer(id) { const c = this.customer(id); v.check(c, 'Customer not found.', 404); return c; }
  entries(id) {
    return (id ? this.sql.prepare('SELECT '+entryFields+' FROM entries WHERE customerId=? ORDER BY ts,rowid').all(id)
      : this.sql.prepare('SELECT '+entryFields+' FROM entries ORDER BY ts,rowid').all()).map(asEntry);
  }
  entry(id) { return asEntry(this.sql.prepare('SELECT '+entryFields+' FROM entries WHERE id=?').get(v.id(id))); }
  get db() { return { customers: this.customers(), entries: this.entries() }; }
  transactions(id) {
    const rows=this.entries(id).reverse();
    if (!rows.some(e=>e.voided)) return rows;
    const events=this.sql.prepare("SELECT entryId,action FROM history WHERE action IN ('reverse','delete','undo')").all();
    const reason=new Map(events.map(r=>[r.entryId,r.action]));
    return rows.map(e => e.voided ? { ...e, endedBy:reason.get(e.id) } : e);
  }
  transactionPage(q) {
    const page=Number(q.get('page') ?? 1), size=Number(q.get('pageSize') ?? 20);
    v.check(Number.isSafeInteger(page) && page>0 && Number.isInteger(size) && size>=1 && size<=100,'Invalid ledger page or page size.');
    const clauses=[], args=[], customerId=q.get('customerId'), type=q.get('type'), status=q.get('status'), search=q.get('search');
    if (customerId) { this.requiredCustomer(customerId); clauses.push('e.customerId=?'); args.push(customerId); }
    if (type) { clauses.push('e.type=?'); args.push(v.type(type)); }
    if (status) { v.check(['active','void'].includes(status),'Unknown transaction status.'); clauses.push('e.voided=?'); args.push(+(status==='void')); }
    if (search) {
      clauses.push("(instr(lower(c.name),lower(?))>0 OR instr(lower(e.transcript),lower(?))>0)");
      const term=v.string(search,'search term',120); args.push(term,term);
    }
    const from=' FROM entries e JOIN customers c ON c.id=e.customerId'+(clauses.length?' WHERE '+clauses.join(' AND '):'');
    return this.atomic(()=>{
      const total=this.sql.prepare('SELECT count(*) AS n'+from).get(...args).n;
      const pages=Math.max(1,Math.ceil(total/size)), current=Math.min(page,pages);
      const rows=this.sql.prepare("SELECT e.*,c.name AS customerName,CASE WHEN e.voided=1 THEN (SELECT action FROM history WHERE entryId=e.id ORDER BY rowid DESC LIMIT 1) END AS endedBy"+
        from+' ORDER BY e.ts DESC,e.rowid DESC LIMIT ? OFFSET ?').all(...args,size,(current-1)*size);
      return { entries:rows.map(r=>({...asEntry(r),name:r.customerName,endedBy:r.endedBy})),page:current,pages,total };
    },true);
  }
  requireRevision(value) {
    if (value !== undefined) v.check(this.revision === v.version(value),'The ledger changed. Reopen the form and review the current values.',409);
  }
  journal(entries) {
    if (!entries.some(e=>e.voided)) return entries;
    const posted = [], events = this.sql.prepare("SELECT entryId,ts FROM history WHERE action='reverse'").all();
    const reversedAt=new Map(events.map(r=>[r.entryId,r.ts]));
    for (const e of entries) {
      if (!e.voided) { posted.push(e); continue; }
      if (reversedAt.has(e.id)) {
        posted.push({ ...e, voided:false }, { ...e, ts:reversedAt.get(e.id), amount:-e.amount, voided:false, due:null, reversal:true });
      }
    }
    return posted.sort((a,b) => a.ts-b.ts);
  }

  insertCustomer(c) {
    this.sql.prepare('INSERT INTO customers VALUES (?,?,?,?,?,?)').run(c.id, c.name, c.lang, c.phone, c.lastTs, +c.consent);
  }
  addCustomer({ name, lang = 'hi', phone = '', consent = false }, id=randomUUID()) {
    const c = { id: v.id(id), name: v.string(name, 'customer name', 120), lang: v.lang(lang),
      phone: v.phone(phone), consent: v.bool(consent), lastTs: Date.now() };
    v.check(!c.consent || c.phone, 'Save a phone number before enabling reminders.');
    return this.atomic(() => { this.insertCustomer(c); this.touch(); return c; });
  }
  updateCustomer(id, patch) {
    return this.atomic(() => {
      const c = this.requiredCustomer(id);
      if (patch.name !== undefined) c.name = v.string(patch.name, 'customer name', 120);
      if (patch.lang !== undefined) c.lang = v.lang(patch.lang);
      if (patch.phone !== undefined) {
        const phone = v.phone(patch.phone);
        if (phone !== c.phone) c.consent = false;
        c.phone = phone;
      }
      if (patch.consent !== undefined) c.consent = v.bool(patch.consent);
      v.check(!c.consent || v.phone(c.phone), 'Save a phone number before enabling reminders.');
      this.sql.prepare('UPDATE customers SET name=?,lang=?,phone=?,consent=? WHERE id=?').run(c.name,c.lang,c.phone,+c.consent,c.id);
      this.touch(); return c;
    });
  }

  matches(name,spoken=false) {return matches(this.customers(),name,spoken);}
  findCustomer(name) { const m = this.matches(name); return m.rows.length === 1 ? m.rows[0] : null; }

  insertEntry(e) {
    this.sql.prepare('INSERT INTO entries VALUES (?,?,?,?,?,?,?,?,?)').run(e.id,e.customerId,e.type,v.money(e.amount),e.due,e.transcript,e.ts,+e.voided,e.version);
  }
  audit(action, previous, updated, reason = '') {
    this.sql.prepare('INSERT INTO history VALUES (?,?,?,?,?,?,?)').run(randomUUID(), updated.id, Date.now(), action,
      previous ? JSON.stringify(previous) : null, JSON.stringify(updated), reason);
  }
  history(id) {
    const sql = 'SELECT * FROM history' + (id ? ' WHERE entryId=?' : '') + ' ORDER BY rowid';
    const rows = this.sql.prepare(sql).all(...(id ? [id] : []));
    return rows.map(r => ({ id: r.id, entryId: r.entryId, ts: r.ts, action: r.action, before: r.previous && JSON.parse(r.previous),
      after: JSON.parse(r.updated), reason: r.reason }));
  }
  balancePaise(id) {
    return this.sql.prepare("SELECT COALESCE(SUM(CASE type WHEN 'payment' THEN -paise ELSE paise END),0) AS balance FROM entries WHERE customerId=? AND voided=0").get(id).balance;
  }
  addEntry({ customerId, type, amount, due = null, transcript = '', ts = Date.now() }) {
    return this.atomic(() => {
      this.requiredCustomer(customerId);
      const e = { id: randomUUID(), customerId, type: v.type(type), amount: v.money(amount)/100, due: due == null ? null : v.date(due),
        transcript: v.string(transcript, 'entry note', 500, false), ts: v.timestamp(ts), voided: false, version: 1 };
      v.check(!e.due || type === 'udhaar', 'Only a credit entry can have a due date.');
      if (type === 'payment') v.check(this.balancePaise(customerId) >= v.money(amount), 'Payment exceeds this customer’s outstanding balance.', 409);
      this.insertEntry(e); this.audit('create', null, e);
      this.sql.prepare('UPDATE customers SET lastTs=MAX(lastTs,?) WHERE id=?').run(ts,customerId);
      this.touch(); return e;
    });
  }
  changeEntry(id, action, patch) {
    return this.atomic(() => {
      const old = this.entry(id);
      v.check(old, 'Transaction not found.', 404);
      v.check(!old.voided && old.version === v.version(patch.version), 'This transaction has changed. Refresh and review it again.', 409);
      v.check(['edit','reverse','delete','undo'].includes(action), 'Unknown transaction action.');
      const e = { ...old, version: old.version + 1 };
      const reason = v.string(patch.reason, 'reason', 200);
      if (action === 'edit') {
        if (patch.amount !== undefined) e.amount = v.money(patch.amount)/100;
        if (patch.due !== undefined) e.due = patch.due == null ? null : v.date(patch.due);
        if (patch.transcript !== undefined) e.transcript = v.string(patch.transcript, 'entry note', 500, false);
        v.check(!e.due || e.type === 'udhaar', 'Only a credit entry can have a due date.');
      } else e.voided = true;
      const delta = ((e.voided ? 0 : v.money(e.amount)) - v.money(old.amount)) * (e.type === 'payment' ? -1 : 1);
      v.check(delta >= 0 || this.balancePaise(e.customerId) + delta >= 0, 'This change would leave payments above the credit issued.', 409);
      this.sql.prepare('UPDATE entries SET paise=?,due=?,transcript=?,voided=?,version=? WHERE id=?')
        .run(v.money(e.amount),e.due,e.transcript,+e.voided,e.version,e.id);
      this.audit(action, old, e, reason); this.touch(); return e;
    });
  }
  lastEntry() { return asEntry(this.sql.prepare('SELECT '+entryFields+' FROM entries WHERE voided=0 ORDER BY rowid DESC LIMIT 1').get()); }
  undoLast() {
    return this.atomic(() => {
      const e = this.lastEntry();
      return e ? { ...this.changeEntry(e.id, 'undo', { version: e.version, reason: 'Undo last entry' }), name: this.customer(e.customerId).name } : null;
    });
  }
  position(id, today) { return analytics.position(this.entries(id), today); }
  snapshot(today = istToday()) {
    return this.atomic(() => {
      const entries=this.entries();
      return { ...analytics.summarize(this.customers(),entries,today,this.journal(entries)), revision:this.revision };
    },true);
  }
  report(period, day, id) {
    return this.atomic(() => analytics.report(this.customers(),this.journal(this.entries(id)),period,day,id),true);
  }

  receipt(id) {
    const row = this.sql.prepare('SELECT * FROM receipts WHERE id=?').get(v.id(id));
    return row && { ...row, result: JSON.parse(row.result) };
  }
  once(id, input, fn) {
    const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    return this.atomic(() => {
      const old = this.receipt(id);
      if (old) {
        v.check(old.fingerprint === fingerprint, 'This request identifier was already used for another action.', 409);
        return old.result;
      }
      const result = fn();
      this.sql.prepare('INSERT INTO receipts VALUES (?,?,?)').run(id, fingerprint, JSON.stringify(result));
      return result;
    });
  }
  deliveries(day) {
    return day ? this.sql.prepare('SELECT * FROM deliveries WHERE day=?').all(day) : this.sql.prepare('SELECT * FROM deliveries ORDER BY rowid').all();
  }
  claimDelivery(id, day) {
    const delivery = randomUUID();
    const r = this.sql.prepare("INSERT INTO deliveries VALUES (?,?,?,'pending',?) ON CONFLICT(customerId,day) DO NOTHING").run(delivery,id,day,Date.now());
    return r.changes ? delivery : null;
  }
  finishDelivery(id, status) { this.sql.prepare('UPDATE deliveries SET status=? WHERE id=?').run(status,id); }
  backup() {
    const data=this.atomic(() => ({ format: 'bahi-khata-bol', version: 3, shopId:sync.identity(this).shopId,business:this.commerce.events(),exportedAt: new Date().toISOString(), profile: this.profile,
      customers: this.customers(), entries: this.sql.prepare('SELECT '+entryFields+' FROM entries ORDER BY rowid').all().map(asEntry), history: this.history(), deliveries: this.deliveries(),
      receipts: this.sql.prepare('SELECT * FROM receipts ORDER BY rowid').all().map(r => ({ ...r, result: JSON.parse(r.result) })) }), true);
    if(this.tenantId)data.signature=archive.signature(data,this.backupKey);
    return data;
  }
  importRows(data) {
    for (const c of data.customers) this.insertCustomer(c);
    for (const e of data.entries) this.insertEntry(e);
    for (const a of data.history) this.sql.prepare('INSERT INTO history VALUES (?,?,?,?,?,?,?)').run(a.id,a.entryId,a.ts,a.action,a.before && JSON.stringify(a.before),JSON.stringify(a.after),a.reason);
    for (const r of data.receipts) this.sql.prepare('INSERT INTO receipts VALUES (?,?,?)').run(r.id,r.fingerprint,JSON.stringify(r.result));
    for (const d of data.deliveries) this.sql.prepare('INSERT INTO deliveries VALUES (?,?,?,?,?)').run(d.id,d.customerId,d.day,d.status,d.ts);
    this.sql.prepare('UPDATE settings SET profile=?').run(JSON.stringify(data.profile));
    if(data.business?.length)this.commerce.restore(data.business);
  }
  clearRows() { this.sql.exec('DELETE FROM stock_lots; DELETE FROM business_events; DELETE FROM products; DELETE FROM history; DELETE FROM deliveries; DELETE FROM receipts; DELETE FROM entries; DELETE FROM customers;'); }
  restore(body,{recoverIdentity=false}={}) {
    v.check(body.confirm === 'RESTORE', 'Type RESTORE to replace the ledger.');
    if(this.tenantId){
      v.check(body.backup?.version===3 && body.backup.shopId===this.tenantId,'This backup belongs to another or unidentified shop.',403);
      archive.verifySignature(body.backup,this.backupKey);
    } else v.check(!body.backup?.signature, 'A signed shop backup requires its managed shop configuration.',403);
    const data = archive.unpack(body.backup);
    data.profile.autoRemind = false;
    return this.atomic(() => {
      v.check(this.revision === v.version(body.revision), 'The ledger changed. Review the restore again.', 409);
      if(data.shopId && sync.identity(this).shopId!==data.shopId) {
        v.check(recoverIdentity && !this.tenantId && this.revision===0 && !this.customers().length,
          'This backup belongs to another shop. Recover it into a new directory using the maintenance CLI.',403);
      }
      const current = this.backup(), restoredIds = new Set(data.customers.map(c=>c.id)), today=iso(istToday());
      const localClaims=current.deliveries.filter(d=>d.day===today && restoredIds.has(d.customerId));
      const claimed=new Set(localClaims.map(d=>d.customerId));
      data.deliveries=data.deliveries.filter(d=>d.day!==today || !claimed.has(d.customerId)).concat(localClaims);
      const name=archive.writeArchive(this.dir,'before-restore-',current);
      this.clearRows(); this.importRows(data);
      if(recoverIdentity && data.shopId)this.sql.prepare('UPDATE workspace SET shopId=? WHERE singleton=1').run(data.shopId);
      sync.rotate(this); this.touch();
      return name;
    });
  }

  reset() {
    v.check(this.demo, 'Demo mode is disabled.', 403);
    this.atomic(() => { this.clearRows(); this.setProfile(archive.defaults()); sync.rotate(this); });
  }
  seedDemo(today) {
    this.atomic(() => {
      this.reset();
      const plan = [
        ['Sharma ji','hi',340,-9], ['Gurpreet paaji','pa',1250,-3], ['Patil kaka','mr',600,5],
        ['Meena didi','hi',85,null], ['Raju bhai','hi',2100,-21], ['முருகன் அண்ணன்','ta',450,-4],
      ];
      for (const [i,[name,lang,amount,offset]] of plan.entries()) {
        const c = this.addCustomer({ name, lang });
        this.addEntry({ customerId:c.id, type:'udhaar', amount, due:offset == null ? null : iso(addDays(today,offset)), ts:Date.now()-(7-i)*86400000, transcript:'Demo credit' });
        if (i===1) this.addEntry({ customerId:c.id, type:'payment', amount:250, transcript:'Demo payment' });
        if (i===0) this.addEntry({ customerId:c.id, type:'udhaar', amount:120, due:iso(addDays(today,10)), transcript:'Demo credit' });
      }
      const addBiz = data => this.commerce.commit({ ...this.commerce.preview(data), requestId: randomUUID(), confirm: true });
      addBiz({ kind:'product', productId:'demo-rice', sku:'RICE-5KG', name:'Basmati Rice 5kg', unit:'bag', threshold:3 });
      addBiz({ kind:'product', productId:'demo-dal', sku:'DAL-1KG', name:'Toor Dal 1kg', unit:'pack', threshold:5 });
      addBiz({ kind:'product', productId:'demo-oil', sku:'OIL-1L', name:'Mustard Oil 1L', unit:'bottle', threshold:4 });
      addBiz({ kind:'purchase', productId:'demo-rice', quantity:8, unitCost:420, note:'Demo opening lot' });
      addBiz({ kind:'purchase', productId:'demo-dal', quantity:12, unitCost:135, note:'Demo opening lot' });
      addBiz({ kind:'purchase', productId:'demo-oil', quantity:6, unitCost:165, note:'Demo opening lot' });
      addBiz({ kind:'sale', productId:'demo-rice', quantity:6, unitPrice:540, note:'Demo cash sales' });
      addBiz({ kind:'sale', productId:'demo-dal', quantity:5, unitPrice:175, note:'Demo cash sales' });
      addBiz({ kind:'sale', productId:'demo-oil', quantity:4, unitPrice:210, note:'Demo cash sales' });
      addBiz({ kind:'expense', amount:180, note:'Shop electricity & packaging' });
    });
  }
}
module.exports = { Store };
