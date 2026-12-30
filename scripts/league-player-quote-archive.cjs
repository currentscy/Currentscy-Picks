/* First independently verified pregame quote for each frozen league-board leg.
 * The original capture quote is immutable; later observations are separate. */
const fs=require('node:fs'),path=require('node:path'),B=require('../dashboard/basketball-picks.js'),D=require('../dashboard/basketball-data.js'),M=require('../dashboard/nfl-market-compare.js'),K=require('./kalshi-contract-audit.cjs');
const ts=Date.parse,read=p=>{try{return JSON.parse(fs.readFileSync(p,'utf8'))}catch{return null}};
function eligible(p,b,now){return !!p.key&&Number.isFinite(ts(p.date))&&now<ts(p.date)&&ts(b.capturedAt)<=now}
async function collect(){return 0}
// The original top ten can be concentrated in just a few games. Check
// exact contracts from other qualified fixtures before the parlay is frozen.
async function verifySlate(ranking,inspect,verify){
 const DP=require('../dashboard/dynamic-parlay.js'),rows=new Map(),candidates=new Map();
 const remember=p=>{
  const key=DP.key(p);
  if(!rows.has(key))rows.set(key,{p,...inspect(p)});
  return rows.get(key);
 };
 const picks=ranking.picks.map(remember);
 for(const p of ranking.pool||[]){
  if(!DP.qualifies(p,DP.TIERS[0],'league'))continue;
  const row=remember(p);
  if(!row.quote||picks.includes(row))continue;
  const group=candidates.get(p.gameId)||[];
  if(group.length<2)group.push(row);
  candidates.set(p.gameId,group);
 }
 const all=[...picks];
 for(let i=0;i<2;i++)for(const group of candidates.values())if(group[i]&&all.length<32)all.push(group[i]);
 const details=new Map();
 for(let i=0;i<all.length;i+=4)await Promise.all(all.slice(i,i+4).map(async ({p,quote:seed,state})=>{
  let quote=null,marketStatus=state||'no_exact_market';
  if(seed)try{quote=await verify(p,seed);marketStatus=quote?'verified':'detail_rejected'}catch{marketStatus='detail_source_unavailable'}
  details.set(DP.key(p),{...p,quote:quote||null,marketStatus});
 }));
 return {picks:picks.map(({p})=>details.get(DP.key(p))),verified:[...details.values()].filter(p=>p.quote)};
}
module.exports={collect,eligible,verifySlate};
