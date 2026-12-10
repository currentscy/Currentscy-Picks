'use strict';
const fs=require('node:fs'),path=require('node:path'),ts=Date.parse,finite=Number.isFinite,VERSION='ncaa-qb-feedback-v1';
function grade(predictions,results,now,field,policy){
 const index=new Map(),bad=new Set(),seen=new Set(),rows=[];for(const r of results){if(!r?.id)continue;if(index.has(r.id)&&JSON.stringify(index.get(r.id))!==JSON.stringify(r))bad.add(r.id);else index.set(r.id,r);}
 for(const p of [...predictions].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))){const q=p.ncaaOffense?.[field],r=index.get(p.id),cap=ts(p.capturedAt),kick=ts(p.kickoff),at=ts(r?.observedAt),key=p.gameId+'|'+p.kickoff,a=p.sides?.find(x=>x.side==='away'),h=p.sides?.find(x=>x.side==='home');
  if(p.scope!=='ncaa'||!['matchup','tactical_trial'].includes(p.kind)||q?.policy!==policy||!q.active||!p.gameId||!a||!h||a.id===h.id||!finite(cap)||!finite(kick)||cap>=kick||cap>now||seen.has(key)||!r||bad.has(p.id)||!finite(at)||at<kick||at>now||!/^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/football\/college-football\/(scoreboard|summary)(?:\?|$)/.test(r.source||'')||!['hit','miss'].includes(r.status))continue;
  const actual=[r.actual?.[a.id],r.actual?.[h.id]],x=q.withoutExpected,y=q.combinedExpected;
  if(!actual.every(v=>Number.isInteger(v)&&v>=0)||!Array.isArray(x)||!Array.isArray(y)||x.length!==2||y.length!==2||![...x,...y].every(v=>finite(v)&&v>=0&&v<=150)||Math.abs(x[0]-y[0])+Math.abs(x[1]-y[1])<1e-9||p.projected?.[a.id]!==Math.round(y[0])||p.projected?.[h.id]!==Math.round(y[1]))continue;
  const winner=actual[0]>actual[1]?a.id:actual[1]>actual[0]?h.id:null;if(!winner||winner!==r.actualWinnerId||(p.winnerId===winner)!==(r.status==='hit'))continue;
  seen.add(key);const err=v=>v.reduce((n,z,i)=>n+Math.abs(z-actual[i]),0)/2;rows.push({kick,at,delta:err(y)-err(x),base:err(x)});
 }
 const v=rows.sort((a,b)=>a.kick-b.kick).slice(-60),n=v.length,delta=n?v.reduce((s,x)=>s+x.delta,0)/n:0,base=n?v.reduce((s,x)=>s+x.base,0)/n:0,weight=1+.25*Math.max(-1,Math.min(1,-delta/Math.max(1,base)))*n/(n+10);
 return {games:n,weight,meanErrorDelta:n?delta:null,latestResultAt:n?new Date(Math.max(...v.map(x=>x.at))).toISOString():null};
}
function compute(predictions,results,now=Date.now()){return {version:VERSION,generatedAt:new Date(now).toISOString(),quarterback:grade(predictions,results,now,'quarterback','ncaa-offense-phase2-v1'),runningBack:grade(predictions,results,now,'runningBack','ncaa-offense-phase3-v1'),sportsdataverse:grade(predictions,results,now,'sportsdataverse','ncaa-sdv-efficiency-v1'),cfbd:grade(predictions,results,now,'cfbd','ncaa-cfbd-efficiency-v1'),wideReceiver:grade(predictions,results,now,'wideReceiver','ncaa-offense-phase5-wideReceiver-v1'),tightEnd:grade(predictions,results,now,'tightEnd','ncaa-offense-phase5-tightEnd-v1'),offensiveLine:grade(predictions,results,now,'offensiveLine','ncaa-offense-phase6-line-v1'),passingContext:grade(predictions,results,now,'passingContext','ncaa-offense-phase7-context-v1'),offensiveSituation:grade(predictions,results,now,'offensiveSituation','ncaa-offense-phase8-situation-v1'),scope:'Prospective actual college football score error; shrinkage, not AI causal labels'};
}
function scan(dir){return fs.existsSync(dir)?fs.readdirSync(dir).filter(x=>x.endsWith('.json')).flatMap(x=>{const v=JSON.parse(fs.readFileSync(path.join(dir,x),'utf8'));return Array.isArray(v)?v:[]}):[]}
function fromLedger(now=Date.now()){const root=path.join(__dirname,'../research-ledger/pick-audit');try{return compute(scan(path.join(root,'predictions/ncaa')),scan(path.join(root,'results/ncaa')),now)}catch(e){console.warn('NCAA QB feedback unavailable:',e.message);return compute([],[],now)}}
module.exports={compute,fromLedger,VERSION};
