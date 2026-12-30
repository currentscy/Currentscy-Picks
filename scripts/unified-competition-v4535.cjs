'use strict';
/* Fixed exploratory factor competition; no market inputs or production mutation. */
function family(label){
 const l=String(label).toLowerCase();
 if(/market|odds|kalshi|probability|favorite|betting/.test(l))return null;
 if(/injur|availability|lineup|personnel|starter|rotation|workload|fatigue|rest/.test(l))return "personnel";
 if(/opponent.adjust|opponent quality|strength of schedule/.test(l))return "opponent";
 if(/pressure|pass rush|coverage|tactical|scheme|matchup|wrestl|grappl|takedown|serve|return|pitch|goalie|goaltend|pressing|transition/.test(l))return "matchup";
 if(/defen|allowed|prevent|conced/.test(l))return "defense";
 if(/scor|offen|attack|shoot|shot|chance|striking|efficien|batting/.test(l))return "offense";
 if(/home|away|venue|surface|ballpark/.test(l))return "conditions";
 if(/form|record|recent|ranking|career|head.to.head/.test(l))return "form";
 return null;
}

function predict(p,now,onlyPolicy=null){
 const ts=Date.parse,ids=(p?.sides||[]).map(x=>x.id);
 if(!p?.id||!p.scope||!p.gameId||!p.modelVersion||!['top','matchup'].includes(p.kind)||ids.length!==2||ids.some(x=>typeof x!=='string'||!x)||ids[0]===ids[1]||!ids.includes(p.winnerId)||!Number.isFinite(ts(p.capturedAt))||!Number.isFinite(ts(p.kickoff))||ts(p.capturedAt)>now||now>=ts(p.kickoff))return null;
 const groups={};
 for(const f of p.factors||[]){const k=family(f.label);if(!k||!ids.includes(f.favors)||!Number.isFinite(f.strength)||f.strength<=0)continue;const pair=groups[k]||=[0,0],i=ids.indexOf(f.favors);pair[i]=Math.max(pair[i],f.strength);}
 const entries=Object.entries(groups),total=entries.reduce((s,[,a])=>s+a[0]+a[1],0);
 const variants=[['family-capped-v1',{}],['matchup-personnel-v1',{matchup:1.5,personnel:1.5,opponent:1.25,form:.65}],['defense-opponent-v1',{defense:1.5,opponent:1.5,form:.65}]];
 const candidates=variants.filter(([policy])=>!onlyPolicy||policy===onlyPolicy).map(([policy,weights])=>{const edge=entries.reduce((s,[k,a])=>s+(a[0]-a[1])*(weights[k]??1),0);const supported=entries.length>=2&&total>0&&Math.abs(edge)>1e-8;return {policy,supported,pick:supported?ids[edge>0?0:1]:p.winnerId,edge:supported?edge/total:null};});
 return {id:'factor-competition-v1|'+p.id,predictionId:p.id,scope:p.scope,kind:p.kind,gameId:p.gameId,modelVersion:p.modelVersion,kickoff:p.kickoff,originalCapturedAt:p.capturedAt,capturedAt:new Date(now).toISOString(),baseline:p.winnerId,groups,candidates};
}

