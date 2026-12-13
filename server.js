'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Store } = require('./lib/store');
const { handleCommand } = require('./lib/engine');
const { iso, istToday } = require('./lib/parser');
const { status, llmParse, conversationReply, interpretBusinessQuestion, explainBusinessFacts, envSet } = require('./lib/integrations');
const { classifyIntent, CONVERSATIONAL_INTENTS } = require('./public/intelligence.js');
const { csv } = require('./lib/analytics');
const { createReminders } = require('./lib/reminders');
const { access, configuration } = require('./lib/access');
const v = require('./lib/validate');
const deviceSync = require('./lib/sync');
const {insights}=require('./lib/insights');
const {createHash,randomUUID}=require('node:crypto');
const {scheduler}=require('./lib/recovery');
const counter=require('./lib/counter');

function jsonLog(event,fields={}) {
  console.log(JSON.stringify({time:new Date().toISOString(),event,...fields}));
}

const assets = new Map([['/','index.html'],...['index.html','app.js','components.js','accounts.js','reports.js','voice.js','pdf.js','icons.js','language.js','style.css','mark.svg'].map(f => ['/'+f,f])]);
for(const file of ['manifest.webmanifest','icon-192.png','icon-512.png','device.js','vault.js','insights.js','business.js','morning.js']) assets.set('/'+file,file);
for(const file of ['parser.js','matching.js','intelligence.js','conversation.js','counter-copy.js','counter-speech.js','companion.js','counter.css','statement.js'])assets.set('/'+file,file);
const mime = { html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8', css:'text/css; charset=utf-8', svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json' };
function serviceWorker() {
  const worker=fs.readFileSync(path.join(__dirname,'public','sw.js'),'utf8'),hash=createHash('sha256').update(worker);
  for(const file of new Set(assets.values())) hash.update(file).update(fs.readFileSync(path.join(__dirname,'public',file)));
  return worker.replace('__BUILD__',hash.digest('hex').slice(0,20)).replace('__SHELL_FILES__',JSON.stringify([...assets.keys()]));
}
function send(res,code,obj) {
  res.writeHead(code, { 'Content-Type':'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function readJson(req,limit) {
  v.check(req.headers['content-type']?.split(';')[0].trim() === 'application/json','Use application/json.',415);
  v.check(!(Number(req.headers['content-length']) > limit),'Request is too large.',413);
  return new Promise((resolve,reject) => {
    let bytes = 0; const chunks = [];
    req.on('data',chunk => { bytes += chunk.length; if (bytes <= limit) chunks.push(chunk); else reject(new v.AppError(413,'Request is too large.')); });
    req.on('end',() => {
      if (bytes > limit) return;
      try { resolve(v.object(JSON.parse(Buffer.concat(chunks).toString('utf8')))); }
      catch { reject(new v.AppError(400,'Expected a JSON object.')); }
    });
    req.on('error',reject);
  });
}

function createApp(options = {}) {
  const config = configuration(options.env || process.env);
  const dir = path.resolve(config.dataDir || path.join(__dirname,'data'));
  const store = options.store || new Store(path.join(config.demo ? path.join(dir,'demo') : dir,'ledger.json'), { demo:config.demo,tenantId:config.tenantId,backupKey:config.backupKey });
  const gate = access(config), shop = () => store.profile.shop || config.shop;
  const log=(event,fields={})=>options.log?.(event,config.tenantId?{...fields,shopId:config.tenantId}:fields);
  const backups=scheduler(store,config.backupHours,log);
  const reminders = createReminders(store,{shop,...options.reminders});
  const state = () => store.snapshot(istToday());
  const scoped=(body,read)=>store.atomic(()=>{
    if(body.shopId!==undefined || body.epoch!==undefined)deviceSync.checkScope(store,body);
    return read();
  },true);
  const current = () => ({ ok:true,state:state() });
  const settings = () => ({ ...status(), ...store.profile, ...deviceSync.identity(store),backup:backups.state(),shop:shop(), demo:config.demo, protected:!!config.password });
  const workerSource=serviceWorker();
  const api = {
    'GET /api/state': (_,q) => store.atomic(()=>{
      const config=settings();
      if(q.get('revision')===String(store.revision) && q.get('epoch')===config.epoch && q.get('day')===iso(istToday()))
        return {ok:true,unchanged:true,config};
      return {...current(),config};
    },true),
    'POST /api/sync': b => store.atomic(()=>({result:deviceSync.post(store,b),acknowledgedId:b.operation.id,...current(),config:settings()})),
    'POST /api/insights': async b => {
      let result = scoped(b, () => insights(store, b));
      const llmEnabled = envSet('ANTHROPIC_API_KEY') && options.llm !== null;
      if (result.clarify && llmEnabled && typeof b.question === 'string' && !b.customerId) {
        const mapped = await interpretBusinessQuestion(b.question, b.context);
        if (mapped) {
          const periodText = { day: 'today', yesterday: 'yesterday', week: 'this week', previousWeek: 'last week', month: 'this month', previousMonth: 'last month', all: 'all time' }[mapped.period] || 'today';
          const phraseMap = {
            health: 'business health',
            morning_brief: 'morning briefing',
            profit: 'profit ' + periodText,
            expenses: 'expenses ' + periodText,
            cashflow: 'cash flow ' + periodText,
            top_products: 'top selling products ' + periodText,
            low_stock: 'low stock items',
            outstanding: 'outstanding credit',
            overdue: 'overdue customers',
            sales: 'cash sales ' + periodText,
            collections: 'collections ' + periodText,
            activity: 'customer activity ' + periodText,
            summary: 'summary ' + periodText,
            unusual: 'unusual transactions ' + periodText,
            trends: 'business trends',
          };
          const canonicalQ = phraseMap[mapped.intent];
          if (canonicalQ) {
            const retried = scoped(b, () => insights(store, { ...b, question: canonicalQ }));
            if (!retried.clarify) result = retried;
          }
        }
      }
      if (!result.clarify && llmEnabled && b.polish !== false) {
        const polished = await explainBusinessFacts(b.question, {
          intent: result.intent, from: result.from, to: result.to, customer: result.customer,
          metrics: result.metrics, observations: result.observations, dataAvailability: result.dataAvailability,
        }, result.lang);
        if (polished) {
          result = { ...result, answer: polished, spoken: polished, provider: 'anthropic' };
        }
      }
      return result;
    },
    'GET /api/counter/brief': (_, q) => counter.briefing(store, istToday(), q?.get('lang') || 'hinglish'),
    'GET /api/morning': (_, q) => counter.briefing(store, istToday(), q?.get('lang') || 'hinglish'),
    'GET /api/counter/receipt':(_,q)=>counter.receipt(store,q),
    'GET /api/business': (_,q) => {
      const paging=q.has('page') || q.has('collectionPage') ? {page:Number(q.get('page') ?? 1),collectionPage:Number(q.get('collectionPage') ?? 1)} : null;
      return store.atomic(()=>({ok:true,products:store.commerce.products(),report:store.commerce.report(q.get('period') || 'month',q.get('date') || iso(istToday()),paging)}),true);
    },
    'POST /api/business/preview': b => ({ok:true,...store.commerce.preview(b.data)}),
    'POST /api/business': b => ({ok:true,event:store.commerce.commit(b)}),
    'POST /api/command': async b => ({ ...await handleCommand(store,b,{ llm:options.llm || llmParse,shop:shop() }),state:state() }),
    'POST /api/conversation': async b => {
      const text=typeof b.text==='string'?b.text.trim():'';
      v.check(text && text.length<=500,'Expected a short conversational message.',400);
      const route=classifyIntent(text);
      const safeUnknown=route.intent==='UNKNOWN' && !/\d/.test(text);
      v.check(!route.financial && (CONVERSATIONAL_INTENTS.has(route.intent) || safeUnknown),'Only non-financial conversation is sent to the optional provider.',400);
      const history=Array.isArray(b.history)?b.history.filter(h=>h && typeof h.text==='string' && !/\d/.test(h.text)).slice(-4).map(h=>({role:h.role==='assistant'?'assistant':'user',text:h.text.slice(0,260)})):[];
      const snap=envSet('ANTHROPIC_API_KEY')?state():null;
      const low=envSet('ANTHROPIC_API_KEY')?store.commerce.products().some(p=>p.low):false;
      const shopPulse=snap?[snap.overdueCount>0?'overdue dues present':'no overdue dues',low?'low stock alert present':'stock steady'].join(', '):'';
      const reply=await conversationReply(text,{intent:route.intent,lang:typeof b.lang==='string'?b.lang:'',history,shopPulse});
      return { ok:true,provider:reply?'anthropic':'local',reply };
    },
    'POST /api/customer': b => store.atomic(()=>{
      if(b.shopId!==undefined || b.epoch!==undefined)deviceSync.checkScope(store,b);
      const save=()=>{
        store.requireRevision(b.expectedRevision);
        return b.id ? store.updateCustomer(b.id,b) : store.addCustomer({ ...b,lang:b.lang ?? store.profile.lang });
      };
      const c = b.requestId ? store.once(v.id(b.requestId),['customer',b],save) : save();
      return { ...current(),customer:c };
    }),
    'GET /api/customers': () => ({ ok:true,customers:state().customers }),
    'GET /api/customer': (_,q) => store.atomic(() => {
      const c = store.requiredCustomer(q.get('id'));
      return { ok:true,customer:{ ...c,...store.position(c.id,istToday()) },...(q.get('history')==='0'?{}:{ entries:store.transactions(c.id) }) };
    },true),
    'GET /api/transactions': (_,q) => {
      if (q.has('page') || q.has('pageSize')) return { ok:true,...store.transactionPage(q) };
      const id = q.get('customerId');
      if (id) store.requiredCustomer(id);
      return { ok:true,entries:store.transactions(id) };
    },
    'POST /api/transactions': b => store.atomic(()=>{
      if(b.shopId!==undefined || b.epoch!==undefined)deviceSync.checkScope(store,b);
      const result = store.once(v.id(b.requestId),['entry',b.customerId,b.type,b.amount,b.due ?? null,b.transcript ?? ''],
        () => store.addEntry({ customerId:b.customerId,type:b.type,amount:b.amount,due:b.due,transcript:b.transcript }));
      return { ...current(),entry:result };
    }),
    'POST /api/transaction': b => ({ entry:store.changeEntry(b.id,b.action,b),...current() }),
    'GET /api/audit': (_,q) => {
      const id = v.id(q.get('id')); v.check(store.entry(id),'Transaction not found.',404);
      return { ok:true,history:store.history(id) };
    },
    'GET /api/reminders': () => {
      const s = state();
      return { ok:true,due:s.customers.filter(c => c.overdue > 0 || c.dueToday > 0), deliveries:store.deliveries(s.today) };
    },
    'POST /api/remind': b => scoped(b,()=>({ ok:true,reminder:reminders.preview(b.id),delivery:{ mode:'link',sent:false } })),
    'POST /api/reminders/send': async b => ({ ok:true,delivery:await reminders.deliver(b.id) }),
    'POST /api/settings': b => {
      store.atomic(()=>{store.requireRevision(b.expectedRevision);store.setProfile(b);}); return { ...current(),config:settings() };
    },
    'GET /api/report': (_,q) => scoped(Object.fromEntries(q),()=>({ ok:true,report:store.report(q.get('period') || 'month',q.get('date') || iso(istToday()),q.get('customerId')) })),
    'GET /api/backup': () => store.backup(),
    'POST /api/restore': b => ({ recoveryFile:store.restore(b),...current(),config:settings() }),
    'POST /api/demo/seed': () => { store.seedDemo(istToday()); return current(); },
    'POST /api/demo/reset': () => { store.reset(); return current(); },
  };

  const server = http.createServer({ requestTimeout:30000, headersTimeout:15000 },async (req,res) => {
    const start=performance.now(),requestId=randomUUID();
    let operation='unknown';
    res.setHeader('X-Request-Id',requestId);
    res.once('finish',()=>{
      if(operation==='asset' || (operation==='GET /api/health' && res.statusCode===200))return;
      log('http_request',{requestId,operation,status:res.statusCode,durationMs:Math.round(performance.now()-start)});
    });
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','camera=(), geolocation=(), microphone=(self)');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    if (config.origin) res.setHeader('Strict-Transport-Security','max-age=31536000');
    try {
      gate.verifyOrigin(req);
      const url = new URL(req.url,'http://localhost'), route = req.method+' '+url.pathname;
      if(Object.hasOwn(api,route) || ['GET /api/health','GET /api/session','POST /api/login','POST /api/logout','GET /api/report.csv'].includes(route))operation=route;
      else if(assets.has(url.pathname) || url.pathname==='/sw.js')operation='asset';
      if(route==='GET /sw.js'){res.setHeader('Content-Type',mime.js);return res.end(workerSource);}
      if (route === 'GET /api/health') return send(res,200,{ ok:store.sql.prepare('SELECT 1 AS ok').get().ok === 1 });
      if (!url.pathname.startsWith('/api/')) {
        const file = assets.get(url.pathname);
        v.check(file && ['GET','HEAD'].includes(req.method),'Page not found.',404);
        const data = await fs.promises.readFile(path.join(__dirname,'public',file));
        res.setHeader('Content-Type',mime[path.extname(file).slice(1)]);
        return res.end(req.method === 'HEAD' ? undefined : data);
      }
      gate.limit(req,'api',360,60000);
      if (route === 'GET /api/session') return send(res,200,{ ok:true,authenticated:gate.authenticated(req),protected:!!config.password });
      if (route === 'POST /api/login') { gate.login(req,res,await readJson(req,4096)); return send(res,200,{ok:true}); }
      v.check(gate.authenticated(req),'Sign in to your shop.',401);
      if (route === 'POST /api/logout') { await readJson(req,1024); gate.logout(req,res); return send(res,200,{ok:true}); }
      if (route === 'GET /api/report.csv') {
        const r = api['GET /api/report'](null,url.searchParams).report;
        res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="ledger-'+r.to+'.csv"'}); return res.end(csv(r));
      }
      const handler = api[route];
      v.check(handler,'Unknown endpoint.',404);
      const body = req.method === 'POST' ? await readJson(req,route === 'POST /api/restore' ? 64*1024*1024 : 16384) : null;
      if (route === 'GET /api/backup') res.setHeader('Content-Disposition','attachment; filename="bahi-khata-backup-'+iso(istToday())+'.json"');
      return send(res,200,await handler(body,url.searchParams));
    } catch (error) {
      const known = error instanceof v.AppError;
      if (!known) log('request_failed',{requestId,operation});
      return send(res,known ? error.status : 500,{ ok:false,error:known ? error.message : 'The operation could not be completed. Check the server and retry.' });
    }
  });
  let worker;
  const tick = () => {
    backups.tick();
    if (!worker) worker=reminders.tick().catch(()=>log('reminder_check_failed')).finally(()=>{worker=null;});
  };
  const timer = setInterval(tick,60000); timer.unref();
  server.on('close',() => {
    clearInterval(timer); reminders.stop();backups.stop();
    if (!options.store) { if (worker) worker.then(()=>store.close()); else store.close(); }
  });
  return { server,store,config,backups };
}

if (require.main === module) {
  try {
    const demo=process.argv.includes('--demo');
    const env=demo?{...process.env,DEMO_MODE:'1',PORT:process.env.PORT || '3001'}:process.env;
    const { server,config,store } = createApp({log:jsonLog,env});
    if(demo && store.revision===0 && store.customers().length===0)store.seedDemo(istToday());
    server.on('error',() => { jsonLog('listen_failed');process.exitCode=1; });
    server.listen(config.port,config.host,() => jsonLog('server_listening',{host:config.host,port:config.port,shopId:config.tenantId,url:'http://'+config.host+':'+config.port,demo:config.demo}));
    server.on('close',()=>jsonLog('server_stopped',{shopId:config.tenantId}));
    for (const signal of ['SIGTERM','SIGINT']) process.once(signal,() => server.close());
  } catch (error) {
    jsonLog('startup_failed',{message:error instanceof v.AppError ? error.message : 'Could not open the ledger. Check data permissions, database integrity and the original JSON file.'});
    process.exitCode=1;
  }
}
module.exports = { createApp };
// Preserve the original module entry point while keeping imports free of database writes.
let defaultApp;
Object.defineProperty(module.exports,'server',{get(){defaultApp ??= createApp();return defaultApp.server;}});
