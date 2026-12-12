/* Adapter for existing probability-calibration engine; no change to selection or ranking. */
'use strict';
const C=require('../ai-core/probability-calibration.js'),V=require('./parlay-audit-v448.cjs'),finite=Number.isFinite,ts=Date.parse;
const VERSION='player-score-state-calibration-v1';
const key=(b,p)=>JSON.stringify([b.sport,'player_leg',VERSION,b.modelVersion,p.metric,p.direction]);
function eligible(b,p){return b.probabilityCohort===VERSION&&b.researchOnly!==true&&p.selectionQuality?.passed===true&&finite(p.confidence)&&p.confidence>=0&&p.confidence<=1}
function capture(b,manifest,now){
 if(!V.validBoard(b,now)||b.probabilityCohort!==VERSION)return b;
 for(const p of b.legs){
  if(!eligible(b,p))continue;
  const k=key(b,p),policy=manifest?.groups?.[k],frozen=ts(policy?.frozenAt),cap=ts(b.capturedAt);
  if(manifest?.version!==C.VERSION||manifest?.cohort!==VERSION||!finite(ts(manifest.generatedAt))||ts(manifest.generatedAt)>cap||cap-ts(manifest.generatedAt)>48*3600000||!policy?.id||policy.key!==k||policy.version!==C.VERSION||!['prospective','active'].includes(policy.state)||!finite(frozen)||frozen>=cap||!C.passes(policy.validation,50)||policy.train<100||policy.usedGames?.includes(fixture(b)))continue;
  const value=C.probability(p.confidence,policy.params);if(value===null)continue;
  const active=!!C.active(manifest,k,cap);
  p.probabilityCapture={cohort:VERSION,key:k,policyId:policy.id,rank:p.confidence,value,mode:active?'active-display':'shadow',capturedAt:b.capturedAt,frozenAt:policy.frozenAt};
 }
 return b;
}
const fixture=b=>[b.sport,b.gameId,ts(b.kickoff)].join('|');
function captureMatches(b,p,policy){const c=p.probabilityCapture,cap=ts(b.capturedAt);return !!(c&&c.cohort===VERSION&&c.key===key(b,p)&&c.policyId===policy.id&&c.rank===p.confidence&&c.value===C.probability(p.confidence,policy.params)&&c.capturedAt===b.capturedAt&&c.frozenAt===policy.frozenAt&&cap>ts(policy.frozenAt)&&(policy.state!=='active'||cap<=ts(policy.activatedAt)||c.mode==='active-display'))}
function build(boards,results,prior,now=Date.now()){
 const rs=new Map(),bad=new Set(),groups={},rowsByKey=new Map(),first=new Map(),conflicts=new Set();
 for(const r of results){if(!r?.id)continue;if(rs.has(r.id)&&JSON.stringify(rs.get(r.id))!==JSON.stringify(r))bad.add(r.id);else rs.set(r.id,r)}
 for(const b of boards.filter(b=>b.probabilityCohort===VERSION&&b.researchOnly!==true&&V.validBoard(b,now)).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){
  const id=fixture(b),old=first.get(id);if(!old)first.set(id,b);else if(ts(old.capturedAt)===ts(b.capturedAt)&&JSON.stringify(old.legs)!==JSON.stringify(b.legs))conflicts.add(id);
 }
 for(const [game,b] of first){
  if(conflicts.has(game))continue;
  const r=bad.has(b.id)?null:rs.get(b.id),seen=new Set();
  for(const p of b.legs){
   if(!eligible(b,p))continue;
   const k=key(b,p);if(seen.has(k))continue;seen.add(k);
   const group=rowsByKey.get(k)||{archived:0,rows:[]};group.archived++;rowsByKey.set(k,group);
   const outcome=V.stat(b,p,r,now);if(!outcome)continue;
   const old=prior?.cohort===VERSION&&prior.version===C.VERSION?prior.groups?.[k]:null;
   const captured=ts(b.capturedAt),observed=Math.max(ts(r.observedAt),ts(r.legs.find(x=>x.key===p.key).observedAt));
   group.rows.push({id:b.id+'|'+p.key,game,kickoff:ts(b.kickoff),captured,observed,x:p.confidence,y:Number(outcome==='hit'),eligibleForward:!old?.id||captured<=ts(old.frozenAt)||captureMatches(b,p,old)});
  }
 }
 for(const k of new Set([...rowsByKey.keys(),...Object.keys(prior?.cohort===VERSION&&prior.version===C.VERSION?prior.groups||{}:{})])){
  const g=rowsByKey.get(k)||{archived:0,rows:[]},old=prior?.cohort===VERSION&&prior.version===C.VERSION?prior.groups?.[k]:null,rows=g.rows.filter(r=>r.eligibleForward),state=C.step(k,rows,old,now);
  groups[k]={...state,archived:g.archived,settled:g.rows.length,eligibleSettled:rows.length,rankOnly:state.state!=='active'};
 }
 return {schemaVersion:1,version:C.VERSION,cohort:VERSION,generatedAt:new Date(now).toISOString(),groups,scope:'Individual selected statistical thresholds; first verified board and first metric/direction per fixture. No joint probability. Display only.'};
}
module.exports={VERSION,key,capture,captureMatches,build};
