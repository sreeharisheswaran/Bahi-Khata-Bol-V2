'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {Store}=require('./lib/store');
const {verify,readArchive,verifiedBackup}=require('./lib/recovery');
const {AppError,check}=require('./lib/validate');

// Operator CLI for scheduled backups and archives larger than the HTTP upload limit.
function run(args,env=process.env) {
  const [action,target,confirm]=args;
  check(target && ((['verify','backup'].includes(action) && args.length===2) || (action==='restore' && confirm==='--confirm' && args.length===3)),
    'Use maintenance.js backup <directory>, verify <backup.json> or restore <backup.json> --confirm.');
  const options={demo:env.DEMO_MODE==='1',tenantId:env.SHOP_ID,backupKey:env.SHOP_BACKUP_KEY};
  if(action==='verify'){const result=verify(path.resolve(target),options);return 'Verified '+result.customers+' customers, '+result.entries+' ledger entries and '+result.events+' shop events.';}
  const dir=path.resolve(env.DATA_DIR || path.join(__dirname,'data'),env.DEMO_MODE==='1'?'demo':'.');
  const source=path.join(dir,'ledger.json');
  if(action==='backup') check(fs.existsSync(source) || fs.existsSync(path.join(dir,'ledger.sqlite')),'No ledger found in DATA_DIR.');
  const backup=action==='restore' && readArchive(path.resolve(target));
  const store=new Store(source,options);
  try {
    if(action==='backup') {
      return verifiedBackup(store,path.resolve(target));
    }
    const revision=store.revision;
    return path.join(dir,store.restore({backup,revision,confirm:'RESTORE'},{recoverIdentity:!store.tenantId && revision===0}));
  } finally {store.close();}
}
if(require.main===module) {
  try {console.log(run(process.argv.slice(2)));}
  catch(error){console.error(error instanceof AppError?error.message:'Ledger maintenance failed. Check file permissions and database integrity.');process.exitCode=1;}
}
module.exports={run};
