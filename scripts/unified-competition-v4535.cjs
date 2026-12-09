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

function predict(p,now){
 const ts=Date.parse,ids=(p?.sides||[]).map(x=>x.id);
 if(!p?.id||!p.scope||!p.gameId||!p.modelVersion||!['top','matchup'].includes(p.kind)||ids.length!==2||ids.some(x=>typeof x!=='string'||!x)||ids[0]===ids[1]||!ids.includes(p.winnerId)||!Number.isFinite(ts(p.capturedAt))||!Number.isFinite(ts(p.kickoff))||ts(p.capturedAt)>now||now>=ts(p.kickoff))return null;
 const groups={};
 for(const f of p.factors||[]){const k=family(f.label);if(!k||!ids.includes(f.favors)||!Number.isFinite(f.strength)||f.strength<=0)continue;const pair=groups[k]||=[0,0],i=ids.indexOf(f.favors);pair[i]=Math.max(pair[i],f.strength);}
 const entries=Object.entries(groups),total=entries.reduce((s,[,a])=>s+a[0]+a[1],0);
 const variants=[['family-capped-v1',{}],['matchup-personnel-v1',{matchup:1.5,personnel:1.5,opponent:1.25,form:.65}],['defense-opponent-v1',{defense:1.5,opponent:1.5,form:.65}]];
 const candidates=variants.map(([policy,weights])=>{const edge=entries.reduce((s,[k,a])=>s+(a[0]-a[1])*(weights[k]??1),0);const supported=entries.length>=2&&total>0&&Math.abs(edge)>1e-8;return {policy,supported,pick:supported?ids[edge>0?0:1]:p.winnerId,edge:supported?edge/total:null};});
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
module.exports={family,predict,evaluate,recoveredBootstrap,legacyReplay,legacyProspective};
if(require.main===module){
 const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),root=path.join(__dirname,'../research-ledger'),dir=path.join(root,'unified-competition');
 const scan=folder=>fs.existsSync(folder)?fs.readdirSync(folder,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scan(path.join(folder,x.name)):x.name.endsWith('.json')?[A.read(path.join(folder,x.name),[])].flat().filter(Boolean):[]):[];
 const now=Date.now(),predictions=scan(path.join(A.root,'predictions')),results=scan(path.join(A.root,'results')),file=path.join(dir,'captures.json'),captures=A.read(file,[]),seen=new Set(captures.map(c=>c.id));let added=0;
 for(const p of predictions){const c=predict(p,now);if(c&&!seen.has(c.id)){captures.push(c);seen.add(c.id);added++;}}
 A.write(file,captures);const report={version:'V4.5.3.5-factor-competition-v1',generatedAt:new Date(now).toISOString(),added,captures:captures.length,...evaluate(captures,predictions,results,now),legacyRecovery:legacyReplay(A.read(path.join(root,'unified-events.json'),{}).events||[],now),legacyProspective:legacyProspective(predictions,results,now)};A.write(path.join(dir,'report.json'),report);console.log(JSON.stringify({added,captures:captures.length,groups:Object.keys(report.groups).length,invalid:report.invalidCaptures}));
}
