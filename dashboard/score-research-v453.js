/* NFL V4.5.3 prospective scoring research. Never changes published predictions. */
(function(root){'use strict';
const VERSION='nfl-v453-matchup-possessions-shadow-v1',f=Number.isFinite,ts=Date.parse,mean=a=>a.reduce((s,x)=>s+x,0)/a.length,clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
function grade(v,pick){if(!v?.final||![v.awayId,v.homeId].includes(String(pick))||!Number.isInteger(v.away)||!Number.isInteger(v.home)||v.away<0||v.home<0)return null;if(v.away===v.home)return 'Tie — no winner';return String(pick)===(v.away>v.home?v.awayId:v.homeId)?'Correct':'Incorrect'}
// Count source-reported drives, not plays or synthetic scoring events. Validate final totals and identities first.
function drives(summary,g){const c=summary?.header?.competitions?.[0],ids=['away','home'].map(s=>String(g.competitors?.find(x=>x.homeAway===s)?.team?.id||''));if(!c||String(c.id||summary.header?.id)!==String(g.id)||ts(c.date)!==ts(g.date)||c.status?.type?.completed!==true||!ids.every(Boolean)||ids[0]===ids[1]||!ids.every((id,i)=>c.competitors?.some(x=>x.homeAway===['away','home'][i]&&String(x.team?.id||x.id)===id)))return null;
 const rows=summary?.drives?.previous;if(!Array.isArray(rows)||!rows.length)return null;const n=[0,0],points=[0,0],other=[0,0],seen=new Set();let last=[0,0];
 for(const r of rows){const owner=ids.indexOf(String(r.team?.id)),plays=r.plays;if(owner<0||!r.id||seen.has(String(r.id))||!Array.isArray(plays)||!plays.length)return null;seen.add(String(r.id));n[owner]++;for(const p of plays){const v=[p.awayScore,p.homeScore];if(v.some(x=>x==null||x===''))return null;const next=v.map(Number);if(next.some((x,i)=>!Number.isInteger(x)||x<last[i]))return null;for(let i=0;i<2;i++)(i===owner?points:other)[i]+=next[i]-last[i];last=next}}
 if(!ids.every((id,i)=>last[i]===Number(g.competitors.find(x=>String(x.team?.id)===id)?.score)&&n[i]>=5&&n[i]<=25))return null;
 return Object.fromEntries(ids.map((id,i)=>[id,{date:g.date,gameId:String(g.id),possessions:n[i],opponentPossessions:n[1-i],points:points[i],allowed:points[1-i],otherPoints:other[i]}]))}
function pressureAdjustment(a,h){return clamp((h.for+a.against-a.for-h.against)*5,-1.5,1.5)}
function candidate(g,p,records,driveRows,evidence,now=Date.now()){
 const ids=['away','home'].map(s=>String(g.competitors?.find(x=>x.homeAway===s)?.team?.id||'')),kick=ts(g.date);if(!ids.every(Boolean)||ids[0]===ids[1]||!f(kick)||now>=kick||![p?.awayScore,p?.homeScore].every(f))return null;
 const cutoff=Math.min(kick,now),ok=r=>f(ts(r.date))&&ts(r.date)<cutoff&&[r.scored,r.allowed].every(x=>f(x)&&x>=0),history=id=>(records.get(id)||[]).filter(ok).sort((a,b)=>ts(b.date)-ts(a.date)),pool=[...records.values()].flat().filter(ok);if(pool.length<40)return null;
 const league=mean(pool.map(x=>x.scored));if(league<10||league>40)return null;
 const form=id=>{const rows=history(id).slice(0,8),raw=rows.slice(0,5);if(raw.length<3)return null;const adjusted=rows.flatMap(r=>{const opp=history(String(r.opponentId)).filter(x=>ts(x.date)<ts(r.date)).slice(0,8);return opp.length>=3?[{attack:r.scored-.5*(mean(opp.map(x=>x.allowed))-league),defense:r.allowed-.5*(mean(opp.map(x=>x.scored))-league)}]:[]});if(adjusted.length<3)return null;const shrink=adjusted.length/(adjusted.length+4);return {rawFive:{scored:mean(raw.map(x=>x.scored)),allowed:mean(raw.map(x=>x.allowed)),n:raw.length},adjusted:{attack:league+shrink*(mean(adjusted.map(x=>x.attack))-league),defense:league+shrink*(mean(adjusted.map(x=>x.defense))-league),n:adjusted.length}}};
 const [a,h]=ids.map(form);if(!a||!h)return null;const baseline=[.45*a.adjusted.attack+.55*h.adjusted.defense,.45*h.adjusted.attack+.55*a.adjusted.defense];const features={form:[a,h],defenseWeight:.55,offenseWeight:.45,possessions:null,turnovers:null,pressure:null,qbAvailability:null},missing=[];
 const sample=id=>[...new Map((driveRows.get(id)||[]).filter(x=>ts(x.date)<cutoff&&[x.possessions,x.opponentPossessions,x.points,x.allowed,x.otherPoints].every(f)&&x.possessions>=5&&x.opponentPossessions>=5).map(x=>[x.gameId,x])).values()].sort((a,b)=>ts(b.date)-ts(a.date)).slice(0,5);
 const ds=ids.map(sample);if(ds.every(x=>x.length>=3)){const agg=xs=>{const total=k=>xs.reduce((s,x)=>s+x[k],0);return {n:xs.length,possessions:total('possessions')/xs.length,opponentPossessions:total('opponentPossessions')/xs.length,ppd:total('points')/total('possessions'),allowedPpd:total('allowed')/total('opponentPossessions'),other:total('otherPoints')/xs.length}};const [x,y]=ds.map(agg),pace=(x.possessions+x.opponentPossessions+y.possessions+y.opponentPossessions)/4;features.possessions={expected:pace,away:x,home:y};const values=[pace*(.45*x.ppd+.55*y.allowedPpd)+x.other,pace*(.45*y.ppd+.55*x.allowedPpd)+y.other];for(let i=0;i<2;i++)baseline[i]=.6*baseline[i]+.4*values[i]}else missing.push('Verified drive history');
 const ev=evidence,valid=ev&&String(ev.gameId)===String(g.id)&&ts(ev.kickoff)===kick&&ev.awayId===ids[0]&&ev.homeId===ids[1]&&f(ts(ev.observedAt))&&ts(ev.observedAt)<=now&&ts(ev.observedAt)<kick;
 if(valid){const sides=['away','home'],hist=ev.history,adv=ev.advanced?.metrics;
 const usable=x=>x&&f(x.for)&&f(x.against)&&x.n>=3;
 const t=sides.map(s=>hist?.[s]?.turnovers);if(t.every(usable)){features.turnovers=t;const net=clamp((t[1].for+t[0].against-t[0].for-t[1].against)/2,-1.5,1.5);baseline[0]+=.8*net;baseline[1]-=.8*net}else missing.push('Turnover sample');
 const pr=sides.map(s=>adv?.[s]?.pressureRate);if(pr.every(usable)&&ts(ev.advanced?.observedAt)<=now&&ts(ev.advanced?.observedAt)<kick&&pr.every(x=>x.for>=0&&x.for<=1&&x.against>=0&&x.against<=1)){features.pressure={source:'PFR historical QB pressure faced; opponent pressure faced proxy',away:pr[0],home:pr[1]};const x=pressureAdjustment(pr[0],pr[1]);baseline[0]+=x;baseline[1]-=x}else missing.push('Verified pressure-rate sample');
 features.qbAvailability=sides.map(s=>{const x=ev.personnel?.[s],q=x?.qb1,at=ts(x?.observedAt),known=x?.reported===true&&x?.depthVerified===true&&q?.id&&f(at)&&at<=now&&at<kick;return known?{id:String(q.id),status:q.flag||'reported depth QB1, starter not confirmed'}:{status:'unknown'}});
 // Do not invent backup skill or confirmed starts. Risk prevents eligibility for promotion, not a fabricated point penalty.
 if(features.qbAvailability.some(x=>x.status!=='reported depth QB1, starter not confirmed'))missing.push('QB availability uncertain');
 }else missing.push('Identity-verified pregame turnover, pressure and personnel evidence');
 return {version:VERSION,capturedAt:new Date(now).toISOString(),kickoff:new Date(kick).toISOString(),awayId:ids[0],homeId:ids[1],away:Math.max(0,Math.round(baseline[0]-.75)),home:Math.max(0,Math.round(baseline[1]+.75)),baselineAway:p.awayScore,baselineHome:p.homeScore,features,missing,active:false};
}
// User-directed, reversible production trial. The original challenger formula is unchanged.
const PILOT='nfl-v453-controlled-score-trial-v1',PILOT_GAMES=50;
function pilotScores(v){if(!v||![v.baselineAway,v.baselineHome,v.away,v.home].every(x=>Number.isInteger(x)&&x>=0))return null;const blend=(base,next)=>Math.max(0,Math.round(base+clamp((next-base)*.5,-7,7)));const away=blend(v.baselineAway,v.away),home=blend(v.baselineHome,v.home);return away===home?null:{away,home}}
function applyPilot(g,p,v,report,archived,rankForMargin,assess,evidence,now=Date.now()){
 if(p?.scoreIntegrity?.conflict||p?.nflIntelligence?.tacticalContradiction)return p;
 const kick=ts(g?.date),at=ts(report?.generatedAt),ids=['away','home'].map(side=>String(g?.competitors?.find(x=>x.homeAway===side)?.team?.id||''));
 if(!p||!ids.every(Boolean)||ids[0]===ids[1]||!f(kick)||now>=kick||!f(at)||at>now||now-at>48*3600000||report.version!==VERSION||report.pilot?.policy!==PILOT||report.pilot.state!=='trial'||!Number.isInteger(report.pilot.settled)||report.pilot.settled>=PILOT_GAMES||archived?.has(String(g.id)+'|'+new Date(kick).toISOString())||!v||v.version!==VERSION||v.active!==false||v.awayId!==ids[0]||v.homeId!==ids[1]||ts(v.kickoff)!==kick||!f(ts(v.capturedAt))||ts(v.capturedAt)>now||v.baselineAway!==p.awayScore||v.baselineHome!==p.homeScore||!Array.isArray(v.missing)||!v.features?.form?.every(x=>x.adjusted?.n>=3)||v.features.form.length!==2||typeof rankForMargin!=='function'||typeof assess!=='function')return p;
 // Unavailable optional evidence remains neutral. Explicit QB injury/availability flags block the trial for this fixture.
 if(['away','home'].some(side=>evidence?.personnel?.[side]?.qb1?.flag)||v.features.qbAvailability?.some(x=>x.status!=='unknown'&&x.status!=='reported depth QB1, starter not confirmed'))return p;
 const next=pilotScores(v);if(!next||next.away===p.awayScore&&next.home===p.homeScore)return p;
 const rank=rankForMargin(Math.abs(next.away-next.home));if(!f(rank)||rank<.5||rank>1)return p;
 const revised=assess(g,{...p,awayScore:next.away,homeScore:next.home,margin:Math.abs(next.away-next.home),rankScore:rank,winProbability:rank,eventSimulation:null,periodModel:null,nflScenario:null,marketComparison:null},evidence,now);
 const winner=next.away>next.home?ids[0]:ids[1];if(revised?.winnerId!==winner||!f(revised.rankScore))return p;
 const trace={policy:PILOT,gameId:String(g.id),kickoff:new Date(kick).toISOString(),capturedAt:new Date(now).toISOString(),awayId:ids[0],homeId:ids[1],baseline:{away:p.awayScore,home:p.homeScore,modelVersion:p.modelVersion||'nfl-v4.2.15'},applied:next,missing:[...v.missing],blend:.5,maxChange:7};
 return {...revised,modelVersion:PILOT,scorePilot:trace,scoreChallenger453:v,scoreChallenger:p.scoreChallenger,nflWeeklyBaseline:p.nflWeeklyBaseline||p,nflWeeklyForecast:p.nflWeeklyForecast||p,probabilityUncalibrated:true,method:'Controlled NFL score trial: 50% existing opponent-adjusted challenger, up to 7 points per team; optional missing evidence neutral. Original weekly selection preserved. Ranking is uncalibrated.',reason:'Controlled scoring trial: original '+p.awayScore+'–'+p.homeScore+', opponent-adjusted '+v.away+'–'+v.home+', bounded trial '+next.away+'–'+next.home+'. '+(revised.reason||'')};
}
// V4.5.3.4 integrity guard, independent of market prices. Limits unsupported simulation overrides.
// This is a fixed engineering safeguard, not a calibrated or validated new predictive model.
function driveMatchup(g,rows,now=Date.now()){
 const kick=ts(g?.date),ids=['away','home'].map(side=>String(g?.competitors?.find(c=>c.homeAway===side)?.team?.id||''));
 if(!f(kick)||!ids.every(Boolean)||ids[0]===ids[1]||now>=kick||!(rows instanceof Map))return null;
 const agg=id=>{const xs=[...new Map((rows.get(id)||[]).filter(x=>f(ts(x.date))&&ts(x.date)<now&&ts(x.date)<kick&&x.gameId&&[x.possessions,x.opponentPossessions,x.points,x.allowed,x.otherPoints].every(f)&&x.possessions>=5&&x.possessions<=25&&x.opponentPossessions>=5&&x.opponentPossessions<=25&&[x.points,x.allowed,x.otherPoints].every(v=>v>=0)).map(x=>[x.gameId,x])).values()].sort((a,b)=>ts(b.date)-ts(a.date)).slice(0,5);if(xs.length<3)return null;const sum=k=>xs.reduce((a,x)=>a+x[k],0);return {n:xs.length,possessions:sum('possessions')/xs.length,opponentPossessions:sum('opponentPossessions')/xs.length,ppd:sum('points')/sum('possessions'),allowedPpd:sum('allowed')/sum('opponentPossessions'),other:sum('otherPoints')/xs.length}};
 const [a,h]=ids.map(agg);if(!a||!h)return null;const pace=(a.possessions+a.opponentPossessions+h.possessions+h.opponentPossessions)/4;
 return {away:pace*(.45*a.ppd+.55*h.allowedPpd)+a.other,home:pace*(.45*h.ppd+.55*a.allowedPpd)+h.other,pace,awaySample:a.n,homeSample:h.n,awayRates:a,homeRates:h};
}
function tacticalAdjustment(g,e,now=Date.now()){
 const E=root.NFLWinnerEvidence||(typeof require==='function'?require('./nfl-winner-evidence.js'):null);
 if(!E?.valid(g,e,now))return null;
 const factors=E.factorFamilies(E.factors(e)).filter(x=>x.sample>=3&&f(x.edge));
 const R=root.CurrentscyNFLReplacement||(typeof require==='function'?require('../ai-core/nfl-replacement-impact.js'):null),replacement={};for(const s of ['away','home']){const r=e.replacementImpact?.[s];if(R?.validImpact(r,g.date,now)&&ts(r.observedAt)<=ts(e.observedAt)&&r.changes.length)replacement[s]=r;}
 if(!factors.length&&!Object.keys(replacement).length)return null;
 // Fixed six-domain budget: adding another proxy cannot enlarge its family's allocation.
 // Overall efficiency overlaps the passing/rushing domains, so it receives only a residual.
 const families=['protection','pass','run','situation','turnovers','overall'],policy=e.hybridFeedback;
 const validPolicy=policy?.version==='nfl-hybrid-feedback-v1'&&f(ts(policy.generatedAt))&&ts(policy.generatedAt)<=ts(e.observedAt)&&ts(policy.generatedAt)<=now&&now-ts(policy.generatedAt)<=7*86400000;
 const terms=factors.filter(x=>families.includes(x.family)).map(x=>{const r=validPolicy?policy.families?.[x.family]:null,w=r&&f(r.weight)&&r.weight>=.75&&r.weight<=1.25&&Number.isInteger(r.games)&&r.games>0&&f(ts(r.latestResultAt))&&ts(r.latestResultAt)<=ts(policy.generatedAt)?r.weight:1;
 const reliability=x.sample/(x.sample+3),residual=x.family==='overall'&&factors.some(y=>['pass','run'].includes(y.family))?.2:1;
 return {...x,weight:w,feedbackGames:w!==1?r.games:0,feedbackResultAt:w!==1?r.latestResultAt:null,contribution:clamp(x.edge,-1,1)*reliability*(x.provisional?.35:1)*residual*w*(1.5/6)};});
 const W=root.CurrentscyFootballPairWeights||(typeof require==='function'?require('../ai-core/football-pair-weights.js'):null),termMap=Object.fromEntries(terms.map(x=>[x.family,x.contribution])),selected=validPolicy&&W?W.choose(policy.pairWeights,'nfl',termMap,now,g.date):null,extra=selected?W.extra(selected,termMap):0;
 const edge=clamp(terms.reduce((n,x)=>n+x.contribution,0)+extra,-1.5,1.5);
 return {away:-edge,home:edge,replacement:{away:replacement.away?.teamDelta||0,home:replacement.home?.teamDelta||0,details:replacement},factors:terms,pairWeight:selected?{selected,extra}:null,policy:'nfl-hybrid-team-v1',feedbackGeneratedAt:validPolicy?policy.generatedAt:null,method:'One fixed-budget contribution per matchup family; market excluded; no inferred individual assignments'};
}
function matchupGuard(comparison,adjustments,simulation){
 const c=comparison||{},t=adjustments||{};
 if(t.hybrid===true){
  const tactical=t.tactical?.policy==='nfl-hybrid-team-v1'?t.tactical:null,edge=tactical?.home||0;
  const replacement=tactical?.replacement,ra=f(replacement?.away)?clamp(replacement.away,-1,1):0,rh=f(replacement?.home)?clamp(replacement.home,-1,1):0;
  const calc=(delta,withReplacement=true)=>matchupGuard(c,{...t,hybrid:false,away:(f(t.away)?t.away:0)-delta+(withReplacement?ra:0),home:(f(t.home)?t.home:0)+delta+(withReplacement?rh:0),tactical:null},simulation);
  const base=calc(0,false),combined=calc(edge);if(!base||!combined)return null;
  const snapshot=x=>({away:x.away,home:x.home,expected:x.expected});
  const rawTerms=tactical?.factors||[],rawEdge=rawTerms.reduce((n,x)=>n+x.contribution,0),selected=tactical?.pairWeight?.selected,extra=tactical?.pairWeight?.extra||0,pairedDelta=excluded=>selected&&selected.factors.every(k=>!excluded.includes(k))?extra:0;
  const factors=rawTerms.map(x=>({...x,without:snapshot(calc(clamp(rawEdge-x.contribution+pairedDelta([x.family]),-1.5,1.5)))}));
  const jointRemovals=[];for(let i=0;i<factors.length;i++)for(let j=i+1;j<factors.length;j++){const a=factors[i],b=factors[j];jointRemovals.push({factors:[a.family,b.family],without:snapshot(calc(clamp(rawEdge-a.contribution-b.contribution+pairedDelta([a.family,b.family]),-1.5,1.5)))});}
  const tripleRemovals=[];for(let i=0;i<factors.length;i++)for(let j=i+1;j<factors.length;j++)for(let k=j+1;k<factors.length;k++){const group=[factors[i],factors[j],factors[k]],keys=group.map(x=>x.family);tripleRemovals.push({factors:keys,without:snapshot(calc(clamp(rawEdge-group.reduce((n,x)=>n+x.contribution,0)+pairedDelta(keys),-1.5,1.5)))});}
  return {...combined,tactical,hybrid:{policy:'nfl-hybrid-team-v1',tripleRemovalPolicy:'nfl-fixed-family-triple-v1',tripleRemovals,jointRemovalPolicy:'nfl-fixed-family-replay-v1',jointRemovals,pairWeight:selected?{selected,extra,neutralExpected:calc(clamp(rawEdge,-1.5,1.5)).expected}:null,baseline:snapshot(base),combined:snapshot(combined),replacementImpact:{policy:'nfl-replacement-impact-v1',away:ra,home:rh,without:snapshot(calc(edge,false)),with:snapshot(combined),details:replacement?.details||{}},factors,feedbackGeneratedAt:tactical?.feedbackGeneratedAt||null,uncalibrated:true}};
 }
 const vals=[c.awayScored,c.homeScored,c.awayAllowed,c.homeAllowed];
 if(!vals.every(x=>f(x)&&x>=0&&x<=80))return null;
 const base=[.45*c.awayScored+.55*c.homeAllowed,.45*c.homeScored+.55*c.awayAllowed];
 const adjustment=[t.away,t.home].map(x=>f(x)?clamp(x,-4,4):0);
 const drive=t.drive,driveOK=drive&&[drive.away,drive.home].every(x=>f(x)&&x>=0&&x<=80)&&drive.awaySample>=3&&drive.homeSample>=3;
 const anchor=base.map((v,i)=>Math.max(0,(driveOK?v*.6+[drive.away,drive.home][i]*.4:v)+adjustment[i]));
 const s=[simulation?.away,simulation?.home],available=s.every(x=>Number.isInteger(x)&&x>=0);
 const delta=available?(s[0]-s[1])-(anchor[0]-anchor[1]):null;
 const conflict=available&&(Math.abs(delta)>=14||Math.sign(s[0]-s[1])!==Math.sign(anchor[0]-anchor[1])&&Math.abs(s[0]-s[1])>=7);
 // Every forecast remains anchored to the actual opposing defense. Extreme divergence cannot select a blowout.
 const expected=anchor.map((x,i)=>Math.max(0,x+(available&&!conflict?clamp((s[i]-x)*.35,-4,4):0))),next=expected.map(Math.round);
 return {version:'nfl-v4534-integrity-guard-v1',away:next[0],home:next[1],expected,anchor:anchor.map(x=>+x.toFixed(2)),rawSimulation:available?s:null,marginDeviation:delta,conflict,simulationWeight:available&&!conflict?.35:0,offenseWeight:.45,defenseWeight:.55,drive:driveOK?drive:null,tactical:t.tactical||null,uncalibrated:true};
}
function liveProjection(v,comparison,now=Date.now()){
 const at=ts(v?.observedAt),kick=ts(v?.kickoff),q=v?.period,match=String(v?.clock||'').match(/^(\d{1,2}):(\d\d)$/);
 if(!v||v.final||v.source!=='ESPN summary'||!f(at)||!f(kick)||at<kick||now<at||now-at>90000||!Number.isInteger(q)||q<1||q>4||!match||+match[1]>15||+match[2]>=60||(+match[1]===15&&+match[2]!==0)||![v.away,v.home].every(x=>Number.isInteger(x)&&x>=0))return null;
 const c=comparison,base=matchupGuard(c,{},null);if(!base)return null;
 const left=(4-q)*900+(+match[1])*60+(+match[2]),elapsed=3600-left;
 if(elapsed<300||left<=0)return null;
 // Shrink observed pace toward opponent-weighted prior; never predict below points already scored.
 const remaining=base.anchor.map((x,i)=>{const observed=[v.away,v.home][i]*3600/elapsed,w=elapsed/(elapsed+1800);return Math.max(0,Math.round((x*(1-w)+observed*w)*left/3600))});
 return {version:'nfl-v4534-live-pace-v1',away:v.away+remaining[0],home:v.home+remaining[1],observedAt:v.observedAt,remainingSeconds:left,method:'Current verified score and clock; observed pace shrunk toward opponent-weighted scoring rates',calibrated:false};
}
const api={VERSION,grade,drives,candidate,pressureAdjustment,PILOT,PILOT_GAMES,pilotScores,applyPilot,matchupGuard,liveProjection,driveMatchup,tacticalAdjustment};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyScore453=api;
})(typeof window!=='undefined'?window:globalThis);
