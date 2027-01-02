/* Matchup-only research board. Prices are exact read-only Kalshi asks; gaps are not calibrated expected value. */
(function(root){'use strict';
const finite=Number.isFinite;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),mean=v=>v.reduce((s,x)=>s+x,0)/v.length;
const shrink=(h,n)=>(h+1)/(n+2);
// QB form isolates production per actual same-game opportunity from volume.
// No assumed release speed, pressure attribution or missing attempts.
function qbEfficiency(p,sport){
 if(sport!=='nfl'||p.position!=='QB'||!['passYds','passCmp','rushYds'].includes(p.metric))return null;
 const rows=p.matchupInputs?.qbEfficiencyGames;
 if(!Array.isArray(rows)||rows.length<8||rows.length>10||new Set(rows.map(x=>x.gameId)).size!==rows.length||rows.some(x=>!x.gameId||!finite(x.value)||!finite(x.opportunities)||x.opportunities<=0||p.metric==='passCmp'&&(x.value<0||x.value>x.opportunities)||p.metric==='passYds'&&x.value<0))return null;
 const recent=rows.slice(0,5),prior=rows.slice(5),rate=a=>a.reduce((n,x)=>n+x.value,0)/a.reduce((n,x)=>n+x.opportunities,0),count=a=>a.reduce((n,x)=>n+x.opportunities,0),min=p.metric==='rushYds'?15:60;
 if(count(recent)<min||count(prior)<min)return null;
 const baseline=rate(rows),latest=rate(recent);if(baseline<=0||latest<0)return null;
 const reliability=Math.min(count(recent),count(prior))/(Math.min(count(recent),count(prior))+min);
 return {baseline,latest,recentGames:recent.length,priorGames:prior.length,recentOpportunities:count(recent),priorOpportunities:count(prior),nominal:clamp((latest/baseline-1)*.4*reliability,-.05,.05)};
}
// RB/FB form separates rushing/receiving efficiency from opportunity volume.
function rbEfficiency(p,sport){
 if(sport!=='nfl'||!['RB','FB'].includes(p.position)||!['rushYds','recYds','receptions'].includes(p.metric))return null;
 const rows=p.matchupInputs?.rbEfficiencyGames;
 if(!Array.isArray(rows)||rows.length<8||rows.length>10||rows.some(x=>!x||!x.gameId||!finite(x.value)||!Number.isInteger(x.opportunities)||x.opportunities<0||x.opportunities===0&&x.value!==0||p.metric==='receptions'&&(!Number.isInteger(x.value)||x.value<0||x.value>x.opportunities))||new Set(rows.map(x=>x.gameId)).size!==rows.length)return null;
 const recent=rows.slice(0,5),prior=rows.slice(5),count=a=>a.reduce((n,x)=>n+x.opportunities,0),rate=a=>a.reduce((n,x)=>n+x.value,0)/count(a),min=p.metric==='rushYds'?20:12;
 if(count(recent)<min||count(prior)<min)return null;
 const baseline=rate(rows),latest=rate(recent);if(baseline<=0||!finite(latest))return null;
 const reliability=Math.min(count(recent),count(prior))/(Math.min(count(recent),count(prior))+min);
 return {baseline,latest,recentGames:recent.length,priorGames:prior.length,recentOpportunities:count(recent),priorOpportunities:count(prior),opportunity:p.metric==='rushYds'?'carries':'targets',nominal:clamp((latest/baseline-1)*.4*reliability,-.05,.05)};
}
// WR efficiency uses actual same-game targets, never inferred route counts.
function wrEfficiency(p,sport){
 if(sport!=='nfl'||p.position!=='WR'||!['recYds','receptions'].includes(p.metric))return null;
 const rows=p.matchupInputs?.wrEfficiencyGames;
 if(!Array.isArray(rows)||rows.length<8||rows.length>10||rows.some(x=>!x||!x.gameId||!finite(x.value)||!Number.isInteger(x.opportunities)||x.opportunities<0||x.opportunities===0&&x.value!==0||p.metric==='receptions'&&(!Number.isInteger(x.value)||x.value<0||x.value>x.opportunities))||new Set(rows.map(x=>x.gameId)).size!==rows.length)return null;
 const recent=rows.slice(0,5),prior=rows.slice(5),count=a=>a.reduce((n,x)=>n+x.opportunities,0),rate=a=>a.reduce((n,x)=>n+x.value,0)/count(a),min=15;
 if(count(recent)<min||count(prior)<min)return null;
 const baseline=rate(rows),latest=rate(recent);if(baseline<=0||!finite(latest))return null;
 const reliability=Math.min(count(recent),count(prior))/(Math.min(count(recent),count(prior))+min);
 return {baseline,latest,recentGames:recent.length,priorGames:prior.length,recentOpportunities:count(recent),priorOpportunities:count(prior),opportunity:'targets',nominal:clamp((latest/baseline-1)*.4*reliability,-.05,.05)};
}
// Share is a decomposition of observed workload, not an extra volume boost.
function wrShare(p,sport){
 const s=p.receivingRole?.shareTrend,w=p.matchupInputs?.workloads?.slice(0,10);
 if(sport!=='nfl'||p.position!=='WR'||!['recYds','receptions'].includes(p.metric)||!s||!w||s.games!==w.length||s.games<8||s.games>10||!w.every(x=>Number.isInteger(x)&&x>=0)||![s.baselineShare,s.recentShare,s.recentOwn,s.priorOwn,s.recentTotal,s.priorTotal].every(finite)||s.recentTotal<30||s.priorTotal<30||s.recentOwn<8||s.priorOwn<8||s.recentOwn>s.recentTotal||s.priorOwn>s.priorTotal||s.baselineShare<=0||s.baselineShare>1||s.recentShare<0||s.recentShare>1)return null;
 if(w.slice(0,5).reduce((a,b)=>a+b,0)!==s.recentOwn||w.slice(5).reduce((a,b)=>a+b,0)!==s.priorOwn||Math.abs(s.baselineShare-(s.recentOwn+s.priorOwn)/(s.recentTotal+s.priorTotal))>1e-9||Math.abs(s.recentShare-s.recentOwn/s.recentTotal)>1e-9)return null;
 return {...s,nominal:clamp((s.recentShare/s.baselineShare-1)*.4,-.04,.04)};
}
// TE receiving efficiency is separate from WR weights and actual route participation.
function teEfficiency(p,sport){
 if(sport!=='nfl'||p.position!=='TE'||!['recYds','receptions'].includes(p.metric))return null;
 const result=wrEfficiency({...p,position:'WR',matchupInputs:{...p.matchupInputs,wrEfficiencyGames:p.matchupInputs?.teEfficiencyGames}},sport);
 return result;
}
function teShare(p,sport){
 const s=p.matchupInputs?.teOpportunityShare;
 if(sport!=='nfl'||p.position!=='TE'||s?.denominator!=='team pass attempts'||s.recentTotal<60||s.priorTotal<60)return null;
 return wrShare({...p,position:'WR',receivingRole:{shareTrend:s}},sport);
}
function teParticipation(p,sport){
 if(sport!=='nfl'||p.position!=='TE'||!['recYds','receptions'].includes(p.metric))return null;
 const q=p.tacticalEvidence?.own?.offensiveParticipation?.[String(p.playerId)];
 if(!q||q.source!=='PFR snap counts via nflverse'||q.games!==5||q.recentGames!==2||q.priorGames!==3||!finite(q.totalSnaps)||q.totalSnaps<30||![q.recentShare,q.priorShare,q.baselineShare].every(x=>finite(x)&&x>=0&&x<=1)||q.baselineShare<=0||Math.abs(q.baselineShare-(2*q.recentShare+3*q.priorShare)/5)>1e-9)return null;
 return {...q,nominal:clamp((q.recentShare/q.baselineShare-1)*.25*q.totalSnaps/(q.totalSnaps+100),-.03,.03)};
}
// The historical role is a small supplement, never a substitute for current participation.
function teHistoricalRole(p,sport){
 if(sport!=='nfl'||p.position!=='TE'||!['recYds','receptions'].includes(p.metric)||p.depthVerified!==true||p.questionableThisWeek||p.promoted||p.matchupInputs?.roleChanged)return null;
 const q=p.tacticalEvidence?.own?.historicalTeParticipation?.[String(p.playerId)],current=teParticipation(p,sport);
 if(!q||!current||current.dropbackPresence||current.designedRunPresence||q.source!=='Prior nflverse participation and current PFR snaps / FTN charting'||!Number.isInteger(q.season)||q.season!==Number(String(p.date||'').slice(0,4))-1&&!(String(p.date||'').slice(5,7)==='01'&&q.season===Number(String(p.date).slice(0,4))-2)||!['changed','verified_same','unknown'].includes(q.coachingContinuity)||typeof q.teamChanged!=='boolean'||q.teamChanged!==(q.team!==q.currentTeam)||q.currentTeam!==p.tacticalEvidence?.own?.team||q.games<5||q.dropbacks<60||q.runs<60||q.chartedPlays!==q.dropbacks+q.runs||q.eligiblePlays<q.chartedPlays||q.chartedPlays/q.eligiblePlays<.8||![q.dropbackPresence,q.runPresence,q.overallPresence,q.currentSnapShare,q.usageDrift].every(v=>finite(v)&&v>=0&&v<=1)||q.overallPresence<=0||Math.abs(q.overallPresence-(q.dropbackPresence*q.dropbacks+q.runPresence*q.runs)/q.chartedPlays)>1e-9||Math.abs(q.currentSnapShare-current.recentShare)>1e-9||Math.abs(q.usageDrift-Math.abs(q.currentSnapShare-q.overallPresence))>1e-9)return null;
 const drift=Object.values(q.schemeDrift||{});if(drift.some(x=>!finite(x)||x<0||x>1))return null;
 const discounts={team:q.teamChanged?.25:1,staff:q.coachingContinuity==='changed'?.35:q.coachingContinuity==='unknown'?.55:1,usage:Math.max(.1,1-2*q.usageDrift),scheme:drift.length?Math.max(.2,1-2*Math.max(...drift)):.6,sample:Math.min(1,q.games/10)};
 const reliability=Object.values(discounts).reduce((a,b)=>a*b,1),nominal=clamp(.12*(q.dropbackPresence-q.overallPresence)*Math.min(1.5,q.currentSnapShare/q.overallPresence)*reliability,-.015,.015);
 return {...q,discounts,reliability,nominal};
}
// Projected line familiarity is a game-level association, not a blocker grade.
function offensiveLineForm(p,sport){
 const passing=['passYds','passCmp','recYds','receptions'].includes(p.metric),rushing=p.metric==='rushYds'&&['RB','FB'].includes(p.position);
 if(sport!=='nfl'||!passing&&!rushing)return null;
 const q=p.offensiveLine,kind=passing?'pass':'run',charted=q?.projected?.map(x=>q.authorizedBlocking?.[x.id]?.[kind])||[];
 if(q?.status==='projected_five'&&q.projected?.length===5&&new Set(q.projected.map(x=>x.id)).size===5&&charted.length===5&&charted.every(x=>x?.source==='authorized individual blocking outcomes'&&x.games>=3&&x.n>=20&&x.recentN>=8&&x.priorN>=8&&[x.recentRate,x.priorRate,x.winRate].every(v=>finite(v)&&v>=0&&v<=1)&&x.eligiblePlays>=20&&x.chartedPlays/x.eligiblePlays>=.8)){
  const baseline=mean(charted.map(x=>x.priorRate)),matched=mean(charted.map(x=>x.recentRate)),total=charted.reduce((n,x)=>n+x.n,0),reliability=Math.min(...charted.map(x=>x.n/(x.n+40)));
  if(baseline>0)return {field:passing?'offensiveLinePassTrial':'offensiveLineRunTrial',policy:passing?'nfl-offensive-line-pass-v1':'nfl-offensive-line-run-v1',baseline,matched,metric:'provider-charted individual block win rate',games:Math.min(...charted.map(x=>x.games)),total,reliability,nominal:clamp((matched-baseline)*.2*reliability,-.035,.035),projected:q.projected,scope:'Historical authorized blocker outcomes; replaces snap-overlap proxy, not confirmed future assignment'};
 }
 if(q?.status!=='projected_five'||q.source!=='PFR snap counts, nflverse PBP and FTN weekly charting'||q.projected?.length!==5||new Set(q.projected.map(x=>x.id)).size!==5||new Set(q.projected.map(x=>x.slot)).size!==5||!Array.isArray(q.games)||q.games.length<3||q.games.length>5)return null;
 const rows=q.games.map(g=>{
  const shares=q.projected.map(x=>g.shares?.[x.id]),n=passing?g.passN:g.runN,y=passing?g.nonSackN:g.runYards;
  if(!g.gameId||!shares.every(v=>finite(v)&&v>=0&&v<=1)||!Number.isInteger(n)||n<12||!finite(y)||passing&&(!Number.isInteger(y)||y<0||y>n))return null;
  return {gameId:g.gameId,overlap:mean(shares),n,y,passRushers:g.passRushers||null,blitzRate:g.blitzRate||null};
 });
 if(rows.some(x=>!x)||new Set(rows.map(x=>x.gameId)).size!==rows.length)return null;
 const overlap=rows.map(r=>r.overlap),spread=Math.max(...overlap)-Math.min(...overlap),total=rows.reduce((a,r)=>a+r.n,0);
 if(spread<.10||total<60)return null;
 const baseline=rows.reduce((a,r)=>a+r.y,0)/total,weightedN=rows.reduce((a,r)=>a+r.n*r.overlap**2,0);
 if(baseline<=0||weightedN<30)return null;
 const matched=rows.reduce((a,r)=>a+r.y*r.overlap**2,0)/weightedN,reliability=total/(total+120)*Math.min(1,spread/.35);
 return {field:passing?'offensiveLinePassTrial':'offensiveLineRunTrial',policy:passing?'nfl-offensive-line-pass-v1':'nfl-offensive-line-run-v1',baseline,matched,metric:passing?'non-sack rate per pass attempt or sack':'yards per designed run',games:rows.length,total,weightedN,spread,projected:q.projected,changes:q.changes||[],rows,reliability,nominal:clamp((matched/baseline-1)*.35*reliability,-.035,.035),scope:q.scope};
}
// Select one independently observed own-offense condition, never stack correlated flags.
function offensiveSchemeForm(p,sport){
 if(sport!=='nfl'||p.depthVerified!==true||p.promoted||p.questionableThisWeek||p.matchupInputs?.roleChanged||!['passYds','passCmp','recYds','receptions','rushYds'].includes(p.metric))return null;
 const data=p.tacticalEvidence?.own?.offensiveScheme?.[String(p.playerId)]?.[p.metric],rows=[];
 for(const [kind,q] of Object.entries(data||{})){
  if(!['shotgun','motion','rpo','noHuddle','playAction','screen','multipleTE','elevenPersonnel'].includes(kind)||!q||q.condition!==kind||q.source!=='nflverse PBP / FTN weekly charting / optional current participation'||q.games!==5||q.recentGames!==2||q.priorGames!==3||![q.baseline,q.projected,q.onMean,q.offMean,q.baselineRate,q.recentRate,q.knownN,q.eligibleN,q.recentN,q.priorN,q.onN,q.offN].every(finite)||q.baseline<=0||q.knownN<40||q.knownN>q.eligibleN||q.knownN/q.eligibleN<.8||Math.min(q.recentN,q.priorN,q.onN,q.offN)<12||q.recentN+q.priorN!==q.knownN||q.onN+q.offN!==q.knownN||![q.baselineRate,q.recentRate].every(x=>x>=0&&x<=1)||Math.abs(q.baselineRate-q.onN/q.knownN)>1e-8||Math.abs(q.baseline-(q.baselineRate*q.onMean+(1-q.baselineRate)*q.offMean))>1e-8||Math.abs(q.projected-(q.recentRate*q.onMean+(1-q.recentRate)*q.offMean))>1e-8)continue;
  if(['passCmp','receptions'].includes(p.metric)&&![q.onMean,q.offMean].every(x=>x>=0&&x<=1))continue;
  const reliability=Math.min(q.onN,q.offN)/(Math.min(q.onN,q.offN)+30)*q.knownN/q.eligibleN,priority=Math.abs(q.recentRate-q.baselineRate)*reliability;
  if(priority<=0)continue;
  rows.push({...q,reliability,priority,nominal:clamp((q.projected/q.baseline-1)*.35*reliability,-.03,.03)});
 }
 return rows.sort((a,b)=>b.priority-a.priority||a.condition.localeCompare(b.condition))[0]||null;
}
// Historical primary-route mix is a supplemental probabilistic proxy, not a concept label.
function offensiveRouteForm(p,sport){
 const q=p.hybridRouteSignal;
 if(sport!=='nfl'||p.depthVerified!==true||p.promoted||p.questionableThisWeek||p.matchupInputs?.roleChanged||!['passYds','passCmp','recYds','receptions'].includes(p.metric)||!q||q.source!=='nflverse prior primary-route tags / current PBP and FTN'||String(q.playerId)!==String(p.playerId)||q.metric!==p.metric||!q.qbId||!['changed','unknown','verified_same'].includes(q.coachingContinuity)||!Number.isInteger(q.season)||!q.team||q.historyGames<5||q.historyN<40||!finite(q.baseline)||q.baseline<=0||!finite(q.projected))return null;
 const year=Number(String(p.date||'').slice(0,4));if(!finite(year)||q.season!==year-1&&!(String(p.date).slice(5,7)==='01'&&q.season===year-2))return null;
 if(p.position==='QB'&&String(q.qbId)!==String(p.playerId))return null;
 const keys=Object.keys(q.families||{});if(keys.length<2||keys.some(k=>!['vertical','outsideBreak','insideBreak','settle','screen','backfield'].includes(k)||!finite(q.families[k]?.mean)||q.families[k].n<8||q.families[k].games<3||['passCmp','receptions'].includes(p.metric)&&(q.families[k].mean<0||q.families[k].mean>1)))return null;
 for(const [x,games] of [[q.recent,2],[q.prior,3]]){
  if(!x||x.games!==games||!Number.isInteger(x.n)||x.n<10||!Number.isInteger(x.eligible)||x.eligible<x.n||x.n/x.eligible<.8||!Number.isInteger(x.direct)||x.direct<0||x.direct>x.n||!finite(x.yield)||Object.keys(x.mix||{}).length!==keys.length||keys.some(k=>!finite(x.mix?.[k])||x.mix[k]<0||x.mix[k]>1)||Math.abs(keys.reduce((a,k)=>a+x.mix[k],0)-1)>1e-8||Math.abs(keys.reduce((a,k)=>a+x.mix[k]*q.families[k].mean,0)-x.yield)>1e-8)return null;
 }
 const n=q.recent.n+q.prior.n,baseline=(q.recent.n*q.recent.yield+q.prior.n*q.prior.yield)/n;
 if(Math.abs(baseline-q.baseline)>1e-8||Math.abs(q.projected-q.recent.yield)>1e-8)return null;
 const direct=(q.recent.direct+q.prior.direct)/n,staff=q.coachingContinuity==='changed'?.35:q.coachingContinuity==='unknown'?.55:1,reliability=staff*(.5+.5*direct)*Math.min(1,q.historyN/100)*n/(n+40);
 return {...q,directFraction:direct,reliability,nominal:clamp((q.projected/q.baseline-1)*.25*reliability,-.015,.015)};
}
function authorizedRouteForm(p,sport){
 const q=p.authorizedRouteSignal;
 if(sport!=='nfl'||p.depthVerified!==true||p.promoted||p.questionableThisWeek||p.matchupInputs?.roleChanged||!['passYds','passCmp','recYds','receptions'].includes(p.metric)||!q||q.source!=='authorized complete-route charting'||String(q.playerId)!==String(p.playerId)||q.metric!==p.metric||!q.qbId||p.position==='QB'&&String(q.qbId)!==String(p.playerId)||typeof q.provider!=='string'||!q.provider||typeof q.concept!=='string'||!q.concept||q.games!==5)return null;
 if(![q.baseline,q.projected,q.onMean,q.offMean,q.baselineRate,q.recentRate,q.knownN,q.eligibleN,q.recentN,q.priorN,q.onN,q.offN].every(finite)||q.baseline<=0||q.knownN<40||q.knownN>q.eligibleN||q.knownN/q.eligibleN<.8||Math.min(q.recentN,q.priorN,q.onN,q.offN)<12||q.recentN+q.priorN!==q.knownN||q.onN+q.offN!==q.knownN||![q.baselineRate,q.recentRate].every(x=>x>=0&&x<=1)||Math.abs(q.baselineRate-q.onN/q.knownN)>1e-8||Math.abs(q.baseline-(q.baselineRate*q.onMean+(1-q.baselineRate)*q.offMean))>1e-8||Math.abs(q.projected-(q.recentRate*q.onMean+(1-q.recentRate)*q.offMean))>1e-8)return null;
 if(['passCmp','receptions'].includes(p.metric)&&![q.onMean,q.offMean].every(x=>x>=0&&x<=1))return null;
 const reliability=Math.min(q.onN,q.offN)/(Math.min(q.onN,q.offN)+30)*q.knownN/q.eligibleN;
 return {...q,reliability,nominal:clamp((q.projected/q.baseline-1)*.35*reliability,-.03,.03)};
}
// Phase 8: own-team, current-season situational play calling. This is an observed
// team tendency, not a confirmed future play call or individual coordinator effect.
// Scenario exposure weights are a conservative heuristic, not calibrated score-state probabilities.
function quantifiedGameScript(p,sport){
 const x=p.matchupInputs,q=p.tacticalEvidence?.own?.gameScriptProfile,margin=x?.margin;
 const kickoff=Date.parse(p.date),observed=Date.parse(p.tacticalEvidence?.observedAt);
 if(sport!=='nfl'||!finite(margin)||!finite(kickoff)||!finite(observed)||observed>=kickoff||q?.policy!=='nfl-observed-game-script-v1'||!Number.isInteger(q.games)||q.games<3||!Number.isInteger(q.plays)||q.plays<100)return null;
 const states=['leading','neutral','trailing'],keys=['dropbacks','attempts','designedCarries'],rows=states.map(k=>q.states?.[k]);
 if(rows.some(r=>!r||!Number.isInteger(r.plays)||r.plays<0||!Number.isInteger(r.games)||r.games<0||r.games>q.games||keys.some(k=>!Number.isInteger(r[k])||r[k]<0||r[k]>r.plays)||r.attempts>r.dropbacks||r.dropbacks+r.designedCarries>r.plays)||rows.reduce((n,r)=>n+r.plays,0)!==q.plays||rows.filter(r=>r.plays>=30&&r.games>=3).length<2)return null;
 const pass=['passYds','passCmp','recYds','receptions'].includes(p.metric),rush=p.metric==='rushYds'&&['RB','FB'].includes(p.position);
 if(!pass&&!rush)return null;
 const selected=pass?'attempts':'designedCarries',baselineRates=Object.fromEntries(keys.map(k=>[k,rows.reduce((n,r)=>n+r[k],0)/q.plays]));
 if(baselineRates[selected]<.15)return null;
 const tilt=clamp(margin/14,-1,1),raw=rows.map((r,i)=>r.plays/q.plays*Math.exp([1,0,-1][i]*tilt)),total=raw.reduce((a,b)=>a+b,0);
 const stateMix=Object.fromEntries(states.map((k,i)=>[k,{observed:rows[i].plays/q.plays,scenario:raw[i]/total,plays:rows[i].plays,games:rows[i].games}]));
 const rates=Object.fromEntries(keys.map(k=>[k,rows.reduce((n,r,i)=>{
  const reliability=r.games>=3?r.plays/(r.plays+60):0;
  const conditional=r.plays?r[k]/r.plays:baselineRates[k];
  return n+stateMix[states[i]].scenario*(baselineRates[k]+reliability*(conditional-baselineRates[k]));
 },0)]));
 // Recenter against the same shrunk observed mix, so zero margin is neutral.
 const reference=Object.fromEntries(keys.map(k=>[k,rows.reduce((n,r,i)=>n+stateMix[states[i]].observed*(baselineRates[k]+(r.games>=3?r.plays/(r.plays+60):0)*((r.plays?r[k]/r.plays:baselineRates[k])-baselineRates[k])),0)]));
 const ratio=reference[selected]>0?rates[selected]/reference[selected]:1,trackedPlays=q.plays/q.games;
 const workload=Array.isArray(x.workloads)&&x.workloads.length>=5&&x.workloads.every(v=>finite(v)&&v>=0)?mean(x.workloads.slice(0,5)):null;
 return {policy:'nfl-score-state-volume-v1',condition:'weighted leading / neutral / trailing',margin,baselineN:q.plays,games:q.games,stateMix,baselineOpportunityRate:reference[selected],conditionedOpportunityRate:rates[selected],baselineTeamVolume:Object.fromEntries(keys.map(k=>[k,trackedPlays*reference[k]])),scenarioTeamVolume:Object.fromEntries(keys.map(k=>[k,trackedPlays*rates[k]])),trackedPlaysPerGame:trackedPlays,playerOpportunityMetric:rush?'carries':p.position==='QB'?'pass attempts':'targets',baselinePlayerOpportunities:workload,scenarioPlayerOpportunities:workload===null?null:workload*ratio,adjustment:clamp((ratio-1)*.35,-.06,.06),source:'Matched current-team score-state play counts; scenario exposure heuristic and fixed tracked play volume; player share held constant',observedAt:p.tacticalEvidence.observedAt};
}
function offensiveSituationScript(p,sport){
 const quantified=quantifiedGameScript(p,sport);if(quantified)return quantified;
 if(sport!=='nfl'||!finite(p.matchupInputs?.margin)||Math.abs(p.matchupInputs.margin)<7)return null;
 const x=p.tacticalEvidence?.own?.offensiveTendencies,lead=p.matchupInputs.margin>0;
 const pass=['passYds','passCmp','recYds','receptions'].includes(p.metric),rush=p.metric==='rushYds'&&['RB','FB'].includes(p.position);
 if(!pass&&!rush)return null;
 const b=x?.closeEarlyPass,q=x?.[lead?'leadingEarlyPass':'trailingEarlyPass'];
 if(![b,q].every(r=>r&&finite(r.value)&&r.value>=0&&r.value<=1&&Number.isInteger(r.n)&&r.n>=30))return null;
 const base=pass?b.value:1-b.value,conditioned=pass?q.value:1-q.value;
 if(base<.15)return null;
 const reliability=Math.min(b.n/(b.n+60),q.n/(q.n+60));
 return {condition:lead?'leading early':'trailing early',baselineOpportunityRate:base,conditionedOpportunityRate:conditioned,baselineN:b.n,conditionedN:q.n,reliability,adjustment:clamp((conditioned/base-1)*reliability*.35,-.06,.06),source:'Current verified team play-by-play; own offensive tendency, not a player-specific play call',observedAt:p.tacticalEvidence?.observedAt||null};
}
// Empirical quantiles with linear interpolation. Retain extremes and the
// middle half separately, without storing individual player histories.
function distribution(values){
 const a=[...values].sort((x,y)=>x-y);
 const at=f=>{const i=(a.length-1)*f,k=Math.floor(i);return a[k]+(a[Math.ceil(i)]-a[k])*(i-k)};
 return {sample:a.length,low:a[0],q1:at(.25),median:at(.5),q3:at(.75),high:a.at(-1)};
}
function evaluate(p,sport,wholeStats=false,now=Date.now()){
 const x=p.matchupInputs,line=p.threshold??p.line,direction=p.direction||'over',sign=direction==='under'?-1:1;
 if(!x||x.available!==true||!finite(line)||!Array.isArray(x.values)||x.values.length<7||!x.values.every(finite)||!Array.isArray(x.workloads)||x.workloads.length<5||!x.workloads.every(finite)||!Number.isInteger(x.opponentGames)||x.opponentGames<5||!finite(x.opponentAllowed)||!finite(x.opponentBaseline)||x.opponentBaseline<=0||x.roleChanged)return null;
 const values=x.values.slice(0,10),work=x.workloads.slice(0,10),w=mean(work);if(w<=0||mean(values)<=0)return null;
 const recentWork=mean(work.slice(0,5)),workRatio=recentWork/w,opRatio=x.opponentAllowed/x.opponentBaseline;
 // Conservative bounded production adjustments, using a two-team historical positional baseline, not a league-wide or individual defender grade.
 const H=root.CurrentscyMatchupHistory||(typeof require==='function'?require('./matchup-history.js'):null),basketball=sport==='nba'?H?.basketballAdjustments(p.basketballTactical,p,now,x.margin):null,tactical=p.tacticalScenario?.sport===sport?H?.scenarioAdjustments(p.tacticalScenario,p,now):null;
 const opponent=basketball?.opponent??clamp((opRatio-1)*.35,-.10,.10),baseWorkload=clamp((workRatio-1)*.4,-.08,.08),secondary=tactical?.secondary??0,secondaryResidual=secondary&&Math.sign(secondary)===Math.sign(baseWorkload)?Math.sign(secondary)*Math.max(0,Math.abs(secondary)-Math.abs(baseWorkload)):secondary,nominalWorkload=clamp(baseWorkload+secondaryResidual,-.08,.08);
 let script=0,scriptText='Game script not quantified';
 if(finite(x.margin)){
  const big=sport==='nfl'?7:10;
  if(sport==='nfl'&&Math.abs(x.margin)>=big){
   const lead=x.margin>0;
   if(p.metric==='rushYds'&&['RB','FB'].includes(p.position)){script=lead?.06:-.06;scriptText=lead?'Projected lead may support carries':'Projected deficit may reduce carries'}
   else if(['passYds','passCmp','recYds','receptions'].includes(p.metric)){script=lead?-.04:.04;scriptText=lead?'Projected lead may reduce passing volume':'Projected deficit may increase passing volume'}
   else scriptText='No validated workload adjustment for this metric';
  }else if(sport==='nba'&&Math.abs(x.margin)>=big){script=basketball?.script||0;scriptText=basketball?.used.includes('observed wide-margin minutes')?'Observed player minutes in wide-margin games (sample-shrunk)':'No measured margin-specific minutes contrast'}
  else scriptText='Projected close game; no script adjustment';
 }
 const genericScript=script;
 const situationalScript=offensiveSituationScript(p,sport);if(situationalScript){script=situationalScript.adjustment;scriptText=situationalScript.policy==='nfl-score-state-volume-v1'?'Quantified score-state opportunity mix (sample-shrunk scenario)':'Observed own-team '+situationalScript.condition+' opportunity mix (sample-shrunk)';}
 if(tactical?.script!=null){script=situationalScript?clamp(.5*script+.5*tactical.script,-.10,.10):tactical.script;scriptText='Observed matched checkpoint scenarios and player opportunities (sample-shrunk)';}
 const nominalScript=script,offenseWeights=sport==='nfl'?p.offensiveWeights||{}:{},offenseWeight=key=>clamp(finite(offenseWeights[key])?offenseWeights[key]:1,.25,1.75),shareForm=wrShare(p,sport)||teShare(p,sport),shareField=p.position==='TE'?'offensiveTeShareTrial':'offensiveWrShareTrial',shareNominal=shareForm?.nominal||0,participationForm=teParticipation(p,sport),participationNominal=participationForm?.nominal||0,participationPart=participationNominal*offenseWeight('offensiveTeParticipationTrial'),workloadResidual=nominalWorkload-shareNominal-participationNominal,workloadPart=workloadResidual*offenseWeight('offensiveWorkloadTrial'),sharePart=shareNominal*offenseWeight(shareField),historicalForm=teHistoricalRole(p,sport),historicalNominal=historicalForm?.nominal||0,historicalPart=clamp(historicalNominal*offenseWeight('offensiveTeHistoricalRoleTrial'),-.02,.02),workload=clamp(workloadPart+sharePart+participationPart+historicalPart,-.12,.12);
 script=clamp(nominalScript*offenseWeight('offensiveScriptTrial'),-.10,.10);
 const schemeForm=offensiveSchemeForm(p,sport),fullRouteForm=authorizedRouteForm(p,sport),routeForm=fullRouteForm||offensiveRouteForm(p,sport),routeField=fullRouteForm?'offensiveFullRouteTrial':'offensiveRouteFamilyTrial',routeNominal=routeForm?.nominal||0,routeAdjustment=clamp(routeNominal*offenseWeight(routeField),fullRouteForm?-.05:-.02,fullRouteForm?.05:.02),schemeNominal=schemeForm?schemeForm.nominal-routeNominal:0,schemeAdjustment=clamp(schemeNominal*offenseWeight('offensiveSchemeTrial'),-.05,.05),qbForm=qbEfficiency(p,sport),qbNominal=qbForm?qbForm.nominal-schemeNominal-routeNominal:0,qbAdjustment=clamp(qbNominal*offenseWeight('offensiveQbEfficiencyTrial'),-.08,.08),rbForm=rbEfficiency(p,sport),rbNominal=rbForm?rbForm.nominal-schemeNominal-routeNominal:0,rbAdjustment=clamp(rbNominal*offenseWeight('offensiveRbEfficiencyTrial'),-.08,.08),wrForm=wrEfficiency(p,sport),wrNominal=wrForm?wrForm.nominal-schemeNominal-routeNominal:0,wrAdjustment=clamp(wrNominal*offenseWeight('offensiveWrEfficiencyTrial'),-.08,.08),teForm=teEfficiency(p,sport),teNominal=teForm?teForm.nominal-schemeNominal-routeNominal:0,teAdjustment=clamp(teNominal*offenseWeight('offensiveTeEfficiencyTrial'),-.08,.08),lineForm=offensiveLineForm(p,sport),lineField=lineForm?.field||'offensiveLinePassTrial',lineNominal=lineForm?.nominal||0,lineAdjustment=clamp(lineNominal*offenseWeight(lineField),-.05,.05),efficiency=1+qbAdjustment+rbAdjustment+wrAdjustment+teAdjustment+lineAdjustment+schemeAdjustment+routeAdjustment;
 const R=root.CurrentscyNFLReplacement||(typeof require==='function'?require('../ai-core/nfl-replacement-impact.js'):null),replacement=p.replacementImpact,at=Date.parse(replacement?.observedAt),kick=Date.parse(p.date),checkAt=finite(p.replacementEvaluatedAt)?p.replacementEvaluatedAt:Date.now();
 const replacementOK=sport==='nfl'&&replacement?.policy===R?.policy&&replacement.replacementId===String(p.playerId)&&replacement.kickoff===p.date&&finite(at)&&at<=checkAt&&at<kick&&checkAt-at<=6*3600000&&replacement.starterGames>=3&&replacement.replacementGames>=3&&finite(replacement.workloadAdjustment)&&replacement.workloadAdjustment>0&&replacement.workloadAdjustment<=.12;
 const replacementPart=replacementOK?clamp(replacement.workloadAdjustment-Math.max(0,workload),0,.12):0;
 const baselineMultiplier=1+opponent+workload+script+replacementPart,baselineMean=mean(values)*efficiency*baselineMultiplier;
 // Related offensive and defensive contrasts share a budget. Convert offensive
 // efficiency terms into the same multiplier units as defensive contrasts.
 const overlap=(excluded,w,s,e)=>{const term=(key,value)=>excluded===key?0:value,scale=(1+opponent+w+s)/Math.max(.5,e),passing=p.metric!=='rushYds';
 return {protection:passing?term(lineField,lineAdjustment)*scale:0,
  run:passing?0:(term('offensiveRbEfficiencyTrial',rbAdjustment)+term(lineField,lineAdjustment)+term('offensiveSchemeTrial',schemeAdjustment)+term(routeField,routeAdjustment))*scale,
  coverage:passing?(term('offensiveQbEfficiencyTrial',qbAdjustment)+term('offensiveRbEfficiencyTrial',rbAdjustment)+term('offensiveWrEfficiencyTrial',wrAdjustment)+term('offensiveTeEfficiencyTrial',teAdjustment)+term('offensiveSchemeTrial',schemeAdjustment)+term(routeField,routeAdjustment))*scale:0,
  situation:w+s+replacementPart};};
 const adaptive=adaptiveTactics(p,sport,{opponent,workload,script,projectedMean:baselineMean,offensiveOverlap:overlap(null,workload,script,efficiency)}),coachingAdjustment=adaptive.trials.coachingTrial?.contribution||0;
 // Compare whole outcomes in league analysis, while retaining fractional means.
 const multiplier=(baselineMultiplier+adaptive.adjustment)*efficiency,hit=v=>{
  const value=wholeStats?Math.round(v):v;
  return direction==='under'?value<line:value>=line;
 },adjusted=values.map(v=>v*multiplier);
 // Compare each offensive factor with its removal while recomputing the existing defensive interaction.
 const offensiveTrials={};
 if(sport==='nfl')for(const [field,nominal,applied,policy] of [['offensiveWorkloadTrial',workloadResidual,workload-clamp(sharePart+participationPart+historicalPart,-.12,.12),'nfl-offensive-workload-v1'],['offensiveScriptTrial',nominalScript,script,'nfl-offensive-script-v1'],['offensiveQbEfficiencyTrial',qbNominal,qbAdjustment,'nfl-offensive-qb-efficiency-v1'],['offensiveRbEfficiencyTrial',rbNominal,rbAdjustment,'nfl-offensive-rb-efficiency-v1'],['offensiveWrEfficiencyTrial',wrNominal,wrAdjustment,'nfl-offensive-wr-efficiency-v1'],['offensiveTeEfficiencyTrial',teNominal,teAdjustment,'nfl-offensive-te-efficiency-v1'],[lineField,lineNominal,lineAdjustment,lineForm?.policy],['offensiveSchemeTrial',schemeNominal,schemeAdjustment,'nfl-offensive-scheme-v1'],[routeField,routeNominal,routeAdjustment,fullRouteForm?'nfl-offensive-full-route-v1':'nfl-offensive-route-family-v1'],['offensiveTeParticipationTrial',participationNominal,workload-clamp(workloadPart+sharePart+historicalPart,-.12,.12),'nfl-offensive-te-participation-v1'],['offensiveTeHistoricalRoleTrial',historicalNominal,workload-clamp(workloadPart+sharePart+participationPart,-.12,.12),'nfl-offensive-te-historical-role-v1'],[shareField,shareNominal,workload-clamp(workloadPart+participationPart+historicalPart,-.12,.12),shareField==='offensiveTeShareTrial'?'nfl-offensive-te-share-v1':'nfl-offensive-wr-share-v1']]){
  if(!nominal)continue;
  const w=field==='offensiveWorkloadTrial'?clamp(sharePart+participationPart+historicalPart,-.12,.12):field===shareField?clamp(workloadPart+participationPart+historicalPart,-.12,.12):field==='offensiveTeParticipationTrial'?clamp(workloadPart+sharePart+historicalPart,-.12,.12):field==='offensiveTeHistoricalRoleTrial'?clamp(workloadPart+sharePart+participationPart,-.12,.12):workload,s=field==='offensiveScriptTrial'?0:script,e=field==='offensiveQbEfficiencyTrial'?efficiency-qbAdjustment:field==='offensiveRbEfficiencyTrial'?efficiency-rbAdjustment:field==='offensiveWrEfficiencyTrial'?efficiency-wrAdjustment:field==='offensiveTeEfficiencyTrial'?efficiency-teAdjustment:field===lineField?efficiency-lineAdjustment:field==='offensiveSchemeTrial'?efficiency-schemeAdjustment:field===routeField?efficiency-routeAdjustment:efficiency,base=1+opponent+w+s+replacementPart,without=adaptiveTactics(p,sport,{opponent,workload:w,script:s,projectedMean:mean(values)*e*base,offensiveOverlap:overlap(field,w,s,e)}),withoutMean=mean(values)*e*(base+without.adjustment),combinedMean=mean(adjusted);
  offensiveTrials[field]={policy,status:'paired_active',active:true,weight:offenseWeight(field),nominalAdjustment:nominal,adjustment:applied,baselineMean:withoutMean,trialMean:combinedMean,appliedMean:combinedMean,combinedMean,withoutMean,...(field==='offensiveQbEfficiencyTrial'?{evidence:qbForm,assumption:'Same-game QB production per attempt or carry; not an inferred pressure, release-time or target effect'}:field==='offensiveRbEfficiencyTrial'?{evidence:rbForm,assumption:'Same-game RB/FB production per carry or target; distinct from defensive run-front matchup and workload, not an individual blocker grade'}:field==='offensiveWrEfficiencyTrial'?{evidence:wrForm,assumption:'Same-game receiving yards or catches per observed target; not a route or individual coverage grade'}:field==='offensiveTeEfficiencyTrial'?{evidence:teForm,assumption:'TE receiving yards or catches per observed target; no inferred route or block counts'}:field==='offensiveFullRouteTrial'?{evidence:fullRouteForm,assumption:'Provider-charted full eligible roster concept; current measured data replaces estimated route family'}:field==='offensiveRouteFamilyTrial'?{evidence:routeForm,assumption:'Historical primary-route family probabilities conditioned on recent observed context; matched team and QB; not exact route combinations'}:field==='offensiveSchemeTrial'?{evidence:schemeForm,assumption:'One observed own-offense scheme mix contrast; decomposed from positional efficiency when available; fixed opportunities, not causal'}:field===lineField?{evidence:lineForm,assumption:'Projected line snap overlap and observed team unit outcomes; no causal individual blocking attribution'}:field==='offensiveTeHistoricalRoleTrial'?{evidence:historicalForm,assumption:'Prior on-field role scaled by current measured snaps, staff, team and weekly scheme drift; not routes or blocks'}:field==='offensiveTeParticipationTrial'?{evidence:participationForm,assumption:'Measured offensive snap share; decomposed from workload, not route participation or individual blocking'}:field===shareField?{evidence:shareForm,assumption:field==='offensiveTeShareTrial'?'TE targets divided by matched team pass attempts; decomposed from workload, not route participation':'Matched tracked WR cohort target share; decomposed from existing workload, not team-wide target share'}:field==='offensiveScriptTrial'&&situationalScript?{evidence:situationalScript,assumption:'Observed own-team score-state opportunity mix replaces generic game-script adjustment; no duplicate volume factor'}:{assumption:'Observed volume trend or projected game script; leave-one-factor-out with defensive interaction recomputed'})};
 }
 const replacementWithout=replacementPart?adaptiveTactics(p,sport,{opponent,workload,script,projectedMean:mean(values)*efficiency*(baselineMultiplier-replacementPart),offensiveOverlap:{...overlap(null,workload,script,efficiency),situation:workload+script}}):null;
 const replacementTrial=replacementPart?{policy:'nfl-replacement-impact-v1',adjustment:replacementPart,withoutMean:mean(values)*efficiency*(baselineMultiplier-replacementPart+replacementWithout.adjustment),combinedMean:mean(adjusted),evidence:replacement}:null;
 const hits=values.filter(hit).length,recent=values.slice(0,5).filter(hit).length,adjHits=adjusted.filter(hit).length,adjRecent=adjusted.slice(0,5).filter(hit).length;
 const tacticalScenarios=tactical?.mix?tactical.mix.map(s=>({...s,hitRate:values.filter(v=>hit(v*multiplier*s.multiplier)).length/values.length,recentHitRate:values.slice(0,5).filter(v=>hit(v*multiplier*s.multiplier)).length/5})):null;
 const scenarioHits=tacticalScenarios?tacticalScenarios.reduce((n,s)=>n+s.probability*s.hitRate,0):null,scenarioRecent=tacticalScenarios?tacticalScenarios.reduce((n,s)=>n+s.probability*s.recentHitRate,0):null;
 const favorable=sign*(multiplier-1),rate=shrink(scenarioHits===null?adjHits:(adjHits+scenarioHits*values.length)/2,values.length),recentRate=shrink(scenarioRecent===null?adjRecent:(adjRecent+scenarioRecent*5)/2,5);
 // Weighted likelihood evidence, not a calibrated win probability. Market data is deliberately absent.
 const score=clamp(.65*rate+.25*recentRate+.10*shrink(hits,values.length)+clamp(favorable*.30,-.04,.04),0,1);
 if(hits/values.length<.70||recent<3||adjHits/values.length<.70||score<.68||favorable<-.09)return null;
 return {score,distribution:distribution(values),adjustedHits:adjHits,sample:values.length,recentHits:recent,opRatio,workRatio,script,scriptText,projectedMean:mean(adjusted),baselineMean,replacementTrial,...(tactical?{tacticalScenario:{...tactical,mix:tacticalScenarios,secondaryAdjustment:secondaryResidual}}:{}),...(basketball?{basketballTactical:basketball}:{}),...(sport==='nfl'?{unifiedTactical:{policy:'nfl-unified-overlap-v1',baselineMean:mean(values)*(1+opponent+nominalWorkload+genericScript),combinedMean:mean(adjusted),overlap:adaptive.overlap,pairWeightTrace:adaptive.pairWeightTrace}}:{}),...(situationalScript?{offensiveSituationalScript:situationalScript}:{}),coachingAdjustment,tacticalAdjustment:adaptive.adjustment,tacticalTrials:adaptive.trials,offensiveTrials,...(qbForm?{qbEfficiency:qbForm,qbAdjustment}:{}),...(rbForm?{rbEfficiency:rbForm,rbAdjustment}:{}),...(wrForm?{wrEfficiency:wrForm,wrAdjustment}:{}),...(teForm?{teEfficiency:teForm,teAdjustment}:{}),...(participationForm?{teParticipation:participationForm}:{}),...(historicalForm?{teHistoricalRole:historicalForm}:{}),...(lineForm?{offensiveLine:lineForm,lineAdjustment}:{}),...(schemeForm?{offensiveScheme:schemeForm,schemeAdjustment}:{}),...(routeForm?(fullRouteForm?{offensiveFullRoute:fullRouteForm,routeAdjustment}:{offensiveRouteFamily:routeForm,routeAdjustment}):{}),...(shareForm?(p.position==='TE'?{teShare:shareForm}:{wrShare:shareForm}):{}),coachingTrial:adaptive.trials.coachingTrial||null,opponent,workload,model:'v4.2.21-contextual-frequency',calibrated:false};
}
// Prospective research only: compare role-candidate coverage with the receiver's
// observed per-target efficiency. Blend with (rather than add to) the existing
// positional opponent effect. Never interpret depth roles as confirmed assignments.
function tacticalBinding(e,p){return !e?.binding||['gameId','playerId','teamId','opponentId','metric'].every(k=>String(e.binding[k])===String(p[k]))&&e.binding.kickoff===p.date}
function coverageTrial(p,sport,context){
 const policy='coverage-residual-shadow-v1',unavailable=reason=>({policy,status:'unavailable',reason,active:false});
 if(sport!=='nfl'||!['recYds','receptions'].includes(p.metric)||!context)return null;
 const m=p.defenderMatchup,split=p.tacticalEvidence?.own?.playerSplits?.[String(p.playerId)]?.['target:all'];
 if(!tacticalBinding(m,p)||m?.status!=='projected_not_confirmed'||!Array.isArray(m.candidates)||!m.candidates.length)return unavailable('No eligible projected defenders');
 if(p.position==='WR'&&!['LWR','RWR','SWR'].includes(m.alignment))return unavailable('Receiver alignment not established');
 const ref=p.metric==='recYds'?split?.yardsPerOpportunity:split?.completionRate;
 if(!finite(ref)||ref<=0||split.n<20||split.games<3)return unavailable('Insufficient receiver efficiency sample');
 const byId=new Map();for(const d of m.candidates){const id=String(d.id||'');if(!id||(byId.has(id)&&JSON.stringify(byId.get(id))!==JSON.stringify(d)))return unavailable('Conflicting projected defender identities');byId.set(id,d)}
 const candidates=[...byId.values()];
 if(candidates.some(d=>d.availability==='uncertain'))return unavailable('Plausible first-string defender availability unresolved');
 const rows=candidates.map(d=>{const v=d.profile,rate=p.metric==='recYds'?v?.yardsPerTarget:v?.completionRate??(finite(v?.completions)&&v.targets>0?v.completions/v.targets:null);return {id:d.id,rate,targets:v?.targets,games:v?.games,window:v?.profileWindow||'archived',adequate:v?.sampleAdequate!==false}});
 if(rows.some(x=>!x.adequate||!finite(x.rate)||x.rate<0||p.metric==='receptions'&&x.rate>1||!finite(x.targets)||x.targets<8||!finite(x.games)||x.games<3))return unavailable('One or more plausible defenders have incomplete coverage samples');
 const observed=mean(rows.map(x=>x.rate)),reliability=mean(rows.map(x=>x.targets/(x.targets+40))),effect=clamp((observed/ref-1)*.35,-.10,.10);
 // Equal candidate weighting is an explicit uncertainty assumption, not a route share.
 const blend=.5*reliability,opponent=context.opponent*(1-blend)+effect*blend;
 const baselineMultiplier=1+context.opponent+context.workload+context.script,trialMultiplier=1+opponent+context.workload+context.script;
 if(!finite(context.projectedMean)||baselineMultiplier<=0)return unavailable('Invalid baseline');
 const values=p.matchupInputs?.values?.slice(0,10),line=p.threshold??p.line;
 if(!Array.isArray(values)||!values.every(finite)||!finite(line))return unavailable('Missing matched historical values');
 const hit=v=>p.direction==='under'?v<line:v>=line;
 return {policy,status:'paired_shadow',active:false,metric:p.metric,alignment:m.alignment,candidateCount:rows.length,candidates:rows,receiverRate:ref,receiverTargets:split.n,observedDefenderRate:observed,reliability,blend,baselineOpponent:context.opponent,trialOpponent:opponent,baselineMean:context.projectedMean,trialMean:context.projectedMean*trialMultiplier/baselineMultiplier,baselineHits:values.filter(v=>hit(v*baselineMultiplier)).length,trialHits:values.filter(v=>hit(v*trialMultiplier)).length,sample:values.length,assumption:'Equal plausible-defender weighting; no confirmed assignment; no production score or selection change'};
}
// Test the conditional target redistribution without changing official weights.
function qbTrial(p,sport,context){
 const q=p.qbMatchupSignal;
 if(sport!=='nfl'||!context||!['recYds','receptions'].includes(p.metric)||!q||!['pressure','blitz','man'].includes(q.condition)||!q.qbId)return null;
 if(![q.baselineShare,q.matchupShare,q.qbSample,q.opponentSample,q.targets,q.observedRate,q.opponentRate].every(finite)||q.baselineShare<=0||q.baselineShare>1||q.matchupShare<0||q.matchupShare>1||q.qbSample<30||q.opponentSample<30||q.targets<8||q.observedRate<0||q.observedRate>1||q.opponentRate<0||q.opponentRate>1)return null;
 const ratio=q.matchupShare/q.baselineShare,reliability=Math.min(q.qbSample/(q.qbSample+60),q.opponentSample/(q.opponentSample+60),q.targets/(q.targets+12));
 const effect=clamp((ratio-1)*.4,-.08,.08),adjustment=effect*.5*reliability;
 const baselineMultiplier=1+context.opponent+context.workload+context.script;
 if(!finite(context.projectedMean)||baselineMultiplier<=0)return null;
 return {policy:'qb-target-mix-shadow-v1',status:'paired_shadow',active:false,qbId:q.qbId,condition:q.condition,observedRate:q.observedRate,opponentRate:q.opponentRate,baselineShare:q.baselineShare,matchupShare:q.matchupShare,qbSample:q.qbSample,opponentSample:q.opponentSample,targets:q.targets,highRelease:finite(q.highRelease)&&q.highTimingN>=8?q.highRelease:null,lowRelease:finite(q.lowRelease)&&q.lowTimingN>=8?q.lowRelease:null,highTimingN:q.highTimingN,lowTimingN:q.lowTimingN,evidenceObservedAt:q.evidenceObservedAt||null,baselineMean:context.projectedMean,trialMean:context.projectedMean*(baselineMultiplier+adjustment)/baselineMultiplier,adjustment,assumption:'Conditional target-share mix; fixed passing volume; no inferred release time or causal effect; separate research only'};
}
function pocketTrial(p,sport,context){
 const q=p.pocketMatchupSignal;
 if(sport!=='nfl'||p.position!=='QB'||!context||!['passYds','passCmp'].includes(p.metric)||!q||!['pressure','blitz'].includes(q.condition))return null;
 if(![q.baselinePerOpportunity,q.matchupPerOpportunity,q.qbSample,q.opponentSample,q.highSample,q.lowSample,q.qbRate,q.opponentRate].every(finite)||q.baselinePerOpportunity<=0||q.matchupPerOpportunity<0||q.qbSample<30||q.opponentSample<30||Math.min(q.highSample,q.lowSample)<12||q.highSample+q.lowSample!==q.qbSample||q.qbRate<0||q.qbRate>1||q.opponentRate<0||q.opponentRate>1)return null;
 const ratio=q.matchupPerOpportunity/q.baselinePerOpportunity,reliability=Math.min(q.qbSample/(q.qbSample+60),q.opponentSample/(q.opponentSample+60),q.highSample/(q.highSample+12),q.lowSample/(q.lowSample+12));
 // Replace part of the existing opponent adjustment rather than add overlapping pressure effects.
 const effect=clamp((ratio-1)*.35,-.10,.10),blend=.5*reliability,opponent=context.opponent*(1-blend)+effect*blend;
 const base=1+context.opponent+context.workload+context.script,trial=1+opponent+context.workload+context.script;
 if(![context.projectedMean,base,trial].every(finite)||base<=0)return null;
 const rate=x=>finite(x)&&x>=0&&x<=1?x:null;
 return {policy:'pass-protection-shadow-v1',status:'paired_shadow',active:false,condition:q.condition,qbRate:q.qbRate,opponentRate:q.opponentRate,qbSample:q.qbSample,opponentSample:q.opponentSample,baselinePerOpportunity:q.baselinePerOpportunity,matchupPerOpportunity:q.matchupPerOpportunity,offenseSackRate:rate(q.offenseSackRate),defenseSackRate:rate(q.defenseSackRate),defenseRushers:finite(q.defenseRushers)?q.defenseRushers:null,highRelease:finite(q.highRelease)&&q.highTimingN>=8?q.highRelease:null,lowRelease:finite(q.lowRelease)&&q.lowTimingN>=8?q.lowRelease:null,highTimingN:q.highTimingN,lowTimingN:q.lowTimingN,evidenceObservedAt:q.evidenceObservedAt||null,baselineMean:context.projectedMean,trialMean:context.projectedMean*trial/base,blend,baselineOpponent:context.opponent,trialOpponent:opponent,assumption:'Observed pressure or blitz mix; fixed pass opportunities including sacks; no individual blocking attribution or inferred timing; separate research only'};
}
// Phase 4: independent paired trial; do not add box and lane contrasts together.
function runTrial(p,sport,context){
 const q=p.runMatchupSignal;
 if(sport!=='nfl'||!['RB','FB'].includes(p.position)||p.metric!=='rushYds'||!context||!q||!['box','direction'].includes(q.condition))return null;
 if(![q.baselineYpc,q.matchupYpc,q.runnerMatchedN,q.defenseMatchedN,q.minCellN].every(finite)||q.baselineYpc<=0||q.runnerMatchedN<30||q.defenseMatchedN<40||q.minCellN<10)return null;
 const ratio=q.matchupYpc/q.baselineYpc,reliability=Math.min(q.runnerMatchedN/(q.runnerMatchedN+60),q.defenseMatchedN/(q.defenseMatchedN+80),q.minCellN/(q.minCellN+20));
 const effect=clamp((ratio-1)*.35,-.10,.10),blend=.5*reliability,opponent=context.opponent*(1-blend)+effect*blend;
 const base=1+context.opponent+context.workload+context.script,trial=1+opponent+context.workload+context.script;
 if(![context.projectedMean,base,trial].every(finite)||base<=0)return null;
 return {policy:'run-defense-shadow-v1',status:'paired_shadow',active:false,condition:q.condition,baselineYpc:q.baselineYpc,matchupYpc:q.matchupYpc,runnerMatchedN:q.runnerMatchedN,defenseMatchedN:q.defenseMatchedN,minCellN:q.minCellN,runnerHeavyRate:q.runnerHeavyRate??null,defenseHeavyRate:q.defenseHeavyRate??null,defenseStuffRate:q.defenseStuffRate??null,defenseExplosiveRate:q.defenseExplosiveRate??null,baselineMean:context.projectedMean,trialMean:context.projectedMean*trial/base,blend,baselineOpponent:context.opponent,trialOpponent:opponent,evidenceObservedAt:q.evidenceObservedAt||null,assumption:'Conditional run efficiency; fixed carry opportunity; descriptive observed box/direction contrast; no inferred blocking assignment; separate research only'};
}
// Phase 5: independent observed coverage mix; do not stack with individual coverage or QB target trials.
function schemeTrial(p,sport,context){
 const q=p.schemeMatchupSignal;
 if(sport!=='nfl'||!context||!q||!q.qbId||!['shell','manZone','personnel'].includes(q.condition)||!['passYds','passCmp','recYds','receptions'].includes(p.metric))return null;
 if(![q.baseline,q.matchup,q.offenseN,q.defenseN,q.minCellN].every(finite)||q.baseline<=0||q.offenseN<40||q.defenseN<40||q.minCellN<12)return null;
 const mix=Object.values(q.mix||{});
 if(mix.length<2||mix.some(x=>![x.offense,x.defense].every(v=>finite(v)&&v>=0&&v<=1))||Math.abs(mix.reduce((n,x)=>n+x.offense,0)-1)>1e-6||Math.abs(mix.reduce((n,x)=>n+x.defense,0)-1)>1e-6)return null;
 const effect=clamp((q.matchup/q.baseline-1)*.35,-.10,.10),blend=.5*Math.min(q.offenseN/(q.offenseN+80),q.defenseN/(q.defenseN+80),q.minCellN/(q.minCellN+20));
 const opponent=context.opponent*(1-blend)+effect*blend,base=1+context.opponent+context.workload+context.script,trial=1+opponent+context.workload+context.script;
 if(![context.projectedMean,base,trial].every(finite)||base<=0)return null;
 return {policy:'coverage-scheme-shadow-v1',status:'paired_shadow',active:false,qbId:q.qbId,condition:q.condition,sourceSeason:q.sourceSeason??null,currentSeason:q.currentSeason??null,source:q.source||null,offenseHeadCoach:q.offenseHeadCoach||null,opponentCoordinator:q.opponentCoordinator||null,opponentPriorTeam:q.opponentPriorTeam||null,offenseN:q.offenseN,defenseN:q.defenseN,minCellN:q.minCellN,mix:q.mix,baselinePerPassOpportunity:q.baseline,matchupPerPassOpportunity:q.matchup,baselineMean:context.projectedMean,trialMean:context.projectedMean*trial/base,blend,baselineOpponent:context.opponent,trialOpponent:opponent,evidenceObservedAt:q.evidenceObservedAt||null,assumption:'Observed charted coverage or personnel mix; fixed pass opportunities; receiver target allocation included; not combined with other shadow effects'};
}
function targetAreaTrial(p,sport,context){
 const q=p.targetAreaSignal;
 if(sport!=='nfl'||!context||!q?.qbId||!['area','depth'].includes(q.condition)||!['recYds','receptions'].includes(p.metric))return null;
 if(![q.baseline,q.matchup,q.receiverMatchedN,q.defenseMatchedN,q.minCellN].every(finite)||q.baseline<=0||q.matchup<0||q.receiverMatchedN<20||q.defenseMatchedN<40||q.minCellN<5)return null;
 const effect=clamp((q.matchup/q.baseline-1)*.35,-.10,.10),blend=.5*Math.min(q.receiverMatchedN/(q.receiverMatchedN+60),q.defenseMatchedN/(q.defenseMatchedN+80),q.minCellN/(q.minCellN+20));
 const opponent=context.opponent*(1-blend)+effect*blend,base=1+context.opponent+context.workload+context.script,trial=1+opponent+context.workload+context.script;
 if(![context.projectedMean,base,trial].every(finite)||base<=0)return null;
 return {policy:'target-area-shadow-v1',active:false,status:'paired_shadow',qbId:q.qbId,condition:q.condition,receiverMatchedN:q.receiverMatchedN,defenseMatchedN:q.defenseMatchedN,minCellN:q.minCellN,baselinePerTarget:q.baseline,matchupPerTarget:q.matchup,baselineMean:context.projectedMean,trialMean:context.projectedMean*trial/base,blend,evidenceObservedAt:q.evidenceObservedAt||null,assumption:'Observed target area and relative defensive vulnerability; fixed target opportunity; not inferred route, press or safety assignment; independent shadow'};
}
function personnelTrial(p,sport,context){
 const q=p.defensivePersonnel?.contrast;
 if(sport!=='nfl'||!context||!tacticalBinding(p.defensivePersonnel,p)||!q?.defenderId||!['passYds','passCmp','recYds','receptions','rushYds'].includes(p.metric))return null;
 if(![q.baseline,q.lowShare,q.highShare,q.lowN,q.highN,q.lowGames,q.highGames].every(finite)||q.baseline<=0||q.lowN<40||q.highN<40||q.lowGames<3||q.highGames<3)return null;
 if(['passCmp','receptions'].includes(p.metric)&&[q.baseline,q.lowShare,q.highShare].some(x=>x<0||x>1))return null;
 const reliability=Math.min(q.lowGames/(q.lowGames+8),q.highGames/(q.highGames+8),q.lowN/(q.lowN+100),q.highN/(q.highN+100));
 const effect=clamp((q.lowShare/q.baseline-1)*.35,-.10,.10),blend=.5*reliability,opponent=context.opponent*(1-blend)+effect*blend;
 const base=1+context.opponent+context.workload+context.script,trial=1+opponent+context.workload+context.script;
 if(![context.projectedMean,base,trial].every(finite)||base<=0)return null;
 return {policy:'defensive-personnel-shadow-v1',status:'paired_shadow',active:false,defenderId:q.defenderId,defenderName:q.defenderName,baselineRate:q.baseline,lowShareRate:q.lowShare,highShareRate:q.highShare,lowN:q.lowN,highN:q.highN,lowGames:q.lowGames,highGames:q.highGames,baselineMean:context.projectedMean,trialMean:context.projectedMean*trial/base,blend,evidenceObservedAt:p.defensivePersonnel.evidenceObservedAt,personnelObservedAt:p.defensivePersonnel.observedAt,assumption:'One confirmed unavailable defender; historical team low/high snap-share association, not causal or exact replacement effect; fixed offensive opportunities; independent research only'};
}
function situationTrial(p,sport,context){
 const q=p.situationSignal;
 if(sport!=='nfl'||!context||!q||!['down','field','clock','score'].includes(q.condition)||!['passYds','passCmp','recYds','receptions','rushYds'].includes(p.metric))return null;
 if(![q.baseline,q.matchup,q.playerN,q.defenseN,q.minCellN].every(finite)||q.baseline<=0||q.playerN<20||q.defenseN<40||q.minCellN<5)return null;
 if(['passCmp','receptions'].includes(p.metric)&&[q.baseline,q.matchup].some(x=>x<0||x>1))return null;
 const cells=Object.values(q.cells||{});
 if(cells.length<2||cells.some(c=>![c.playerN,c.defenseN,c.defenseRate].every(finite)||c.playerN<5||c.defenseN<10)||cells.reduce((n,c)=>n+c.playerN,0)!==q.playerN||cells.reduce((n,c)=>n+c.defenseN,0)!==q.defenseN)return null;
 const effect=clamp((q.matchup/q.baseline-1)*.35,-.10,.10),blend=.5*Math.min(q.playerN/(q.playerN+60),q.defenseN/(q.defenseN+80),q.minCellN/(q.minCellN+20));
 const opponent=context.opponent*(1-blend)+effect*blend,base=1+context.opponent+context.workload+context.script,trial=1+opponent+context.workload+context.script;
 if(![context.projectedMean,base,trial].every(finite)||base<=0)return null;
 return {policy:'situational-defense-shadow-v1',status:'paired_shadow',active:false,condition:q.condition,baselineRate:q.baseline,matchupRate:q.matchup,playerN:q.playerN,defenseN:q.defenseN,minCellN:q.minCellN,baselineMean:context.projectedMean,trialMean:context.projectedMean*trial/base,blend,evidenceObservedAt:q.evidenceObservedAt||null,assumption:'Observed player situational mix; fixed opportunities; no predicted future score or clock; independent research only'};
}
function coachingTrial(p,sport,context){
 const q=p.coachingSignal,v=q?.defense?.halftime?.[p.metric];
 if(sport!=='nfl'||!context||!['passYds','passCmp','recYds','receptions','rushYds'].includes(p.metric)||!v||![v.before,v.after,v.games,v.matchedN].every(finite)||v.before<=0||v.after<0||v.games<3||v.matchedN<20)return null;
 if(['passCmp','receptions'].includes(p.metric)&&[v.before,v.after].some(x=>x>1))return null;
 // Opponent-specific responses supplement the unconditional halftime contrast,
 // within the SAME coaching budget. Historical style and failure subsets overlap;
 // blend, never stack them or infer a future defensive call.
 const validDates=x=>!x.gameDates||Array.isArray(x.gameDates)&&x.gameDates.length===x.games&&x.gameDates.every(d=>finite(Date.parse(d))&&Date.parse(d)<Date.parse(p.date));
 const rateOK=x=>finite(x)&&x>=0&&(!['passCmp','receptions'].includes(p.metric)||x<=1);
 const response=x=>x&&finite(x.before)&&x.before>0&&rateOK(x.before)&&rateOK(x.after)&&Number.isInteger(x.games)&&x.games>=3&&finite(x.matchedN)&&x.matchedN>=20&&finite(q.defense.games)&&x.games<=q.defense.games&&validDates(x);
 const estimates=[{kind:'halftime',effect:clamp((v.after/v.before-1)*.5,-.10,.10),weight:1}];
 const failures=['earlyFailureResponse','halftimeFailureResponse'].map(kind=>({kind,row:q.defense[kind]?.[p.metric]})).filter(x=>response(x.row)).sort((a,b)=>b.row.matchedN-a.row.matchedN);
 if(failures.length){const {kind,row}=failures[0];estimates.push({kind,effect:clamp((row.after/row.before-1)*.5,-.10,.10),weight:.5*Math.min(row.games/q.defense.games,row.matchedN/(row.matchedN+60)),games:row.games,matchedN:row.matchedN,before:row.before,after:row.after});}
 const style=q.styleEvidence,baseline=q.defense.baseline?.[p.metric],matched=style?.metrics?.[p.metric];
 if(['passHeavy','balanced','runHeavy'].includes(q.offenseStyle)&&finite(q.defense.games)&&Number.isInteger(style?.games)&&style.games>=3&&style.games<=q.defense.games&&rateOK(baseline?.value)&&baseline.value>0&&rateOK(matched?.value)&&finite(baseline.n)&&finite(matched.n)&&matched.n>=40&&matched.n<=baseline.n){
  estimates.push({kind:'offenseStyle:'+q.offenseStyle,effect:clamp((matched.value/baseline.value-1)*.5,-.10,.10),weight:.5*Math.min(style.games/q.defense.games,matched.n/(matched.n+80)),games:style.games,matchedN:matched.n,before:baseline.value,after:matched.value});
 }
 const effect=estimates.reduce((sum,x)=>sum+x.effect*x.weight,0)/estimates.reduce((sum,x)=>sum+x.weight,0),blend=.5*Math.min(v.games/(v.games+8),v.matchedN/(v.matchedN+60));
 const weight=finite(p.coachingWeight)?clamp(p.coachingWeight,.25,1.75):1,nominalAdjustment=effect*blend,adjustment=clamp(nominalAdjustment*weight,-.05,.05);
 const base=1+context.opponent+context.workload+context.script,trial=base+nominalAdjustment,applied=base+adjustment;
 if(![base,trial,applied,context.projectedMean].every(finite)||Math.min(base,trial,applied)<=0)return null;
 return {policy:'coaching-adjustments-shadow-v1',status:'paired_active',active:true,before:v.before,after:v.after,games:v.games,matchedN:v.matchedN,opponentResponses:estimates,baselineMean:context.projectedMean,trialMean:context.projectedMean*trial/base,appliedMean:context.projectedMean*applied/base,weight,adjustment,nominalAdjustment,blend,evidenceObservedAt:q.evidenceObservedAt||null,assumption:'Matched team-unit efficiency and observed conditional response; overlapping subsets blended in one coaching budget; not causal or a confirmed coordinator call; nominal comparison retained for feedback'};
}
// Every usable tactical contrast enters the forecast immediately. Shared budget
// prevents correlated signals from stacking as independent effects.
// Keep a small residual from corroborating evidence, not two full copies of it.
// Opposing signals remain opposing. The result is a conservative heuristic,
// not a claim that the two inputs are statistically independent.
function sharedResidual(offense,defense){
 if(!finite(offense)||!finite(defense)||offense*defense<=0)return defense;
 return defense-Math.sign(defense)*.8*Math.min(Math.abs(offense),Math.abs(defense));
}
// Source recency is independent of outcome-learned model weights.
function tacticalSourceWeight(p,key){
 const kickoff=Date.parse(p.date),day=86400000;
 const recency=dates=>{
  if(!finite(kickoff)||!Array.isArray(dates)||!dates.length)return null;
  const ages=dates.map(d=>(kickoff-Date.parse(d))/day);
  if(ages.some(a=>!finite(a)||a<=0))return 0;
  return mean(ages.map(a=>Math.max(.25,2**(-a/90))));
 };
 if(key==='coverageTrial'){
  const rows=p.defenderMatchup?.candidates||[];
  if(!rows.length)return {factor:0,reason:'no defender profile'};
  const weights=rows.map(d=>{const v=d.profile||{},age=recency(v.gameDates);
   if(v.currentSeason===false)return Math.min(.45,age??.35);
   if(age!==null)return age;
   return v.profileWindow==='last3'||v.profileWindow==='last5'?1:v.profileWindow==='season'?.85:v.profileWindow==='licensed receiver-defender history'?.45:.65;
  });
  return {factor:weights.includes(0)?0:mean(weights),reason:'defender sample window, season and observed game dates'};
 }
 if(key==='schemeTrial'&&p.schemeMatchupSignal?.currentSeason===false){
  const s=p.schemeMatchupSignal;
  return s.source==='historical charted coverage with verified coordinator lineage'&&s.offenseHeadCoach&&s.opponentCoordinator&&s.opponentPriorTeam?{factor:.35,reason:'prior-season charted coverage; same offense head coach and documented opposing coordinator; not current coverage'}:{factor:0,reason:'unverified historical scheme lineage'};
 }
 if(key==='coachingTrial'){
  const v=p.coachingSignal?.defense?.halftime?.[p.metric],age=recency(v?.gameDates);
  return {factor:age===null?.65:age,reason:age===null?'matched coaching dates unavailable; reduced influence':'matched coaching game recency; coordinator attribution unconfirmed'};
 }
 return {factor:1,reason:'existing source eligibility'};
}
function adaptiveTactics(p,sport,context){
 const models={coverageTrial,qbTrial,pocketTrial,runTrial,schemeTrial,targetAreaTrial,personnelTrial,situationTrial,coachingTrial};
 const trials={},effects=[],base=1+context.opponent+context.workload+context.script;
 for(const [key,fn] of Object.entries(models)){
  const t=fn(p,sport,context);trials[key]=t;
  if(!t||!finite(t.baselineMean)||t.baselineMean<=0||!finite(t.trialMean))continue;
  const weight=clamp(finite(p.tacticalWeights?.[key])?p.tacticalWeights[key]:key==='coachingTrial'&&finite(p.coachingWeight)?p.coachingWeight:1,.25,1.75);
  const nominal=clamp((t.trialMean/t.baselineMean-1)*base,-.05,.05);
  // Nominal evidence remains capped at 5 points; learning can strengthen or weaken it.
  // The combined 8-point cap still applies to the published projection.
  const source=tacticalSourceWeight(p,key);
  if(source.factor<=0){trials[key]={...t,status:'unavailable',active:false,sourceWeight:source.factor,sourceWeightReason:source.reason};continue;}
  effects.push({key,t,weight,source,nominal,value:nominal*weight*source.factor});
 }
 const family=key=>key==='pocketTrial'?'protection':key==='runTrial'||key==='personnelTrial'&&p.metric==='rushYds'?'run':key==='situationTrial'||key==='coachingTrial'?'situation':'coverage';
 // Fixed family budgets prevent multiple proxies inflating the same signal.
 const counts={};for(const x of effects){const k=family(x.key);counts[k]=(counts[k]||0)+1;}const divisor=Math.sqrt(Math.max(1,Object.keys(counts).length));
 const budget=(excluded,excludedFamilies=[])=>{const grouped={};for(const x of effects)if(x.key!==excluded&&!excludedFamilies.includes(family(x.key))){const k=family(x.key);grouped[k]=(grouped[k]||0)+x.value/(divisor*counts[k]);}
 const detail=Object.fromEntries(Object.entries(grouped).map(([k,d])=>{const o=context.offensiveOverlap?.[k]||0;return [k,{offense:o,defenseBefore:d,defenseAfter:sharedResidual(o,d)}]}));
 return {adjustment:clamp(Object.values(detail).reduce((n,x)=>n+x.defenseAfter,0),-.08,.08),detail};};
 const full=budget(null),W=root.CurrentscyFootballPairWeights||(typeof require==='function'?require('../ai-core/football-pair-weights.js'):null),asTerms=b=>Object.fromEntries(Object.entries(b.detail).map(([k,v])=>[k,v.defenseAfter])),termMap=asTerms(full),scope='nfl-player:'+(p.pairWeightMode||'priced')+':'+p.metric,at=p.pairWeightAt,observed=Date.parse(p.tacticalEvidence?.observedAt||''),selected=sport==='nfl'&&W&&finite(at)&&finite(observed)&&observed<=at&&at-observed<72*3600000?W.choose(p.pairWeightPolicy,scope,termMap,at,p.date):null,weighted=b=>clamp(Object.values(asTerms(b)).reduce((n,x)=>n+x,0)+(selected?W.extra(selected,asTerms(b)):0),-.08,.08),adjustment=weighted(full);
 const projectedMean=d=>context.projectedMean*(base+d)/base,pairRemovals=[],names=Object.keys(termMap).filter(k=>Math.abs(termMap[k])>1e-9).sort();
 for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){const a=names[i],b=names[j];pairRemovals.push({factors:[a,b],withoutA:projectedMean(weighted(budget(null,[a]))),withoutB:projectedMean(weighted(budget(null,[b]))),withoutBoth:projectedMean(weighted(budget(null,[a,b])))});}
 for(const x of effects){
  const without=weighted(budget(x.key));
  trials[x.key]={...x.t,status:'paired_active',active:true,weight:x.weight,sourceWeight:x.source.factor,sourceWeightReason:x.source.reason,effectiveWeight:x.weight*x.source.factor,nominalAdjustment:x.nominal,adjustment:x.value,contribution:adjustment-without,appliedMean:context.projectedMean*(base+adjustment)/base,combinedMean:context.projectedMean*(base+adjustment)/base,withoutMean:context.projectedMean*(base+without)/base,assumption:'Observed bounded evidence; no confirmed causal or defender assignment; correlated effects share a capped budget'};
 }
 return {adjustment,trials,overlap:full.detail,pairWeightTrace:{policy:'nfl-player-residual-pairs-v1',selected,neutralMean:projectedMean(full.adjustment),combinedMean:projectedMean(adjustment),pairRemovals}};
}
function histories(p){
 const out=new Map(),dups=new Set(),line=p.threshold??p.line,direction=p.direction||'over';
 // Match the same threshold used by evaluate, rank and the immutable board key.
 // Unavailable or conflicting evidence must never manufacture a historical miss.
 if(!finite(line)||!['over','under'].includes(direction)||(finite(p.threshold)&&finite(p.line)&&p.threshold!==p.line))return out;
 for(const r of p.matchupInputs?.datedValues||[]){
  if(!r?.gameId||!finite(r.value))continue;
  const id=String(r.gameId);
  if(out.has(id))dups.add(id);
  out.set(id,direction==='under'?r.value<line:r.value>=line);
 }
 for(const id of dups)out.delete(id);
 return out;
}
function dependencies(legs){
 const pairs=[];
 for(let i=0;i<legs.length;i++)for(let j=i+1;j<legs.length;j++){
  const a=legs[i],b=legs[j],x=histories(a),y=histories(b),games=[...x.keys()].filter(g=>y.has(g)),samePlayer=String(a.playerId)===String(b.playerId),sameTeam=String(a.teamId)===String(b.teamId);
  let phi=null,joint=null,marginalA=null,marginalB=null;if(games.length>=7){let n11=0,n10=0,n01=0,n00=0;for(const g of games){if(x.get(g)&&y.get(g))n11++;else if(x.get(g))n10++;else if(y.get(g))n01++;else n00++}const den=Math.sqrt((n11+n10)*(n01+n00)*(n11+n01)*(n10+n00));if(den>0)phi=(n11*n00-n10*n01)/den;joint=n11/games.length;marginalA=(n11+n10)/games.length;marginalB=(n11+n01)/games.length}
  pairs.push({a:key(a),b:key(b),nameA:a.name,nameB:b.name,samePlayer,sameTeam,n:games.length,phi,jointHistorical:joint,marginalA,marginalB,classification:games.length<7?'insufficient shared history':phi===null?'constant outcomes; correlation undefined':phi<=-.35?'negative association':phi>=.35?'positive association':'weak association',jointShortfall:joint===null?null:joint-marginalA*marginalB});
 }return pairs
}
function tacticalContext(p,e){
 if(!e?.own||!e?.opponent)return null;
 const own=e.own,opp=e.opponent,role=p.position==='QB'?'pass':p.metric==='rushYds'?'rush':'target';
 const splits=Object.entries(own.playerSplits?.[String(p.playerId)]||{}).filter(([k,v])=>k.startsWith(role+':')&&v.n>=8&&v.games>=2);
 return {coach:own.coach,coachGames:own.coachGames,coachLineage:own.coachLineage||null,opponentLineage:opp.coachLineage||null,tendencies:own.offensiveTendencies||{},opponentTendencies:opp.defensiveTendencies||{},coverage:opp.coverage||null,splits:Object.fromEntries(splits),defenders:opp.defenders||[],directEvents:own.observedDefenderEvents?.[String(p.playerId)]||[],assignmentStatus:'unverified'};
}
function quality(p,context,wholeStats=false){
 const v=p.matchupInputs.values.slice(0,10),line=p.threshold??p.line,sign=p.direction==='under'?-1:1;
 const hit=x=>p.direction==='under'?x<line:x>=line;
 // Stress the actual projection including passing efficiency and line play.
 // Do not silently revert to a volume-only projection on same-game cards.
 const stress=context.projectedMean/mean(v)-sign*.05;
 const stressHits=v.filter(x=>hit(wholeStats?Math.round(x*stress):x*stress)).length,neutralHits=v.filter(hit).length;
 return {sample:v.length,stressHits,neutralHits,stressRate:stressHits/v.length,passed:stressHits/v.length>=.70&&neutralHits/v.length>=.70,scenario:'5 percentage-point adverse production multiplier; sensitivity screen, not probability'}
}
// A same-fixture contradiction requires measured mutually exclusive state support.
// No inferred independence and no cross-game common-script assertion.
function scenarioConflict(a,b){
 if(String(a.gameId)!==String(b.gameId))return false;
 const x=a.context?.tacticalScenario,y=b.context?.tacticalScenario;if(!x?.mix||!y?.mix||x.evidence?.gameId!==String(a.gameId)||y.evidence?.gameId!==String(b.gameId))return false;
 const flip=String(a.teamId)!==String(b.teamId),same=s=>flip?s==='leading'?'trailing':s==='trailing'?'leading':s:s;
 const rows=x.mix.map(s=>[s,y.mix.find(t=>t.state===same(s.state))]).filter(([s,t])=>t&&s.ownCount>=3&&t.ownCount>=3&&s.probability>0&&t.probability>0);
 // Reject ONLY when both have observed favorable states, but their favorable states are disjoint.
 return rows.length>=2&&rows.some(([s,t])=>s.hitRate>=.70&&t.hitRate<.50)&&rows.some(([s,t])=>t.hitRate>=.70&&s.hitRate<.50)&&!rows.some(([s,t])=>s.hitRate>=.70&&t.hitRate>=.70)
}
function conflict(a,b){
 if(scenarioConflict(a,b))return 'Contradictory measured game-script opportunities';
 const pairs=dependencies([a,b]),d=pairs[0];
 // Strong observed adverse dependence with an actual joint-frequency shortfall.
 // No penalty for merely sharing a team or for unknown correlation.
 if(d.n>=8&&d.phi!==null&&d.phi<=-.45&&d.jointHistorical<=d.marginalA*d.marginalB-.10)return 'Strong adverse historical association';
 return null
}
function dependencySummary(legs,pairs=dependencies(legs)){
 const known=pairs.filter(x=>Number.isFinite(x.phi)),shared=pairs.filter(x=>x.n>=7);
 return {pairs:pairs.length,sharedHistoryPairs:shared.length,estimablePairs:known.length,unresolvedPairs:pairs.length-known.length,positive:known.filter(x=>x.phi>=.35).length,negative:known.filter(x=>x.phi<=-.35).length,samePlayer:pairs.filter(x=>x.samePlayer).length,sameTeam:pairs.filter(x=>x.sameTeam).length,calibrated:false};
}
function jointHistory(legs){
 if(!legs.length)return {commonGames:0,hits:null,rate:null,status:'no selections'};
 const maps=legs.map(histories),ids=[...maps[0].keys()].filter(id=>maps.every(x=>x.has(id)));
 return {commonGames:ids.length,hits:ids.length>=7?ids.filter(id=>maps.every(x=>x.get(id))).length:null,rate:ids.length>=7?ids.filter(id=>maps.every(x=>x.get(id))).length/ids.length:null,status:ids.length>=7?'observed joint history only':'insufficient common games; joint probability unverified'}
}
function selectionIdentity(p,sport,gameId,fixture=null){
 if(!p||typeof p!=='object')return null;
 const line=sport==='nfl'?p.threshold:p.line,direction=p.direction||'over';
 const metrics=sport==='nfl'?['passYds','passCmp','rushYds','recYds','receptions']:['pts','reb','ast','threes','pra'];
 if(String(p.gameId)!==String(gameId)||!p.playerId||!p.teamId||!metrics.includes(p.metric)||!Number.isInteger(line)||line<1||!['over','under'].includes(direction)||finite(p.threshold)&&finite(p.line)&&p.threshold!==p.line)return null;
 const P=root.CurrentscyProductionForecast||(typeof require==='function'?require('../ai-core/production-forecast.js'):null);
 if(P?.validId&&(!P.validId(p.playerId)||!P.validId(p.teamId)))return null;
 if(fixture&&(!P.playerIdentity(fixture,p.playerId,p.teamId)||!finite(Date.parse(p.date))||Date.parse(p.date)!==Date.parse(fixture.date)))return null;
 return [String(gameId),String(p.playerId),p.metric,line,direction].join(':');
}
// Supplemental, unpriced factor observations use the same evaluated candidate
// pool and quality gate. They never become parlay legs or public recommendations.
const FACTOR_RESEARCH_FIELDS=['offensiveWrShareTrial','offensiveLineRunTrial','schemeTrial','personnelTrial'];
function factorResearchCandidates(pool,legs){
 const identity=p=>String(p.playerId)+'|'+p.metric,used=new Set(legs.map(identity)),out=[];
 const qualified=(p,f)=>{const t=p.context?.offensiveTrials?.[f]||p[f];return p.selectionQuality?.passed===true&&!p.quote&&t?.active===true&&finite(t.combinedMean)&&finite(t.withoutMean)&&finite(p.context?.projectedMean)&&Math.abs(t.combinedMean-p.context.projectedMean)<1e-6&&Math.abs(t.combinedMean-t.withoutMean)>1e-6;};
 // At most two additional distinct player/metric observations per factor.
 for(const f of FACTOR_RESEARCH_FIELDS){let n=0;for(const p of pool){if(n>=2)break;const k=identity(p);if(used.has(k)||!qualified(p,f))continue;out.push({...p,samePlayer:false});used.add(k);n++;}}
 return out;
}
const HIGH_MILESTONES={nfl:{passYds:[300,350,400],passCmp:[25,30,35],rushYds:[75,100,125],recYds:[75,100,125],receptions:[6,8,10]},nba:{pts:[25,30,35,40],reb:[10,12,15],ast:[8,10,12],threes:[4,5,6],pra:[40,50,60]}};
const HIGH_LABELS={passYds:'passing yards',passCmp:'completions',rushYds:'rushing yards',recYds:'receiving yards',receptions:'receptions',pts:'points',reb:'rebounds',ast:'assists',threes:'made threes',pra:'PTS + REB + AST'};
function higherThresholds(pool,legs,sport,forecastFor=null){
 const groups=new Map(),selected=new Map(legs.filter(p=>p.direction==='over').map(p=>[String(p.playerId)+'|'+p.metric,p.line]));
 for(const p of pool){
  if(p.direction!=='over'||!p.selectionQuality?.passed||!HIGH_MILESTONES[sport]?.[p.metric])continue;
  const k=String(p.playerId)+'|'+p.metric,old=groups.get(k);if(!old||p.confidence>old.confidence)groups.set(k,p);
 }
 const out=[];
 for(const [k,p] of groups){
  const values=p.matchupInputs.values.slice(0,10),base=mean(values),projected=p.context.projectedMean,multiplier=projected/base;
  if(values.length<7||!finite(multiplier)||multiplier<.95||p.context.workRatio<.90)continue;
  for(const line of HIGH_MILESTONES[sport][p.metric]){
   if(line<=Math.max(p.line,selected.get(k)||0)||line<base*.9)continue;
   const hit=values.filter(v=>v>=line).length,recentHit=values.slice(0,5).filter(v=>v>=line).length,adjustedHits=values.filter(v=>v*multiplier>=line).length;
   if(hit/values.length<.3||recentHit<2||adjustedHits/values.length<.4||projected<line*.8)continue;
   const projectionScore=(adjustedHits+1)/(values.length+2)*.7+recentHit/5*.3;
   out.push({key:[p.gameId,p.playerId,p.metric,line,'over'].join(':'),playerId:String(p.playerId),teamId:String(p.teamId),name:p.name,position:p.position,role:roleLabel(p),metric:p.metric,line,direction:'over',label:line+'+ '+HIGH_LABELS[p.metric],hit,sample:values.length,recentHit,recentSample:5,adjustedHits,projectedMean:projected,projectionScore,reason:summary(p).filter(x=>/Opponent positional|Recent workload|Observed head coach|Opponent charted coverage|Run defense|Named defender/i.test(x)).slice(0,4),quote:null});
  }
 }
 // Distinct player/metric; prioritize evidence over severity, not a price claim.
 const strongestMilestones=new Map();for(const p of out){const k=p.playerId+'|'+p.metric,old=strongestMilestones.get(k);if(!old||p.line>old.line)strongestMilestones.set(k,p);}
 const rows=[...strongestMilestones.values()].sort((a,b)=>b.projectionScore-a.projectionScore||b.key.localeCompare(a.key)).slice(0,5);
 if(!forecastFor)return rows;
 return rows.map(row=>{
  const source=groups.get(row.playerId+'|'+row.metric);
  const intelligence=forecastFor({...source,line:row.line,threshold:row.line,direction:'over'});
  return {...row,intelligence};
 });
}
function rank({sport,gameId,candidates,quoteFor=()=>null,pricedOnly=false,qualityGate=false,selectionPolicy=null,fixture=null,factorResearch=false,dynamicPolicy=false,previewQuotes=false,conservativePolicy=false,leaguePoolOnly=false,sharpPolicy=false,sharpV2=false,intelligenceReport=null,jointValidation=null,adaptiveReport=null,scriptContext=null,now=Date.now()}){
 if(leaguePoolOnly&&(!qualityGate||!conservativePolicy||!dynamicPolicy||pricedOnly||selectionPolicy))throw Error('Expected unpriced verified league candidates');
 if(!['nfl','nba'].includes(sport))return {legs:[],qualified:0,unpriced:0};
 const pool=[],scriptPool=[],seen=new Set(),qualityRejected=[],correlationRejected=[],identityRejected=[],evaluated=[];
 const identities=new Map(),ambiguous=new Set(),owners=new Map(),ambiguousPlayers=new Set();
 for(const p of candidates||[]){
  const k=selectionIdentity(p,sport,gameId,fixture);if(!k)continue;
  const player=String(p.playerId),team=String(p.teamId),name=String(p.name||'').trim().replace(/\s+/g,' ').toLowerCase(),date=Date.parse(p.date),id=team+'|'+name,prior=owners.get(player);
  if(identities.has(k)&&identities.get(k)!==id)ambiguous.add(k);else identities.set(k,id);
  // A conflicting team or athlete identity cannot be laundered by choosing
  // another metric, direction or line; quarantine every row for that player.
  if(prior&&(prior.team!==team||prior.name&&name&&prior.name!==name||finite(prior.date)&&finite(date)&&prior.date!==date))ambiguousPlayers.add(player);
  else owners.set(player,{team,name:prior?.name||name,date:finite(prior?.date)?prior.date:date});
 }
 for(const p of candidates||[]){
  const identity=selectionIdentity(p,sport,gameId,fixture);if(!identity||ambiguous.has(identity)||ambiguousPlayers.has(String(p?.playerId))){identityRejected.push({key:identity,reason:identity?'conflicting player identity':'invalid selection identity'});continue;}
  const contextualOnly=scriptContext&&sharpV2&&conservativePolicy&&!pricedOnly&&qualityGate&&!leaguePoolOnly&&p.sample>=8&&p.hit/p.sample>=.45&&p.recentHit>=2;
  if(String(p.gameId)!==String(gameId)||!p.playerId||!p.teamId||p.questionable||p.questionableThisWeek||!finite(p.hit)||!finite(p.sample)||p.sample<7||!finite(p.recentHit)||p.hit<0||p.hit>p.sample||p.recentHit<0||p.recentHit>5||!contextualOnly&&(p.hit/p.sample<.7||p.recentHit<3))continue;
  const line=sport==='nfl'?p.threshold:p.line,direction=p.direction||'over';
  if(!finite(line)||!p.metric||!['over','under'].includes(direction))continue;
  const k=identity;if(seen.has(k))continue;
  const context=evaluate(p,sport,leaguePoolOnly,now);if(!context)continue;
  if(conservativePolicy){const values=p.matchupInputs.values.slice(0,10),hit=v=>direction==='under'?v<line:v>=line;if(p.sample!==values.length||p.hit!==values.filter(hit).length||p.recentHit!==values.slice(0,5).filter(hit).length||p.recentSample!==5||p.injuryVerified===false)continue;}
  seen.add(k);const selectionQuality=quality(p,context,leaguePoolOnly);if(scriptContext&&sharpV2&&conservativePolicy&&!pricedOnly&&qualityGate)scriptPool.push({...p,market:null,quote:null,line,direction,context,selectionQuality,observed:p.hit/p.sample,confidence:context.score});if(p.scriptOnly||p.hit/p.sample<.7||p.recentHit<3)continue;if(qualityGate&&!selectionQuality.passed){qualityRejected.push({key:k,name:p.name,label:p.label,stressHits:selectionQuality.stressHits,sample:selectionQuality.sample});continue;}
  const raw=conservativePolicy?null:quoteFor(p),q=raw&&raw.ticker&&raw.side===(direction==='over'?'YES':'NO')&&finite(raw.ask)&&raw.ask>0&&raw.ask<1?raw:null;
  const observed=p.hit/p.sample,gap=q?observed-q.ask:null;
  pool.push({...p,...(conservativePolicy?{market:null}:{}),line,direction,observed,gap,confidence:context.score,context,selectionQuality,quote:q,...context.tacticalTrials,tactical:tacticalContext(p,p.tacticalEvidence)});
 }
 // Preserve statistical scores. Apply the verified ask preference at selection.
 const ordering=x=>x.confidence*(selectionPolicy==='stress-quality-1.05-v1'&&x.selectionQuality?.stressRate>=.9?1.05:1);
 pool.sort((a,b)=>ordering(b)-ordering(a)||b.context.adjustedHits/b.context.sample-a.context.adjustedHits/a.context.sample||b.observed-a.observed||String(a.playerId).localeCompare(String(b.playerId))||a.metric.localeCompare(b.metric)||Math.abs(a.line-a.context.projectedMean)-Math.abs(b.line-b.context.projectedMean)||a.line-b.line);
 const D=root.CurrentscyDynamicParlay||(typeof require==='function'?require('./dynamic-parlay.js'):null);
 const eligiblePool=pool.filter(p=>!pricedOnly||p.quote);
 const activePool=dynamicPolicy&&D&&!conservativePolicy?D.byPrice(eligiblePool):eligiblePool;
 // The league board needs alternate lines before the same-game combination is chosen.
 if(leaguePoolOnly)return {leaguePool:activePool.filter(D.conservativeEligible)};
 const I=sharpV2?(root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('../ai-core/player-intelligence-v647.js'):null)):null;
 const memory=new Map(),forecastFor=p=>{const k=key(p);if(!memory.has(k))memory.set(k,I.fromCandidate(sport,p,now,intelligenceReport,true,adaptiveReport));return memory.get(k)};
 const S=sharpV2&&I?(root.CurrentscySharpMoneyV2||(typeof require==='function'?require('../ai-core/sharp-money-v2.js'):null)):null;
 const scriptTiers=S&&I&&qualityGate&&conservativePolicy&&!pricedOnly&&scriptContext?S.scriptRankedTiers(scriptPool,{script:scriptContext,now,forecastFor,compatible:(a,b)=>!conflict(a,b),validation:intelligenceReport,adaptiveReport}):null;
 const PF=root.CurrentscyProductionForecast||(typeof require==='function'?require('../ai-core/production-forecast.js'):null);
 const scriptPlayerProfiles=scriptTiers?PF?.captureScriptPlayers(scriptPool,scriptContext,now,forecastFor):null;
 // Preserve one already-computed prospective forecast per independent metric
 // cohort, even if no full tier qualifies. Settlement reuses the existing
 // official box-score request; no market fields or additional API calls.
 const scriptResearchRows=[],cohorts=new Set();
 if(scriptTiers)for(const p of scriptPool.slice().sort((a,b)=>Number(scriptTiers.tiers.some(t=>t.legs.some(x=>x.key===key(b))))-Number(scriptTiers.tiers.some(t=>t.legs.some(x=>x.key===key(a))))||b.sample-a.sample||String(a.playerId).localeCompare(String(b.playerId))||a.metric.localeCompare(b.metric)||a.line-b.line)){
  const x=forecastFor(p),margin=String(p.teamId)===scriptContext.awayId?scriptContext.score.margin:-scriptContext.score.margin;
  if(![scriptContext.awayId,scriptContext.homeId].includes(String(p.teamId))||p.matchupInputs?.margin!==margin||!x?.availabilityVerified||!x.roleStable||!x.contextVerified||!S.forecast(p,x,now))continue;
  const group=I.groupKey(x);if(cohorts.has(group))continue;cohorts.add(group);
  scriptResearchRows.push({key:key(p),playerId:String(p.playerId),teamId:String(p.teamId),name:p.name,position:p.position,metric:p.metric,line:p.line,direction:p.direction,label:p.label,intelligence:x,evidenceType:'script-validation',context:{projectedMean:p.context.projectedMean,...(p.context.tacticalScenario?{tacticalScenario:p.context.tacticalScenario}:{})}});
  if(scriptResearchRows.length>=24)break;
 }
 const dynamic=sharpPolicy&&conservativePolicy&&!pricedOnly&&qualityGate&&D?sharpV2&&I?D.sharpV2(activePool,{kind:'matchup',now,compatible:(a,b)=>!conflict(a,b),forecastFor,validation:jointValidation}):D.sharp(activePool,{kind:'matchup',now,compatible:(a,b)=>!conflict(a,b),joint:jointHistory}):dynamicPolicy&&qualityGate&&D?(conservativePolicy&&!pricedOnly?D.conservative(activePool,{compatible:(a,b)=>{
  if(conflict(a,b))return false;
  const d=dependencies([a,b])[0];return d.n<7||d.jointHistorical>=.65;
 }}):D.select(activePool,{kind:'matchup',sportsOnly:!pricedOnly,compatible:(a,b,n)=>{
  if(conflict(a,b))return false;
  // Long same-fixture cards require independently paired historical support.
  if(n>=6){const d=dependencies([a,b])[0];return d.n>=7&&d.jointHistorical!==null&&d.jointHistorical>=D.tierFor(n).stress;}
  return true;
 }})):null;
 const legs=[],byPlayer=new Map(),tickers=new Set();
 // Keep one qualified statistical observation if no multiple-leg card exists.
 // The metadata explicitly identifies it as not a parlay.
 const legPool=dynamic?(sharpPolicy?dynamic.legs:dynamic.legs.length?dynamic.legs:activePool.filter(p=>conservativePolicy?D.conservativeEligible(p):D.qualifies(p,D.TIERS[0],'matchup')&&D.priceAdjustment(p,Date.now())>=0).slice(0,1)):activePool;
 for(const p of legPool){
  const prior=byPlayer.get(String(p.playerId))||[];
  if(prior.length>=2||p.quote&&tickers.has(p.quote.ticker))continue;
  if(prior.some(x=>x.metric===p.metric||x.metric==='pra'&&['pts','reb','ast'].includes(p.metric)||p.metric==='pra'&&['pts','reb','ast'].includes(x.metric)))continue;
  if(qualityGate){const other=legs.find(x=>conflict(x,p));if(other){correlationRejected.push({key:key(p),against:key(other),reason:'Strong adverse historical association'});continue;}}
  legs.push({...p,samePlayer:prior.length>0});prior.push(p);byPlayer.set(String(p.playerId),prior);if(p.quote)tickers.add(p.quote.ticker);if(legs.length===10)break;
 }
 const repeated=new Set(legs.filter(x=>x.samePlayer).map(x=>String(x.playerId)));
 const chosen=new Set(legs.map(key));for(const p of pool)evaluated.push({key:key(p),playerId:String(p.playerId),teamId:String(p.teamId),metric:p.metric,line:p.line,direction:p.direction,status:chosen.has(key(p))?'selected':pricedOnly&&!p.quote?'research_only':'qualified_not_selected'});
 // Only the capture job needs this shortlist. Verify alternatives before deciding card size.
 const review=previewQuotes&&dynamic?activePool.filter(p=>p.quote&&D.qualifies(p,D.TIERS[0],'matchup')).slice(0,16):null;
 return {...(scriptTiers?{scriptTiers}:{}),...(scriptPlayerProfiles?{scriptPlayerProfiles}:{}),...(scriptResearchRows.length?{scriptResearchRows}:{}),...(review?{review}:{}),...(conservativePolicy&&!pricedOnly?{higherThresholds:higherThresholds(pool,legs,sport,I&&dynamic?.policy==='sharp-money-v2'?p=>I.fromCandidate(sport,p,now,intelligenceReport,true,null,true):null)}:{}),legs:legs.map(x=>({...x,samePlayer:repeated.has(String(x.playerId))})),...(dynamic?{dynamicParlay:D.summary(dynamic)}:{}),...(sport==='nfl'&&!pricedOnly&&qualityGate&&factorResearch?{factorCandidates:factorResearchCandidates(pool,legs)}:{}),qualified:pool.length,research:pricedOnly?pool.filter(x=>!x.quote).slice(0,10):[],unpriced:pricedOnly?pool.filter(x=>!x.quote).length:legs.filter(x=>!x.quote).length,priced:legs.filter(x=>x.quote).length,sort:'matchup',dependencies:dependencies(legs),dependencySummary:dependencySummary(legs),jointHistory:jointHistory(legs),selectionAudit:{policy:'independent-selection-v1',qualified:pool.length,identityRejected:identityRejected.length,qualityRejected:qualityRejected.length,selected:legs.length,candidates:evaluated},qualityRejected:qualityRejected.length,correlationRejected:correlationRejected.length,correlationExclusions:correlationRejected.slice(0,20),correlated:legs.length>1,calibrated:false};
}
function summary(p){
 const out=[],f=x=>finite(x)?x.toFixed(1):null;
 const role=p.roleEvidence;if(role?.policy==='matched-workload-role-v1'&&[role.recent,role.prior,role.sample].every(finite)){
  const q=role.shiftEvidence,change=q?.status==='repeated-change'?role.trend+' across '+q.support+'/'+q.total+' recent appearances':q?.status==='single-game-sensitive'?'mean shift sensitive to one game':q?.status==='mixed-change'?'mixed workload change, not a sustained trend':q?.status==='insufficient evidence'?'mean changed; repeated trend unverified':role.trend;
  out.push('Observed role: '+change+' · '+f(role.recent)+' versus '+f(role.prior)+' '+role.metric+' per game across '+role.sample+' matched appearances; not a confirmed lineup assignment.');
 }
 if(p.context?.offensiveTrials&&Object.keys(p.context.offensiveTrials).length)out.push('Adaptive offensive factors: '+Object.entries(p.context.offensiveTrials).map(([k,v])=>(k==='offensiveWorkloadTrial'?'workload':k==='offensiveScriptTrial'?'script':k==='offensiveQbEfficiencyTrial'?'QB efficiency':k==='offensiveRbEfficiencyTrial'?'RB efficiency':k==='offensiveWrEfficiencyTrial'?'WR efficiency':k==='offensiveWrShareTrial'?'WR target share':k==='offensiveTeEfficiencyTrial'?'TE efficiency':k==='offensiveTeParticipationTrial'?'TE snap participation':k==='offensiveTeHistoricalRoleTrial'?'TE historical role':k==='offensiveLinePassTrial'?'line pass protection':k==='offensiveLineRunTrial'?'line run production':k==='offensiveSchemeTrial'?'offensive scheme mix':k==='offensiveRouteFamilyTrial'?'estimated primary-route family':k==='offensiveFullRouteTrial'?'authorized full-route concept':'TE opportunity share')+' weight '+v.weight.toFixed(3)).join('; '));
 if(p.context?.tacticalAdjustment)out.push('Combined adaptive tactical adjustment: '+(100*p.context.tacticalAdjustment).toFixed(2)+' percentage points of production multiplier; correlated signals capped');
 if(p.context?.tacticalScenario){const t=p.context.tacticalScenario;if(t.mix)out.push('Empirical checkpoint mix: '+t.mix.map(s=>s.state+' '+Math.round(s.probability*100)+'%').join(', ')+' · measured player opportunities, not calibrated game-state forecasts');if(t.secondaryAdjustment)out.push('Secondary opportunity contrast: '+(100*t.secondaryAdjustment).toFixed(1)+'% · observed primary share and opponent positional opportunity rates, not intentional defensive attention');}
 if(p.context?.basketballTactical){const t=p.context.basketballTactical;out.push('Verified tactical context: '+t.used.join('; ')+' · observed group/player opportunities, not confirmed defender assignments.');}
 if(p.context){const c=p.context,sg=p.direction==='under'?-1:1;out.push('Context-adjusted production: '+f(c.projectedMean)+' · '+c.adjustedHits+'/'+c.sample+' historical outcomes still meet this line after adjustments');out.push('Opponent positional production vs two-team sample: '+(100*(c.opRatio-1)).toFixed(0)+'% · '+(sg*c.opponent>0?'supports this direction':sg*c.opponent<0?'works against this direction':'neutral'));out.push('Recent workload vs sample: '+(100*(c.workRatio-1)).toFixed(0)+'% · '+c.scriptText);const s=c.offensiveSituationalScript;if(s?.policy==='nfl-score-state-volume-v1'){const v=s.scenarioTeamVolume;out.push('Score-state exposure scenario (not probabilities): '+Object.entries(s.stateMix).map(([k,r])=>k+' '+Math.round(r.scenario*100)+'%').join(', ')+' · '+s.games+' observed games');out.push('Tracked team volume scenario: '+f(v.attempts)+' pass attempts, '+f(v.designedCarries)+' designed carries per game'+(finite(s.scenarioPlayerOpportunities)?' · '+f(s.scenarioPlayerOpportunities)+' player '+s.playerOpportunityMetric+' (constant share estimate)':'')+' · applied script '+(100*c.script).toFixed(1)+'%');}}
 if(p.receivingTracking?.metrics){const v=p.receivingTracking.metrics,labels={cushion:'cushion',separation:'separation',targetDepth:'target depth',yac:'YAC',expectedYac:'expected YAC',yacAboveExpected:'YAC above expected'};const stats=Object.entries(labels).filter(([k])=>finite(v[k]?.value)).map(([k,l])=>l+' '+f(v[k].value)+' yd ('+v[k].n+' '+v[k].denominator+')');if(stats.length)out.push('NGS receiver tracking (qualified weekly samples; not assigned coverage): '+stats.join('; '))}
 if(p.coverageTrends?.metrics){const v=p.coverageTrends.metrics,labels={manRate:'man',zoneRate:'zone',pressRate:'press',singleHighRate:'single-high',splitSafetyRate:'split-safety',coverZeroRate:'Cover 0'};out.push('Opponent NFL Trends (team context only): '+Object.entries(labels).filter(([k])=>finite(v[k])).map(([k,l])=>l+' '+Math.round(v[k]*100)+'%').join('; '))}
 if(p.coachingSignal){const c=p.coachingSignal.defense,v=c?.halftime?.epa,e=c?.earlyFailureResponse?.epa,h=c?.halftimeFailureResponse?.epa;if(v)out.push('Opponent halftime response: offensive EPA/play '+f(v.before)+' → '+f(v.after)+' ('+v.games+' matched games; team association)');if(e)out.push('After unsuccessful first quarter: opponent offensive EPA/play '+f(e.before)+' → '+f(e.after)+' ('+e.games+' games)');if(h)out.push('After unsuccessful first half: opponent offensive EPA/play '+f(h.before)+' → '+f(h.after)+' ('+h.games+' games)');if(c?.reportedDefensiveCoordinator)out.push('Reported defensive coordinator: '+c.reportedDefensiveCoordinator+'; historical play-caller unverified');if(p.coachingTrial)out.push('Active coaching adjustment: '+f(p.coachingTrial.baselineMean)+' → '+f(p.coachingTrial.appliedMean)+'; adaptive weight '+p.coachingTrial.weight.toFixed(2)+'; observational team tendency');}
 if(p.situationSignal){const q=p.situationSignal,v=q.context||{},rate=x=>finite(x?.value)?Math.round(x.value*100)+'%':'unavailable';
  if(v.thirdDown)out.push('Opponent third down: '+rate(v.thirdDown.firstDown)+' first down/TD per valid scrimmage play ('+v.thirdDown.plays+' plays)');
  if(v.redZone)out.push('Opponent red zone: '+rate(v.redZone.offensiveTd)+' offensive TD per scrimmage play ('+v.redZone.plays+' plays); not per drive');
  if(q.redZoneDrives?.drives>=8)out.push('Opponent red-zone drives: '+Math.round(q.redZoneDrives.touchdownRate*100)+'% TD and '+Math.round(q.redZoneDrives.scoringRate*100)+'% scoring ('+q.redZoneDrives.drives+' known drives)');
  if(v.goalLine?.box)out.push('Goal-line box: '+f(v.goalLine.box.value)+' defenders on '+v.goalLine.box.n+' charted plays');
  if(v.closeFinalTwoMinutes?.efficiency)out.push('Close final two minutes: '+f(v.closeFinalTwoMinutes.efficiency.value)+' '+(['passCmp','receptions'].includes(p.metric)?'completion fraction':'yards per opportunity')+' ('+v.closeFinalTwoMinutes.efficiency.n+' opportunities)');
  if(p.situationTrial)out.push('Situational defense evidence: '+q.condition+' mix; '+f(p.situationTrial.baselineMean)+' → '+f(p.situationTrial.trialMean)+'; included in the bounded tactical forecast when evidence qualifies');
 }
 if(p.defensivePersonnel){const q=p.defensivePersonnel;
  if(q.changes?.length)out.push('Opponent availability: '+q.changes.map(x=>x.original.name+' '+x.original.status+(x.replacement?' → projected '+x.replacement.name:'; replacement unresolved')).join('; '));
  if(q.rotation?.length)out.push('Observed defensive snap shares: '+q.rotation.slice(0,4).map(x=>x.name+' '+Math.round(x.workload.recentMeanShare*100)+'% ('+x.workload.recentGamesObserved+' games)').join('; '));
  if(p.personnelTrial)out.push('Confirmed-out defender research: '+p.personnelTrial.defenderName+'; '+f(p.personnelTrial.baselineMean)+' → '+f(p.personnelTrial.trialMean)+'; team association, not causal; included in the bounded tactical forecast when evidence qualifies');
 }
 if(p.targetAreaSignal){const q=p.targetAreaSignal,rate=v=>finite(v)?Math.round(v*100)+'%':'unavailable';if(finite(q.receiver?.contestedRate))out.push('FTN charted contested target rate: '+rate(q.receiver.contestedRate)+' ('+q.receiver.contestedN+' charted targets; not press frequency)');if(q.areas)out.push('Opponent target-area results: '+Object.entries(q.areas).map(([k,v])=>k+' '+f(v.yardsPerTarget)+' yd/target ('+v.n+')').join('; '));if(p.targetAreaTrial)out.push('Target-area evidence: '+f(p.targetAreaTrial.baselineMean)+' → '+f(p.targetAreaTrial.trialMean)+'; included in the bounded tactical forecast when evidence qualifies')}
 if(p.schemeTrial){const q=p.schemeTrial;out.push((q.currentSeason===false?'Prior-season charted '+q.condition+' matchup (reduced weight; not current assignments): ':'Charted '+q.condition+' matchup research: ')+f(q.baselineMean)+' → '+f(q.trialMean)+'; '+q.offenseN+' offensive / '+q.defenseN+' defensive pass opportunities; included in the bounded tactical forecast when evidence qualifies')}
 if(p.tacticalEvidence?.opponent?.chartedSchemeSummary){const t=p.tacticalEvidence.opponent.chartedSchemeSummary;for(const k of ['manZone','personnel','shell']){const v=t[k];if(v?.n>=30)out.push('Observed defensive '+k+': '+Object.entries(v.counts).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([label,n])=>label+' '+Math.round(n/v.n*100)+'%').join(', ')+' ('+v.n+'/'+v.total+' charted)')}}
 if(p.runMatchupSignal){const q=p.runMatchupSignal,rate=x=>finite(x)?Math.round(x*100)+'%':'unavailable';
  const c=q.contact||{},contactLabels=[['beforeContactPerCarry','yards before contact/carry'],['afterContactPerCarry','yards after contact/carry'],['brokenTacklesPerCarry','broken tackles/carry'],['rushYardsOverExpectedPerCarry','NGS yards over expected/carry'],['ngsHeavyBoxRate','NGS heavy-box rate'],['timeToLineOfScrimmage','NGS seconds to line of scrimmage']];
  const entries=contactLabels.filter(([k])=>finite(c[k]?.value)).map(([k,l])=>l+' '+(k==='ngsHeavyBoxRate'?rate(c[k].value):f(c[k].value))+' ('+c[k].carries+' carries)');
  if(entries.length)out.push('Runner contact/tracking context: '+entries.join('; '));
  const scheme=q.scheme?.metrics;
  if(scheme)out.push('NFL Next Gen Trends · team run concepts: inside zone '+rate(scheme.insideZone)+' · outside zone '+rate(scheme.outsideZone)+' · gap '+rate(scheme.gap)+' · man '+rate(scheme.man)+'; team-level tendencies, not individual blocks');
  if(finite(q.blocking?.metrics?.runBlockWinRate))out.push('ESPN Analytics team run block win rate: '+rate(q.blocking.metrics.runBlockWinRate));
  if(finite(q.runStop?.metrics?.runStopWinRate))out.push('ESPN Analytics opponent run stop win rate: '+rate(q.runStop.metrics.runStopWinRate));
  const tackling=(p.frontMatchup?.rushers||[]).filter(d=>finite(d.profile?.missedTackleRate?.value)).slice(0,5);
  if(tackling.length)out.push('Projected defenders, all-play PFR missed tackles: '+tackling.map(d=>d.name+' '+rate(d.profile.missedTackleRate.value)+' ('+d.profile.missedTackleRate.attempts+' opportunities)').join('; '));
  if(finite(q.defenseYpc))out.push('Run defense: '+f(q.defenseYpc)+' yds/carry allowed · '+q.defenseSample+' designed runs · '+rate(q.defenseStuffRate)+' nonpositive runs · '+rate(q.defenseExplosiveRate)+' gains of 10+');
  if(q.lanes?.length)out.push('Opponent observed run direction: '+q.lanes.map(v=>v.direction+' '+f(v.ypc)+' yds/carry ('+v.n+')').join('; '));
  if(q.fronts?.length)out.push('Observed defensive personnel (not front technique): '+q.fronts.slice(0,3).map(v=>v.personnel+' '+f(v.ypc)+' yds/carry ('+v.n+')').join('; '));
  if(p.runTrial)out.push('Run defense evidence: '+f(p.runTrial.baselineMean)+' → '+f(p.runTrial.trialMean)+' rushing yards; '+p.runTrial.condition+' contrast; included in the bounded tactical forecast when evidence qualifies');
 }
 if(p.tactical){const t=p.tactical,rate=x=>Math.round(x*100)+'%';if(t.coach&&t.coachGames>=3)out.push('Observed head coach: '+t.coach+' · '+t.coachGames+' games (not necessarily play caller)');for(const [k,l] of [['leadingEarlyPass','Early-down pass rate while leading by 8+'],['trailingEarlyPass','Early-down pass rate while trailing by 8+'],['neutralEarlyPass','Neutral early-down pass rate'],['playActionRate','Play-action rate'],['motionRate','Motion rate']]){const v=t.tendencies[k];if(v?.n>=12)out.push(l+': '+rate(v.value)+' ('+v.n+' plays)')}if(t.coachLineage?.staff)out.push('Reported coaching roles: '+t.coachLineage.staff.head+' HC · '+t.coachLineage.staff.offense+' OC · '+t.coachLineage.staff.defense+' DC');if(t.coachLineage?.headCoachPrior)out.push('Head coach prior context: '+t.coachLineage.headCoachPrior.teams.join('/')+' · '+t.coachLineage.headCoachPrior.games+' games; not coordinator play calling');if(t.coverage){const c=t.coverage;out.push('Opponent charted coverage · '+(c.coach?c.coach+' / '+c.priorTeam+' · ':'')+c.season+(c.currentSeason?' current season':' prior season, not current assignment')+' · '+c.chartedDropbacks+' dropbacks: '+Object.entries(c.shells).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([k,n])=>k+' '+rate(n/c.chartedDropbacks)).join(', '))}else out.push('Coverage shells unavailable');for(const [k,v] of Object.entries(t.splits).sort((a,b)=>b[1].n-a[1].n).slice(0,7))out.push(k.replace(':',' · ')+': '+(finite(v.yardsPerOpportunity)?f(v.yardsPerOpportunity)+' yds/opportunity · ':'')+(finite(v.epaPerOpportunity)?f(v.epaPerOpportunity)+' EPA · ':'')+v.n+' plays / '+v.games+' games');for(const d of t.directEvents)out.push('Observed pass defense/interception vs this receiver: '+d.name+' · '+d.events+' events; not assigned coverage');if(t.defenders.length)out.push('Opponent named defender profiles (not confirmed assignments): '+t.defenders.sort((a,b)=>b.targets-a.targets).slice(0,4).map(d=>d.name+' '+f(d.yardsPerTarget)+' yds/target ('+d.targets+' targets)').join('; '));out.push('Eligible tactical layers adjust the forecast jointly; missing evidence is neutral. Prior-season coordinator coverage is descriptive only.');}
 if(p.receivingRole){const r=p.receivingRole;out.push(f(r.targetsPerGame)+' targets/game · '+Math.round(r.share*100)+'% of tracked WR targets ('+r.games+' common games)')}
 else if(finite(p.usageMean))out.push(f(p.usageMean)+' '+({targets:'targets',passAtt:'pass attempts',rushAtt:'carries'}[p.usageMetric]||'usage')+'/game');
 else if(finite(p.minutes))out.push(f(p.minutes)+' minutes/game');
 if(finite(p.opponentAllowed)&&p.opponentGames>=5){const unit={recYds:'receiving yds',rushYds:'rushing yds',passYds:'passing yds',receptions:'receptions',passCmp:'completions',pts:'points',reb:'rebounds',ast:'assists',threes:'threes',pra:'PRA'}[p.metric]||p.metric;
 out.push((p.opponent||'Opponent')+' allows '+f(p.opponentAllowed)+' '+unit+'/game to '+(p.opponentPosition?({G:'guards',F:'forwards',C:'centers'}[p.opponentPosition]||p.opponentPosition+'s'):p.position+'s')+' as a group ('+p.opponentGames+' games)');}
 if(p.h2hGames>=2&&finite(p.h2hHits))out.push('Prior opponent: '+p.h2hHits+'/'+p.h2hGames);
 return out;
}
function roleLabel(p){const base=p.receivingRole?.label||(p.position==='WR'&&p.depthRole?'WR · depth '+String(p.depthRole).replace(/^WR/,''):p.role||p.position||'');const trend=p.roleEvidence?.trend,status=p.roleEvidence?.shiftEvidence?.status;return ['expanding','declining'].includes(trend)?[base,status==='single-game-sensitive'?'workload spike-sensitive':status==='mixed-change'?'mixed workload change':status==='repeated-change'?trend+' repeated workload':status==='insufficient evidence'?'workload change unverified':trend+' observed workload'].filter(Boolean).join(' · '):base}
function key(p){return [p.gameId,p.playerId,p.metric,p.threshold??p.line,p.direction||'over'].join(':')}
const api={rank,higherThresholds,factorResearchCandidates,FACTOR_RESEARCH_FIELDS,selectionIdentity,evaluate,sharedResidual,tacticalSourceWeight,quantifiedGameScript,qbEfficiency,rbEfficiency,wrEfficiency,wrShare,teEfficiency,teShare,teParticipation,teHistoricalRole,offensiveLineForm,offensiveSchemeForm,offensiveRouteForm,authorizedRouteForm,adaptiveTactics,coverageTrial,qbTrial,pocketTrial,runTrial,schemeTrial,targetAreaTrial,personnelTrial,situationTrial,coachingTrial,summary,roleLabel,key,dependencies,tacticalContext,quality,conflict,jointHistory,dependencySummary};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyParlays=api;
})(typeof window!=='undefined'?window:globalThis);


