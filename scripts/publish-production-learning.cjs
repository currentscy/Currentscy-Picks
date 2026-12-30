/* Canonical production/selection policy publisher; separate model validation is retained. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs');
const scopes=Object.freeze(['production','nfl','ncaa','soccer','individual','selection']);
const defaults=()=>({auditRoot:A.root,dir:path.join(__dirname,'../research-ledger/stabilization'),read:A.read,write:A.write,clock:Date.now,log:console.log});

// Lazy shared archive traversal. Preserve each legacy directory's ordering,
// one-level JSON array flattening, missing-file fallback and filtering rules.
function archiveReader(read=A.read){
 const cache=new Map(),{learningRows}=require('../dashboard/market-access.js');
 function scan(folder){
  const key=path.resolve(folder);if(cache.has(key))return cache.get(key).slice();
  const rows=fs.existsSync(key)?fs.readdirSync(key,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scan(path.join(key,x.name)):x.name.endsWith('.json')?learningRows([].concat(read(path.join(key,x.name),[]))):[]):[];
  cache.set(key,rows);return rows.slice();
 }
 return scan;
}
// Discover actual archive directories, including provider-verified leagues
// added after the static candidate list. Exclude the global aggregate board.
function soccerArchiveScopes(auditRoot,known=[]){
 const names=new Set(known.map(k=>'soccer-'+k));
 for(const kind of ['predictions','results']){
  const dir=path.join(auditRoot,kind);
  if(fs.existsSync(dir))for(const item of fs.readdirSync(dir,{withFileTypes:true}))if(item.isDirectory()&&/^soccer-[a-z0-9]+(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)+$/.test(item.name))names.add(item.name);
 }
 return [...names].sort();
}
function publish(requested=scopes,options={}){
 const {auditRoot,dir,read,write,clock,log}={...defaults(),...options};
 if(!Array.isArray(requested)||!requested.length||requested.some(s=>!scopes.includes(s)))throw Error('Unknown learning publisher scope');
 const scan=archiveReader(read),all=k=>scan(path.join(auditRoot,k)),only=(k,s)=>scan(path.join(auditRoot,k,s)),multi=(k,ss)=>ss.flatMap(s=>only(k,s)),load=(p,d=null)=>read(path.join(dir,p),d);
 const reports={};
 for(const s of scopes.filter(s=>requested.includes(s))){
  let file,report,summary;
  switch(s){
   case 'production':{
    file='production-policy.json';const L=require('./production-learning.cjs');
    report=L.evaluate(all('predictions').filter(Boolean),all('results').filter(Boolean),load(file),clock());
    summary={adapter:report.adapter,activeScopes:report.activeScopes,scopes:Object.fromEntries(Object.entries(report.scopes).map(([k,v])=>[k,{state:v.state,train:v.validation.train,holdout:v.validation.holdout}]))};break;
   }
   case 'nfl':{
    file='nfl-policy.json';const L=require('./nfl-production-learning.cjs');
    report=L.report(all('predictions'),all('results'),load('nfl-weeks.json',[]),load(file),clock());
    summary={adapter:report.adapter,scoreComparisons:report.scoreComparisons,weeklyCaptures:report.weeklyCaptures,settledWeeks:report.settledWeeks,active:report.activePolicies};break;
   }
   case 'ncaa':{
    file='ncaa-policy.json';const L=require('./ncaa-production-learning.cjs');
    report=L.report(only('predictions','ncaa'),only('results','ncaa'),load(file),clock());
    summary={adapter:report.adapter,comparisons:report.comparisons,activePolicies:report.activePolicies};break;
   }
   case 'soccer':{
    file='soccer-policy.json';const L=require('./soccer-production-learning.cjs'),M=require('../ai-core/soccer-production-learning.js'),ss=soccerArchiveScopes(auditRoot,M.leagues);
    const predictions=multi('predictions',ss),results=multi('results',ss),prior=load(file),now=clock();report=L.report(predictions,results,prior,now);report.context=require('../ai-core/soccer-context.js').report(predictions,results,prior?.context,now);
    const recovery=require('../ai-core/soccer-accuracy-recovery.js').report(predictions,results,now,require('../ai-core/soccer-context.js'),load('soccer-accuracy-recovery.json'));write(path.join(dir,'soccer-accuracy-recovery.json'),recovery);
    write(path.join(dir,'soccer-hybrid-policy.json'),require('./soccer-hybrid-policy.cjs').report(predictions,results,now));
    write(path.join(dir,'soccer-draw-policy.json'),require('./soccer-draw-policy.cjs').report(predictions,results,load('soccer-draw-policy.json'),now));
    summary={adapter:report.adapter,comparisons:report.comparisons,activeLeagues:report.activeLeagues};break;
   }
   case 'individual':{
    file='individual-policy.json';const L=require('./individual-production-learning.cjs');
    const prior=load(file),predictions=multi('predictions',['tennis','ufc']),results=multi('results',['tennis','ufc']),now=clock();report=L.report(predictions,results,prior,now);report.ufcFactors=require('../ai-core/ufc-factor-learning.js').report(predictions,results,prior?.ufcFactors,now);
    summary={adapter:report.adapter,comparisons:report.comparisons,activeProfiles:report.activeProfiles};break;
   }
   case 'selection':{
    file='selection-report.json';const L=require('./selection-learning.cjs');
    report=L.report(scan(path.join(dir,'selection-captures')).filter(Boolean),all('predictions').filter(Boolean),all('results').filter(Boolean),clock(),load(file));
    summary={groups:report.groups,active:report.active};break;
   }
  }
  write(path.join(dir,file),report);reports[s]=report;log(JSON.stringify(summary));
 }
 return reports;
}
function cli(args=process.argv.slice(2)){
 if(!args.length)return publish(['production']); // legacy direct command
 if(args.length===1&&args[0]==='--all')return publish(scopes);
 if(args.length===2&&args[0]==='--scope'&&scopes.includes(args[1]))return publish([args[1]]);
 throw Error('Usage: node scripts/publish-production-learning.cjs [--all | --scope '+scopes.join('|')+']');
}
if(require.main===module)cli();
module.exports={archiveReader,soccerArchiveScopes,publish,cli,scopes};
