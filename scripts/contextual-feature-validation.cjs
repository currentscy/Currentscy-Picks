'use strict';
// Stage 2 Phase 9: retrospective, paired feature screening. Include hits and
// misses, not just the cases where AI found a discrepancy. Never promote.
const T=require('../ai-core/tactical-intelligence.js'),V=require('./contextual-validation.cjs'),D=require('./postgame-diagnosis.cjs'),M=require('./contextual-metric-map.cjs'),F=require('./ncaa-qb-feedback.cjs');
const VERSION='stage2-phase9-v1',ts=Date.parse,finite=Number.isFinite;
function unique(rows){const index=new Map(),bad=new Set();for(const x of rows||[]){if(!x?.id)continue;if(index.has(x.id)&&F.predictionHash(index.get(x.id))!==F.predictionHash(x))bad.add(x.id);else index.set(x.id,x);}for(const id of bad)index.delete(id);return index;}
function final(p,r,now){
 const nflTrial=p.scope==='nfl'&&p.kind==='tactical_trial'&&p.scoreIntegrity?.hybrid?.jointRemovalPolicy==='nfl-fixed-family-replay-v1';
 if(!D.valid(p,r,now)||p.playerId||p.kind!=='matchup'&&!nflTrial)return null;
 const a=p.sides.find(s=>s.side==='away'),h=p.sides.find(s=>s.side==='home'),route=T.route(p.scope);if(!a||!h||!route)return null;
 if(!['nba','ncaab','nhl','mlb','nfl','ncaa','soccer'].includes(p.scope.split(':')[0]))return null;
 const strict=V.strictFinal(p,r,now);if(strict)return {actual:strict,proof:'exact_final'};
 // Legacy outcomes are useful for screening only. Do not accept a present
 // but invalid strict proof as legacy, or mix legacy and strict cohorts.
 if(r.contextualSettlement||nflTrial)return null;
 const url=T.BASE+route+'/scoreboard',actual=[r.actual?.[a.id],r.actual?.[h.id]];
 if(!(r.source===url||r.source?.startsWith(url+'?'))||Object.keys(r.actual||{}).length!==2||!actual.every(x=>Number.isSafeInteger(x)&&x>=0)||p.scope.startsWith('soccer:')&&r.regulationVerified!==true)return null;
 const winner=actual[0]>actual[1]?a.id:actual[1]>actual[0]?h.id:'draw';
 if(winner==='draw'&&!p.scope.startsWith('soccer:')||r.actualOutcome!==winner||(winner==='draw'?r.actualWinnerId!=null:r.actualWinnerId!==winner)||(winner===p.winnerId)!==(r.status==='hit'))return null;
 return {actual,proof:'legacy_scoreboard_screen_only'};
}
function metric(m,scope){
 if(m?.usage!=='advisory'||m.status!=='identity-checked historical ESPN summaries'||!['high','low'].includes(m.mode)||typeof m.label!=='string'||!m.label.trim()||typeof m.key!=='string'||!m.key.trim()||!Array.isArray(m.sample)||m.sample.length!==2||!m.sample.every(n=>Number.isInteger(n)&&n>=3&&n<=5)||!Array.isArray(m.sources)||!m.sources.length||!m.sources.every(s=>typeof s==='string'&&s.startsWith(T.BASE+T.route(scope)+'/summary?event='))||![m.away,m.home,m.awayAgainst,m.homeAgainst,m.awayMatchup,m.homeMatchup,m.edge].every(finite))return null;
 const a=(m.away+m.homeAgainst)/2,h=(m.home+m.awayAgainst)/2,den=Math.abs(a)+Math.abs(h),edge=den?(a-h)/den*(m.mode==='low'?-1:1):0;
 if(Math.abs(a-m.awayMatchup)>1e-8||Math.abs(h-m.homeMatchup)>1e-8||Math.abs(edge-m.edge)>1e-8||Math.abs(edge)>.9999999999+1e-9||Math.abs(edge)<=.025)return null;
 return {key:M.key(scope.split(':')[0],m.label),side:edge>0?'away':'home',edge};
}
function audit(predictions,results,packets,now=Date.now()){
 const ps=unique(predictions),rs=unique(results),pk=unique(packets),fixtures=new Map(),groups=new Map(),stats={settledMatchups:0,verifiedFinals:0,legacyFinals:0,rejectedFinals:0,fixturesWithPacket:0,featureObservations:0,duplicatePackets:0,groups:0,groupsWithDisagreements:0,screenPositive:0,productionEligible:0};
 const order=[...ps.values()].filter(p=>p.kind==='matchup'&&rs.has(p.id)&&D.valid(p,rs.get(p.id),now)).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id));
 for(const p of order){const k=[p.scope,p.gameId,ts(p.kickoff)].join('|');if(!fixtures.has(k))fixtures.set(k,p);}
 const by=new Map();for(const x of pk.values()){if(!x?.baseline?.id)continue;const rows=by.get(x.baseline.id)||[];rows.push(x);by.set(x.baseline.id,rows);}
 for(const p of fixtures.values()){
 stats.settledMatchups++;const r=rs.get(p.id),f=final(p,r,now);if(!f){stats.rejectedFinals++;continue;}if(f.proof==='exact_final')stats.verifiedFinals++;else stats.legacyFinals++;
 const list=(by.get(p.id)||[]).filter(x=>T.valid(x,p,now)&&x.eventId===p.eventId&&x.baseline.modelVersion===p.modelVersion&&x.baseline.winnerId===p.winnerId&&ts(x.baseline.capturedAt)===ts(p.capturedAt)&&ts(x.capturedAt)>=ts(p.capturedAt)).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id));
 if(!list.length)continue;stats.fixturesWithPacket++;stats.duplicatePackets+=list.length-1;
 // Fix first verified packet before inspecting performance. Do not choose a
 // later snapshot because its prediction was right.
 const packet=list[0],seen=new Set();for(const m of packet.metrics||[]){const v=metric(m,p.scope);if(!v||seen.has(v.key))continue;seen.add(v.key);const side=p.sides.find(x=>x.side===v.side);if(!side)continue;
 const actual=r.actualOutcome,base=p.winnerId===actual?1:0,feature=side.id===actual?1:0,agrees=side.id===p.winnerId,group=[p.scope,p.modelVersion,v.key,f.proof].join('|'),g=groups.get(group)||{scope:p.scope,modelVersion:p.modelVersion,metric:v.key,origin:'advisory_snapshot',proof:f.proof,rows:[]};g.rows.push({kick:ts(p.kickoff),captured:ts(packet.capturedAt),observed:ts(r.observedAt),id:p.id,base,feature,agrees});groups.set(group,g);stats.featureObservations++;
 }}
 function summarize(rows){const n=rows.length,baselineHits=rows.reduce((s,x)=>s+x.base,0),featureHits=rows.reduce((s,x)=>s+x.feature,0),dis=rows.filter(x=>!x.agrees);return {n,baselineHits,featureHits,disagreements:dis.length,baselineOnly:dis.filter(x=>x.base&&!x.feature).length,featureOnly:dis.filter(x=>!x.base&&x.feature).length,neither:dis.filter(x=>!x.base&&!x.feature).length,delta:n?(featureHits-baselineHits)/n:null};}
 const cohorts=[];for(const g of groups.values()){const rows=g.rows.sort((a,b)=>a.kick-b.kick||a.id.localeCompare(b.id)),split=Math.floor(rows.length*.7),train=rows.slice(0,split),cut=train.length?Math.max(...train.map(x=>x.observed)):Infinity,hold=rows.slice(split).filter(x=>x.captured>cut),all=summarize(rows),development=summarize(train),holdout=summarize(hold);
 const screened=development.n>=20&&holdout.n>=20&&development.disagreements>=5&&holdout.disagreements>=5&&development.delta>0&&holdout.delta>0;
 if(all.disagreements)stats.groupsWithDisagreements++;if(screened)stats.screenPositive++;
 cohorts.push({scope:g.scope,modelVersion:g.modelVersion,metric:g.metric,origin:g.origin,proof:g.proof,all,development,holdout,excludedOverlapping:rows.length-train.length-hold.length,state:screened?'positive_retrospective_screen_only':holdout.n<20||development.n<20?'insufficient_chronological_samples':'no_positive_screen',productionEligible:false});
 }
 stats.groups=cohorts.length;cohorts.sort((a,b)=>b.all.n-a.all.n||a.metric.localeCompare(b.metric));return {version:VERSION,generatedAt:new Date(now).toISOString(),stats,cohorts,productionChanged:false,method:'First frozen matchup and first valid advisory packet; same-game paired winner comparison, includes correct and incorrect picks; legacy finals separate; chronological 70/30 research split excludes overlapping information; not prospective validation or a learned coefficient.'};
}
module.exports={VERSION,audit,metric,final};
