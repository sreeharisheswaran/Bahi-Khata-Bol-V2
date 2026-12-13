'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {isDeepStrictEqual} = require('node:util');
const {Worker, isMainThread, parentPort, workerData} = require('node:worker_threads');
const {Store} = require('./store');
const {writeArchive} = require('./backup');
const {identity} = require('./sync');
const {AppError, check} = require('./validate');

function readArchive(file) {
  try {return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}
  catch {throw new AppError(422,'Cannot read the specified JSON backup.');}
}

// Verify the serialized file against a separately restored database, including replayed FIFO costs.
function verify(file, options={}, tempRoot=os.tmpdir()) {
  const source=readArchive(file);
  const dir=fs.mkdtempSync(path.join(tempRoot,'bol-verify-'));
  let recovered;
  try {
    recovered=new Store(path.join(dir,'ledger.json'),options);
    recovered.restore({backup:source,revision:0,confirm:'RESTORE'},{recoverIdentity:true});
    check(recovered.sql.prepare('PRAGMA integrity_check').get().integrity_check==='ok' &&
      !recovered.sql.prepare('PRAGMA foreign_key_check').get(),'Recovered database failed integrity verification.',503);
    const copy=recovered.backup();
    for(const field of ['customers','entries','history','receipts','deliveries','business']) {
      check(isDeepStrictEqual(source[field] ?? [],copy[field]),'Recovered records differ from the archive.',503);
    }
    check(isDeepStrictEqual({...source.profile,autoRemind:false},copy.profile) &&
      (!source.shopId || copy.shopId===source.shopId),'Recovered shop configuration differs from the archive.',503);
    return {customers:copy.customers.length,entries:copy.entries.length,events:copy.business.length};
  } finally {
    try {recovered?.close();} finally {fs.rmSync(dir,{recursive:true,force:true});}
  }
}

function verifiedBackup(store,folder,prefix='ledger-backup-') {
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const stage=fs.mkdtempSync(path.join(folder,'.staging-'));
  try {
    const name=writeArchive(stage,prefix,store.backup());
    const staged=path.join(stage,name),final=path.join(folder,name);
    verify(staged,{tenantId:store.tenantId,backupKey:store.backupKey},stage);
    fs.renameSync(staged,final);
    if(process.platform!=='win32'){
      const dir=fs.openSync(folder,'r');try{fs.fsyncSync(dir);}finally{fs.closeSync(dir);}
    }
    return final;
  } finally {fs.rmSync(stage,{recursive:true,force:true});}
}

function scheduledFiles(folder) {
  return fs.readdirSync(folder,{withFileTypes:true})
    .filter(f=>f.isFile() && /^scheduled-\d{4}-\d\d-\d\dT[\d-]+Z-[a-f\d-]{36}\.json$/.test(f.name))
    .map(f=>f.name).sort().reverse();
}
function scheduledJob(job) {
  const folder=path.join(job.dir,'verified-backups');
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const latest=scheduledFiles(folder)[0];
  const lastVerified=latest && fs.statSync(path.join(folder,latest)).mtimeMs;
  let previousInvalid=false;
  if(latest && Date.now()-lastVerified<job.intervalMs){
    try {verify(path.join(folder,latest),job.options,folder);return {status:'current',lastVerified};}
    catch {previousInvalid=true;}
  }
  check(fs.existsSync(path.join(job.dir,'ledger.sqlite')),'Backup source is unavailable.',503);
  const store=new Store(path.join(job.dir,'ledger.json'),job.options);
  try {
    check(identity(store).shopId===job.shopId,'Backup source identity changed.',409);
    verifiedBackup(store,folder,'scheduled-');
    // Only our own scheduled generations are rotated, after a successful recovery drill.
    for(const name of scheduledFiles(folder).slice(7))fs.unlinkSync(path.join(folder,name));
    return {status:'verified',lastVerified:Date.now(),previousInvalid};
  } finally {store.close();}
}
function runWorker(job) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:job,env:{}});
    let result;
    worker.once('message',value=>{result=value;});
    worker.once('error',reject);
    worker.once('exit',code=>{
      if(code===0 && result)resolve(result);
      else reject(new AppError(503,'Scheduled backup verification failed.'));
    });
  });
}
function scheduler(store,hours,log) {
  let pending,stopped=false,nextCheck=0,lastVerified=null,status=hours?'waiting':'disabled';
  function tick() {
    if(!hours || stopped || Date.now()<nextCheck)return;
    if(pending)return pending;
    const start=Date.now();
    const job={dir:store.dir,shopId:identity(store).shopId,intervalMs:hours*3600000,
      options:{tenantId:store.tenantId,backupKey:store.backupKey}};
    status='verifying';
    pending=runWorker(job).then(result=>{
      if(result.previousInvalid)log('backup_previous_invalid');
      if(result.status==='verified')log('backup_verified',{durationMs:Date.now()-start});
      status='verified';lastVerified=result.lastVerified;nextCheck=lastVerified+job.intervalMs;
      return result;
    }).catch(()=>{status='failed';nextCheck=Date.now()+60000;log('backup_failed',{durationMs:Date.now()-start});return {status};})
      .finally(()=>{pending=null;});
    return pending;
  }
  return {tick,state:()=>({status,lastVerified,intervalHours:hours}),stop(){stopped=true;return pending;}};
}
if(!isMainThread && require.main===module)parentPort.postMessage(scheduledJob(workerData));
module.exports={verify,readArchive,verifiedBackup,scheduler};
