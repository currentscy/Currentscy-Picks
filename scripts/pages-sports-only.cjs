'use strict';
// Scrub generated Pages copies only. Never modify the immutable source ledger.
const fs=require('node:fs'),path=require('node:path'),{sportsOnly,prohibited}=require('../dashboard/market-access.js');
const token=/\bKX[A-Z]{2,}[A-Z0-9]*[-"]|"(?:yes_bid_dollars|yes_ask_dollars|no_bid_dollars|no_ask_dollars|ask|eventTicker|ticker)"\s*:\s*[^\sn]/;
const evidence=/"(?:modeledCents|modelEquivalentCents)"\s*:|"(?:marketComparison|quote|market|markets|marketProbability)"\s*:\s*[\[{0-9]|"(?:market_comparison|market_snapshot|market_disagreement)"|kalshi.{0,32}(?:ask|bid|[0-9]+[¢%])/i;
function publish(site){
 const dir=fs.realpathSync(site),root=path.join(dir,'research-ledger');
 if(path.basename(dir)!=='_site'||dir===path.resolve(__dirname,'..'))throw Error('Expected the generated _site directory');
 const audit={checked:0,cleaned:0};
 function scan(folder){
  if(fs.lstatSync(folder).isSymbolicLink())throw Error('Unexpected symlink');
  for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
   const file=path.join(folder,entry.name);
   if(entry.isSymbolicLink())throw Error('Unexpected symlink in Pages artifact');
   if(entry.isDirectory()){scan(file);continue}
   if(!entry.name.endsWith('.json'))continue;
   if(prohibited('/'+path.relative(dir,file),'https://example.org'))throw Error('Dedicated market file in site build: '+entry.name);
   audit.checked++;
   const raw=fs.readFileSync(file,'utf8');
   if(!token.test(raw)&&!evidence.test(raw))continue;
   const data=sportsOnly(JSON.parse(raw));
   const clean=JSON.stringify(data);
   if(token.test(clean))throw Error('Exchange fields remain in '+path.relative(dir,file));
   // Replace the generated file, even when the build used hard links.
   const temp=file+'.filtered';
   fs.writeFileSync(temp,clean+'\n',{flag:'wx'});fs.renameSync(temp,file);audit.cleaned++;
  }
 }
 scan(root);return audit;
}
if(require.main===module)console.log(JSON.stringify(publish(process.argv[2])));
module.exports={publish};
