const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),S=require('./prospective-shadow.cjs');
const root=path.join(__dirname,'../research-ledger/stabilization/prospective');
function scan(folder){if(!fs.existsSync(folder))return [];return fs.readdirSync(folder,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scan(path.join(folder,x.name)):x.name.endsWith('.json')?A.read(path.join(folder,x.name),[]):[]).filter(Boolean)}
function main(){
 const predictions=scan(path.join(A.root,'predictions')),results=scan(path.join(A.root,'results')),file=path.join(root,'captures.json'),captures=A.read(file,[]),seen=new Set(captures.map(x=>x.id));let added=0;
 for(const p of predictions){if(p.scope==='nfl')continue;const c=S.challenge(p,Date.now());if(!c||seen.has(c.id))continue;captures.push(c);seen.add(c.id);added++}
 A.write(file,captures);const report=S.report(captures,predictions,results,Date.now());A.write(path.join(root,'report.json'),report);console.log(JSON.stringify({added,captures:captures.length,groups:Object.keys(report.groups).length,active:false}))
}
if(require.main===module)main();
