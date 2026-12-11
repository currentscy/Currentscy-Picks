'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),ts=Date.parse,finite=Number.isFinite,VERSION='ncaa-qb-feedback-v1';
const POLICIES={quarterback:'ncaa-offense-phase2-v1',runningBack:'ncaa-offense-phase3-v1',sportsdataverse:'ncaa-sdv-efficiency-v1',cfbd:'ncaa-cfbd-efficiency-v1',wideReceiver:'ncaa-offense-phase5-wideReceiver-v1',tightEnd:'ncaa-offense-phase5-tightEnd-v1',offensiveLine:'ncaa-offense-phase6-line-v1',passingContext:'ncaa-offense-phase7-context-v1',offensiveSituation:'ncaa-offense-phase8-situation-v1',teamEfficiency:'ncaa-offense-phase1-team-v1',combinedOffense:'ncaa-offense-combined-v1'};
function officialSource(url){return typeof url==='string'&&/^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/football\/college-football\/scoreboard(?:\?[^#]*)?$/.test(url);}
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
function predictionHash(p){return crypto.createHash('sha256').update(JSON.stringify(canonical(p))).digest('hex');}
const validPair=v=>Array.isArray(v)&&v.length===2&&v.every(x=>finite(x)&&x>=0&&x<=150),samePair=(x,y)=>validPair(x)&&validPair(y)&&x.every((v,i)=>Math.abs(v-y[i])<1e-8);
function identity(p,r,now){
 const a=p.sides?.find(x=>x.side==='away'),h=p.sides?.find(x=>x.side==='home'),q=p.ncaaOffense,z=r?.provenance,cap=ts(p.capturedAt),kick=ts(p.kickoff),at=ts(r?.observedAt);
 if(p.scope!=='ncaa'||!['matchup','tactical_trial'].includes(p.kind)||!p.id||!p.gameId||String(p.eventId)!==String(p.gameId)||p.sides?.length!==2||!a?.id||!h?.id||a.id===h.id||!finite(cap)||!finite(kick)||cap>=kick||cap>now||!q?.active||String(q.gameId)!==String(p.gameId)||q.awayId!==a.id||q.homeId!==h.id||ts(q.kickoff)!==kick||!finite(ts(q.capturedAt))||ts(q.capturedAt)>cap||ts(q.capturedAt)>=kick||!r||r.id!==p.id||!finite(at)||at<=kick||at>now||!officialSource(r.source)||!['hit','miss'].includes(r.status))return null;
 if(z?.version!=='ncaa-settlement-v1'||z.completed!==true||!/^STATUS_FINAL(?:_|$)/.test(z.status||'')||z.eventId!==String(p.eventId)||z.competitionId!==String(p.eventId)||ts(z.kickoff)!==kick||z.awayId!==a.id||z.homeId!==h.id||z.predictionHash!==predictionHash(p))return null;
 const actual=[r.actual?.[a.id],r.actual?.[h.id]],y=q.combined?.expected;
 if(!actual.every(v=>Number.isSafeInteger(v)&&v>=0)||Object.keys(r.actual||{}).length!==2||!validPair(y)||q.combined.away!==Math.round(y[0])||q.combined.home!==Math.round(y[1])||p.projected?.[a.id]!==Math.round(y[0])||p.projected?.[h.id]!==Math.round(y[1]))return null;
 const winner=actual[0]>actual[1]?a.id:actual[1]>actual[0]?h.id:null,forecast=y[0]===y[1]?null:Math.round(y[0])>Math.round(y[1])?a.id:Math.round(y[1])>Math.round(y[0])?h.id:null;
 if(!winner||winner!==r.actualWinnerId||r.actualOutcome!==winner||!forecast||forecast!==p.winnerId||(p.winnerId===winner)!==(r.status==='hit'))return null;
 return {p,r,q,actual,y,kick,cap,at,key:String(p.gameId)+'|'+kick};
}
function collect(predictions,results,now){
 const index=new Map(),bad=new Set(),predIndex=new Map(),badPred=new Set(),rows=[],conflicts=new Set(),finals=new Map(),stats={activeCaptures:0,verifiedCaptures:0,pending:0,rejected:0,conflictingFixtures:0};
 for(const r of results){if(!r?.id)continue;if(index.has(r.id)&&JSON.stringify(canonical(index.get(r.id)))!==JSON.stringify(canonical(r)))bad.add(r.id);else index.set(r.id,r);}
 for(const p of predictions){if(!p?.id||p.scope!=='ncaa'||!['matchup','tactical_trial'].includes(p.kind)||!p.ncaaOffense?.active)continue;if(predIndex.has(p.id)&&predictionHash(predIndex.get(p.id))!==predictionHash(p))badPred.add(p.id);else predIndex.set(p.id,p);}
 for(const p of predIndex.values()){stats.activeCaptures++;const r=index.get(p.id);if(badPred.has(p.id)||bad.has(p.id)){stats.rejected++;continue;}if(!r){stats.pending++;continue;}const v=identity(p,r,now);if(!v){stats.rejected++;continue;}const signature=JSON.stringify([v.q.awayId,v.q.homeId,v.actual]);if(finals.has(v.key)&&finals.get(v.key)!==signature)conflicts.add(v.key);else finals.set(v.key,signature);rows.push(v);}
 stats.conflictingFixtures=conflicts.size;const clean=rows.filter(x=>!conflicts.has(x.key));stats.verifiedCaptures=clean.length;stats.rejected+=rows.length-clean.length;stats.verifiedFixtures=new Set(clean.map(x=>x.key)).size;return {rows:clean,stats};
}
function grade(rows,field,policy){
 const seen=new Set(),samples=[];
 for(const v of [...rows].sort((a,b)=>a.cap-b.cap||a.p.id.localeCompare(b.p.id))){const {p,r,q,actual,y,kick,cap,at,key}=v;let f=q[field];
 if(field==='combinedOffense')f={policy,active:true,withoutExpected:[q.baseline?.away,q.baseline?.home],combinedExpected:y};
 if(seen.has(key)||f?.policy!==policy||f.active!==true||!samePair(f.combinedExpected,y)||!validPair(f.withoutExpected)||samePair(f.withoutExpected,y))continue;
 const x=f.withoutExpected,err=a=>a.reduce((n,z,i)=>n+Math.abs(z-actual[i]),0)/2,base=err(x),combined=err(y);
 seen.add(key);samples.push({kick,cap,at,delta:combined-base,base,trace:{predictionId:p.id,gameId:p.gameId,kickoff:p.kickoff,capturedAt:p.capturedAt,observedAt:r.observedAt,scoringRevision:q.scoringRevision||'legacy',policy,source:r.source,predictionHash:r.provenance.predictionHash,withoutExpected:x,combinedExpected:y,actual,withoutError:base,combinedError:combined}});
 }
 const v=samples.sort((a,b)=>a.kick-b.kick||a.cap-b.cap).slice(-60),n=v.length,delta=n?v.reduce((s,x)=>s+x.delta,0)/n:0,base=n?v.reduce((s,x)=>s+x.base,0)/n:0,weight=field==='combinedOffense'?1:1+.25*Math.max(-1,Math.min(1,-delta/Math.max(1,base)))*n/(n+10),cohorts={};
 for(const x of v){const k=x.trace.scoringRevision,z=cohorts[k]||={games:0,meanErrorDelta:0,latest:null};z.games++;z.meanErrorDelta+=(x.delta-z.meanErrorDelta)/z.games;if(!z.latest||ts(z.latest.observedAt)<x.at)z.latest=x.trace;}
 return {games:n,weight,meanErrorDelta:n?delta:null,meanBaseError:n?base:null,latestResultAt:n?new Date(Math.max(...v.map(x=>x.at))).toISOString():null,cohorts};
}
function compute(predictions,results,now=Date.now()){const {rows,stats}=collect(predictions,results,now);return {version:VERSION,provenanceVersion:'ncaa-phase9-v1',generatedAt:new Date(now).toISOString(),...Object.fromEntries(Object.entries(POLICIES).map(([k,v])=>[k,grade(rows,k,v)])),settlement:stats,pairWeights:require('./football-pair-feedback.cjs').compute('ncaa',predictions,results,now),scope:'Prospective official college football final score error; earliest qualifying frozen forecast per factor/fixture, compact representative trace per revision; not AI causal labels'};}
function scan(dir){return fs.existsSync(dir)?fs.readdirSync(dir).filter(x=>x.endsWith('.json')).flatMap(x=>{const v=JSON.parse(fs.readFileSync(path.join(dir,x),'utf8'));return Array.isArray(v)?v:[]}):[]}
function fromLedger(now=Date.now()){const root=path.join(__dirname,'../research-ledger/pick-audit');try{return compute(scan(path.join(root,'predictions/ncaa')),scan(path.join(root,'results/ncaa')),now)}catch(e){console.warn('NCAA QB feedback unavailable:',e.message);return compute([],[],now)}}
// Operational proof is distinct from outcome effectiveness. Only archived,
// chronological captures with a reproducible non-neutral weight are counted.
function usageReport(predictions,results,now=Date.now()){
 const O=require('../ai-core/ncaa-offense.js'),f=compute(predictions,results,now),{rows}=collect(predictions,results,now),sources=new Map(rows.map(x=>[x.p.id,x])),snapshots=new Map(),by={},bad=new Set(),unique=new Map();
 for(const p of predictions){if(!p?.id)continue;if(unique.has(p.id)&&predictionHash(unique.get(p.id))!==predictionHash(p))bad.add(p.id);else unique.set(p.id,p);}
 const fields=Object.keys(O.FEEDBACK_POLICIES);for(const k of fields)by[k]={gradedGames:f[k].games,currentWeight:f[k].weight,verifiedApplications:0,latest:null};
 const counted=new Set();let captures=0,rejectedClaims=0;
 for(const p of [...unique.values()].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))){
 const q=p.ncaaOffense,t=q?.weightTrace,cap=ts(q?.capturedAt),kick=ts(p.kickoff),y=q?.combined?.expected,a=p.sides?.find(x=>x.side==='away'),h=p.sides?.find(x=>x.side==='home');
 if(bad.has(p.id)||p.scope!=='ncaa'||!['matchup','tactical_trial'].includes(p.kind)||!q?.active||t?.version!=='ncaa-phase10-v1'||String(p.gameId)!==String(q.gameId)||String(p.eventId)!==String(p.gameId)||!a||!h||a.id===h.id||q.awayId!==a.id||q.homeId!==h.id||!finite(cap)||cap>ts(p.capturedAt)||ts(p.capturedAt)>=kick||cap>now||ts(q.kickoff)!==kick||!validPair(y)||p.projected?.[a.id]!==Math.round(y[0])||p.projected?.[h.id]!==Math.round(y[1]))continue;
 captures++;
 for(const [k,u] of Object.entries(t.used||{})){
 if(!u.scoreChanged)continue;const source=sources.get(u.sourcePredictionId),at=ts(u.feedbackGeneratedAt),key=k+'|'+p.gameId+'|'+kick;
 if(!fields.includes(k)||!source||source.p.gameId===p.gameId||!finite(at)||at>cap||source.at>at||!samePair(u.combinedExpected,y)||!validPair(u.withoutWeightExpected)||samePair(u.withoutWeightExpected,y)||Math.abs(u.weight-1)<=1e-12){rejectedClaims++;continue;}
 if(!snapshots.has(at))snapshots.set(at,compute(predictions,results,at));
 const v=O.qualifyFeedback(snapshots.get(at),{id:p.gameId,date:p.kickoff},cap).accepted[k];
 if(!v||Object.keys(v).some(key=>v[key]!==u[key])){rejectedClaims++;continue;}
 if(counted.has(key))continue;counted.add(key);const z=by[k];z.verifiedApplications++;z.latest={predictionId:p.id,gameId:p.gameId,kickoff:p.kickoff,capturedAt:q.capturedAt,scoringRevision:q.scoringRevision,...u};
 }
 }
 return {version:'ncaa-phase10-v1',generatedAt:new Date(now).toISOString(),settlement:f.settlement,archivedPhase10Captures:captures,verifiedApplications:counted.size,rejectedClaims,fields:by,combinedOffense:f.combinedOffense,scope:'Chronologically verified distinct future fixture use of non-neutral weights; not proof of improved accuracy. Counterfactuals recorded by canonical forecast; no raw plays.'};
}
function usageFromLedger(now=Date.now()){const root=path.join(__dirname,'../research-ledger/pick-audit');return usageReport(scan(path.join(root,'predictions/ncaa')),scan(path.join(root,'results/ncaa')),now);}
module.exports={compute,fromLedger,VERSION,officialSource,predictionHash,identity,collect,POLICIES,usageReport,usageFromLedger};
