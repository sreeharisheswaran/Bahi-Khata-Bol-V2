'use strict';
// Intentionally copies only public source/configuration. Never walks the data directory.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const rootFiles=['package.json','package-lock.json','server.js','maintenance.js','fleet.js',
  'README.md','ARCHITECTURE.md','API.md','OPERATIONS.md','HACKATHON_REVIEW.md','DEMO_SCRIPT.md',
  'PITCH.md','JUDGE_QA.md','READINESS_REPORT.md','SUBMISSION.md',
  'Dockerfile','docker-compose.yml','.dockerignore','.gitignore','.env.example','shops.example.json'];
const trees={lib:new Set(['.js']),public:new Set(['.js','.css','.html','.svg','.png','.webmanifest']),
  test:new Set(['.js']),acceptance:new Set(['.cjs']),scripts:new Set(['.cjs']),demo:new Set(['.json','.md'])};
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function scanText(name,text){
  const secrets=[/sk-ant-[A-Za-z0-9_-]{24,}/,/sk-[A-Za-z0-9]{32,}/,/gh[pousr]_[A-Za-z0-9]{30,}/,
    /AKIA[A-Z0-9]{16}/,/AIza[A-Za-z0-9_-]{30,}/,/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/];
  if(secrets.some(pattern=>pattern.test(text)))throw Error('Potential credential in '+name+'. Package creation stopped.');
  if(name==='.env.example')for(const match of text.matchAll(/^\s*([A-Z][A-Z0-9_]*)=(.*)$/gm)){
    if(/KEY|TOKEN|PASSWORD|SECRET/.test(match[1]) && match[2].trim())throw Error('Example configuration must leave '+match[1]+' empty.');
  }
}
function inventory(root){
  root=fs.realpathSync(root);const result=[];
  function include(relative){
    const file=path.join(root,relative),stat=fs.lstatSync(file);
    if(stat.isSymbolicLink() || !stat.isFile())throw Error('Expected a regular source file: '+relative);
    const bytes=fs.readFileSync(file);
    if(!relative.endsWith('.png'))scanText(relative.replaceAll(path.sep,'/'),bytes.toString('utf8'));
    result.push({path:relative.replaceAll(path.sep,'/'),bytes:bytes.length,sha256:digest(bytes)});
  }
  for(const relative of rootFiles)include(relative);
  for(const [directory,extensions] of Object.entries(trees)){
    if(fs.lstatSync(path.join(root,directory)).isSymbolicLink())throw Error('Source directory cannot be a link: '+directory);
    for(const entry of fs.readdirSync(path.join(root,directory),{withFileTypes:true})){
      if(entry.isSymbolicLink())throw Error('Source directory contains a link: '+directory+'/'+entry.name);
      if(entry.isFile() && !entry.name.startsWith('.') && (extensions.has(path.extname(entry.name)) || (directory==='public' && entry.name==='package.json')))
        include(path.join(directory,entry.name));
    }
  }
  return result.sort((a,b)=>a.path.localeCompare(b.path));
}
function buildPackage(root,destination){
  root=fs.realpathSync(root);destination=path.resolve(destination);
  const relative=path.relative(root,destination);
  if(!relative || (!relative.startsWith('..'+path.sep) && relative!=='..' && !path.isAbsolute(relative)))
    throw Error('Choose a submission directory outside the development project.');
  if(fs.existsSync(destination))throw Error('Destination already exists; no files were overwritten.');
  const files=inventory(root);
  fs.mkdirSync(path.dirname(destination),{recursive:true});fs.mkdirSync(destination);
  for(const entry of files){
    const target=path.join(destination,entry.path);fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.copyFileSync(path.join(root,entry.path),target,fs.constants.COPYFILE_EXCL);
    if(digest(fs.readFileSync(target))!==entry.sha256)throw Error('Copy verification failed: '+entry.path);
  }
  fs.writeFileSync(path.join(destination,'SUBMISSION_MANIFEST.json'),JSON.stringify({
    product:'Bahi-Khata Bol',version:'6.0.0',generatedAtUtc:new Date().toISOString(),
    policy:'Allowlisted source only. No installed dependencies, live databases, credentials, private logs or machine settings.',files
  },null,2)+'\n',{flag:'wx'});
  return {directory:destination,fileCount:files.length+1,sourceBytes:files.reduce((sum,f)=>sum+f.bytes,0)};
}
if(require.main===module){
  try{
    if(!process.argv[2])throw Error('Usage: node scripts/package-submission.cjs <new directory outside this project>');
    console.log(JSON.stringify(buildPackage(path.resolve(__dirname,'..'),process.argv[2])));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={inventory,buildPackage,scanText};
