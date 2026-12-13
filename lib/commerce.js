'use strict';

const v=require('./validate');
const sync=require('./sync');
const bounded=(value,label,minimum=0)=>{
  v.check(Number.isSafeInteger(value) && value>=minimum && value<=1000000000,'Invalid '+label+'.');return value;
};
const money=value=>String(value)==='0' || /^0\.0{1,2}$/.test(String(value)) ? 0 : v.money(value);
function safe(amount){v.check(Number.isSafeInteger(amount),'Amount exceeds the supported range.');return amount;}
// Extended prices and FIFO costs can legitimately exceed the limit on a single unit price.
function totalPaise(rupees) {
  const parts=/^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(rupees));
  v.check(parts,'Invalid monetary total.');
  return safe((Number(parts[2])*100+Number((parts[3] || '').padEnd(2,'0')))*(parts[1]?-1:1));
}
function totalRupees(paise) {
  const amount=safe(paise)/100;
  v.check(totalPaise(amount)===paise,'Total cannot be represented to the nearest paise.');
  return amount;
}
function install(sql) {
  sql.exec(`
    CREATE TABLE products(id TEXT PRIMARY KEY,sku TEXT NOT NULL COLLATE NOCASE UNIQUE,name TEXT NOT NULL,unit TEXT NOT NULL,
      threshold INTEGER NOT NULL,onHand INTEGER NOT NULL CHECK(onHand>=0),version TEXT NOT NULL) STRICT;
    CREATE TABLE business_events(id TEXT PRIMARY KEY,ts INTEGER NOT NULL,kind TEXT NOT NULL,productId TEXT,
      input TEXT NOT NULL, impact TEXT NOT NULL) STRICT;
    CREATE INDEX business_dates ON business_events(ts);
    CREATE TABLE stock_lots(id TEXT PRIMARY KEY REFERENCES business_events(id),productId TEXT NOT NULL REFERENCES products(id),
      remaining INTEGER NOT NULL CHECK(remaining>=0),unitCost INTEGER) STRICT;
    CREATE INDEX product_lots ON stock_lots(productId);
  `);
}
function normalize(data) {
  v.object(data);
  const kind=data.kind;
  v.check(['product','edit','in','purchase','out','sale','expense'].includes(kind),'Choose a supported shop operation.');
  if(kind==='expense')return {kind,note:v.string(data.note,'expense description',200),amount:v.money(data.amount)/100};
  const productId=v.id(data.productId);
  if(kind==='product' || kind==='edit'){
    const sku=v.string(data.sku,'SKU',50).toUpperCase();
    return {kind,productId,sku,name:v.string(data.name,'product name',120),unit:v.string(data.unit,'unit',24),threshold:bounded(data.threshold,'low-stock threshold')};
  }
  const base={kind,productId,quantity:bounded(data.quantity,'quantity',1),note:v.string(data.note ?? '','movement note',200,false)};
  if(kind==='in' || kind==='purchase'){
    v.check(kind!=='purchase' || data.unitCost!=null,'Enter the actual purchase price.');
    return {...base,unitCost:data.unitCost==null?null:money(data.unitCost)/100};
  }
  if(kind==='sale')return {...base,unitPrice:money(data.unitPrice)/100};
  return base;
}
function record(r) {return {id:r.id,ts:r.ts,data:JSON.parse(r.input),impact:JSON.parse(r.impact)};}
class Commerce {
  constructor(store){this.store=store;this.sql=store.sql;}
  products(){return this.sql.prepare('SELECT * FROM products ORDER BY name,id').all().map(p=>({...p,low:p.onHand<=p.threshold}));}
  events(){return this.sql.prepare('SELECT * FROM business_events ORDER BY rowid').all().map(record);}
  inspect(data) {
    const p=data.productId && this.sql.prepare('SELECT * FROM products WHERE id=?').get(data.productId);
    const impact={before:p?.onHand ?? 0,after:p?.onHand ?? 0,cashIn:0,cashOut:0,cost:0,lots:[]};
    if(data.kind==='expense'){impact.cashOut=data.amount;return {impact,version:null};}
    if(data.kind==='product' || data.kind==='edit'){
      v.check(data.kind==='product'?!p:!!p,'Product already exists or has changed.',409);
      v.check(!p || p.unit===data.unit,'The unit is fixed for an existing product.',409);
      const used=this.sql.prepare('SELECT id FROM products WHERE sku=?').get(data.sku);
      v.check(!used || used.id===data.productId,'This SKU already exists.',409);
      return {impact,version:p?.version ?? null};
    }
    v.check(p,'Product not found.',404);
    const n=data.quantity;
    if(data.kind==='in' || data.kind==='purchase') {
      impact.after=bounded(p.onHand+n,'resulting stock');
      if(data.unitCost!=null)safe(n*money(data.unitCost));
      if(data.kind==='purchase')impact.cashOut=totalRupees(n*money(data.unitCost));
    } else {
      v.check(p.onHand>=n,'Insufficient stock. Review the current quantity.',409);
      impact.after=p.onHand-n;
      if(data.kind==='sale')impact.cashIn=totalRupees(n*money(data.unitPrice));
      let remaining=n,cost=0,known=true;
      const lots=this.sql.prepare('SELECT id,remaining,unitCost FROM stock_lots WHERE productId=? AND remaining>0 ORDER BY rowid').iterate(p.id);
      for(const lot of lots){
        const used=Math.min(remaining,lot.remaining);
        if(lot.unitCost==null)known=false;else cost=safe(cost+used*lot.unitCost);
        impact.lots.push({id:lot.id,quantity:used,unitCost:lot.unitCost==null?null:lot.unitCost/100});remaining-=used;
        if(!remaining)break;
      }
      v.check(remaining===0,'Stock lots do not reconcile.',503);impact.cost=known?totalRupees(cost):null;
    }
    return {impact,version:p.version};
  }
  preview(input) {return this.store.atomic(()=>{const data=normalize(input);return {data,...this.inspect(data),...sync.identity(this.store)};},true);}
  apply(id,ts,data,impact) {
    this.sql.prepare('INSERT INTO business_events VALUES(?,?,?,?,?,?)').run(id,ts,data.kind,data.productId??null,JSON.stringify(data),JSON.stringify(impact));
    if(data.kind==='expense')return;
    if(data.kind==='product'){
      this.sql.prepare('INSERT INTO products VALUES(?,?,?,?,?,0,?)').run(data.productId,data.sku,data.name,data.unit,data.threshold,id);return;
    }
    if(data.kind==='edit'){
      this.sql.prepare('UPDATE products SET sku=?,name=?,threshold=?,version=? WHERE id=?').run(data.sku,data.name,data.threshold,id,data.productId);return;
    }
    if(data.kind==='in' || data.kind==='purchase')this.sql.prepare('INSERT INTO stock_lots VALUES(?,?,?,?)').run(id,data.productId,data.quantity,data.unitCost==null?null:money(data.unitCost));
    else for(const lot of impact.lots)this.sql.prepare('UPDATE stock_lots SET remaining=remaining-? WHERE id=?').run(lot.quantity,lot.id);
    this.sql.prepare('UPDATE products SET onHand=?,version=? WHERE id=?').run(impact.after,id,data.productId);
  }
  commit(body) {
    v.check(body.confirm===true,'Confirm the reviewed shop operation.');
    const id=v.id(body.requestId),data=normalize(body.data);
    return this.store.atomic(()=>{
      sync.checkScope(this.store,body);
      const old=this.sql.prepare('SELECT * FROM business_events WHERE id=?').get(id);
      if(old){v.check(old.input===JSON.stringify(data),'Request identifier already used for a different operation.',409);return record(old);}
      const {impact,version}=this.inspect(data);
      v.check(version===body.version,'Stock changed after preview. Review the new quantities and cost.',409);
      const ts=Date.now();this.apply(id,ts,data,impact);this.store.touch();return {id,ts,data,impact};
    });
  }
  restore(events) {
    for(const event of events){
      const data=normalize(event.data),{impact}=this.inspect(data);
      // Compare the archived costing with actual FIFO reconstruction before committing the import.
      v.check(require('node:util').isDeepStrictEqual(impact,event.impact),'Stock history does not match the archived costs.');
      this.apply(v.id(event.id),v.timestamp(event.ts),data,impact);
    }
  }
  report(period,date,paging) {
    return this.store.atomic(()=>{
      const account=this.store.report(period,date),totals={sales:0,purchases:0,expenses:0,saleCost:0,writeOff:0},unknown=[];
      const range=' FROM business_events WHERE ts>=? AND ts<?';
      const bounds=[account.from?Date.parse(account.from+'T00:00:00+05:30'):0,Date.parse(account.to+'T00:00:00+05:30')+86400000];
      const movements=this.sql.prepare("SELECT id,kind,json_extract(impact,'$.cashIn') AS cashIn,json_extract(impact,'$.cashOut') AS cashOut,json_extract(impact,'$.cost') AS cost"+range).iterate(...bounds);
      for(const a of movements){
        switch(a.kind){
          case 'sale':totals.sales=safe(totals.sales+totalPaise(a.cashIn));break;
          case 'purchase':totals.purchases=safe(totals.purchases+totalPaise(a.cashOut));break;
          case 'expense':totals.expenses=safe(totals.expenses+totalPaise(a.cashOut));break;
        }
        if(a.kind==='sale' || a.kind==='out'){
          if(a.cost==null)unknown.push(a.id);
          else {const key=a.kind==='sale'?'saleCost':'writeOff';totals[key]=safe(totals[key]+totalPaise(a.cost));}
        }
      }
      const {sales,purchases,expenses,saleCost,writeOff}=totals;
      const collections=account.rows.filter(r=>r.type==='payment');
      let events,collectionRows=collections,pages={};
      if(paging) {
        const pageSize=25,choose=(value,count)=>{
          v.check(Number.isSafeInteger(value) && value>=1,'Invalid shop report page.');
          const max=Math.max(1,Math.ceil(count/pageSize));return {current:Math.min(value,max),max};
        };
        const eventPage=choose(paging.page,this.sql.prepare('SELECT count(*) AS n'+range).get(...bounds).n);
        const paymentPage=choose(paging.collectionPage,collections.length);
        events=this.sql.prepare('SELECT *'+range+' ORDER BY rowid DESC LIMIT ? OFFSET ?').all(...bounds,pageSize,(eventPage.current-1)*pageSize).map(record);
        collectionRows=collections.slice((paymentPage.current-1)*pageSize,paymentPage.current*pageSize);
        pages={eventPage,paymentPage,collectionCount:collections.length};
      } else events=this.sql.prepare('SELECT *'+range+' ORDER BY rowid').all(...bounds).map(record);
      return {from:account.from,to:account.to,collections:account.payment,...Object.fromEntries(Object.entries(totals).map(([k,n])=>[k,totalRupees(n)])),
        profit:unknown.length?null:totalRupees(Number(BigInt(sales)-BigInt(saleCost)-BigInt(writeOff)-BigInt(expenses))),missingCost:unknown,
        cashFlow:totalRupees(Number(BigInt(sales)+BigInt(totalPaise(account.payment))-BigInt(purchases)-BigInt(expenses))),
        events,collectionRows,...pages};
    },true);
  }
}
module.exports={Commerce,install,normalize};
