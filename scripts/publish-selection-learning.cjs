const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),S=require('./selection-learning.cjs');
const dir=path.join(__dirname,'../research-ledger/stabilization');
function scan(p){return fs.existsSync(p)?fs.readdirSync(p,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scan(path.join(p,x.name)):x.name.endsWith('.json')?[A.read(path.join(p,x.name),null)].flat().filter(Boolean):[]):[]}
const r=S.report(scan(path.join(dir,'selection-captures')),scan(path.join(A.root,'predictions')),scan(path.join(A.root,'results')),Date.now(),A.read(path.join(dir,'selection-report.json'),null));A.write(path.join(dir,'selection-report.json'),r);console.log(JSON.stringify({groups:r.groups,active:r.active}));
