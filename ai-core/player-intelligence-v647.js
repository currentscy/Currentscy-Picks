/* Currentscy Picks v6.4.7 phases 1–3. Independent sports research.
 * Statistical thresholds, not contracts, market prices, or promises of outcomes.
 * No network access, market input or historical rewrites. Observed role risks only. */
(function(root){'use strict';
const VERSION='player-intelligence-v647-p1-3',finite=Number.isFinite,ts=Date.parse,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const METRICS=Object.freeze({
 nfl:{passYds:[200,250,300,350],passCmp:[15,20,25,30],passAtt:[20,25,30,35,40],rushYds:[25,50,75,100],rushAtt:[3,5,10,15,20,25],recYds:[25,50,75,100],receptions:[1,2,3,4,5,6,8,10],targets:[3,5,8,10],passTD:[1,2,3],rushTD:[1,2],recTD:[1,2]},
 nba:{turnovers:[1,2,3,4],pts:[5,10,15,20,25,30,35,40],reb:[4,6,8,10],ast:[2,4,6,8],threes:[1,2,3,4],pra:[15,25,35,45],stl:[1,2],blk:[1,2],fga:[10,15,20],fta:[2,4,6],threeAtt:[3,5,7]},
 nhl:{goals:[1,2],assists:[1,2],points:[1,2],shots:[2,3,4,5],blocks:[1,2,3],saves:[20,25,30,35]},
 soccer:{goals:[1,2],assists:[1,2],shots:[1,2,3,4],shotsOnTarget:[1,2,3]},
 ncaa:{passYds:[150,200,250,300,350],rushYds:[25,50,75,100,125],recYds:[25,50,75,100],receptions:[1,2,3,4,5,6,8],passAtt:[20,25,30,35,40],rushAtt:[5,10,15,20,25],targets:[3,5,8,10],passTD:[1,2,3],rushTD:[1,2],recTD:[1,2]},
 mlb:{hits:[1,2,3],runs:[1,2],rbi:[1,2,3],homeRuns:[1,2],strikeouts:[3,4,5,6,7,8,9,10]},
 ncaab:{turnovers:[1,2,3,4],pts:[5,10,15,20,25,30],reb:[4,6,8],ast:[2,4,6],threes:[1,2,3],pra:[15,25,35],stl:[1,2],blk:[1,2],fga:[5,10,15,20],fta:[2,4,6],threeAtt:[3,5,7]}
});
const yardage=new Set(['passYds','rushYds','recYds']),rare=new Set(['passTD','rushTD','recTD','goals','assists','stl','blk','homeRuns','runs','rbi','turnovers']);
const scope=s=>String(s||'').split(':')[0],validValue=(metric,v)=>Number.isSafeInteger(v)&&(v>=0||yardage.has(metric));
// Carry exposure on the same event as the outcome. Never zip independent
// arrays of minutes/attempts and production, which may have different gaps.
function workloadKey(sport,metric){
 switch(scope(sport)){
  case 'nfl':case 'ncaa':return ({passYds:'passAtt',passCmp:'passAtt',passTD:'passAtt',rushYds:'rushAtt',rushTD:'rushAtt',recYds:'targets',recTD:'targets',receptions:'targets'})[metric];
  case 'nba':case 'ncaab':case 'soccer':return 'minutes';
  case 'nhl':return 'iceTime';
  case 'mlb':return metric==='strikeouts'?'pitchCount':'plateAppearances';
 }
}
function workloadConversion(history,sport,metric,line,direction,mode){
 const key=workloadKey(sport,metric);
 if(!key||mode!=='threshold')return null;
 const timed=key==='minutes'||key==='iceTime';
 const rows=history.filter(r=>finite(r.workload)&&(timed?r.workload>0:Number.isSafeInteger(r.workload)&&r.workload>=0&&(r.workload>0||r.value===0)));
 if(rows.length<8)return null;
 const cut=rows.map(r=>r.workload).sort((a,b)=>a-b)[Math.floor((rows.length-1)/2)];
 const lower=rows.filter(r=>r.workload<=cut),upper=rows.filter(r=>r.workload>cut);
 // Keep tied workloads together. Report observed counts, never extrapolate a boost.
 const counts=a=>({n:a.length,hits:a.filter(r=>direction==='under'?r.value<line:r.value>=line).length});
 const total=rows.reduce((n,r)=>n+r.workload,0);
 return {metric:key,...counts(rows),mean:total/rows.length,...(total>0?{perOpportunity:rows.reduce((n,r)=>n+r.value,0)/total}:{}),
  ...(Math.min(lower.length,upper.length)>=3?{cut,lower:counts(lower),upper:counts(upper)}:{})};
}
// Some adapters supply pre-grouped rows. Never override explicit contrary identity or timing.
function playerRows(rows,sport,playerId,teamId,now){
 return (Array.isArray(rows)?rows:[]).filter(r=>{
  if(!r||r.completed===false||r.didNotPlay===true||r.participated===false)return false;
  if(r.sport!=null&&scope(r.sport)!==scope(sport))return false;
  if(playerId!=null&&[r.playerId,r.athleteId].some(id=>id!=null&&String(id)!==String(playerId)))return false;
  if(teamId!=null&&r.teamId!=null&&String(r.teamId)!==String(teamId))return false;
  if(r.observedAt!=null){const at=ts(r.observedAt);if(!finite(at)||at>now||at<ts(r.date))return false}
  return true;
 });
}
// Shared team history gate: reconcile exact duplicate athlete rows, but
// quarantine conflicting player identities or competing fixture observations.
// This runs before role, opponent and opportunity calculations, not just
// at the final probability layer. No raw history is modified or persisted.
function canonicalRecord(x){
 if(Array.isArray(x))return x.map(canonicalRecord);
 if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonicalRecord(x[k])]));
 return x;
}
const sameRecord=(a,b)=>JSON.stringify(canonicalRecord(a))===JSON.stringify(canonicalRecord(b));
function cleanTeamGames(team,fixture,now,{requireLegacyOpponent=false}={}){
 const cutoff=Math.min(now,ts(fixture?.date)),rows=new Map(),bad=new Set(),times=new Map(),badTimes=new Set();
 if(!finite(cutoff))return [];
 for(const g of team?.games||[]){
  const at=ts(g?.date);if(!finite(at)||at>=cutoff||g.gameId&&String(g.gameId)===String(fixture.id))continue;
  const key=g.gameId?'id:'+String(g.gameId):requireLegacyOpponent&&!g.opponentId?null:'legacy:'+at+'|'+String(g.opponentId||'');
  if(!key)continue;
  const players=new Map();let invalid=(g.players!=null&&!Array.isArray(g.players))||g.teamId!=null&&team.id!=null&&String(g.teamId)!==String(team.id);
  for(const a of Array.isArray(g.players)?g.players:[]){
   if(!a?.id)continue;
   const id=String(a.id),row={...a,id};
   if(a.teamId!=null&&team.id!=null&&String(a.teamId)!==String(team.id)){invalid=true;continue}
   if(players.has(id)&&!sameRecord(players.get(id),row))invalid=true;
   else if(!players.has(id))players.set(id,row);
  }
  if(invalid){bad.add(key);badTimes.add(at);continue}
  const row={...g,players:[...players.values()]},old=rows.get(key);
  if(old&&!sameRecord({...old,date:ts(old.date),players:old.players.slice().sort((a,b)=>a.id.localeCompare(b.id))},{...row,date:at,players:row.players.slice().sort((a,b)=>a.id.localeCompare(b.id))})){bad.add(key);badTimes.add(ts(old.date));badTimes.add(at)}else if(!old)rows.set(key,row);
 }
 for(const [key,g] of rows){const at=ts(g.date);if(bad.has(key)){badTimes.add(at);continue}if(times.has(at)&&times.get(at)!==key)badTimes.add(at);else times.set(at,key)}
 return [...rows].filter(([k,g])=>!bad.has(k)&&!badTimes.has(ts(g.date))).map(([,g])=>g).sort((a,b)=>ts(b.date)-ts(a.date));
}
function cleanRows(rows,metric,gameId,kickoff,now){
 const cut=Math.min(ts(kickoff),now),map=new Map(),bad=new Set(),badTimes=new Set();
 if(!finite(cut)||!finite(now)||now>=ts(kickoff))return [];
 for(const r of Array.isArray(rows)?rows:[]){
  if(!r?.gameId||String(r.gameId)===String(gameId)||!finite(ts(r.date))||ts(r.date)>=cut||!validValue(metric,r.value))continue;
  const k=String(r.gameId),old=map.get(k),row={gameId:k,date:ts(r.date),value:r.value,...(finite(r.workload)?{workload:r.workload}:{})};
  if(old&&old.workload!==row.workload)delete old.workload;
  if(old&&(old.date!==row.date||old.value!==row.value)){bad.add(k);badTimes.add(old.date);badTimes.add(row.date)}else if(!old)map.set(k,row);
 }
 const times=new Map();
 for(const [k,r] of map){if(bad.has(k)){badTimes.add(r.date);continue}const old=times.get(r.date);if(old&&old.gameId!==k)badTimes.add(r.date);else times.set(r.date,r)}
 return [...times.values()].filter(r=>!badTimes.has(r.date)).sort((a,b)=>b.date-a.date||a.gameId.localeCompare(b.gameId)).slice(0,40);
}
// A mean shift can be created by a single unusual appearance. Keep the
// incumbent risk adjustment, but distinguish repeated workload evidence
// from concentrated or mixed changes before describing a new role.
function opportunityShift(recent,prior,trend){
 const median=a=>{const q=a.slice().sort((a,b)=>a-b),i=Math.floor(q.length/2);return q.length%2?q[i]:(q[i-1]+q[i])/2};
 const baseline=median(prior),current=median(recent),target=trend==='expanding'?1.25:trend==='declining'?.8:null;
 const direction=x=>target!==null&&(trend==='expanding'?x>=target:x<=target);
 if(target===null||baseline<=0||mean(prior)<=0)return {policy:'opportunity-shift-v1',status:trend==='stable'?'stable':'insufficient evidence',priorMedian:baseline,recentMedian:current};
 const support=recent.filter(x=>direction(x/baseline)).length,robust=recent.every((_,i)=>direction(mean(recent.filter((_,j)=>i!==j))/mean(prior)));
 const status=direction(current/baseline)&&support>=4&&robust?'repeated-change':!robust?'single-game-sensitive':'mixed-change';
 return {policy:'opportunity-shift-v1',status,priorMedian:baseline,recentMedian:current,support,total:recent.length};
}
// A role is evidenced by measured opportunities at the same completed-game
// checkpoints, not a roster position or a projected starter assignment.
function workloadRole(rows,gameId,kickoff,now,metric){
 const cut=Math.min(ts(kickoff),now),byId=new Map(),conflicts=new Set(),times=new Map(),badTimes=new Set();
 if(!finite(cut)||!finite(now)||now>=ts(kickoff))return null;
 for(const r of rows||[]){const id=String(r?.gameId??''),date=ts(r?.date),value=r?.value;
  if(!id||id===String(gameId)||!finite(date)||date>=cut||!finite(value)||value<0)continue;
  const old=byId.get(id);if(old&&(old.date!==date||old.value!==value)){conflicts.add(id);badTimes.add(old.date);badTimes.add(date)}else if(!old)byId.set(id,{id,date,value});
 }
 for(const r of byId.values()){if(conflicts.has(r.id))continue;const old=times.get(r.date);if(old&&old.id!==r.id)badTimes.add(r.date);else times.set(r.date,r)}
 const a=[...times.values()].filter(r=>!badTimes.has(r.date)).sort((a,b)=>b.date-a.date).slice(0,10);
 if(a.length<8)return null;
 const recent=mean(a.slice(0,5).map(x=>x.value)),prior=mean(a.slice(5).map(x=>x.value));
 const ratio=prior>0?recent/prior:null,trend=ratio===null?'insufficient baseline':ratio>=1.25?'expanding':ratio<=.8?'declining':'stable';
 return {policy:'matched-workload-role-v1',metric,sample:a.length,recentSample:5,priorSample:a.length-5,recent,prior,trend,stable:trend==='stable',shiftEvidence:opportunityShift(a.slice(0,5).map(x=>x.value),a.slice(5).map(x=>x.value),trend)};
}
// Existing workload trend is the authority. The profile only binds actual
// opportunities/lineup observations to the athlete and target fixture.
function roleProfile({sport,gameId,kickoff,now=Date.now(),playerId,teamId,position='',metric,rows=[],secondary=[],expectedRole=null,personnel=null}={}){
 const k=ts(kickoff);if(!gameId||!playerId||!finite(k)||!finite(now)||now>=k||!metric)return null;
 const known=playerRows(rows,sport,playerId,teamId,now),primary=workloadRole(known.map(r=>({gameId:r.gameId,date:r.date,value:r[metric]})),gameId,kickoff,now,metric);
 const trends={};for(const m of [...new Set(secondary)].filter(m=>m!==metric)){const q=workloadRole(known.map(r=>({gameId:r.gameId,date:r.date,value:r[m]})),gameId,kickoff,now,m);if(q)trends[m]=q}
 const starts=workloadRole(known.map(r=>({gameId:r.gameId,date:r.date,value:typeof r.started==='boolean'?Number(r.started):null})),gameId,kickoff,now,'starts');
 // Explicit starter flags can confirm changed participation, not future lineup.
 const lineupChanged=!!starts&&Math.abs(starts.recent-starts.prior)>=.4;
 const measuredChange=q=>q&&['expanding','declining'].includes(q.trend);
 const changed=!!(measuredChange(primary)||Object.values(trends).some(measuredChange)||lineupChanged||personnel?.elevated===true||personnel?.changed===true);
 const stable=primary?.stable===true&&!changed;
 return {...(primary||{policy:'matched-workload-role-v1',metric,trend:'insufficient evidence',stable:false}),sport:scope(sport),gameId:String(gameId),kickoff:new Date(k).toISOString(),playerId:String(playerId),...(teamId!=null?{teamId:String(teamId)}:{}),position,expectedRole,stable,changed,trends,...(starts?{lineup:{recentRate:starts.recent,priorRate:starts.prior,sample:starts.sample,changed:lineupChanged}}:{}),...(personnel?{personnel}:{}),functionalRole:roleLabel(sport,position,metric,primary,trends),currentLineupConfirmed:false};
}
function roleLabel(sport,position,metric,primary,trends={}){
 const pos=String(position||'').toUpperCase(),s=scope(sport);
 if(s==='nfl'||s==='ncaa'){if(metric==='passAtt')return 'Passing workload';if(metric==='rushAtt')return 'Rushing workload';if(metric==='targets')return pos==='RB'||pos==='FB'?'Backfield receiving workload':'Receiving workload'}
 if(['nba','ncaab'].includes(s))return metric==='fga'||metric==='threeAtt'?'Shooting workload':'Rotation minutes';
 if(s==='soccer')return /^(GK|G)$/.test(pos)?'Goalkeeper participation':/^(F|FW|ST|CF|LW|RW)$/.test(pos)?'Attacking participation':/^(D|DF|CB|LB|RB)$/.test(pos)?'Defensive participation':'Field participation';
 if(s==='nhl')return /^(G|GK)$/.test(pos)?'Goaltender exposure':/^(D|LD|RD)$/.test(pos)?'Defensive ice time':'Skater ice time';
 if(s==='mlb')return metric==='pitchCount'?'Pitching workload':'Batting opportunities';
 if(s==='tennis')return metric==='hold'?'Service-game performance':metric==='return'?'Return-game performance':'Observed match workload';
 if(s==='ufc'||s==='boxing')return metric==='takedownAttemptsPer15'?'Grappling activity':metric==='strikesAttemptedPerMinute'?'Striking activity':'Observed bout exposure';
 return 'Observed '+metric+' workload';
}
// The model already uses recency. Do not multiply a recent-stat effect twice:
// a proven adverse opportunity shift may reduce ranking and deny contextual
// uplift; a favorable shift alone never promotes a pick or creates a stat.
function roleImpact(role,direction='over',metric=null){
 const trends=[role,metric&&role?.trends?.[metric]].filter(x=>x&&x.sample>=8);
 const adverse=trends.some(x=>direction==='under'?x.trend==='expanding':x.trend==='declining');
 const adjustment=adverse?-.025:0;
 return {adjustment,adverse,contextStable:role?.stable===true,policy:'observed-role-risk-v1'};
}
// Replay each next measured opportunity with only the prefix available at
// that checkpoint; report actual errors for review, never grant a new weight.
function roleReplay(rows,metric,gameId,kickoff,now){
 const k=ts(kickoff);if(!finite(k)||now>=k)return null;
 const idMap=new Map(),bad=new Set(),times=new Map();for(const r of rows||[]){const id=String(r.gameId||''),date=ts(r.date),value=r[metric];if(!id||id===String(gameId)||!finite(date)||date>=now||!finite(value)||value<0)continue;const old=idMap.get(id);if(old&&(old.date!==date||old.value!==value)){bad.add(id);bad.add(old.date);bad.add(date)}else if(!old)idMap.set(id,{gameId:id,date,value})}
 for(const r of idMap.values()){if(times.has(r.date))bad.add(r.date);else times.set(r.date,r)}
 const valid=[...times.values()].filter(r=>!bad.has(r.gameId)&&!bad.has(r.date)).sort((a,b)=>a.date-b.date).slice(-40);let n=0,changed=0,baselineMAE=0,recentMAE=0;const shiftReplay={};
 for(let i=8;i<valid.length;i++){const next=valid[i],prior=valid.slice(Math.max(0,i-10),i),role=workloadRole(prior.map(x=>({...x,date:new Date(x.date).toISOString()})),next.gameId,new Date(next.date).toISOString(),next.date-1,metric);if(!role)continue;const all=mean(prior.map(x=>x.value));baselineMAE+=Math.abs(next.value-all);recentMAE+=Math.abs(next.value-role.recent);changed+=Number(!role.stable);n++;
  const status=role.shiftEvidence.status,q=shiftReplay[status]||{n:0,baselineError:0,recentError:0};
  q.n++;q.baselineError+=Math.abs(next.value-all);q.recentError+=Math.abs(next.value-role.recent);shiftReplay[status]=q}
 return n?{metric,n,changed,baselineMAE:baselineMAE/n,recentMAE:recentMAE/n,shiftReplay:Object.fromEntries(Object.entries(shiftReplay).map(([status,q])=>[status,{n:q.n,baselineMAE:q.baselineError/q.n,recentMAE:q.recentError/q.n}])),prospective:false}:null;
}
function interval(p,n){if(!finite(p)||!finite(n)||n<=0)return null;const z=1.96,d=1+z*z/n,m=(p+z*z/(2*n))/d,w=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [clamp(m-w,0,1),clamp(m+w,0,1)]}
function distribute(values,weights,multiplier=1){
 const mass=new Map(),total=weights.reduce((s,x)=>s+x,0);
 values.forEach((v,i)=>{
  const x=v*multiplier,lo=Math.floor(x),hi=Math.ceil(x),w=weights[i]/total;
  // Stochastic rounding preserves an integer outcome and its mean.
  mass.set(lo,(mass.get(lo)||0)+w*(hi===lo?1:hi-x));
  if(hi!==lo)mass.set(hi,(mass.get(hi)||0)+w*(x-lo));
 });
 return mass;
}
function outcomes(mass,line,mode){
 let yes=0,no=0,push=0;
 for(const [v,w] of mass){if(mode==='strict'&&v===line)push+=w;else if(mode==='strict'?v>line:v>=line)yes+=w;else no+=w}
 return {yes,no,push};
}
function smooth(o,n,mode){const k=mode==='strict'?3:2,d=n+k*.5;return {yes:(o.yes*n+.5)/d,no:(o.no*n+.5)/d,push:mode==='strict'?(o.push*n+.5)/d:0}}
function mix(a,b,w){return Object.fromEntries(['yes','no','push'].map(k=>[k,a[k]*(1-w)+b[k]*w]))}
const selected=(o,d)=>d==='under'?o.no:o.yes;
function groupKey(x){return [x.sport,x.metric,x.direction,x.method,x.mode].join('|')+(x.cohort==='higher-threshold'?'|higher-threshold':'')}
const TIERS=[{stars:3,p:.95,edge:.10,stress:.90,lower:.85,localLower:.65},{stars:2,p:.90,edge:.07,stress:.85,lower:.80,localLower:.55},{stars:1,p:.85,edge:.05,stress:.80,lower:.70,localLower:.45}];
function validationFor(x,report,now){
 const g=report?.groups?.[groupKey(x)],at=ts(report?.generatedAt);
 if(report?.version!==VERSION||!finite(at)||at>now||now-at>72*3600000||!g||!finite(ts(g.through))||ts(g.through)>at||
  !Number.isInteger(g.n)||g.n<60||!Number.isInteger(g.hits)||g.hits<5||g.n-g.hits<5||
  ![g.baselineBrier,g.enhancedBrier,g.baselineLogLoss,g.enhancedLogLoss,g.ece].every(v=>finite(v)&&v>=0)||
  g.baselineBrier-g.enhancedBrier<.002||g.enhancedLogLoss>g.baselineLogLoss||g.ece>.08)return null;
 return g;
}
function classify(x,report,now){
 if(!x||x.mode!=='threshold'||x.availabilityVerified!==true||x.roleStable!==true||x.sample<10||x.contextVerified!==true)return {stars:0,status:'insufficient evidence'};
 const g=validationFor(x,report,now);
 if(!g)return {stars:0,status:'awaiting prospective validation'};
 for(const t of TIERS){
  const b=g.tiers?.[t.stars];
  if(x.enhancedProbability+1e-12>=t.p&&x.estimatedEdge+1e-12>=t.edge&&x.stressProbability>=t.stress&&x.historicalInterval[0]>=t.localLower&&b?.n>=30&&Number.isInteger(b.hits)&&b.hits<=b.n&&finite(b.average)&&b.average>=t.p&&b.average<=1&&b.hits/b.n>=t.p&&Math.abs(b.average-b.hits/b.n)<=.06&&interval(b.hits/b.n,b.n)[0]>=t.lower)
   return {stars:t.stars,status:'validated model evidence',validationThrough:g.through,validationSample:b.n};
 }
 return {stars:0,status:'below elite qualification'};
}
// A prospective, held-out policy may only reduce contextual influence.
function adaptiveWeight(report,sport,metric,now,tactical=false,direction='over'){
 const g=report?.adaptive?.[sport+'|'+metric+(tactical?'|tactical|'+direction:'')],at=ts(report?.generatedAt),through=ts(g?.through);
 if(report?.version!=='v647-performance-v1'||!finite(at)||at>now||now-at>72*3600000||!finite(through)||through>at||![.8,.9].includes(g?.weight))return null;
 const trials=[g.train,g.validation,g.test];
 if(!Array.isArray(g.incumbent)||g.incumbent.length!==3||!trials.every((t,i)=>{const b=g.incumbent[i];return t?.n>=60&&t.hits>=5&&t.n-t.hits>=5&&b?.n===t.n&&[t.brier,t.logLoss,t.ece,b.brier,b.logLoss,b.ece].every(x=>finite(x)&&x>=0)&&b.brier-t.brier>=.002&&t.logLoss<=b.logLoss&&t.ece<=Math.min(.08,b.ece+.005)}))return null;
 return {weight:g.weight,through:g.through};
}
function validScenarioReplay(mix){
 return Array.isArray(mix)&&mix.length===3&&mix.every((s,i)=>s.state===['trailing','competitive','leading'][i]&&finite(s.probability)&&s.probability>=0&&s.probability<=1&&finite(s.multiplier)&&s.multiplier>=.75&&s.multiplier<=1.30&&Number.isInteger(s.ownCount)&&s.ownCount>=0&&Number.isInteger(s.opponentCount)&&s.opponentCount>=0)&&Math.abs(mix.reduce((n,s)=>n+s.probability,0)-1)<1e-8&&Math.abs(mix.reduce((n,s)=>n+s.probability*s.multiplier,0)-1)<1e-8
}
function analyze({sport,metric,line,direction='over',mode='threshold',gameId,playerId=null,teamId=null,kickoff,now=Date.now(),rows,availabilityVerified=false,roleStable=true,contextMultiplier=null,scenarioMix=null,tacticalContext=false,validation=null,adaptive=null}={}){
 sport=scope(sport);
 if(!Array.isArray(METRICS[sport]?.[metric])||!gameId||!Number.isSafeInteger(line)||line<1||!['over','under'].includes(direction)||!['threshold','strict'].includes(mode))return null;
 const history=cleanRows(playerRows(rows,sport,playerId,teamId,now),metric,gameId,kickoff,now),n=history.length;if(n<8)return null;
 const values=history.map(r=>r.value),weights=values.map((_,i)=>1),recentWeights=values.map((_,i)=>i<5?2:1),effectiveN=recentWeights.reduce((a,b)=>a+b,0)**2/recentWeights.reduce((a,b)=>a+b*b,0);
 const contextVerified=availabilityVerified===true&&roleStable===true&&finite(contextMultiplier)&&contextMultiplier>=.75&&contextMultiplier<=1.25&&!rare.has(metric);
 const verifiedMix=contextVerified&&tacticalContext===true&&validScenarioReplay(scenarioMix)?scenarioMix:null;
 const tactical=contextVerified&&tacticalContext===true&&(scenarioMix==null||verifiedMix!==null),mult=contextVerified?contextMultiplier:1,base=distribute(values,weights),recent=distribute(values,recentWeights),policy=contextVerified&&mode==='threshold'?adaptiveWeight(adaptive,sport,metric,now,tactical,direction):null,method=contextVerified?(tactical?(policy?'bounded-context-tactical-adaptive-v1':'bounded-context-tactical-v1'):(policy?'bounded-context-replay-adaptive-v1':'bounded-context-replay')):'recency-only';
 // Recent evidence is a modest blend; a verified existing projection contributes
 // bounded scenario mass, without treating a transformed log as a fresh game.
 const distributions=new Map();
 const replayMass=ratio=>{
  if(!distributions.has(ratio))distributions.set(ratio,distribute(values,recentWeights,ratio));
  return distributions.get(ratio);
 };
 const build=(target,ratio=mult)=>{
  const b=smooth(outcomes(base,target,mode),n,mode),r=smooth(outcomes(recent,target,mode),effectiveN,mode);
  let enhanced=mix(b,r,.35);
  if(contextVerified){
   let replay;if(verifiedMix){const weighted={yes:0,no:0,push:0};for(const s of verifiedMix){const x=outcomes(replayMass(ratio*s.multiplier),target,mode);for(const k of ['yes','no','push'])weighted[k]+=s.probability*x[k]}replay=smooth(weighted,effectiveN,mode)}
   else{const scenarios=[.95,1,1.05].map(f=>smooth(outcomes(replayMass(ratio*f),target,mode),effectiveN,mode));replay=mix(mix(scenarios[0],scenarios[2],.5),scenarios[1],.5)}
   enhanced=mix(enhanced,replay,.55)
  }
  return {baseline:b,enhanced:policy?mix(b,enhanced,policy.weight):enhanced};
 };
 const pair=build(line),baselineProbability=selected(pair.baseline,direction),enhancedProbability=selected(pair.enhanced,direction);
 const stressRatio=mult*(direction==='under'?1.10:.90),stressProbability=contextVerified?Math.min(enhancedProbability,selected(build(line,stressRatio).enhanced,direction)):Math.min(enhancedProbability,baselineProbability);
 const raw=selected(outcomes(base,line,mode),direction),sorted=values.slice().sort((a,b)=>a-b),q=f=>sorted[Math.round((n-1)*f)],avg=mean(values);
 const workload=workloadConversion(history,sport,metric,line,direction,mode);
 const out={...(workload?{workloadConversion:workload}:{}),version:VERSION,sport,metric,line,direction,mode,method,gameId:String(gameId),kickoff:new Date(ts(kickoff)).toISOString(),capturedAt:new Date(now).toISOString(),
  sample:n,...(playerId!=null&&teamId!=null?{playerId:String(playerId),teamId:String(teamId)}:{}),...(policy?{adaptivePolicy:policy}:{}),...(verifiedMix?{scenarioReplay:verifiedMix.map(({state,probability,multiplier,ownCount,opponentCount})=>({state,probability,multiplier,ownCount,opponentCount}))}:{}),availabilityVerified:availabilityVerified===true,roleStable:roleStable===true,contextVerified,contextMultiplier:contextVerified?mult:null,
  baselineProbability,enhancedProbability,estimatedEdge:enhancedProbability-baselineProbability,baseline:pair.baseline,enhanced:pair.enhanced,
  stressProbability,historicalInterval:interval(raw,n),distribution:{mean:avg,variance:mean(values.map(v=>(v-avg)**2)),min:sorted[0],q1:q(.25),median:q(.5),q3:q(.75),max:sorted.at(-1)},
  milestones:[...new Set([...METRICS[sport][metric],line])].sort((a,b)=>a-b).map(target=>{
   const y=target===line?pair:build(target),hits=values.filter(v=>direction==='under'?v<target:mode==='strict'?v>target:v>=target).length;
   const stress=target===line?stressProbability:Math.min(selected(y.enhanced,direction),selected(contextVerified?build(target,stressRatio).enhanced:y.baseline,direction));
   return {line:target,baseline:y.baseline,enhanced:y.enhanced,hits,stress};
  }),validationStatus:'unvalidated estimate'};
 const formAPI=root.CurrentscyFormIntegrityV69||(typeof require==='function'?require('./form-integrity-v69.js'):null);
 const form=formAPI?.playerForm(history,line,direction,mode,metric);if(form)out.chronologicalForm=form;
 const g=validationFor(out,validation,now);if(g)out.validationStatus='prospectively evaluated model';
 out.elite=classify(out,validation,now);
 return out;
}
// One probability integrity check for renderers, selection and prospective
// validation. Keep the archived estimate, but never learn from a contradictory
// scalar, outcome vector, stress estimate or historical interval.
function probabilitySummaryValid(x){
 if(!x||!['threshold','strict'].includes(x.mode)||!['over','under'].includes(x.direction))return false;
 const p=v=>finite(v)&&v>=0&&v<=1,close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<1e-8;
 const range=x.historicalInterval;
 if(!Array.isArray(range)||range.length!==2||!range.every(p)||range[0]>range[1]||
  ![x.baselineProbability,x.enhancedProbability,x.stressProbability].every(p)||
  x.stressProbability>x.enhancedProbability+1e-8||!close(x.estimatedEdge,x.enhancedProbability-x.baselineProbability))return false;
 return ['baseline','enhanced'].every(k=>{
  const o=x[k];
  return o&&[o.yes,o.no,o.push].every(p)&&close(o.yes+o.no+o.push,1)&&
   (x.mode!=='threshold'||o.push===0)&&close(selected(o,x.direction),x[k+'Probability']);
 });
}
function ladderValid(x){
 if(!x||!['threshold','strict'].includes(x.mode)||!['over','under'].includes(x.direction)||!Array.isArray(x.milestones)||!x.milestones.length)return false;
 // A legacy ladder can lack per-line stress/hits throughout. Never accept a
 // mixture of complete and missing evidence, or silently grade a partial ladder.
 const evidence=x.milestones.some(r=>r?.hits!=null||r?.stress!=null);
 if(evidence){
  const expected=METRICS[scope(x.sport)]?.[x.metric];
  if(!Array.isArray(expected)||!Number.isInteger(x.sample)||x.sample<8||x.sample>40||
   !x.milestones.every(r=>r?.hits!=null&&r?.stress!=null)||
   x.milestones.length!==new Set([...expected,x.line]).size||
   !expected.every(line=>x.milestones.some(r=>r.line===line)))return false;
 }
 let previous=null,selected=null;
 for(const r of x.milestones){
  if(!r||!Number.isSafeInteger(r.line)||r.line<1||previous&&r.line<=previous.line)return false;
  for(const k of ['baseline','enhanced']){const a=r[k];
   if(!a||!['yes','no','push'].every(q=>finite(a[q])&&a[q]>=0&&a[q]<=1)||Math.abs(a.yes+a.no+a.push-1)>1e-8||x.mode==='threshold'&&a.push!==0||previous&&(a.yes>previous[k].yes+1e-8||a.no<previous[k].no-1e-8))return false;
  }
  if(evidence){
   const under=x.direction==='under';
   if(!Number.isInteger(r.hits)||r.hits<0||r.hits>x.sample||!finite(r.stress)||r.stress<0||r.stress>r.enhanced[under?'no':'yes']+1e-8||
    previous&&(under?r.hits<previous.hits||r.stress<previous.stress-1e-8:r.hits>previous.hits||r.stress>previous.stress+1e-8)||
    r.line===x.line&&Math.abs(r.stress-x.stressProbability)>1e-8)return false;
  }
  if(r.line===x.line)selected=r;
  previous=r;
 }
 return !!selected&&probabilitySummaryValid(x)&&['baseline','enhanced'].every(k=>['yes','no','push'].every(q=>Math.abs(selected[k][q]-x[k]?.[q])<1e-8));
}
function fromCandidate(sport,p,now,report,verified=true,adaptive=null,higher=false){
 const values=p?.matchupInputs?.values?.slice(0,10),rows=p?.matchupInputs?.datedValues;
 const avg=Array.isArray(values)&&values.length&&values.every(finite)?mean(values):null;
 const clean=cleanRows(rows,p?.metric,p?.gameId,p?.date,now);
 // Do not borrow an existing contextual projection unless its sample matches.
 const matched=!!(avg&&clean.length===values.length&&clean.every((r,i)=>r.value===values[i]));
 // A higher line has its own outcome cohort. Never inherit a lower
 // target's validation, adaptive weights or stars.
 if(higher&&(!matched||clean.length!==p.sample))return null;
 const H=root.CurrentscyMatchupHistory||(typeof require==='function'?require('../dashboard/matchup-history.js'):null),t=p.context?.tacticalScenario,scenario=t&&matched?H?.scenarioAdjustments(t.evidence,{...p,sport},now):null;
 const x=analyze({sport,metric:p.metric,line:p.line??p.threshold,direction:p.direction||'over',gameId:p.gameId,playerId:p.playerId,teamId:p.teamId,kickoff:p.date,now,rows,
  availabilityVerified:verified&&p.matchupInputs?.available===true&&!p.questionable&&!p.questionableThisWeek,
  roleStable:!p.matchupInputs?.roleChanged&&!p.promoted&&(!p.roleEvidence||p.roleEvidence.stable===true),contextMultiplier:matched&&finite(p.context?.projectedMean)?p.context.projectedMean/avg:null,scenarioMix:scenario?.mix,tacticalContext:!!scenario,validation:higher?null:report,adaptive:higher?null:adaptive});
 if(higher&&x){
  x.cohort='higher-threshold';x.playerId=String(p.playerId);x.teamId=String(p.teamId);
  if(validationFor(x,report,now))x.validationStatus='prospectively evaluated model';
  x.elite=classify(x,report,now);
  // Only persist the exact threshold, never the source player's game log.
  delete x.milestones;
 }
 return x;
}
const valueFor=(metric,stats)=>metric==='pra'&&['pts','reb','ast'].every(k=>validValue(k,stats?.[k]))?stats.pts+stats.reb+stats.ast:stats?.[metric];
function fromTeam(sport,p,metric,line,team,now,report,verified=false){
 if(!p?.playerId||!p.teamId||team?.id!=null&&String(team.id)!==String(p.teamId))return null;
 const conditioned=p.matchupInputs?.personnelWorkload?.policy==='observed-current-backfield-v1',ids=p.matchupInputs?.personnelGameIds;
 if(conditioned&&(!Array.isArray(ids)||ids.length<8||new Set(ids).size!==ids.length||ids.length!==p.matchupInputs.personnelWorkload.comparableGames))return null;
 const rows=cleanTeamGames(team,{id:p.gameId,date:p.date},now).filter(g=>!conditioned||ids.includes(String(g.gameId))).flatMap(g=>{const players=(g.players||[]).filter(a=>String(a.id)===String(p.playerId));return players.length===1&&(!['nba','ncaab'].includes(scope(sport))||players[0].stats?.minutes>0)?[{gameId:g.gameId,date:g.date,value:valueFor(metric,players[0].stats),workload:players[0].stats?.[workloadKey(sport,metric)]}]:[]});
 return analyze({sport,metric,line,direction:p.direction||'over',gameId:p.gameId,playerId:p.playerId,teamId:p.teamId,kickoff:p.date,now,rows,availabilityVerified:verified,roleStable:!p.promoted&&!p.matchupInputs?.roleChanged&&(!p.roleEvidence||p.roleEvidence.stable===true),validation:report});
}
const api={VERSION,workloadKey,validScenarioReplay,METRICS,TIERS,analyze,fromCandidate,fromTeam,cleanTeamGames,cleanRows,workloadRole,roleProfile,roleImpact,roleReplay,ladderValid,probabilitySummaryValid,interval,groupKey,classify,validationFor,validValue};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyPlayerIntelligence=api;
})(typeof window!=='undefined'?window:globalThis);
