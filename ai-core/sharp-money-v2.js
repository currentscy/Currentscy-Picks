/* Phase 4: independent statistical card research.
 * No market inputs, assumed independence, execution, or guaranteed outcomes. */
(function(root){'use strict';
const I=root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('./player-intelligence-v647.js'):null),ML=root.CurrentscyMarginLearning||(typeof require==='function'?require('./margin-learning.js'):null);
const VERSION='sharp-money-v2',RULE='sharp-v2-statistical-qualification',finite=Number.isFinite,ts=Date.parse;
const key=p=>[p.gameId,p.playerId,p.metric,p.line??p.threshold,p.direction||'over'].join(':');
const pval=x=>finite(x)&&x>=0&&x<=1,close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<1e-8;
const sum=a=>a.reduce((s,x)=>s+x,0),bounds=a=>({lower:Math.max(0,sum(a)-a.length+1),upper:Math.min(...a)});
function forecast(p,x,at){
 const t=ts(x?.capturedAt),kick=ts(x?.kickoff),d=p.direction||'over';
 if(!I||!x||x.version!==I.VERSION||!p.gameId||!p.playerId||!p.teamId||x.gameId!==String(p.gameId)||x.metric!==p.metric||x.line!==(p.line??p.threshold)||x.direction!==d||
 (x.playerId!=null||x.teamId!=null)&&(String(x.playerId)!==String(p.playerId)||String(x.teamId)!==String(p.teamId))||x.milestones!=null&&!I.ladderValid(x)||x.mode!=='threshold'||x.scenarioReplay!=null&&!I.validScenarioReplay(x.scenarioReplay)||!finite(at)||!finite(t)||t>at||at-t>2*3600000||!(kick>at)||p.date&&ts(p.date)!==kick||
 !Number.isInteger(x.sample)||x.sample<8||x.sample>40||!['over','under'].includes(d)||!['recency-only','bounded-context-replay','bounded-context-replay-adaptive-v1','bounded-context-tactical-v1','bounded-context-tactical-adaptive-v1'].includes(x.method)||
 !I.probabilitySummaryValid(x))return false;
 return true;
}
function qualified(x){return !!(x?.availabilityVerified===true&&x.roleStable===true&&x.contextVerified===true&&['bounded-context-replay','bounded-context-replay-adaptive-v1','bounded-context-tactical-v1','bounded-context-tactical-adaptive-v1'].includes(x.method)&&x.sample>=10&&x.enhancedProbability>=.85&&x.estimatedEdge>0&&x.stressProbability>=.80&&x.stressProbability>x.baselineProbability&&x.historicalInterval[0]>=.45)}
function countsFor(rows,historyFor,at){
 if(rows.length<2||new Set(rows.map(p=>String(p.gameId))).size!==1)return null;
 const maps=rows.map(p=>new Map(I.cleanRows(historyFor(p),p.metric,p.gameId,p.intelligence.kickoff,at).map(r=>[r.gameId,r])));
 const counts=Array(2**rows.length).fill(0);
 for(const [id,r] of maps[0]){
  const v=maps.map(m=>m.get(id));if(v.some(x=>!x||x.date!==r.date))continue;
  const mask=v.reduce((a,x,i)=>a|((rows[i].direction==='under'?x.value<rows[i].intelligence.line:x.value>=rows[i].intelligence.line)?1<<i:0),0);
  counts[mask]++;
 }
 return usableCounts(counts,rows.length)?counts:null;
}
function usableCounts(c,n){return Array.isArray(c)&&c.length===2**n&&c.every(v=>Number.isInteger(v)&&v>=0&&v<=40)&&sum(c)>=(n===3?12:8)&&sum(c)<=40&&Array.from({length:n},(_,i)=>{const h=sum(c.map((v,j)=>j&(1<<i)?v:0));return h>0&&h<sum(c)}).every(Boolean)}
// Positive pseudo-counts shrink sparse dependence. Iterative proportional
// fitting uses the SAME observed dependence structure for both marginals.
function fit(c,m){
 const n=m.length,den=sum(c)+c.length*.5,w=c.map(v=>(v+.5)/den);
 if(m.some(x=>!pval(x)||x<=0||x>=1))return null;
 for(let t=0;t<100;t++){
  for(let i=0;i<n;i++){
   const hit=sum(w.map((v,j)=>j&(1<<i)?v:0));if(hit<=0||hit>=1)return null;
   for(let j=0;j<w.length;j++)w[j]*=j&(1<<i)?m[i]/hit:(1-m[i])/(1-hit);
  }
  if(m.every((v,i)=>Math.abs(v-sum(w.map((x,j)=>j&(1<<i)?x:0)))<1e-9))return w.at(-1);
 }
 return null;
}
function correlations(c,n){
 const total=sum(c),out=[];
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
  const a=sum(c.map((v,k)=>k&(1<<i)?v:0))/total,b=sum(c.map((v,k)=>k&(1<<j)?v:0))/total,h=sum(c.map((v,k)=>(k&(1<<i))&&(k&(1<<j))?v:0))/total;
  out.push({a:i,b:j,phi:(h-a*b)/Math.sqrt(a*(1-a)*b*(1-b))});
 }return out;
}
function jointModel(xs,counts=null){
 if(!Array.isArray(xs)||xs.length<1||xs.length>3)return null;
 const n=xs.length,paired=n>1&&usableCounts(counts,n),make=m=>{
  const b=bounds(m),v=n===1?m[0]:paired?fit(counts,m):null;
  return {...b,estimate:v===null?null:Math.min(b.upper,Math.max(b.lower,v))};
 };
 const baseline=make(xs.map(x=>x.baselineProbability)),enhanced=make(xs.map(x=>x.enhancedProbability)),stress=make(xs.map(x=>x.stressProbability));
 const modeled=paired&&[baseline,enhanced,stress].every(x=>x.estimate!==null);
 if(paired&&!modeled)return jointModel(xs,null);
 return {method:n===1?'single':modeled?'paired-empirical-ipf':'dependence-unknown-bounds',baseline,enhanced,stress,edge:{estimate:enhanced.estimate===null?null:enhanced.estimate-baseline.estimate,conservative:stress.lower-baseline.upper},sample:modeled?sum(counts):null,counts:modeled?counts:null,correlations:modeled?correlations(counts,n):[]};
}
const passes=m=>!!(m&&m.enhanced.lower>=.85&&m.stress.lower>=.80&&m.edge.conservative>0);
function groupKey(kind,xs,m){return [xs[0].sport,kind,xs.length,m.method,...(xs.some(x=>x.method?.startsWith('bounded-context-tactical'))?['tactical']:[])].join('|')}
function elite(kind,xs,m,report,at){
 if(!passes(m)||xs.some(x=>!x.elite?.stars))return {stars:0,status:'unvalidated or below elite qualification'};
 if(xs.length===1)return {...xs[0].elite};
 if(m.enhanced.estimate===null||report?.version!==VERSION||!finite(ts(report.generatedAt))||ts(report.generatedAt)>at||at-ts(report.generatedAt)>72*3600000)return {stars:0,status:'awaiting prospective joint validation'};
 const g=report.groups?.[groupKey(kind,xs,m)];
 if(!g||!finite(ts(g.through))||ts(g.through)>ts(report.generatedAt)||!Number.isInteger(g.n)||g.n<60||!Number.isInteger(g.hits)||g.hits<5||g.n-g.hits<5||
 ![g.baselineBrier,g.enhancedBrier,g.baselineLogLoss,g.enhancedLogLoss,g.ece].every(v=>finite(v)&&v>=0)||g.baselineBrier-g.enhancedBrier<.002||g.enhancedLogLoss>g.baselineLogLoss||g.ece>.08)return {stars:0,status:'awaiting prospective joint validation'};
 for(const t of I.TIERS){
  const b=g.tiers?.[t.stars];
  if(xs.every(x=>x.elite.stars>=t.stars)&&m.enhanced.lower>=t.p&&m.edge.conservative>=t.edge&&m.stress.lower>=t.stress&&b?.n>=30&&Number.isInteger(b.hits)&&b.hits<=b.n&&b.hits/b.n>=t.p&&pval(b.average)&&b.average>=t.p&&Math.abs(b.average-b.hits/b.n)<=.06&&I.interval(b.hits/b.n,b.n)[0]>=t.lower)
   return {stars:t.stars,status:'validated joint model evidence',validationSample:b.n,validationThrough:g.through};
 }
 return {stars:0,status:'below joint elite qualification'};
}
const verifiedIdentity=p=>!!(p?.gameId&&p.playerId&&p.teamId&&p.metric&&Number.isInteger(p.line??p.threshold)&&(p.line??p.threshold)>0&&['over','under'].includes(p.direction||'over')&&Number.isInteger(p.hit)&&Number.isInteger(p.sample)&&p.hit>=0&&p.hit<=p.sample&&p.sample>=7&&!p.questionable&&!p.questionableThisWeek&&p.injuryVerified!==false);
function compatibleIdentity(a,b,kind){
 if(kind==='league')return String(a.gameId)!==String(b.gameId)&&String(a.playerId)!==String(b.playerId);
 if(String(a.gameId)!==String(b.gameId))return false;
 if(String(a.playerId)!==String(b.playerId))return true;
 return String(a.teamId)===String(b.teamId)&&a.metric!==b.metric&&!(a.metric==='pra'&&['pts','reb','ast'].includes(b.metric)||b.metric==='pra'&&['pts','reb','ast'].includes(a.metric));
}
function select(pool,{kind='league',max=3,now=Date.now(),forecastFor=p=>p.intelligence,historyFor=p=>p.matchupInputs?.datedValues,compatible=()=>true,fallback=()=>null,validation=null}={}){
 if(!['matchup','league'].includes(kind))throw Error('Invalid statistical card kind');
 const all=new Map(),bad=new Set(),limit=Math.min(3,Math.max(0,Math.floor(max)));
 for(const p of pool||[]){
  if(!verifiedIdentity(p)||!(ts(p.date)>now))continue;
  const x=forecastFor(p),{quote,market,gap,priceGap,marketRank,marketRankScore,marketProbability,...clean}=p,row={...clean,line:p.line??p.threshold,direction:p.direction||'over',quote:null,market:null,gap:null,intelligence:forecast(p,x,now)?x:null};
  const k=key(row),old=all.get(k);
  if(old&&(String(old.teamId)!==String(row.teamId)||old.hit!==row.hit||old.sample!==row.sample||JSON.stringify(old.intelligence)!==JSON.stringify(row.intelligence)))bad.add(k);
  else if(!old)all.set(k,row);
 }
 const candidates=[...all].filter(([k])=>!bad.has(k)).map(([,p])=>p),ordered=candidates.filter(p=>qualified(p.intelligence)).sort((a,b)=>b.intelligence.enhancedProbability-a.intelligence.enhancedProbability||b.intelligence.estimatedEdge-a.intelligence.estimatedEdge||key(a).localeCompare(key(b)));
 const viable=new Set();let best=null,bestSingle=null;
 function consider(rows){
  if(rows.length>limit||!rows.every((a,i)=>rows.slice(i+1).every(b=>compatibleIdentity(a,b,kind)&&compatible(a,b,rows.length))))return;
  const xs=rows.map(p=>p.intelligence),counts=countsFor(rows,historyFor,now),m=jointModel(xs,counts);if(!passes(m)||new Set(rows.map(p=>String(p.playerId))).size<rows.length&&(!counts||rows.length>2))return;
  viable.add(rows.length);const e=elite(kind,xs,m,validation,now),score=m.enhanced.lower;
  // Prioritize reliability; a larger card must not sacrifice probability.
  const candidate={rows,m,elite:e,score};
  if(rows.length===1){if(!bestSingle||score>bestSingle.score+1e-8||close(score,bestSingle.score)&&e.stars>bestSingle.elite.stars)bestSingle=candidate;best=bestSingle;return;}
  // A multi-leg alternative may be retained only with comparably high conservative
  // reliability and materially stronger conservative model improvement; do not add legs just to meet a quota.
  if(!bestSingle||score<.90||score<bestSingle.score-.02||m.edge.conservative<bestSingle.m.edge.conservative+.005||e.stars<bestSingle.elite.stars)return;
  if(best===bestSingle||m.edge.conservative>best.m.edge.conservative+1e-8||close(m.edge.conservative,best.m.edge.conservative)&&score>best.score)best=candidate;
 }
 // A bounded deterministic search avoids cubic scanning across whole leagues.
 const top=ordered.slice(0,24);
 if(limit>0)for(const p of ordered)consider([p]);
 if(limit>1)for(let i=0;i<top.length;i++)for(let j=i+1;j<top.length;j++){
  consider([top[i],top[j]]);if(limit>2)for(let k=j+1;k<top.length;k++)consider([top[i],top[j],top[k]]);
 }
 let legs=best?.rows||[],status=best?'research-ready':'insufficient-qualified-legs',m=best?.m||null,e=best?.elite||{stars:0,status:'unqualified research'};
 if(!best&&limit){const f=fallback(candidates),row=f&&candidates.find(p=>key(p)===key(f));if(row){legs=[row];status='ordinary-research';if(row.intelligence)m=jointModel([row.intelligence]);}}
 const w=!legs.length?candidates.sort((a,b)=>b.hit/b.sample-a.hit/a.sample||key(a).localeCompare(key(b)))[0]:null;
 return {policy:VERSION,evidenceMode:'sports-v5.1',selectionRule:RULE,kind,status,legCount:legs.length,tier:status==='ordinary-research'?'Conservative research single':legs.length===1?'Statistical single':legs.length===2?'Statistical double':legs.length===3?'Statistical triple':null,keys:legs.map(key),legs,
  targetLegs:null,preferredMinimum:null,viableSizes:[...viable].sort(),qualifiedCandidates:ordered.length,thresholds:legs.length?{historical:.70,recent:.80,stress:kind==='matchup'?.80:null,rankTolerance:0}:null,
  capturedAt:new Date(now).toISOString(),jointModel:m,elite:e,watchlist:w?{key:key(w),name:String(w.name||'Player '+w.playerId).slice(0,120),label:String(w.label||w.metric).slice(0,120),hit:w.hit,sample:w.sample,status:'unqualified-watchlist'}:null,
  jointEvidence:null,calibrated:false,jointProbability:null,combinedPrice:null,expectedValue:null,marketStatus:'combo-price-and-fees-unverified'};
}
function valid(b,legs){
 if(!b||b.policy!==VERSION||b.selectionRule!==RULE||b.evidenceMode!=='sports-v5.1'||!['matchup','league'].includes(b.kind)||!Array.isArray(legs)||legs.length>3||b.legCount!==legs.length||JSON.stringify(b.keys)!==JSON.stringify(legs.map(key))||new Set(b.keys).size!==legs.length||
 b.targetLegs!==null||b.preferredMinimum!==null||b.calibrated!==false||b.jointProbability!==null||b.combinedPrice!==null||b.expectedValue!==null||b.marketStatus!=='combo-price-and-fees-unverified'||b.jointEvidence!==null||!finite(ts(b.capturedAt))||
 !Number.isInteger(b.qualifiedCandidates)||b.qualifiedCandidates<0||!Array.isArray(b.viableSizes)||b.viableSizes.some((n,i)=>!Number.isInteger(n)||n<1||n>3||i&&n<=b.viableSizes[i-1])||!Number.isInteger(b.elite?.stars)||b.elite.stars<0||b.elite.stars>3)return false;
 if(!legs.length)return b.status==='insufficient-qualified-legs'&&b.tier===null&&b.thresholds===null&&b.jointModel===null&&b.elite.stars===0&&!b.viableSizes.length&&(b.watchlist===null||b.watchlist?.status==='unqualified-watchlist'&&typeof b.watchlist.key==='string'&&typeof b.watchlist.name==='string'&&typeof b.watchlist.label==='string'&&Number.isInteger(b.watchlist.hit)&&Number.isInteger(b.watchlist.sample)&&b.watchlist.hit>=0&&b.watchlist.hit<=b.watchlist.sample);
 if(b.watchlist!==null||legs.some(p=>!verifiedIdentity(p)||p.market!=null||p.quote!=null)||!legs.every((a,i)=>legs.slice(i+1).every(c=>compatibleIdentity(a,c,b.kind)))||new Set(legs.map(p=>String(p.gameId))).size!==(b.kind==='matchup'?1:legs.length))return false;
 if(b.thresholds?.historical!==.70||b.thresholds?.recent!==.80||b.thresholds?.stress!==(b.kind==='matchup'?.80:null)||b.thresholds?.rankTolerance!==0)return false;
 const xs=legs.map(p=>p.intelligence),at=ts(b.capturedAt),has=legs.every((p,i)=>forecast(p,xs[i],at)),m=has?jointModel(xs,b.kind==='matchup'?b.jointModel?.counts:null):null;
 if(JSON.stringify(m)!==JSON.stringify(b.jointModel)||new Set(legs.map(p=>String(p.playerId))).size<legs.length&&(!m?.counts||legs.length>2))return false;
 if(b.status==='ordinary-research')return legs.length===1&&b.tier==='Conservative research single'&&b.elite.stars===0&&!b.viableSizes.length;
 if(b.status!=='research-ready'||b.qualifiedCandidates<legs.length||!b.viableSizes.includes(legs.length)||!has||!xs.every(qualified)||!passes(m)||b.tier!==['','Statistical single','Statistical double','Statistical triple'][legs.length])return false;
 if(b.elite.stars){const t=I.TIERS.find(x=>x.stars===b.elite.stars);if(!t||!xs.every(x=>x.elite?.stars>=t.stars)||b.elite.validationSample<30||!finite(ts(b.elite.validationThrough))||ts(b.elite.validationThrough)>at||m.enhanced.lower<t.p||m.stress.lower<t.stress||(legs.length===1?m.edge.estimate:m.edge.conservative)<t.edge)return false;}
 return true;
}
// Fixed owner-requested tiers. The existing player intelligence supplies
// prospective evidence; no odds/quote, implied value or market ranking is read.
const SCRIPT_TIERS=[{id:'conservative',label:'Conservative',target:10,minimum:.95,stress:.90,stars:3},{id:'moderate',label:'Moderate',target:5,minimum:.85,stress:.80,stars:1},{id:'aggressive',label:'Aggressive',target:3,minimum:.80,stress:.75,stars:0}];
function scriptTiers(pool,{script,now=Date.now(),forecastFor=p=>p.intelligence,compatible=()=>true,validation=null,adaptiveReport=null}={}){
 if(!script||script.policy!=='shared-game-script-v1'||!['nfl','nba'].includes(script.scope)||!(ts(script.kickoff)>now)||!finite(script.score?.margin))return null;
 const candidates=new Map(),bad=new Set();
 for(const p of pool||[]){
  if(!verifiedIdentity(p)||String(p.gameId)!==script.gameId||ts(p.date)!==ts(script.kickoff)||![script.awayId,script.homeId].includes(String(p.teamId)))continue;
  const margin=String(p.teamId)===script.awayId?script.score.margin:-script.score.margin;
  if(!close(p.matchupInputs?.margin,margin)||!finite(p.context?.projectedMean)||p.context.projectedMean<0)continue;
  const x=forecastFor(p);if(!forecast(p,x,now)||String(x.playerId)!==String(p.playerId)||String(x.teamId)!==String(p.teamId)||x.sport!==script.scope||!x.availabilityVerified||!x.roleStable||!x.contextVerified||x.validationStatus!=='prospectively evaluated model'||!I.validationFor(x,validation,now)||x.estimatedEdge<=0)continue;
  const k=key(p),row={key:k,gameId:String(p.gameId),date:p.date,playerId:String(p.playerId),teamId:String(p.teamId),metric:p.metric,line:p.line??p.threshold,direction:p.direction||'over',name:p.name||'Player',label:p.label||p.metric,modelProbability:x.enhancedProbability,stressProbability:x.stressProbability,projectedMean:p.context.projectedMean,scriptMargin:margin,sample:x.sample,validationStatus:x.validationStatus,stars:x.elite?.stars||0};
  const hit=p.direction==='under'?row.projectedMean<row.line:row.projectedMean>=row.line;
  if(!hit)continue;
  if(candidates.has(k)&&JSON.stringify(candidates.get(k).row)!==JSON.stringify(row))bad.add(k);
  else if(!candidates.has(k))candidates.set(k,{row,p});
 }
 const rows=[...candidates].filter(([k])=>!bad.has(k)).map(([,x])=>x).sort((a,b)=>b.row.modelProbability-a.row.modelProbability||b.row.stressProbability-a.row.stressProbability||a.row.key.localeCompare(b.row.key));
 const tiers=SCRIPT_TIERS.map(t=>{
  const qualified=rows.filter(({row:r})=>r.modelProbability>=t.minimum&&r.stressProbability>=t.stress&&r.stars>=t.stars),chosen=[],players=new Set();
  for(const p of qualified){if(players.has(p.row.playerId)||!chosen.every(q=>compatible(q.p,p.p)))continue;chosen.push(p);players.add(p.row.playerId);if(chosen.length===t.target)break}
  const complete=chosen.length===t.target,reserves=[];
  // Independently ordered, compatible contingency targets. Catalog availability is not read here.
  for(const p of qualified){if(players.has(p.row.playerId)||!chosen.every(q=>compatible(q.p,p.p))||!reserves.every(q=>compatible(q.p,p.p)))continue;reserves.push(p);players.add(p.row.playerId);if(reserves.length===Math.min(t.target,5))break}
  // Unfilled cards never pretend partial evidence is an executable parlay.
  return {...t,status:complete?'qualified':'insufficient-evidence',qualified:chosen.length,legs:chosen.map(x=>x.row),reserves:reserves.map(x=>x.row),jointProbability:null,impliedComparison:'unavailable-independent-model-only'};
 });
 return {policy:'shared-script-player-tiers-v1',fixtureKey:script.fixtureKey,scope:script.scope,gameId:script.gameId,kickoff:script.kickoff,capturedAt:new Date(now).toISOString(),score:{...script.score},winnerSide:script.winnerSide,tiers};
}
// Rank individual sports-only threshold forecasts, even before prospective calibration.
// Qualification remains a separate fact. The forecast engine and frozen game script
// are never changed by grouping or by the isolated exchange catalog.
const RANKED_SCRIPT_POLICY='shared-script-ranked-player-tiers-v2';
const distinctMetric=(a,b)=>a.playerId!==b.playerId||a.metric!==b.metric&&!(a.metric==='pra'&&['pts','reb','ast'].includes(b.metric)||b.metric==='pra'&&['pts','reb','ast'].includes(a.metric));
const catalogReserveLimit=t=>3*t.target;
const rankScriptRow=(a,b)=>b.modelProbability-a.modelProbability||b.stressProbability-a.stressProbability||b.sample-a.sample||a.key.localeCompare(b.key);
// Target bands are model-only and do not consult an exchange. A moderate
// estimate above 90% is an out-of-band fallback, not a moderate match.
// Aggressive tiers prioritize the closest supported estimate to 80%.
function rankedTierOrder(a,b,tier,previous=new Set(),mode='exact'){
 const band=tier==='conservative'?[.95,1]:tier==='moderate'?[.85,.90]:[.80,.85];
 const status=r=>r.modelProbability<band[0]?2:r.modelProbability>band[1]||tier==='aggressive'&&r.modelProbability===band[1]?1:0;
 const distance=r=>tier==='aggressive'?Math.abs(r.modelProbability-.80):r.modelProbability>band[1]?r.modelProbability-band[1]:r.modelProbability<band[0]?band[0]-r.modelProbability:0;
 const buffered=mode==='bucket'&&status(a)===0&&status(b)===0,buffer=ML?.tierBufferOrder(a,b,tier)||0,bandOrder=buffered?(tier==='aggressive'?Math.floor(a.modelProbability*100)-Math.floor(b.modelProbability*100):Math.floor(b.modelProbability*100)-Math.floor(a.modelProbability*100))||Math.floor(b.stressProbability*100)-Math.floor(a.stressProbability*100)||buffer:0;
 return status(a)-status(b)||Number(previous.has(a.key))-Number(previous.has(b.key))||bandOrder||distance(a)-distance(b)||b.modelProbability-a.modelProbability||b.stressProbability-a.stressProbability||buffer||b.sample-a.sample||rankScriptRow(a,b);
}
function scriptRankedTiers(pool,{script,now=Date.now(),forecastFor=p=>p.intelligence,compatible=()=>true,validation=null,adaptiveReport=null}={}){
 if(!script||script.policy!=='shared-game-script-v1'||!['nfl','nba'].includes(script.scope)||!(ts(script.kickoff)>now)||!finite(script.score?.margin))return null;
 const candidates=new Map(),bad=new Set();
 for(const p of pool||[]){
  if(!verifiedIdentity(p)||typeof p.name!=='string'||!p.name.trim()||String(p.gameId)!==script.gameId||ts(p.date)!==ts(script.kickoff)||![script.awayId,script.homeId].includes(String(p.teamId)))continue;
  const margin=String(p.teamId)===script.awayId?script.score.margin:-script.score.margin,c=p.context;
  if(!close(p.matchupInputs?.margin,margin)||!finite(c?.projectedMean)||c.projectedMean<0)continue;
  const x=forecastFor(p);if(!forecast(p,x,now)||String(x.playerId)!==String(p.playerId)||String(x.teamId)!==String(p.teamId)||x.sport!==script.scope||!x.availabilityVerified||!x.roleStable||!x.contextVerified||x.method==='recency-only'||x.enhancedProbability<.5)continue;
  const line=p.line??p.threshold,direction=p.direction||'over';if(!(direction==='under'?c.projectedMean<line:c.projectedMean>=line))continue;
  const calibrated=x.validationStatus==='prospectively evaluated model'&&!!I.validationFor(x,validation,now),k=key(p);
  const basis={method:x.method,script:typeof c.scriptText==='string'?c.scriptText.slice(0,200):'Context-adjusted matchup scenario',opponent:finite(c.opponent)?c.opponent:null,workload:finite(c.workload)?c.workload:null,gameState:finite(c.script)?c.script:null,...(finite(c.coachingAdjustment)&&c.coachingTrial?.opponentResponses?.length>1?{counterResponse:c.coachingAdjustment}:{}),...(Array.isArray(x.scenarioReplay)&&I.validScenarioReplay(x.scenarioReplay)?{scenarioReplay:x.scenarioReplay}:{} )};
  const row={key:k,gameId:String(p.gameId),date:p.date,playerId:String(p.playerId),teamId:String(p.teamId),metric:p.metric,line,direction,name:p.name||'Player',label:p.label||p.metric,modelProbability:x.enhancedProbability,stressProbability:x.stressProbability,projectedMean:c.projectedMean,scriptMargin:margin,sample:x.sample,validationStatus:calibrated?'prospectively evaluated model':'unvalidated estimate',stars:calibrated?x.elite?.stars||0:0,basis};
  if(candidates.has(k)&&JSON.stringify(candidates.get(k).row)!==JSON.stringify(row))bad.add(k);
  else if(!candidates.has(k))candidates.set(k,{row,p});
 }
 const rows=[...candidates].filter(([k])=>!bad.has(k)).map(([,x])=>x).sort((a,b)=>rankScriptRow(a.row,b.row));
 const previous=new Set(),choices=[];
 const tiers=SCRIPT_TIERS.map(t=>{
  const mode=ML?.tierMode(adaptiveReport,script.scope,t.id,now)||'exact',ordered=rows.slice().sort((a,b)=>rankedTierOrder(a.row,b.row,t.id,previous,mode)),chosen=[],reserves=[];
  const compatibleWith=(p,others)=>others.filter(q=>q.row.playerId===p.row.playerId).length<2&&others.every(q=>distinctMetric(q.row,p.row)&&compatible(q.p,p.p));
  // A player may contribute distinct, non-overlapping statistics. Never duplicate
  // a threshold family, its opposite, or PRA alongside its components.
  for(const p of ordered){if(chosen.some(q=>q.row.key===p.row.key)||!compatibleWith(p,chosen))continue;chosen.push(p);if(chosen.length===t.target)break}
  // Reserves are mutually exclusive options, not additional legs. Build them
  // entirely from the sports ladder before any catalog exists. Each must fit
  // at least one specific primary slot; only one variant can replace that slot.
  const availableReserve=p=>!chosen.some(q=>q.row.key===p.row.key)&&!reserves.some(q=>q.row.key===p.row.key);
  const addReserve=p=>{if(!p||!availableReserve(p)||reserves.length>=catalogReserveLimit(t))return false;
   const replaceKeys=chosen.filter(q=>compatibleWith(p,chosen.filter(z=>z!==q))).map(q=>q.row.key);
   if(!replaceKeys.length)return false;reserves.push({...p,row:{...p.row,replaceKeys}});return true};
  // Give every selected player/stat an independent alternate on each side,
  // so an unavailable extreme does not hide another well-supported outcome.
  for(const direction of ['opposite','same'])for(const q of chosen){
   const variants=ordered.filter(p=>availableReserve(p)&&p.row.playerId===q.row.playerId&&p.row.metric===q.row.metric&&(direction==='opposite'?p.row.direction!==q.row.direction:p.row.direction===q.row.direction));
   variants.sort((a,b)=>rankedTierOrder(a.row,b.row,t.id,previous,mode)||Math.abs(a.row.line-a.row.projectedMean)-Math.abs(b.row.line-b.row.projectedMean));
   for(const p of variants){if(addReserve(p))break}
  }
  // Fill remaining capacity with diverse independent alternatives. The same
  // player/stat can supply alternatives, but never two legs in one displayed tier.
  for(const p of ordered){if(reserves.length>=catalogReserveLimit(t))break;if(reserves.some(q=>q.row.playerId===p.row.playerId&&q.row.metric===p.row.metric))continue;addReserve(p)}
  for(const p of ordered){if(reserves.length>=catalogReserveLimit(t))break;addReserve(p)}
  choices.push(chosen);
  for(const x of chosen)previous.add(x.row.key);
  const legs=chosen.map(x=>x.row).sort(rankScriptRow),alternatives=reserves.map(x=>x.row).sort(rankScriptRow);
  const qualified=legs.filter(r=>r.validationStatus==='prospectively evaluated model'&&r.modelProbability>=t.minimum&&r.stressProbability>=t.stress&&r.stars>=t.stars).length;
  return {...t,status:legs.length===t.target?'ranked-research':'partial-research',qualified,legs,reserves:alternatives,jointProbability:null,impliedComparison:'unavailable-independent-model-only'};
 });
 // Compact, sports-only display ladder: one estimate per independently
 // evaluated threshold, grouped by player/stat; slot masks were derived from
 // the same compatibility function before any catalog request is permitted.
 const groups=new Map();
 for(const p of rows){const r=p.row,masks=choices.map(chosen=>chosen.reduce((mask,q,i)=>{const others=chosen.filter(z=>z!==q);return others.filter(z=>z.row.playerId===r.playerId).length<2&&others.every(z=>distinctMetric(z.row,r)&&compatible(z.p,p.p))?mask|(1<<i):mask},0));if(!masks.some(Boolean))continue;
  const k=JSON.stringify([r.name,r.playerId,r.metric]),g=groups.get(k)||{head:[r.name,r.playerId,r.metric],entries:[]};
  g.entries.push([r.line,r.direction==='under'?1:0,Math.round(r.modelProbability*10000),r.validationStatus==='prospectively evaluated model'?1:0,...masks].map(n=>n.toString(36)).join('.'));groups.set(k,g);
 }
 // When the frame URL is bounded, distribute the available threshold
 // slots across all players/stat families before filling additional lines.
 // The underlying complete engine evaluation stays independent of this budget.
 const packedGroups=[...groups.values()].slice(0,100).map(g=>({head:g.head,entries:g.entries,kept:[]}));let encodedLength=0;
 for(let i=0;i<Math.max(0,...packedGroups.map(g=>g.entries.length));i++)for(const g of packedGroups){const entry=g.entries[i];if(!entry)continue;const cost=g.kept.length?encodeURIComponent('~'+entry).length:encodeURIComponent(JSON.stringify([...g.head,entry])).length+3;if(encodedLength+cost>9400)continue;g.kept.push(entry);encodedLength+=cost;}
 const displayLadder=packedGroups.filter(g=>g.kept.length).map(g=>[...g.head,g.kept.join('~')]);
 const evaluatedGroups=[...new Map(rows.map(({row:r})=>[r.teamId+'|'+r.playerId+'|'+r.metric,[r.teamId,r.playerId,r.metric]])).values()];
 return {policy:RANKED_SCRIPT_POLICY,fixtureKey:script.fixtureKey,scope:script.scope,gameId:script.gameId,kickoff:script.kickoff,capturedAt:new Date(now).toISOString(),score:{...script.score},winnerSide:script.winnerSide,tiers,displayLadder,evaluatedGroups};
}
function validRankedScriptTiers(b,script,at){
 if(!b||!script||b.policy!==RANKED_SCRIPT_POLICY||b.fixtureKey!==script.fixtureKey||b.scope!==script.scope||b.gameId!==script.gameId||ts(b.kickoff)!==ts(script.kickoff)||b.winnerSide!==script.winnerSide||b.score?.away!==script.score.away||b.score?.home!==script.score.home||!finite(ts(b.capturedAt))||ts(b.capturedAt)>at||ts(b.capturedAt)>=ts(b.kickoff)||!Array.isArray(b.tiers)||b.tiers.length!==3)return false;
 if(b.evaluatedGroups!==undefined&&(!Array.isArray(b.evaluatedGroups)||b.evaluatedGroups.length>400||new Set(b.evaluatedGroups.map(x=>JSON.stringify(x))).size!==b.evaluatedGroups.length||b.evaluatedGroups.some(x=>!Array.isArray(x)||x.length!==3||![script.awayId,script.homeId].includes(x[0])||typeof x[1]!=='string'||!x[1]||!I.METRICS[script.scope]?.[x[2]])))return false;
 if(b.displayLadder!==undefined&&(b.tiers.some(t=>!Array.isArray(t?.legs))||!Array.isArray(b.displayLadder)||b.displayLadder.length>100||encodeURIComponent(JSON.stringify(b.displayLadder)).length>10000||b.displayLadder.some(g=>!Array.isArray(g)||g.length!==4||typeof g[0]!=='string'||!g[0].trim()||g[0].length>100||typeof g[1]!=='string'||!g[1]||!I.METRICS[script.scope]?.[g[2]]||typeof g[3]!=='string'||!g[3]||g[3].split('~').some(v=>{const a=v.split('.');if(a.length!==7||a.some(v=>!/^([0-9a-z]+)$/.test(v)))return true;const n=a.map(v=>parseInt(v,36));return n[0]<1||n[0]>10000||![0,1].includes(n[1])||n[2]<5000||n[2]>10000||![0,1].includes(n[3])||n.slice(4).some((m,i)=>m<0||m>=(1<<b.tiers[i].legs.length))||!n.slice(4).some(Boolean)}))))return false;
 return SCRIPT_TIERS.every((t,i)=>{const v=b.tiers[i];if(!v||v.id!==t.id||v.label!==t.label||v.target!==t.target||v.minimum!==t.minimum||v.stress!==t.stress||v.stars!==t.stars||!Array.isArray(v.legs)||v.legs.length>t.target||v.status!==(v.legs.length===t.target?'ranked-research':'partial-research')||v.jointProbability!==null||v.impliedComparison!=='unavailable-independent-model-only')return false;
 const reserve=v.reserves??[];if(!Array.isArray(reserve)||[...v.legs,...reserve].some(p=>!p||typeof p.key!=='string'))return false;const all=[...v.legs,...reserve];if(reserve.length>catalogReserveLimit(t)||new Set(all.map(p=>p?.key)).size!==all.length||v.legs.some((p,i)=>v.legs.slice(i+1).some(q=>!distinctMetric(p,q)))||v.legs.some(p=>v.legs.filter(q=>p.playerId===q.playerId).length>2)||reserve.some(p=>!Array.isArray(p.replaceKeys)||!p.replaceKeys.length||new Set(p.replaceKeys).size!==p.replaceKeys.length||p.replaceKeys.some(k=>!v.legs.some(q=>q.key===k)||v.legs.filter(q=>q.key!==k).some(q=>!distinctMetric(p,q))||v.legs.filter(q=>q.key!==k&&q.playerId===p.playerId).length>=2))||v.legs.some((p,i)=>i&&rankScriptRow(v.legs[i-1],p)>0)||reserve.some((p,i)=>i&&rankScriptRow(reserve[i-1],p)>0))return false;
 if(v.qualified!==v.legs.filter(r=>r.validationStatus==='prospectively evaluated model'&&r.modelProbability>=t.minimum&&r.stressProbability>=t.stress&&r.stars>=t.stars).length)return false;
 return all.every(p=>p&&p.key===key(p)&&p.gameId===script.gameId&&ts(p.date)===ts(script.kickoff)&&p.playerId&&[script.awayId,script.homeId].includes(p.teamId)&&p.scriptMargin===(p.teamId===script.awayId?script.score.margin:-script.score.margin)&&I.METRICS[script.scope]?.[p.metric]&&Number.isSafeInteger(p.line)&&p.line>=1&&['over','under'].includes(p.direction)&&pval(p.modelProbability)&&p.modelProbability>=.5&&pval(p.stressProbability)&&p.stressProbability<=p.modelProbability&&Number.isInteger(p.stars)&&p.stars>=0&&p.stars<=3&&Number.isSafeInteger(p.sample)&&p.sample>=8&&p.sample<=40&&finite(p.projectedMean)&&p.projectedMean>=0&&(p.direction==='under'?p.projectedMean<p.line:p.projectedMean>=p.line)&&['prospectively evaluated model','unvalidated estimate'].includes(p.validationStatus)&& (p.validationStatus!=='unvalidated estimate'||p.stars===0)&&p.basis&&['bounded-context-replay','bounded-context-replay-adaptive-v1','bounded-context-tactical-v1','bounded-context-tactical-adaptive-v1'].includes(p.basis.method)&&typeof p.basis.script==='string'&&p.basis.script.length<=200&&['opponent','workload','gameState','counterResponse'].every(k=>p.basis[k]==null||finite(p.basis[k]))&&(p.basis.scenarioReplay==null||I.validScenarioReplay(p.basis.scenarioReplay))&&p.marketComparison==null&&!p.quote&&!p.market);
 });
}
function validScriptTiers(b,script,at){
 if(b?.policy===RANKED_SCRIPT_POLICY)return validRankedScriptTiers(b,script,at);
 if(!b||!script||b.policy!=='shared-script-player-tiers-v1'||b.fixtureKey!==script.fixtureKey||b.scope!==script.scope||b.gameId!==script.gameId||ts(b.kickoff)!==ts(script.kickoff)||b.winnerSide!==script.winnerSide||b.score?.away!==script.score.away||b.score?.home!==script.score.home||!finite(ts(b.capturedAt))||ts(b.capturedAt)>at||ts(b.capturedAt)>=ts(b.kickoff)||!Array.isArray(b.tiers)||b.tiers.length!==3)return false;
 return SCRIPT_TIERS.every((t,i)=>{const v=b.tiers[i];if(!v||v.id!==t.id||v.label!==t.label||v.target!==t.target||v.minimum!==t.minimum||v.stress!==t.stress||v.stars!==t.stars||!Array.isArray(v.legs)||v.legs.length>t.target||v.qualified!==v.legs.length||v.status!==(v.legs.length===t.target?'qualified':'insufficient-evidence')||v.jointProbability!==null||v.impliedComparison!=='unavailable-independent-model-only'||new Set(v.legs.map(p=>p.playerId)).size!==v.legs.length)return false;
  const reserve=v.reserves??[];if(!Array.isArray(reserve)||reserve.length>Math.min(t.target,5)||new Set([...v.legs,...reserve].map(p=>p?.playerId)).size!==v.legs.length+reserve.length)return false;
  return [...v.legs,...reserve].every(p=>p&&p.key===key(p)&&p.gameId===script.gameId&&ts(p.date)===ts(script.kickoff)&&p.playerId&&[script.awayId,script.homeId].includes(p.teamId)&&p.scriptMargin===(p.teamId===script.awayId?script.score.margin:-script.score.margin)&&I.METRICS[script.scope]?.[p.metric]&&Number.isSafeInteger(p.line)&&p.line>=1&&['over','under'].includes(p.direction)&&pval(p.modelProbability)&&p.modelProbability>=t.minimum&&pval(p.stressProbability)&&p.stressProbability<=p.modelProbability&&p.stressProbability>=t.stress&&Number.isInteger(p.stars)&&p.stars>=t.stars&&p.stars<=3&&Number.isSafeInteger(p.sample)&&p.sample>=8&&p.sample<=40&&finite(p.projectedMean)&&p.projectedMean>=0&&(p.direction==='under'?p.projectedMean<p.line:p.projectedMean>=p.line)&&p.validationStatus==='prospectively evaluated model'&&p.marketComparison==null&&!p.quote&&!p.market);
 });
}
const api={SCRIPT_TIERS,RANKED_SCRIPT_POLICY,rankedTierOrder,scriptRankedTiers,scriptTiers,validScriptTiers,VERSION,RULE,forecast,qualified,bounds,jointModel,countsFor,passes,groupKey,elite,select,valid};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySharpMoneyV2=api;
})(typeof window!=='undefined'?window:globalThis);
