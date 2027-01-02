'use strict';
// Prospective, sports-only evaluation. No new network requests or mutations of
// captures. A missing, stale, or failed evidence cohort means default weights.
const I=require('../ai-core/player-intelligence-v647.js'),V=require('../dashboard/matchup-board.js'),D=require('../dashboard/dynamic-parlay.js'),S=require('../ai-core/sharp-money-v2.js'),L=require('./league-matchups.cjs'),IV=require('./player-intelligence-validation.cjs'),A=require('../dashboard/market-access.js'),C=require('../ai-core/probability-calibration.js');
const ts=Date.parse,finite=Number.isFinite,VERSION='v647-performance-v1',routes={nfl:'football/nfl',nba:'basketball/nba'},source='https://site.api.espn.com/apis/site/v2/sports/';
const ML=require('../ai-core/margin-learning.js');
const ordered=rows=>rows.slice().sort((a,b)=>a.kick-b.kick||a.id.localeCompare(b.id));
function unique(rows){const m=new Map(),bad=new Set();for(const r of rows||[]){if(!r?.id)continue;if(m.has(r.id)&&JSON.stringify(m.get(r.id))!==JSON.stringify(r))bad.add(r.id);else m.set(r.id,r)}for(const k of bad)m.delete(k);return m}
function official(b,r,now){return !!(r&&r.sport===b.sport&&r.gameId===b.gameId&&r.source===source+routes[b.sport]+'/summary?event='+b.gameId&&ts(r.observedAt)>ts(b.kickoff)&&ts(r.observedAt)<=now)}
function outcome(b,p,r,grades,now){
 if(!official(b,r,now))return null;
 const matches=(grades||[]).filter(x=>x?.key===p.key),q=matches[0];
 if(matches.length!==1||q.marketSettlement!==false||!['hit','miss'].includes(q.status)||!I.validValue(p.metric,q.actual)||!(ts(q.observedAt)>ts(b.kickoff)&&ts(q.observedAt)<=ts(r.observedAt))||((q.status==='hit')!==(p.direction==='under'?q.actual<p.line:q.actual>=p.line)))return null;
 return {y:Number(q.status==='hit'),observed:ts(q.observedAt),...(q.tacticalOutcome&&['leading','competitive','trailing'].includes(q.tacticalOutcome.state)?{tacticalOutcome:q.tacticalOutcome}: {})};
}
function first(boards,identity){
 const out=new Map(),bad=new Set();
 for(const b of boards){const k=identity(b),old=out.get(k);if(!old||ts(b.capturedAt)<ts(old.capturedAt)){out.set(k,b);bad.delete(k)}else if(ts(b.capturedAt)===ts(old.capturedAt)&&JSON.stringify(b)!==JSON.stringify(old))bad.add(k)}
 return [...out].filter(([k])=>!bad.has(k)).map(([,b])=>b);
}
function summary(rows){
 const estimates=rows.filter(x=>finite(x.p)&&x.p>0&&x.p<1&&finite(x.base)&&x.base>0&&x.base<1),n=rows.length,hits=rows.reduce((s,x)=>s+x.y,0);
 return {n,hits,accuracy:n?hits/n:null,interval:n?I.interval(hits/n,n):null,estimatedN:estimates.length,baseline:C.metrics(estimates.map(x=>({...x,p:x.base}))),enhanced:C.metrics(estimates)};
}
function grouping(rows,key,max=300){
 const m=new Map();for(const r of rows){const k=key(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}
 return Object.fromEntries([...m].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0])).slice(0,max).map(([k,v])=>[k,summary(v)]));
}
const mix=(row,w)=>({...row,p:row.base+w*(row.p-row.base)});
const improves=(a,b)=>a.n>=60&&a.hits>=5&&a.n-a.hits>=5&&b.brier-a.brier>=.002&&a.logLoss<=b.logLoss&&a.ece<=Math.min(.08,b.ece+.005);
// Fixed candidate weights, selected on training only; validation/test are
// chronological, disjoint and embargoed by the next partition's capture time.
// We reduce contextual influence modestly; never extrapolate it upward.
function propose(input){
 const rows=ordered(input).slice(-500);if(rows.length<200)return null;
 const days=[...new Set(rows.map(r=>new Date(r.kick).toISOString().slice(0,10)))];if(days.length<18)return null;
 const cut1=Date.parse(days[Math.floor(days.length*.5)]),cut2=Date.parse(days[Math.floor(days.length*.75)]);
 const groups=[rows.filter(r=>r.kick<cut1&&r.observed<cut1),rows.filter(r=>r.kick>=cut1&&r.kick<cut2&&r.observed<cut2),rows.filter(r=>r.kick>=cut2)];
 // The observation must precede even the earliest next-partition *capture*.
 for(let i=0;i<2;i++){const boundary=Math.min(...groups[i+1].map(r=>r.captured));groups[i]=groups[i].filter(r=>r.observed<boundary)}
 if(groups.some(g=>g.length<60))return null;
 const candidates=[1,.9,.8].map(weight=>({weight,trials:groups.map(g=>C.metrics(g.map(r=>mix(r,weight))))}));
 const best=candidates.slice().sort((a,b)=>a.trials[0].brier-b.trials[0].brier||b.weight-a.weight)[0],base=candidates[0];
 if(best.weight===1||!best.trials.every((a,i)=>improves(a,base.trials[i])))return null;
 return {weight:best.weight,through:new Date(Math.max(...rows.map(r=>r.observed))).toISOString(),train:best.trials[0],validation:best.trials[1],test:best.trials[2],incumbent:base.trials.map(x=>({n:x.n,brier:x.brier,logLoss:x.logLoss,ece:x.ece}))};
}
function jointGroups(rows){
 const m=new Map();for(const r of rows){if(!finite(r.p)||!finite(r.base)||!r.group)continue;if(!m.has(r.group))m.set(r.group,[]);m.get(r.group).push(r)}
 return Object.fromEntries([...m].map(([key,v])=>{const xs=ordered(v).slice(-500),s=summary(xs),tiers=Object.fromEntries(I.TIERS.map(t=>{const a=xs.filter(x=>x.lower>=t.p&&x.edge>=t.edge&&x.stress>=t.stress);return [t.stars,{n:a.length,hits:a.reduce((n,x)=>n+x.y,0),average:a.length?a.reduce((n,x)=>n+x.p,0)/a.length:null}]}));return [key,{n:s.n,hits:s.hits,baselineBrier:s.baseline.brier,enhancedBrier:s.enhanced.brier,baselineLogLoss:s.baseline.logLoss,enhancedLogLoss:s.enhanced.logLoss,ece:s.enhanced.ece,through:new Date(Math.max(...xs.map(x=>x.observed))).toISOString(),tiers}]}))
}
function build(boards,results,leagueBoards=[],leagueResults=[],now=Date.now(),validation=null,researchBoards=[],researchResults=[],previousRoleProduction=null){
 validation=validation||IV.build(boards,results,now,researchBoards,researchResults);
 const rs=unique(results),ls=unique(leagueResults),eligible=[...unique(boards).values()].filter(b=>routes[b.sport]&&b.sportsOnly===true&&b.personnelVerified===true&&A.eligibleForLearning(b)&&ts(b.capturedAt)<=now&&V.valid(b,b.sport,{id:b.gameId,date:b.kickoff,competitors:['away','home'].map(homeAway=>({homeAway,team:{id:b[homeAway+'Id']}}))},ts(b.capturedAt)));
 const games=first(eligible,b=>[b.sport,b.gameId,ts(b.kickoff),b.modelVersion==='matchup-sharp-money-v2'?'v2':'legacy'].join('|')),individual=[],cards=[],prospective=[],counts={pending:0,unverified:0,voidOrPush:0};
 const gradeCard=(b,d,legs,record,kind,id)=>{
  if(!legs.length)return;
  const graded=legs.map(p=>{const g=record(p);return g&&outcome(g.board,p,g.result,g.result?.legs,now)});
  if(graded.some(y=>!y)){counts.pending++;return;}
  const m=d?.policy===S.VERSION&&d.status==='research-ready'?d.jointModel:null,xs=legs.map(p=>p.intelligence),kick=ts(b.kickoff||b.firstStart);
  const r={id,kick,sport:b.sport,kind,size:legs.length,version:d?.policy||'legacy',stars:d?.elite?.stars||0,y:Number(graded.every(q=>q.y===1)),observed:Math.max(...graded.map(q=>q.observed)),p:m?.enhanced.estimate??null,base:m?.baseline.estimate??null,lower:m?.enhanced.lower,stress:m?.stress.lower,edge:m?.edge.conservative,group:m&&xs.every(Boolean)?S.groupKey(kind,xs,m):null};cards.push(r);
 };
 for(const b of games){
  const r=rs.get(b.id),id=[b.sport,b.gameId,ts(b.kickoff)].join('|'),kick=ts(b.kickoff);
  gradeCard(b,b.dynamicParlay,b.legs,()=>({board:b,result:r}),'matchup',id+'|'+b.modelVersion);
  const seen=new Set();
  for(const [p,grades] of [...b.legs.map(p=>[p,r?.legs]),...(b.playerIntelligenceResearch||[]).map(p=>[p,r?.playerIntelligenceResearch])]){
   const key=p.key;if(p.evidenceType==='role-production-validation'||seen.has(key)||!A.eligibleForLearning(p))continue;seen.add(key);
   const q=outcome(b,p,r,grades,now);
   if(!q){const status=(grades||[]).find(z=>z.key===key)?.status;if(['void','push'].includes(status))counts.voidOrPush++;else if(status==='unverified')counts.unverified++;else counts.pending++;continue}
   const x=p.intelligence,verified=IV.verifiedForecast(b,p,x);
   const role=p.roleEvidence,bound=role?.policy==='matched-workload-role-v1'&&role.gameId===b.gameId&&role.playerId===String(p.playerId)&&role.teamId===String(p.teamId)&&ts(role.kickoff)===kick&&role.sport===b.sport&&Number.isInteger(role.sample)&&role.sample>=8&&role.sample<=10&&['stable','declining','expanding','insufficient baseline'].includes(role.trend);
   const tactical=p.context?.basketballTactical,te=tactical?.evidence,tacticalBound=b.sport==='nba'&&te?.policy==='nba-observed-matchup-v1'&&te.gameId===String(b.gameId)&&te.playerId===String(p.playerId)&&te.teamId===String(p.teamId)&&te.metric===p.metric&&ts(te.kickoff)===kick&&ts(te.observedAt)<=ts(b.capturedAt)&&Array.isArray(tactical.used)&&tactical.used.length>0;
   const nflTactical=b.sport==='nfl'&&p.context?.unifiedTactical?.policy==='nfl-unified-overlap-v1'&&finite(p.context?.tacticalAdjustment)&&p.context.tacticalAdjustment!==0;
   const scenario=p.context?.tacticalScenario,ev=scenario?.evidence,scenarioBound=verified&&x.method?.startsWith('bounded-context-tactical')&&ev?.gameId===String(b.gameId)&&ev.playerId===String(p.playerId)&&ev.teamId===String(p.teamId)&&ev.metric===p.metric&&ts(ev.kickoff)===kick&&ts(ev.observedAt)<=ts(b.capturedAt);
   const actualState=scenarioBound?q.tacticalOutcome?.state:null,stateEstimate=actualState?scenario.mix?.find(s=>s.state===actualState):null;
   const row={tacticalCohort:scenarioBound?'measured-scenario-opportunity':tacticalBound?'observed-opportunity':nflTactical?'active-nfl-tactical':null,scenarioScore:stateEstimate&&finite(stateEstimate.probability)?(scenario.mix||[]).reduce((n,s)=>n+(s.probability-Number(s.state===actualState))**2,0):null,opportunityError:scenarioBound&&finite(q.tacticalOutcome?.observedOpportunity)&&finite(ev.scenarios?.baselineOpportunity)&&ev.scenarios.baselineOpportunity>0?Math.abs(q.tacticalOutcome.observedOpportunity-ev.scenarios.baselineOpportunity*(1+(scenario.script||0)+(scenario.secondaryAdjustment||0))):null,roleCohort:bound?(role.changed?'changed':role.stable?'stable':'uncertain'):null,id:id+'|'+key+'|'+b.modelVersion,fixture:id,kick,captured:ts(b.capturedAt),sport:b.sport,playerId:p.playerId,metric:p.metric,direction:p.direction,method:verified?x.method:'unmodeled',version:b.modelVersion,p:verified?x.enhancedProbability:null,base:verified?x.baselineProbability:null,stars:verified?x.elite?.stars||0:0,...q};
   individual.push(row);
   if(verified&&!x.method?.startsWith('bounded-context-tactical'))prospective.push(row);
   if(scenarioBound){row.scenarioScore=null;row.opportunityError=null;}
  }
 }
 const tacticalResults=unique([...results,...researchResults]),scenarioSettlements=[];
 for(const {b,p,field,game} of IV.tacticalCaptures([...boards,...researchBoards],now)){
  const r=tacticalResults.get(b.id),q=outcome(b,p,r,r?.[field],now),x=p.intelligence;if(!q)continue;
  const scenario=p.context?.tacticalScenario,ev=scenario?.evidence,actual=q.tacticalOutcome?.state,mix=x.scenarioReplay,state=mix?.find(s=>s.state===actual);
  const row={id:game+'|'+p.key+'|'+b.id,fixture:game,kick:ts(b.kickoff),captured:ts(b.capturedAt),sport:b.sport,playerId:p.playerId,metric:p.metric,direction:p.direction,method:x.method,version:b.modelVersion,p:x.enhancedProbability,base:x.baselineProbability,stars:x.elite?.stars||0,...q,scenarioScore:state?mix.reduce((n,s)=>n+(s.probability-Number(s.state===actual))**2,0):null,opportunityError:state&&finite(q.tacticalOutcome?.observedOpportunity)&&finite(ev?.scenarios?.baselineOpportunity)?Math.abs(q.tacticalOutcome.observedOpportunity-ev.scenarios.baselineOpportunity*state.multiplier*(1+(scenario.script||0)+(scenario.secondaryAdjustment||0))):null};
  if(field!=='higherThresholds')prospective.push(row);
  scenarioSettlements.push(row);
 }
 for(const b of first([...unique(leagueBoards).values()].filter(b=>routes[b.sport]&&b.sharpSelection&&D.valid(b.sharpSelection,b.legs)&&ts(b.capturedAt)<=now&&ts(b.capturedAt)<ts(b.firstStart)&&A.eligibleForLearning(b)),b=>[b.sport,b.day,b.sharpSelection.policy].join('|'))){
  const byGame=new Map(L.settlementBoards(b).map(g=>[g.gameId,g]));
  gradeCard(b,b.sharpSelection,b.legs,p=>{const g=byGame.get(p.gameId);return g?{board:g,result:ls.get(g.id)}:null},'league',b.id);
 }
 // One pregame prediction per game/category/direction/method for statistical
 // cohorts. Descriptive player/version totals are not independent samples.
 const distinct=new Map();
 for(const r of prospective.sort((a,b)=>a.captured-b.captured||a.id.localeCompare(b.id))){const k=[r.fixture,r.metric,r.direction,r.method].join('|');if(!distinct.has(k))distinct.set(k,r)}
 const modelRows=[...distinct.values()],trainGroups=new Map();
 for(const r of modelRows.filter(r=>r.method==='bounded-context-replay'&&r.direction==='over'||r.method==='bounded-context-tactical-v1'&&['over','under'].includes(r.direction))){const k=r.sport+'|'+r.metric+(r.method==='bounded-context-tactical-v1'?'|tactical|'+r.direction:'');if(!trainGroups.has(k))trainGroups.set(k,[]);trainGroups.get(k).push(r)}
 const adaptive=Object.fromEntries([...trainGroups].map(([k,rows])=>[k,propose(rows)]).filter(([,v])=>v));
 const generatedAt=new Date(now).toISOString(),scenarioRows=[...new Map(scenarioSettlements.filter(x=>finite(x.scenarioScore)).map(x=>[x.fixture,x])).values()],usageRows=[...new Map(scenarioSettlements.filter(x=>finite(x.opportunityError)).map(x=>[[x.fixture,x.playerId,x.metric].join("|"),x])).values()];
 return {version:VERSION,generatedAt,roleProduction:require('./player-workload.cjs').roleReport(boards,results,previousRoleProduction,now),zeroOpportunityMean:require('./nfl-opportunity-validation.cjs').report(eligible,results,now),tierMargins:ML.playerLearning(boards,results,now,S.validScriptTiers),milestoneScores:validation.milestoneScores,paired:validation.paired,scope:'Verified frozen NFL/NBA matchup records and league cards; other sports retain existing separate analytics. Descriptive totals may contain correlated observations.',counts,scenarioValidation:{n:scenarioRows.length,brier:scenarioRows.length?scenarioRows.reduce((n,x)=>n+x.scenarioScore,0)/scenarioRows.length:null,opportunityN:usageRows.length,meanAbsoluteOpportunityError:usageRows.length?usageRows.reduce((n,x)=>n+x.opportunityError,0)/usageRows.length:null},tacticalOutcomes:grouping(individual.filter(x=>x.tacticalCohort),r=>[r.sport,r.metric,r.direction,r.tacticalCohort].join('|')),roleOutcomes:grouping(individual.filter(x=>x.roleCohort),r=>[r.sport,r.metric,r.direction,r.roleCohort].join('|')),sports:grouping(individual,r=>r.sport),categories:grouping(individual,r=>[r.sport,r.metric,r.direction].join('|')),players:grouping(individual,r=>[r.sport,r.playerId].join('|'),150),versions:grouping(individual,r=>[r.sport,r.version].join('|')),stars:grouping(modelRows,r=>[r.sport,r.stars].join('|')),cards:grouping(cards,r=>[r.sport,r.kind,r.version,r.size,r.stars].join('|')),adaptive,joint:{version:S.VERSION,generatedAt,groups:jointGroups(cards)}};
}
module.exports={VERSION,build,propose,outcome,summary};
