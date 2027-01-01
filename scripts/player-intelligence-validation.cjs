'use strict';
// Prospective evidence only. Fixed forecasting policy; no training of legacy
// ranking, no retrospective forecasts and no exchange settlement.
const I=require('../ai-core/player-intelligence-v647.js'),V=require('../dashboard/matchup-board.js'),A=require('../dashboard/market-access.js'),C=require('../ai-core/probability-calibration.js');
const S=require('../ai-core/sharp-money-v2.js');
const ts=Date.parse,finite=Number.isFinite,routes={nfl:'football/nfl',nba:'basketball/nba'},source='https://site.api.espn.com/apis/site/v2/sports/';
function verifiedForecast(b,p,x){
 return !!(x?.version===I.VERSION&&finite(ts(b?.kickoff))&&A.eligibleForLearning(x)&&I.probabilitySummaryValid(x)&&x.sample<=40&&
 (x.playerId==null&&x.teamId==null||x.playerId===String(p.playerId)&&x.teamId===String(p.teamId))&&
 (x.milestones==null||I.ladderValid(x))&&x.sport===b.sport&&x.gameId===b.gameId&&x.kickoff===new Date(ts(b.kickoff)).toISOString()&&ts(x.capturedAt)===ts(b.capturedAt)&&
 (!x.method?.startsWith('bounded-context-tactical')||x.playerId===String(p.playerId)&&x.teamId===String(p.teamId)&&x.contextVerified===true&&(x.scenarioReplay==null||I.validScenarioReplay(x.scenarioReplay)))&&x.metric===p.metric&&x.line===p.line&&x.direction===p.direction&&x.mode==='threshold'&&x.availabilityVerified===true&&
 ['bounded-context-replay','bounded-context-replay-adaptive-v1','bounded-context-tactical-v1','bounded-context-tactical-adaptive-v1','recency-only'].includes(x.method)&&Number.isInteger(x.sample)&&x.sample>=8&&
 [x.baselineProbability,x.enhancedProbability].every(v=>finite(v)&&v>0&&v<1)&&Math.abs(x.estimatedEdge-(x.enhancedProbability-x.baselineProbability))<1e-9);
}
function verifiedHigher(b,p,x){
 return verifiedForecast(b,p,x)&&x.cohort==='higher-threshold'&&x.playerId===p.playerId&&x.teamId===p.teamId&&x.sample===p.sample&&
  S.forecast({...p,gameId:b.gameId,date:b.kickoff},x,ts(b.capturedAt))&&x.direction==='over'&&b.dynamicParlay?.policy==='sharp-money-v2'&&p.quote===null;
}
function unique(rows){const m=new Map(),bad=new Set();for(const r of rows||[]){if(!r?.id)continue;if(m.has(r.id)&&JSON.stringify(m.get(r.id))!==JSON.stringify(r))bad.add(r.id);else m.set(r.id,r)}for(const k of bad)m.delete(k);return m}
const tactical=x=>x?.method?.startsWith('bounded-context-tactical');
function tacticalCaptures(boards,now){
 const first=new Map(),bad=new Set();
 for(const b of [...unique(boards).values()].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){
  const at=ts(b.capturedAt),g={id:b.gameId,date:b.kickoff,competitors:['away','home'].map(homeAway=>({homeAway,team:{id:b[homeAway+'Id']}}))};
  const regular=b.researchOnly!==true&&b.sportsOnly===true&&V.valid(b,b.sport,g,at),research=b.researchOnly===true&&b.modelVersion==='matchup-sharp-money-research-v2'&&b.quotesAvailable===false&&b.selectionValidation==='independent-selection-v1'&&V.researchValid(b,b.sport,g,at);
  if(!routes[b.sport]||b.intelligenceVersion!==I.VERSION||!A.eligibleForLearning(b)||b.personnelVerified!==true||!finite(at)||at>now||!(regular||research))continue;
  const game=[b.sport,b.gameId,ts(b.kickoff)].join('|');
  for(const [p,field,higher] of [...b.legs.map(p=>[p,'legs']),...(b.playerIntelligenceResearch||[]).map(p=>[p,'playerIntelligenceResearch']),...(b.higherThresholds||[]).map(p=>[p,'higherThresholds',true])]){
   const x=p.intelligence;if(!tactical(x)||!A.eligibleForLearning(p)||(higher?!verifiedHigher(b,p,x):x?.cohort!=null||!verifiedForecast(b,p,x))||![b.awayId,b.homeId].includes(p.teamId)||p.key!==[b.gameId,p.playerId,p.metric,p.line,p.direction].join(':'))continue;
   // Replay stored scenario evidence against the original exact fixture, not a new history lookup.
   const scenario=p.context?.tacticalScenario;
   if(x.scenarioReplay!=null){const e=scenario?.evidence,q=require('../dashboard/matchup-history.js').scenarioAdjustments(e,{...p,sport:b.sport,gameId:b.gameId,date:e?.kickoff,opponentId:p.teamId===b.awayId?b.homeId:b.awayId},at);
    const policyMix=mix=>Array.isArray(mix)?mix.map(({state,probability,multiplier,ownCount,opponentCount})=>({state,probability,multiplier,ownCount,opponentCount})):null;
    if(!q||ts(e.kickoff)!==ts(b.kickoff)||JSON.stringify(policyMix(q.mix))!==JSON.stringify(policyMix(x.scenarioReplay))||JSON.stringify(policyMix(q.mix))!==JSON.stringify(policyMix(scenario.mix)))continue;}
   const key=I.groupKey(x),k=game+'|'+key,old=first.get(k);
   if(!old)first.set(k,{b,p,field,game,key,higher});
   else if(ts(old.b.capturedAt)===at&&old.b.id!==b.id&&JSON.stringify(old.p)!==JSON.stringify(p))bad.add(k);
  }
 }
 return [...first].filter(([k])=>!bad.has(k)).map(([,v])=>v);
}
// Descriptive line-by-line scoring stays separate from tier qualification and
// learning. Grade only probabilities actually frozen before the game.
function milestoneScores(){
 const groups=new Map();
 function add(x,actual,origin){
  if(!x.playerId||!x.teamId||!I.ladderValid(x)||!I.validValue(x.metric,actual))return;
  const game=[x.sport,x.gameId,ts(x.kickoff)].join('|');
  for(const r of x.milestones){
   const k=[x.sport,x.metric,x.direction,r.line,x.method,origin].join('|');
   if(!groups.has(k))groups.set(k,new Map());
   const rows=groups.get(k),id=game+'|'+x.teamId+'|'+x.playerId,prior=rows.get(id);
   const side=x.direction==='under'?'no':'yes',p=r.enhanced[side],base=r.baseline[side];
   const row={game,p,base,y:Number(side==='no'?actual<r.line:actual>=r.line),at:ts(x.capturedAt),actual};
   if(!prior)rows.set(id,row);
   else if(prior.actual!==actual)prior.actualConflict=true;
   else if(row.at<prior.at)rows.set(id,{...row,actualConflict:prior.actualConflict===true});
   else if(row.at===prior.at&&(prior.p!==p||prior.base!==base))prior.conflict=true;
  }
 }
 function report(){
  const out={};
  for(const [k,m] of groups){
   const rows=[...m.values()].filter(x=>!x.conflict&&!x.actualConflict&&x.p>0&&x.p<1&&x.base>0&&x.base<1);
   if(!rows.length)continue;
   const enhanced=C.metrics(rows),baseline=C.metrics(rows.map(x=>({...x,p:x.base})));
   out[k]={n:enhanced.n,hits:enhanced.hits,games:new Set(rows.map(x=>x.game)).size,
    baselineBrier:baseline.brier,enhancedBrier:enhanced.brier,baselineLogLoss:baseline.logLoss,enhancedLogLoss:enhanced.logLoss,
    meanForecast:rows.reduce((n,r)=>n+r.p,0)/rows.length,observedRate:enhanced.accuracy,observedInterval:enhanced.interval,ece:enhanced.ece};
  }
  return out;
 }
 return {add,report};
}
function scoreSlate({sport,board:b,result:r},now,scores){
 const period=sport==='nfl'?'week':'day',at=ts(b?.capturedAt),end=ts(r?.generatedAt);
 if(!['nfl','nba','nhl'].includes(sport)||b?.policy!==sport+(sport==='nfl'?'-weekly':'-daily')+'-player-v1'||
  !b[period]||r?.[period]!==b[period]||r.capturedAt!==b.capturedAt||!finite(at)||!finite(end)||end>now||
  !Array.isArray(b.games)||!Array.isArray(b.picks)||!Array.isArray(r.legs)||!A.eligibleForLearning(b)||!A.eligibleForLearning(r))return;
 for(const p of b.picks){
  const games=b.games.filter(g=>String(g.id)===String(p.gameId)),g=games[0],x=p.intelligence;
  if(games.length!==1||!g.awayId||!g.homeId||g.awayId===g.homeId||![g.awayId,g.homeId].includes(String(p.teamId))||
   ts(p.date)!==ts(g.date)||!A.eligibleForLearning(p)||p.key!==[g.id,p.playerId,p.metric,p.line,p.direction].join(':')||
   !x||!A.eligibleForLearning(x)||x.sport!==sport||x.availabilityVerified!==true||!S.forecast(p,x,at))continue;
  const grades=r.legs.filter(q=>q.key===p.key),q=grades[0];
  if(grades.length!==1||q.marketSettlement!==false||!A.eligibleForLearning(q)||!(ts(q.observedAt)>ts(p.date)&&ts(q.observedAt)<=end)||
   !I.validValue(p.metric,q.actual)||q.status!==((p.direction==='under'?q.actual<p.line:q.actual>=p.line)?'hit':'miss'))continue;
  scores.add(x,q.actual,'slate');
 }
}
// Match the frozen, identity-bound workload trend evidence to the already
// verified outcome row. Descriptive cohort evidence, not a promoted weight.
function roleShift(b,p){
 const r=p.roleEvidence,q=r?.shiftEvidence;
 if(r?.policy!=='matched-workload-role-v1'||q?.policy!=='opportunity-shift-v1'||r.gameId!==String(b.gameId)||ts(r.kickoff)!==ts(b.kickoff)||r.sport!==b.sport.split(':')[0]||r.playerId!==String(p.playerId)||r.teamId!==String(p.teamId)||!Number.isInteger(r.sample)||r.sample<8||r.sample>10||![r.recent,r.prior,q.priorMedian,q.recentMedian].every(v=>finite(v)&&v>=0)||!['stable','repeated-change','single-game-sensitive','mixed-change','insufficient evidence'].includes(q.status))return null;
 if(q.status==='stable'&&r.trend!=='stable'||['repeated-change','single-game-sensitive','mixed-change'].includes(q.status)&&(!['expanding','declining'].includes(r.trend)||q.total!==5||!Number.isInteger(q.support)||q.support<0||q.support>5||q.status==='repeated-change'&&q.support<4))return null;
 return [b.sport,b.modelVersion,p.metric,p.direction,r.metric,r.trend,q.status].join('|');
}
function build(boards,results,now=Date.now(),researchBoards=[],researchResults=[],slates=[],prior=null){
 const scores=milestoneScores();
 for(const slate of slates)scoreSlate(slate,now,scores);
 const first=new Map(),bad=new Set(),rs=unique(results),groups={},shifts={};
 const captures=new Map(),ambiguous=new Set();
 for(const b of unique(boards).values()){
  const at=ts(b.capturedAt),g={id:b.gameId,date:b.kickoff,competitors:['away','home'].map(homeAway=>({homeAway,team:{id:b[homeAway+'Id']}}))};
  if(!routes[b.sport]||b.intelligenceVersion!==I.VERSION||!A.eligibleForLearning(b)||b.sportsOnly!==true||!b.personnelVerified||!finite(at)||at>now||!V.valid(b,b.sport,g,at))continue;
  const id=[b.sport,b.gameId,ts(b.kickoff)].join('|'),old=first.get(id);
  // A game may have a legacy first board or add a new athlete later. Freeze
  // each identity-bound distribution before looking up any final statistics.
  for(const field of ['legs','playerIntelligenceResearch'])for(const p of b[field]||[]){
   const x=p.intelligence;
   if(!x?.playerId||!x.teamId||!x.milestones||x.cohort!=null||tactical(x)||!A.eligibleForLearning(p)||
    ![b.awayId,b.homeId].includes(p.teamId)||p.key!==[b.gameId,p.playerId,p.metric,p.line,p.direction].join(':')||
    !verifiedForecast(b,p,x)||!S.forecast({...p,gameId:b.gameId,date:b.kickoff},x,at))continue;
   const key=[id,p.teamId,p.playerId,p.metric,p.direction,x.method].join('|'),prior=captures.get(key);
   if(!prior||at<prior.at){captures.set(key,{at,b,p,field});ambiguous.delete(key)}
   else if(at===prior.at&&(prior.b.id!==b.id||prior.p.key===p.key&&JSON.stringify(prior.p.intelligence)!==JSON.stringify(x)))ambiguous.add(key);
  }
  if(!old||at<ts(old.capturedAt)){first.set(id,b);bad.delete(id)}else if(at===ts(old.capturedAt)&&JSON.stringify(old)!==JSON.stringify(b))bad.add(id);
 }
 for(const [key,{b,p,field}] of captures){
  if(ambiguous.has(key))continue;
  const r=rs.get(b.id),grades=(r?.[field]||[]).filter(q=>q.key===p.key),q=grades[0];
  if(r?.gameId!==b.gameId||r.sport!==b.sport||r.source!==source+routes[b.sport]+'/summary?event='+b.gameId||
   grades.length!==1||q.marketSettlement!==false||!A.eligibleForLearning(r)||!A.eligibleForLearning(q)||
   !(ts(q.observedAt)>ts(b.kickoff)&&ts(q.observedAt)<=ts(r.observedAt)&&ts(r.observedAt)<=now)||
   q.status!==((p.direction==='under'?q.actual<p.line:q.actual>=p.line)?'hit':'miss'))continue;
  scores.add(p.intelligence,q.actual,'matchup');
 }
 for(const [game,b] of first){
  if(bad.has(game))continue;
  const r=rs.get(b.id),at=ts(r?.observedAt),kick=ts(b.kickoff);
  if(!r||!A.eligibleForLearning(r)||r.sport!==b.sport||r.gameId!==b.gameId||r.source!==source+routes[b.sport]+'/summary?event='+b.gameId||!finite(at)||at<=kick||at>now)continue;
  // One observation per metric/direction/method per physical fixture. Choose
  // the first archived row before settlement; never select on its outcome.
  const seen=new Set();
  for(const [p,grades,higher] of [...b.legs.map(p=>[p,r.legs]),...(b.playerIntelligenceResearch||[]).map(p=>[p,r.playerIntelligenceResearch]),...(b.higherThresholds||[]).map(p=>[p,r.higherThresholds,true])]){
   const x=p.intelligence;if(tactical(x)||!A.eligibleForLearning(p)||(higher?!verifiedHigher(b,p,x):x?.cohort!=null||!verifiedForecast(b,p,x))||![b.awayId,b.homeId].includes(p.teamId)||p.key!==[b.gameId,p.playerId,p.metric,p.line,p.direction].join(':'))continue;
   const k=I.groupKey(x);if(seen.has(k))continue;seen.add(k);
   const a=(grades||[]).filter(q=>q.key===p.key),q=a[0],obs=ts(q?.observedAt);
   if(a.length!==1||!A.eligibleForLearning(q)||!['hit','miss'].includes(q.status)||q.marketSettlement!==false||!I.validValue(p.metric,q.actual)||!finite(obs)||obs<=kick||obs>at||(q.status==='hit')!==(p.direction==='under'?q.actual<p.line:q.actual>=p.line))continue;
   const row={game,kick,p:x.enhancedProbability,base:x.baselineProbability,y:Number(q.status==='hit'),observed:obs,edge:x.estimatedEdge,stress:x.stressProbability,lower:x.historicalInterval?.[0]};
   (groups[k]||=[]).push(row);
   const shift=roleShift(b,p);if(shift){const cohort=shifts[shift]||=[];if(!cohort.some(x=>x.game===game))cohort.push(row);}
  }
 }
 const tacticalResults=unique([...results,...researchResults]);
 for(const {b,p,field,game,key} of tacticalCaptures([...boards,...researchBoards],now)){
  const r=tacticalResults.get(b.id),at=ts(r?.observedAt),kick=ts(b.kickoff),x=p.intelligence,a=(r?.[field]||[]).filter(q=>q.key===p.key),q=a[0],obs=ts(q?.observedAt);
  if(!r||!A.eligibleForLearning(r)||r.sport!==b.sport||r.gameId!==b.gameId||r.source!==source+routes[b.sport]+'/summary?event='+b.gameId||!finite(at)||at<=kick||at>now||a.length!==1||!A.eligibleForLearning(q)||!['hit','miss'].includes(q.status)||q.marketSettlement!==false||!I.validValue(p.metric,q.actual)||!finite(obs)||obs<=kick||obs>at||(q.status==='hit')!==(p.direction==='under'?q.actual<p.line:q.actual>=p.line))continue;
  if(S.forecast({...p,gameId:b.gameId,date:b.kickoff},x,ts(b.capturedAt)))scores.add(x,q.actual,'matchup');
  (groups[key]||=[]).push({game,kick,p:x.enhancedProbability,base:x.baselineProbability,y:Number(q.status==='hit'),observed:obs,edge:x.estimatedEdge,stress:x.stressProbability,lower:x.historicalInterval?.[0]});
 }
 const paired={};
 const report=Object.fromEntries(Object.entries(groups).map(([k,rows])=>{
  rows.sort((a,b)=>a.kick-b.kick||a.game.localeCompare(b.game));
  // Recent 500 fixtures per group, fixed prospective policy evaluation.
  const records=rows.slice(-500),m=C.metrics(records),base=C.metrics(records.map(x=>({...x,p:x.base})));
  const sport=k.split('|')[0],bucket=k.endsWith('|higher-threshold')?'higher':'standard';
  const target=(paired[sport]||={standard:[],higher:[]})[bucket];
  target.push(...records);
  const tiers=Object.fromEntries(I.TIERS.map(t=>{const xs=records.filter(x=>x.p>=t.p&&x.edge>=t.edge&&x.stress>=t.stress&&x.lower>=t.localLower);return [t.stars,{n:xs.length,hits:xs.reduce((s,x)=>s+x.y,0),average:xs.length?xs.reduce((s,x)=>s+x.p,0)/xs.length:null}]}));
  return [k,{n:m.n,hits:m.hits,baselineBrier:base.brier,enhancedBrier:m.brier,baselineLogLoss:base.logLoss,enhancedLogLoss:m.logLoss,ece:m.ece,through:new Date(Math.max(...records.map(x=>x.observed))).toISOString(),tiers}];
 }));
 for(const cohorts of Object.values(paired))for(const [key,xs] of Object.entries(cohorts)){
  const enhanced=C.metrics(xs),baseline=C.metrics(xs.map(x=>({...x,p:x.base})));
  cohorts[key]={n:xs.length,games:new Set(xs.map(x=>x.game)).size,baselineBrier:baseline.brier,enhancedBrier:enhanced.brier,baselineLogLoss:baseline.logLoss,enhancedLogLoss:enhanced.logLoss};
 }
 const roleShiftScores=Object.fromEntries(Object.entries(shifts).map(([k,rows])=>{const m=C.metrics(rows),base=C.metrics(rows.map(x=>({...x,p:x.base})));return [k,{n:m.n,hits:m.hits,games:new Set(rows.map(x=>x.game)).size,baselineBrier:base.brier,enhancedBrier:m.brier,observedRate:m.accuracy,observedInterval:m.interval,ece:m.ece,state:'descriptive-only'}]}));
 return {version:I.VERSION,paired,roleShiftScores,milestoneScores:scores.report(),scriptLadderCalibration:require('./script-ladder-calibration.cjs').build(boards,results,now,prior?.scriptLadderCalibration),generatedAt:new Date(now).toISOString(),scope:'First prospective sports-only forecast per game and metric/direction/method; no historical backfill or market data',groups:report};
}
module.exports={build,verifiedForecast,tacticalCaptures,roleShift};
