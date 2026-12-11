'use strict';
const fs=require('node:fs'),path=require('node:path'),finite=Number.isFinite,ts=Date.parse;
const VERSION='nfl-hybrid-feedback-v1',families=['protection','pass','run','situation','turnovers','overall'];
function compute(predictions,results,now=Date.now()){
 const index=new Map(),conflicts=new Set(),seen=new Set(),rows=Object.fromEntries(families.map(k=>[k,[]]));
 for(const r of results){if(!r?.id)continue;const old=index.get(r.id);if(old&&JSON.stringify(old)!==JSON.stringify(r))conflicts.add(r.id);else index.set(r.id,r);}
 for(const p of [...predictions].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)))){
  const h=p.scoreIntegrity?.hybrid,kick=ts(p.kickoff),cap=ts(p.capturedAt),r=index.get(p.id),at=ts(r?.observedAt),key=p.gameId+'|'+p.kickoff,a=p.sides?.find(x=>x.side==='away'),b=p.sides?.find(x=>x.side==='home');
  if(p.scope!=='nfl'||p.kind!=='matchup'||h?.policy!=='nfl-hybrid-team-v1'||!p.gameId||!a||!b||a.id===b.id||!finite(cap)||!finite(kick)||cap>=kick||cap>now||seen.has(key)||!r||conflicts.has(p.id)||!finite(at)||at<kick||at>now||!/^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/football\/nfl\/(scoreboard|summary)(?:\?|$)/.test(r.source||'')||!['hit','miss'].includes(r.status)||![r.actual?.[a.id],r.actual?.[b.id]].every(v=>Number.isInteger(v)&&v>=0))continue;
  const actual=[r.actual[a.id],r.actual[b.id]],winner=actual[0]>actual[1]?a.id:actual[1]>actual[0]?b.id:null;
  if(!winner||r.actualWinnerId!==winner||(p.winnerId===winner)!==(r.status==='hit')||p.projected?.[a.id]!==h.combined?.away||p.projected?.[b.id]!==h.combined?.home)continue;
  const valid=v=>Array.isArray(v)&&v.length===2&&v.every(x=>finite(x)&&x>=0&&x<=100),combined=h.combined?.expected;if(!valid(combined))continue;
  seen.add(key);const err=v=>v.reduce((n,x,i)=>n+Math.abs(x-actual[i]),0)/2,fields=new Set();
  for(const t of h.factors||[]){if(!families.includes(t.family)||fields.has(t.family)||!valid(t.without?.expected)||Math.abs(combined[0]-t.without.expected[0])+Math.abs(combined[1]-t.without.expected[1])<1e-8)continue;fields.add(t.family);rows[t.family].push({gameId:p.gameId,kick,at,delta:err(combined)-err(t.without.expected),baselineError:err(t.without.expected)});}
 }
 const out={};for(const family of families){const v=rows[family].sort((a,b)=>a.kick-b.kick).slice(-60),n=v.length,delta=n?v.reduce((s,x)=>s+x.delta,0)/n:0,base=n?v.reduce((s,x)=>s+x.baselineError,0)/n:0;
 const strength=Math.max(-1,Math.min(1,-delta/Math.max(1,base)));out[family]={games:n,weight:1+.25*strength*n/(n+10),meanErrorDelta:n?delta:null,latestResultAt:n?new Date(Math.max(...v.map(x=>x.at))).toISOString():null};}
 return {version:VERSION,generatedAt:new Date(now).toISOString(),families:out,pairWeights:require('./football-pair-feedback.cjs').compute('nfl',predictions,results,now),scope:'Actual prospective NFL matchup score error; fixed bounded shrinkage, no AI causal labels; no calibrated accuracy claim'};
}
function scan(dir){if(!fs.existsSync(dir))return [];return fs.readdirSync(dir).filter(n=>n.endsWith('.json')).flatMap(n=>{const x=JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));return Array.isArray(x)?x:[]});}
function fromLedger(now=Date.now()){const root=path.join(__dirname,'../research-ledger/pick-audit');try{return compute(scan(path.join(root,'predictions/nfl')),scan(path.join(root,'results/nfl')),now)}catch(e){console.warn('NFL hybrid feedback unavailable:',e.message);return compute([],[],now);}}
module.exports={compute,fromLedger,VERSION};
