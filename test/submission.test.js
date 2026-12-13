'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {inventory,buildPackage,scanText}=require('../scripts/package-submission.cjs');
const root=path.resolve(__dirname,'..');
test('submission copies only the public allowlist and every copied payload matches its source hash',t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bol-clean-submission-'));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const files=inventory(root),names=files.map(f=>f.path);
  for(const name of names){
    assert.ok(!/^(?:data|node_modules|backups|submission|android)\//i.test(name),name);
    assert.ok(!/(?:\.sqlite(?:-wal|-shm)?|\.log|\.bak)$/i.test(name),name);
    assert.ok(!/(?:^|\/)(?:config\.txt|continue\.txt|\.env)(?:$|\.)/i.test(name) || name==='.env.example',name);
  }
  assert.ok(names.includes('.env.example'));assert.ok(names.includes('demo/scenario.json'));assert.ok(names.includes('test/store.test.js'));
  const output=path.join(tmp,'package'),result=buildPackage(root,output);
  const manifest=JSON.parse(fs.readFileSync(path.join(output,'SUBMISSION_MANIFEST.json'),'utf8'));assert.equal(result.fileCount,files.length+1);
  for(const file of manifest.files){
    const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(output,file.path))).digest('hex');assert.equal(hash,file.sha256,file.path);
  }
  assert.throws(()=>buildPackage(root,output),/already exists/);
});
test('submission builder rejects embedded credentials, filled example secrets and output inside the original project',()=>{
  assert.throws(()=>scanText('public/example.js','sk-ant-'+'x'.repeat(40)),/Potential credential/);
  assert.throws(()=>scanText('.env.example','SHOP_PASSWORD='+'not-a-real-password'),/must leave SHOP_PASSWORD empty/);
  assert.doesNotThrow(()=>scanText('.env.example','SHOP_PASSWORD=\nANTHROPIC_API_KEY=\nPORT=3000\n'));
  assert.throws(()=>buildPackage(root,path.join(root,'submission-test-output')),/outside the development project/);
  assert.equal(fs.existsSync(path.join(root,'submission-test-output')),false);
});