function evaluate(captures,predictions,results,now){
 const ts=Date.parse,ps=new Map(predictions.map(p=>[p.id,p])),rs=new Map(),conflicts=new Set();
 for(const r of results){const x=rs.get(r.id);if(x&&(x.status!==r.status||x.actualWinnerId!==r.actualWinnerId||x.actualOutcome!==r.actualOutcome))conflicts.add(r.id);else rs.set(r.id,r);}
 const groups={},seen=new Set();let invalid=0;
 for(const c of [...captures].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)))){
 const p=ps.get(c.predictionId),at=ts(c.capturedAt),expected=p&&Number.isFinite(at)&&at<=now?predict(p,at):null;
 if(!expected||JSON.stringify(expected)!==JSON.stringify(c)){invalid++;continue;}
 const key=[c.scope,c.kind,c.modelVersion].join('|'),fixture=key+'|'+c.gameId+'|'+c.kickoff;if(seen.has(fixture))continue;seen.add(fixture);
 const r=rs.get(c.predictionId),actual=r?.actualOutcome==='draw'?'draw':r?.actualWinnerId;
 const valid=!!r&&!conflicts.has(r.id)&&['hit','miss'].includes(r.status)&&Number.isFinite(ts(r.observedAt))&&ts(r.observedAt)>=ts(c.kickoff)&&ts(r.observedAt)<=now&&[...p.sides.map(s=>s.id),'draw'].includes(actual)&&((actual===c.baseline)===(r.status==='hit'));
 for(const v of c.candidates){const k=key+'|'+v.policy,g=groups[k]||={scope:c.scope,kind:c.kind,modelVersion:c.modelVersion,policy:v.policy,captured:0,supported:0,changed:0,pending:0,ungraded:0,rows:[]};g.captured++;g.supported+=Number(v.supported);g.changed+=Number(v.pick!==c.baseline);if(!valid){g[ts(c.kickoff)>now?'pending':'ungraded']++;continue;}if(v.supported)g.rows.push({kickoff:c.kickoff,baseline:c.baseline===actual,candidate:v.pick===actual,changed:v.pick!==c.baseline});}
 }
 const stats=rows=>{const n=rows.length,b=rows.filter(x=>x.baseline).length,c=rows.filter(x=>x.candidate).length;return {n,baselineHits:b,candidateHits:c,baselineAccuracy:n?b/n:null,candidateAccuracy:n?c/n:null,delta:n?(c-b)/n:null,changed:rows.filter(x=>x.changed).length,challengerOnlyWins:rows.filter(x=>x.candidate&&!x.baseline).length,baselineOnlyWins:rows.filter(x=>x.baseline&&!x.candidate).length};};
 for(const g of Object.values(groups)){const rows=g.rows.sort((a,b)=>ts(a.kickoff)-ts(b.kickoff)),cut=rows[Math.floor(rows.length*2/3)]?.kickoff.slice(0,10);g.paired=stats(rows);g.early=stats(rows.filter(x=>x.kickoff.slice(0,10)<cut));g.later=stats(rows.filter(x=>x.kickoff.slice(0,10)>=cut));g.state=!g.supported?'missing_evidence':!g.changed?'no_selection_difference':!g.paired.n?'awaiting_verified_finals':'shadow_comparison';g.productionEligible=false;delete g.rows;}
 return {groups,invalidCaptures:invalid,conflictingResults:conflicts.size,productionChanged:false,limitations:['Fixed descriptive alternatives, not exact production-engine replays','Only archived displayed factor subset; absent data not inferred','No market features or probability estimates','Chronological descriptive partitions, not a promotion test; no automatic model mutation']};
}
// V102 historical score resampling recovered from the identical Git blob
// ef65a2dafebb5f1a68f1f37a8e200fd95957ecc5 (main and pre-foundation backup).
// Enumerating the uniform independent draws removes Monte Carlo noise;
// this is the same score calculation, not the obsolete DOM wrapper.
const NCAA=require('../ai-core/ncaa-production-learning.js'),recoveredBootstrap=NCAA.recoveredBootstrap;
function legacyReplay(events,now){
 const DAY=86400000,ts=Date.parse,by=new Map(),conflicts=new Set();
 for(const e of events||[]){
  if(e.sport!=='ncaa-football'||e.completed!==true||/cancel|abandon|retir|walkover|withdraw|no.contest/i.test(e.status||'')||!e.eventKey||!/^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/football\/college-football\/scoreboard\?/.test(e.sourceUrl||''))continue;
  const start=ts(e.scheduledStart),observed=ts(e.observedAt||e.lastObservedAt),a=e.teams?.find(x=>x.homeAway==='away'),h=e.teams?.find(x=>x.homeAway==='home');
  const score=x=>/^\d+$/.test(String(x??''))?Number(x):null,as=score(a?.score),hs=score(h?.score);
  if(!Number.isFinite(start)||start>=now-2*DAY||!Number.isFinite(observed)||observed<start||observed>now||!a?.sourceTeamId||!h?.sourceTeamId||a.sourceTeamId===h.sourceTeamId||as===null||hs===null||as===hs||a.winner===false&&as>hs||h.winner===false&&hs>as||a.winner===true&&as<hs||h.winner===true&&hs<as)continue;
  const row={id:e.eventKey,start,ids:[String(a.sourceTeamId),String(h.sourceTeamId)],as,hs};
  if(by.has(row.id)&&JSON.stringify(by.get(row.id))!==JSON.stringify(row))conflicts.add(row.id);else by.set(row.id,row);
 }
 const games=[...by.values()].filter(x=>!conflicts.has(x.id)).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id)),history=new Map(),rows=[];let i=0,eligible=0,abstained=0;
 const mean=(r,k)=>r.reduce((n,x)=>n+x[k],0)/r.length;
 for(const g of games){
  while(i<games.length&&games[i].start<g.start-2*DAY){
   const x=games[i++];for(const [id,scored,allowed] of [[x.ids[0],x.as,x.hs],[x.ids[1],x.hs,x.as]]){const r=history.get(id)||[];r.push({scored,allowed});history.set(id,r.slice(-5))}
  }
  const a=history.get(g.ids[0])||[],h=history.get(g.ids[1])||[],c=recoveredBootstrap(a,h);if(!c)continue;eligible++;
  // Same input coverage; fixed simple mean-score benchmark, not live NCAA.
  const ap=Math.round((mean(a,'scored')+mean(h,'allowed'))/2),hp=Math.round((mean(h,'scored')+mean(a,'allowed'))/2),base=ap>hp?'0':hp>ap?'1':null;
  if(base===null||c.pick===null){abstained++;continue}
  const actual=g.as>g.hs?'0':'1';rows.push({start:g.start,baseline:base===actual,candidate:c.pick===actual,changed:base!==c.pick});
 }
 const boundary=rows[Math.floor(rows.length*2/3)]?.start,day=t=>Math.floor(t/DAY),train=rows.filter(r=>day(r.start)<day(boundary)),holdout=rows.filter(r=>day(r.start)>=day(boundary));
 const stats=r=>{const n=r.length,b=r.filter(x=>x.baseline).length,c=r.filter(x=>x.candidate).length;return {n,baselineHits:b,candidateHits:c,baselineAccuracy:n?b/n:null,candidateAccuracy:n?c/n:null,delta:n?(c-b)/n:null,changed:r.filter(x=>x.changed).length}};
 return {source:'v102-ncaa-simulation.js',sourceBlob:'ef65a2dafebb5f1a68f1f37a8e200fd95957ecc5',scope:'ncaa',method:'Exact uniform historical score resampling, last five prior finals, minimum three per team, 48-hour embargo; chronological same-day grouped holdout; identical scored fixtures',games:games.length,eligible,abstained,conflicts:conflicts.size,paired:stats(rows),training:stats(train),holdout:stats(holdout),productionParity:false,productionEligible:false,state:rows.length?'retrospective_challenger':'insufficient_evidence',limitations:['Historical final scores, not historical pregame snapshots','Simple mean-score comparator is not the current production model','Win shares are not calibrated probabilities','No live activation; independent prospective comparison required']};
}
// Compare only the original immutable matchup forecast and its pregame shadow.
function legacyProspective(predictions,results,now){
 const ts=Date.parse,finite=Number.isFinite,by=new Map(),conflicts=new Set(),seen=new Set(),rows=[],coverage={captured:0,invalid:0,abstained:0,pending:0,ungraded:0};
 for(const r of results){if(!r?.id)continue;const prior=by.get(r.id);if(prior&&JSON.stringify(prior)!==JSON.stringify(r))conflicts.add(r.id);else by.set(r.id,r)}
 const ordered=predictions.filter(p=>p?.scope==='ncaa'&&p.kind==='matchup'&&p.legacyNcaa).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)));
 for(const p of ordered){
  const x=p.legacyNcaa,away=p.sides?.find(s=>s.side==='away'),home=p.sides?.find(s=>s.side==='home'),at=ts(x.capturedAt),archived=ts(p.capturedAt),kick=ts(p.kickoff);
  if(!p.id||!p.gameId||!p.modelVersion||!away||!home||!finite(at)||!finite(archived)||!finite(kick)||at>archived||archived>=kick||archived>now){coverage.invalid++;continue}
  const g={id:p.gameId,date:p.kickoff,competitors:[{homeAway:'away',team:{id:away.id,displayName:away.name}},{homeAway:'home',team:{id:home.id,displayName:home.name}}]};
  const forecast={winner:p.winner,modelVersion:p.modelVersion,awayScore:p.projected?.[away.id],homeScore:p.projected?.[home.id],rankScore:p.rankScore};
  const expected=NCAA.legacyCapture(g,forecast,x.inputs?.away,x.inputs?.home,at);
  if(!expected||JSON.stringify(expected)!==JSON.stringify(x)||p.winnerId!==x.baseline.winnerId){coverage.invalid++;continue}
  const key=p.gameId+'|'+kick;if(seen.has(key))continue;seen.add(key);coverage.captured++;
  if(!x.candidate.pick){coverage.abstained++;continue}
  const r=by.get(p.id),observed=ts(r?.observedAt),as=r?.actual?.[away.id],hs=r?.actual?.[home.id],actual=as>hs?away.id:home.id;
  if(!r||conflicts.has(p.id)||!['hit','miss'].includes(r.status)||!finite(observed)||observed<kick||observed>now||!/^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/football\/college-football\/scoreboard(?:\?|$)/.test(r.source||'')||![as,hs].every(v=>Number.isInteger(v)&&v>=0)||as===hs||r.actualWinnerId!==actual||(p.winnerId===actual)!==(r.status==='hit')){coverage[kick>now?'pending':'ungraded']++;continue}
  const winner=x.candidate.pick==='0'?away.id:home.id,be=Math.abs(forecast.awayScore-as)+Math.abs(forecast.homeScore-hs),ce=Math.abs(x.candidate.awayScore-as)+Math.abs(x.candidate.homeScore-hs);
  rows.push({id:p.id,model:p.modelVersion,kick,at,observed,b:p.winnerId===actual,c:winner===actual,changed:winner!==p.winnerId,be,ce});
 }
 const metrics=r=>{const n=r.length,b=r.filter(x=>x.b).length,c=r.filter(x=>x.c).length;return {n,baselineHits:b,candidateHits:c,baselineAccuracy:n?b/n:null,candidateAccuracy:n?c/n:null,delta:n?(c-b)/n:null,changed:r.filter(x=>x.changed).length,baselineScoreMAE:n?r.reduce((v,x)=>v+x.be,0)/(2*n):null,candidateScoreMAE:n?r.reduce((v,x)=>v+x.ce,0)/(2*n):null}};
 const groups={};for(const model of new Set(rows.map(x=>x.model))){
  const sorted=rows.filter(x=>x.model===model).sort((a,b)=>a.kick-b.kick||a.id.localeCompare(b.id)),training=sorted.slice(0,100),boundary=training.length===100?Math.max(...training.map(x=>x.observed)):Infinity,holdout=sorted.filter(x=>x.at>boundary&&x.kick>boundary).slice(0,50),t=metrics(training),h=metrics(holdout);
  groups[model]={paired:metrics(sorted),training:t,holdout:h,meetsResearchThreshold:training.length===100&&holdout.length===50&&t.delta>0&&h.delta>=.05&&h.candidateScoreMAE<=h.baselineScoreMAE,productionEligible:false};
 }
 return {version:NCAA.LEGACY,coverage,paired:metrics(rows),groups,productionEligible:false,productionChanged:false,note:'Original archived pregame matchup winner and score versus exact recovered V102 on the same fixture; no historical backfill, no market inputs, no automatic promotion. 100 training and 50 later independent captures per exact production model are a research threshold only.'};
}

