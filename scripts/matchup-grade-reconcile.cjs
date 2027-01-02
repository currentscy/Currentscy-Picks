'use strict';
const finite=Number.isFinite,ts=Date.parse,Z=require('./nfl-opportunity-validation.cjs');
const resolved=x=>!!x&&['hit','miss'].includes(x.status)&&x.marketSettlement===false&&finite(x.actual)&&finite(ts(x.observedAt));
function mergeLegs(old=[],next=[]){
 const out=old.slice(),counts=new Map();for(const x of next)counts.set(x.key,(counts.get(x.key)||0)+1);
 for(const x of next){if(!x.key||counts.get(x.key)!==1)continue;const i=out.findIndex(y=>y.key===x.key);if(i<0)out.push(x);else if(!resolved(out[i])&&resolved(x))out[i]=x;}return out;
}
function merge(old,next){
 if(!old)return next;
 if(!next||['id','sport','gameId','source'].some(k=>old[k]!==next[k])||!finite(ts(next.observedAt)))return old;
 const legs=mergeLegs(old.legs,next.legs),s=old.selectionShadow,n=next.selectionShadow;
 const shadow=n?.policy==='stress-quality-1.05-v1'&&(!s||s.policy===n.policy)?{policy:n.policy,legs:mergeLegs(s?.legs,n.legs),baselineLegs:mergeLegs(s?.baselineLegs,n.baselineLegs)}:s;
 const merged={...old,legs,...(Array.isArray(next.zeroOpportunityResults)?{zeroOpportunityResults:Z.merge(old.zeroOpportunityResults,next.zeroOpportunityResults)}:{}),...(Array.isArray(next.playerIntelligenceResearch)?{playerIntelligenceResearch:mergeLegs(old.playerIntelligenceResearch,next.playerIntelligenceResearch)}:{}),...(Array.isArray(next.scriptTierResults)?{scriptTierResults:mergeLegs(old.scriptTierResults,next.scriptTierResults)}:{}),...(Array.isArray(next.higherThresholds)?{higherThresholds:mergeLegs(old.higherThresholds,next.higherThresholds)}:{}),...(shadow?{selectionShadow:shadow}:{})};
 return {...merged,observedAt:ts(next.observedAt)>ts(old.observedAt)?next.observedAt:old.observedAt};
}
function complete(b,r){
 if(!r)return false;
 const all=(picks,rows)=>Array.isArray(picks)&&picks.every(p=>{const q=(rows||[]).filter(x=>x.key===p.key);return q.length===1&&resolved(q[0])});
 const s=b.selectionShadow;return all(b.legs,r.legs)&&(!b.higherThresholds||all(b.higherThresholds,r.higherThresholds))&&(!s||all(s.candidateLegs,r.selectionShadow?.legs)&&all(s.baselineLegs||b.legs,r.selectionShadow?.baselineLegs));
}
// Retain one official actual per uncovered archived player/stat group. A single
// verified integer suffices to evaluate every threshold in that frozen ladder.
function scriptGradeRows(b){
 const t=b.scriptTiers,ranked=t?.policy==='shared-script-ranked-player-tiers-v2';
 const rows=new Map((t?.tiers||[]).flatMap(x=>[...(x.legs||[]),...(ranked?x.reserves||[]:[])]).map(x=>[x.key,x]));
 if(!ranked||!Array.isArray(t.displayLadder)||!Array.isArray(t.evaluatedGroups))return [...rows.values()];
 const group=(id,metric)=>JSON.stringify([id,metric]),teams=new Map(),covered=new Set([...rows.values()].map(x=>group(x.playerId,x.metric)));
 for(const x of t.evaluatedGroups){if(!Array.isArray(x)||x.length!==3||![b.awayId,b.homeId].includes(x[0]))continue;
  const k=group(x[1],x[2]);if(!teams.has(k))teams.set(k,new Set());teams.get(k).add(x[0]);}
 for(const x of t.displayLadder){if(!Array.isArray(x)||x.length!==4||typeof x[3]!=='string')continue;
  const [,playerId,metric,encoded]=x,k=group(playerId,metric),team=teams.get(k);
  if(covered.has(k)||team?.size!==1)continue;
  const entry=encoded.split('~').map(v=>v.split('.')).find(a=>a.length===7&&a.every(v=>/^[0-9a-z]+$/.test(v))&&parseInt(a[0],36)>0&&parseInt(a[0],36)<=10000&&['0','1'].includes(a[1]));
  if(!entry)continue;const line=parseInt(entry[0],36),direction=entry[1]==='1'?'under':'over',key=[b.gameId,playerId,metric,line,direction].join(':');
  if(rows.has(key))continue;rows.set(key,{key,gameId:String(b.gameId),playerId,teamId:[...team][0],metric,line,direction});covered.add(k);
 }
 return [...rows.values()];
}
function due(boards,results,now,limit=120){
 const map=new Map(results.map(x=>[x.id,x])),unique=new Map();
 const missing=(picks,grades)=>(picks||[]).some(p=>!(grades||[]).some(g=>g.key===p.key));
 for(const b of boards){
  const k=ts(b.kickoff),r=map.get(b.id),tiers=scriptGradeRows(b),zeroTrials=Z.rows(b);
  if(!finite(k)||k>=now||!(b.legs?.length||b.higherThresholds?.length||b.playerIntelligenceResearch?.length||tiers.length||zeroTrials.length))continue;
  // One bounded recovery window for missing supplementary grades. Explicit
  // unverified participation is not a reason to continuously poll the provider.
  const supplementalMissing=now-k<=24*3600000&&(missing(b.playerIntelligenceResearch,r?.playerIntelligenceResearch)||missing(tiers,r?.scriptTierResults)||missing(zeroTrials,r?.zeroOpportunityResults));
  if(!complete(b,r)||supplementalMissing)unique.set(b.id,b);
 }
 const rows=[...unique.values()],recent=rows.filter(b=>now-ts(b.kickoff)<=24*3600000).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)),older=rows.filter(b=>now-ts(b.kickoff)>24*3600000).sort((a,b)=>Number(map.has(a.id))-Number(map.has(b.id))||(ts(map.get(a.id)?.observedAt)||ts(a.kickoff))-(ts(map.get(b.id)?.observedAt)||ts(b.kickoff)));const first=recent.slice(0,Math.ceil(limit*0.7)),backlog=older.slice(0,limit-first.length);return [...first,...backlog,...recent.slice(first.length)].slice(0,limit);
}
function coverage(boards,results,now){
 const map=new Map(results.map(x=>[x.id,x])),sports={};
 for(const b of boards){if(!b.legs?.length||!finite(ts(b.kickoff))||ts(b.kickoff)+3*3600000>=now)continue;const x=sports[b.sport]||={boards:0,completeBoards:0,missingBoards:0,legs:0,resolved:0,unverified:0,missing:0,overdueFixtures:[]};x.boards++;const r=map.get(b.id);if(!r)x.missingBoards++;if(complete(b,r))x.completeBoards++;
  const pending=[];
  for(const p of b.legs){x.legs++;const q=(r?.legs||[]).filter(v=>v.key===p.key);if(q.length===1&&resolved(q[0]))x.resolved++;else {if(q.length)x.unverified++;else x.missing++;pending.push({key:p.key,playerId:p.playerId||null,metric:p.metric||null,line:p.line??null,direction:p.direction||null,state:q.length>1?'conflicting_records':q.length?'unverified':'missing',reason:q.length===1?q[0].reason||null:null});}}
  if(pending.length)x.overdueFixtures.push({boardId:b.id,gameId:b.gameId,kickoff:b.kickoff,observedAt:r?.observedAt||null,pending});
 }return sports;
}
module.exports={merge,complete,due,coverage,resolved,scriptGradeRows};