/* Four-way prospective competition, fed by the existing pregame market collection.
 * All decisions are local math on one immutable input; no network or AI calls. */
const FOUR='shared-market-competition-v1',WEIGHTS=[0,.25,.5,.75,1],MAX_QUOTE_AGE=30*60000;
const fourKey=p=>[p.scope,p.modelVersion,p.window,p.mode].join('|');
function fourWindow(kick,now){const h=(kick-now)/3600000;return h>336?null:h>168?'two-week':h>24?'one-week':h>1?'day':'hour'}
function uniqueWinner(scores){const a=Object.entries(scores).sort((a,b)=>b[1]-a[1]);return a.length>1&&a[0][1]-a[1][1]>1e-9?a[0][0]:null}
function fourInputs(scope,g,forecast,market,now){
 const A=require('./pick-audit.cjs'),U=require('../dashboard/upset-picks.js'),kick=Date.parse(g?.date),at=Date.parse(market?.observedAt),window=fourWindow(kick,now);
 if(!window||!U.eligible(g,now)||!forecast||!market||!Number.isFinite(at)||at>now||now-at>MAX_QUOTE_AGE||at>=kick)return null;
 if(scope==='tennis'&&(!Number.isFinite(Date.parse(forecast.asOf))||Date.parse(forecast.asOf)>now||now-Date.parse(forecast.asOf)>MAX_QUOTE_AGE))return null;
 const p=A.makeRecord(scope,g,forecast,now,'matchup');if(!p)return null;
 const soccer=scope.startsWith('soccer:'),keys=soccer?['away','home','draw']:['away','home'],away=p.sides.find(x=>x.side==='away'),home=p.sides.find(x=>x.side==='home');
 if(!away||!home||!/^Kalshi/.test(market.source||'')||!market.eventTicker)return null;
 const ids={away:away.id,home:home.id,draw:'draw'},quotes={},values={};
 for(const k of keys){const q=market.quotes?.[k];if(!q||typeof q.ticker!=='string'||!q.ticker||![q.bid,q.ask].every(Number.isFinite)||q.bid<0||q.ask>1||q.ask<q.bid||q.ask-q.bid>.12)return null;quotes[k]={ticker:q.ticker,bid:q.bid,ask:q.ask};values[ids[k]]=(q.bid+q.ask)/2;}
 if(new Set(Object.values(quotes).map(q=>q.ticker)).size!==keys.length)return null;
 const sum=Object.values(values).reduce((a,b)=>a+b,0);if(sum<.85||sum>1.15)return null;
 const normalized=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v/sum]));
 // Explicit raw estimates only; never interpret a rank score as a probability.
 const other=p.winnerId===away.id?home.id:away.id;
 let modelScores=null,mode='ordinal-vote';
 if(soccer){const m=forecast.soccerIntelligence,x={ [away.id]:m?.awayWin,[home.id]:m?.homeWin,draw:m?.draw};if(Object.values(x).every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&Math.abs(Object.values(x).reduce((a,b)=>a+b,0)-1)<.01&&uniqueWinner(x)===p.winnerId){modelScores=x;mode='raw-model-estimate'}}
 else {const v=scope==='nfl'?forecast.nflIntelligence?.modelWin:forecast.winProbability;if(Number.isFinite(v)&&v>.5&&v<=1){modelScores={[p.winnerId]:v,[other]:1-v};mode='raw-model-estimate'}}
 if(!modelScores)modelScores=Object.fromEntries(Object.keys(normalized).map(id=>[id,Number(id===p.winnerId)]));
 return {id:FOUR+'|'+p.id+'|'+window,predictionId:p.id,scope,modelVersion:p.modelVersion,gameId:p.gameId,kickoff:p.kickoff,capturedAt:p.capturedAt,window,sides:p.sides,winnerId:p.winnerId,factors:p.factors,modelScores,mode,market:{eventTicker:market.eventTicker,observedAt:market.observedAt,quotes,normalized}};
}
function fourDecisions(input,policy=null){
 const at=Date.parse(input.capturedAt),model=input.modelScores,market=input.market.normalized,baseline=input.winnerId,ids=Object.keys(market);
 const weight=policy&&WEIGHTS.includes(policy.weight)&&policy.n>=100&&Date.parse(policy.generatedAt)<=at&&Date.parse(policy.trainingThrough)<at?policy.weight:.5;
 const grid=Object.fromEntries(WEIGHTS.map(w=>[String(w),uniqueWinner(Object.fromEntries(ids.map(id=>[id,(1-w)*model[id]+w*market[id]])))]));
 const tactical=predict({id:input.predictionId,scope:input.scope,kind:'matchup',gameId:input.gameId,modelVersion:input.modelVersion,kickoff:input.kickoff,capturedAt:input.capturedAt,sides:input.sides,winnerId:baseline,factors:input.factors},at,'matchup-personnel-v1')?.candidates[0];
 return {independent:baseline,market:uniqueWinner(market),hybrid:grid[String(weight)],tactical:tactical?.supported?tactical.pick:null,grid,weight,policy:weight===policy?.weight&&policy?.n>=100&&Date.parse(policy.generatedAt)<=at&&Date.parse(policy.trainingThrough)<at?policy:null};
}
function captureFour(scope,games,forecasts,markets,now=Date.now()){
 const A=require('./pick-audit.cjs'),U=require('../dashboard/upset-picks.js'),path=require('node:path'),dir=path.join(A.root,'..','unified-competition'),prior=A.read(path.join(dir,'report.json'),null)?.fourWay?.nextPolicies||{},groups=new Map();let added=0;
 for(const g of games||[]){if(!U.uniqueDailyFixture(g,games))continue;const input=fourInputs(scope,g,forecasts?.[g.id],markets?.[g.id],now);if(!input)continue;
  const key=A.dateKey(input.kickoff),file=path.join(dir,'market-captures',A.scopePath(scope),key+'.json');if(!groups.has(file))groups.set(file,A.read(file,[]));const rows=groups.get(file);
  if(rows.some(r=>r.id===input.id))continue;const decisions=fourDecisions(input,prior[fourKey(input)]);rows.push({...input,decisions});added++;
 }
 for(const [file,rows] of groups)A.write(file,rows);
 return added;
}
function fourReport(captures,predictions,results,now){
 const ps=new Map(predictions.map(p=>[p.id,p])),rs=new Map(),conflicts=new Set(),groups={},nextPolicies={},seen=new Set();let invalid=0;
 for(const r of results){const old=rs.get(r.id);if(old&&(old.actualWinnerId!==r.actualWinnerId||old.actualOutcome!==r.actualOutcome||old.status!==r.status))conflicts.add(r.id);else rs.set(r.id,r)}
 const names=['independent','market','hybrid','tactical'];
 for(const c of [...captures].sort((a,b)=>Date.parse(a.capturedAt)-Date.parse(b.capturedAt))){
  const p=ps.get(c.predictionId),at=Date.parse(c.capturedAt),kick=Date.parse(c.kickoff),qAt=Date.parse(c.market?.observedAt);
  if(!p||p.scope!==c.scope||p.gameId!==c.gameId||p.kickoff!==c.kickoff||p.kind!=='matchup'||p.modelVersion!==c.modelVersion||p.winnerId!==c.winnerId||JSON.stringify(p.factors)!==JSON.stringify(c.factors)||!Number.isFinite(at)||at>=kick||at>now||!Number.isFinite(qAt)||qAt>at||at-qAt>MAX_QUOTE_AGE||c.id!==FOUR+'|'+p.id+'|'+c.window||fourWindow(kick,at)!==c.window||!c.sides?.every(s=>p.sides.some(x=>x.id===s.id&&x.side===s.side))||c.sides.length!==2){invalid++;continue}
  const key=fourKey(c),physical=key+'|'+c.gameId+'|'+c.kickoff;if(seen.has(physical))continue;
  let d;try{
   const sides=Object.fromEntries(c.sides.map(s=>[s.side,s.id])),keys=c.scope.startsWith('soccer:')?['away','home','draw']:['away','home'];sides.draw='draw';
   const quotes=c.market.quotes,ids=keys.map(k=>sides[k]),values=Object.fromEntries(keys.map(k=>[sides[k],(quotes[k].bid+quotes[k].ask)/2])),total=Object.values(values).reduce((a,b)=>a+b,0);
   if(!c.market.eventTicker||ids.some(id=>!id)||new Set(ids).size!==ids.length||!keys.every(k=>typeof quotes[k].ticker==='string'&&quotes[k].ticker&&Number.isFinite(quotes[k].bid)&&Number.isFinite(quotes[k].ask)&&quotes[k].bid>=0&&quotes[k].ask<=1&&quotes[k].ask>=quotes[k].bid&&quotes[k].ask-quotes[k].bid<=.12)||new Set(keys.map(k=>quotes[k].ticker)).size!==keys.length||total<.85||total>1.15||Object.keys(c.market.normalized).length!==ids.length||!ids.every(id=>Math.abs(c.market.normalized[id]-values[id]/total)<1e-10)||!ids.includes(c.winnerId)||Object.keys(c.modelScores).length!==ids.length||!ids.every(id=>Number.isFinite(c.modelScores[id])&&c.modelScores[id]>=0&&c.modelScores[id]<=1)||Math.abs(ids.reduce((n,id)=>n+c.modelScores[id],0)-1)>.01||!['raw-model-estimate','ordinal-vote'].includes(c.mode)||uniqueWinner(c.modelScores)!==c.winnerId||(c.mode==='ordinal-vote'&&!ids.every(id=>c.modelScores[id]===Number(id===c.winnerId))))throw Error('Invalid captured input');
   d=fourDecisions(c,c.decisions?.policy)
  }catch(_){invalid++;continue}
  if(JSON.stringify(d)!==JSON.stringify(c.decisions)){invalid++;continue}
  seen.add(physical);
  const group=groups[key]||={scope:c.scope,modelVersion:c.modelVersion,window:c.window,mode:c.mode,captured:0,allFourSupported:0,settled:0,pending:0,ungraded:0,rows:[]};group.captured++;
  const supported=names.every(n=>typeof d[n]==='string');group.allFourSupported+=Number(supported);
  const r=rs.get(p.id),actual=r?.actualOutcome==='draw'?'draw':r?.actualWinnerId,observed=Date.parse(r?.observedAt);
  if(!r||conflicts.has(p.id)||!['hit','miss'].includes(r.status)||!Number.isFinite(observed)||observed<kick||observed>now||!Object.keys(c.market.normalized).includes(actual)||(r.status==='hit')!==(p.winnerId===actual)||!/^https:\/\/site\.api\.espn\.com\//.test(r.source||'')||(c.scope.startsWith('soccer:')&&r.regulationVerified!==true)){group[kick>now?'pending':'ungraded']++;continue}
  group.settled++;if(supported)group.rows.push({id:c.gameId,kick,at,observed,actual,d,mode:c.mode});
 }
 for(const [key,g] of Object.entries(groups)){
  const rows=g.rows.sort((a,b)=>a.kick-b.kick||a.id.localeCompare(b.id)),stats=rr=>({n:rr.length,...Object.fromEntries(names.map(n=>{const hits=rr.filter(x=>x.d[n]===x.actual).length;return [n,{hits,accuracy:rr.length?hits/rr.length:null}]})),marketDisagreements:rr.filter(x=>x.d.independent!==x.d.market).length,independentOnlyWins:rr.filter(x=>x.d.independent===x.actual&&x.d.market!==x.actual).length,marketOnlyWins:rr.filter(x=>x.d.market===x.actual&&x.d.independent!==x.actual).length});
  const train=rows.filter(x=>WEIGHTS.every(w=>x.d.grid[String(w)]!==null)).slice(0,100),boundary=train.length===100?Math.max(...train.map(x=>x.observed)):Infinity,holdout=rows.filter(x=>x.at>boundary&&x.kick>boundary).slice(0,50);
  const weightScores=WEIGHTS.map(w=>({weight:w,hits:train.filter(x=>x.d.grid[String(w)]===x.actual).length})).sort((a,b)=>b.hits-a.hits||Math.abs(a.weight-.5)-Math.abs(b.weight-.5)||a.weight-b.weight);
  if(train.length===100)nextPolicies[key]={weight:weightScores[0].weight,n:100,trainingThrough:new Date(boundary).toISOString(),generatedAt:new Date(now).toISOString()};
  g.paired=stats(rows);g.training=stats(train);g.later=stats(holdout);g.weightResearch=weightScores;g.productionEligible=false;delete g.rows;
 }
 return {version:FOUR,generatedAt:new Date(now).toISOString(),groups,nextPolicies,invalidCaptures:invalid,conflictingResults:conflicts.size,productionChanged:false,additionalProviderRequests:0,note:'Four-way common-cohort comparison; tactical challenger reuses archived factor families, abstentions are not manufactured. Hybrid decision scores are not calibrated probabilities; 100 prior paired settled games to select a weight, frozen at capture; 50 later games for independent review. No automatic promotion.'};
}

// Grade the compact defensive alternative from the same frozen NCAA
// production record. Never reconstitute a prediction from later evidence.
function ncaaDefenseReport(predictions,results,now){
 const O=require('../ai-core/ncaa-offense.js'),rs=new Map(),bad=new Set(),groups={},seen=new Set();let invalid=0;
 for(const r of results||[]){if(!r?.id)continue;const old=rs.get(r.id);if(old&&JSON.stringify([old.status,old.actualWinnerId,old.actual])!==JSON.stringify([r.status,r.actualWinnerId,r.actual]))bad.add(r.id);else if(!old)rs.set(r.id,r)}
 for(const p of [...(predictions||[])].sort((a,b)=>Date.parse(a.capturedAt)-Date.parse(b.capturedAt))){
  const q=p.ncaaOffense?.defenseChallenger;if(p.scope!=='ncaa'||p.kind!=='matchup'||!q)continue;
  const away=p.sides?.find(s=>s.side==='away'),home=p.sides?.find(s=>s.side==='home'),at=Date.parse(p.ncaaOffense.capturedAt),kick=Date.parse(p.kickoff),captured=Date.parse(p.capturedAt),version=p.modelVersion;
  if(!away||!home||!version||!Number.isFinite(at)||!Number.isFinite(captured)||at>captured||captured>=kick||captured>now){invalid++;continue}
  const g={id:p.gameId,date:p.kickoff,competitors:p.sides.map(s=>({homeAway:s.side,team:{id:s.id,displayName:s.name}}))},replayed=O.defenseChallenger(g,{awayScore:p.projected?.[away.id],homeScore:p.projected?.[home.id]},p.ncaaOffense.defensiveContext,at);
  if(!replayed||JSON.stringify(replayed)!==JSON.stringify(q)||q.baseline.winnerId!==p.winnerId){invalid++;continue}
  const key=version+'|'+p.gameId+'|'+p.kickoff;if(seen.has(key))continue;seen.add(key);
  const x=groups[version]??={captured:0,settled:0,paired:0,baselineHits:0,candidateHits:0,baselineError:0,candidateError:0,abstentions:0,disagreements:0,productionEligible:false};x.captured++;
  const r=rs.get(p.id),obs=Date.parse(r?.observedAt),actual=r?.actualWinnerId,a=r?.actual?.[away.id],h=r?.actual?.[home.id];
  if(!r||bad.has(p.id)||!['hit','miss'].includes(r.status)||!Number.isFinite(obs)||obs<kick||obs>now||!/^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/football\/college-football\//.test(r.source||'')||![a,h].every(v=>Number.isInteger(v)&&v>=0)||a===h||actual!==(a>h?away.id:home.id)||(r.status==='hit')!==(actual===p.winnerId))continue;
  x.settled++;if(!q.candidate.winnerId){x.abstentions++;continue}x.paired++;x.baselineHits+=Number(q.baseline.winnerId===actual);x.candidateHits+=Number(q.candidate.winnerId===actual);x.disagreements+=Number(q.baseline.winnerId!==q.candidate.winnerId);x.baselineError+=Math.abs(q.baseline.away-a)+Math.abs(q.baseline.home-h);x.candidateError+=Math.abs(q.candidate.away-a)+Math.abs(q.candidate.home-h);
 }
 return {version:'ncaa-defense-residual-shadow-v1',groups,invalid,additionalProviderRequests:0,productionChanged:false};
}
module.exports={family,predict,evaluate,recoveredBootstrap,legacyReplay,legacyProspective,fourInputs,fourDecisions,captureFour,fourReport,ncaaDefenseReport};
if(require.main===module){
 const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),root=path.join(__dirname,'../research-ledger'),dir=path.join(root,'unified-competition');
 const scan=folder=>fs.existsSync(folder)?fs.readdirSync(folder,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scan(path.join(folder,x.name)):x.name.endsWith('.json')?[A.read(path.join(folder,x.name),[])].flat().filter(Boolean):[]):[];
 const now=Date.now(),predictions=require('../dashboard/market-access.js').learningRows(scan(path.join(A.root,'predictions'))),results=scan(path.join(A.root,'results')),file=path.join(dir,'captures.json'),captures=A.read(file,[]),seen=new Set(captures.map(c=>c.id));let added=0;
 for(const p of predictions){const c=predict(p,now);if(c&&!seen.has(c.id)){captures.push(c);seen.add(c.id);added++;}}
 A.write(file,captures);const report={version:'V4.5.3.5-factor-competition-v1',generatedAt:new Date(now).toISOString(),added,captures:captures.length,...evaluate(captures,predictions,results,now),legacyRecovery:legacyReplay(A.read(path.join(root,'unified-events.json'),{}).events||[],now),legacyProspective:legacyProspective(predictions,results,now),ncaaDefense:ncaaDefenseReport(predictions,results,now),fourWay:{status:'disabled',productionChanged:false}};A.write(path.join(dir,'report.json'),report);console.log(JSON.stringify({added,captures:captures.length,groups:Object.keys(report.groups).length,invalid:report.invalidCaptures}));
}
