// Compute additive counters while the existing calibration job has its archives
// in memory. No provider calls, additional archive reads or database queries.
'use strict';
const {firstBoards,stat} = require('./parlay-audit-v448.cjs');
const DAY = 86400000;
const windows = ['7','30','90','lifetime'];
const safe = /^[a-z0-9][a-z0-9._:-]{0,63}$/i;
const round = n => Math.round(n*1e6)/1e6;
function index(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!r?.id) continue;
    if (map.has(r.id) && JSON.stringify(map.get(r.id))!==JSON.stringify(r)) map.set(r.id,null);
    else map.set(r.id,r);
  }
  return map;
}
function slice() {
  return {picks:new Map(), props:new Map(), players:new Map(), tickets:new Map(), confidence:new Map()};
}
function add(map,key,status) {
  if (!map.has(key)) map.set(key,{hits:0,misses:0,void:0,unresolved:0});
  const metric=map.get(key);
  metric[status==='hit'?'hits':status==='miss'?'misses':status==='void'?'void':'unresolved']++;
  return metric;
}
function rates(map) {
  return [...map.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([key,x])=>{
    const n=x.hits+x.misses;
    const {sum,error,...counts}=x;
    return {key,...counts,n,rate:n?round(x.hits/n):null,...(sum==null?{}:{
      predicted:round(sum/n),brier:round(error/n),gap:round((x.hits-sum)/n)})};
  });
}
function coverage(doc) {
  const rows=[];
  for(const [scope,days] of Object.entries(doc?.scopes||{})){
    if(!safe.test(scope))continue;
    for(const [date,x] of Object.entries(days)){
      const values=[x.observed,x.finalObserved,x.archivedPregame,x.finalPending,x.finalWithoutPregame];
      if(!/^\d{8}$/.test(date)||!values.every(n=>Number.isSafeInteger(n)&&n>=0))continue;
      if(x.observed||x.partial)rows.push({scope,date,observed:x.observed,final:x.finalObserved,
        archived:x.archivedPregame,unresolved:x.finalPending,missing:x.finalWithoutPregame,partial:x.partial!==false});
    }
  }
  return {asOf:Number.isFinite(Date.parse(doc?.generatedAt))?new Date(doc.generatedAt).toISOString():null,
    complete:doc?.coverageVerifiedComplete===true,rows};
}
function aggregate({evaluation,results,captures,boards,grades,coverageReport,now}) {
  const at=new Date(now).toISOString(), ranges=Object.fromEntries(windows.map(k=>[k,slice()]));
  function include(t,fn){
    if(!Number.isFinite(t)||t>now)return;
    for(const k of windows)if(k==='lifetime'||t>=now-DAY*Number(k))fn(ranges[k]);
  }
  const settled=index(evaluation.rows), outcomes=index(results), gradeMap=index(grades);
  const saved=index(captures.filter(c=>c.mode==='active-display'&&c.policyId===c.activationId)
    .map(c=>({...c,id:c.predictionId})));
  const first=new Map(),conflicts=new Set();
  let repeated=0;
  for(const p of evaluation.uniquePreds){
    if(!['top','matchup'].includes(p.kind)||!safe.test(p.scope)||!(p.captured<p.kickoff))continue;
    const key=p.scope+'|'+p.kind+'|'+p.game;
    const old=first.get(key);
    if(old)repeated++;
    if(!old||p.captured<old.captured){first.set(key,p);conflicts.delete(key);}
    else if(p.captured===old.captured&&p.winnerId!==old.winnerId)conflicts.add(key);
  }
  for(const [id,p] of first){
    if(conflicts.has(id))continue;
    const r=settled.get(p.id), c=saved.get(p.id), result=outcomes.get(p.id);
    const status=r?.regulationVerified&&r.observed<=now&&r.observed>=p.kickoff&&r.game===p.game&&
      r.winnerId===p.winnerId&&r.key===p.key&&[0,1].includes(r.y)?(r.y?'hit':'miss'):
      result?.status==='void'?'void':'unresolved';
    const key=p.scope+'|'+p.kind;
    // Never convert a ranking score or a shadow forecast into displayed confidence.
    const display=c?.key===p.key&&c.game===p.game&&c.winnerId===p.winnerId&&
      Date.parse(c.originalCapturedAt)===p.captured&&Date.parse(c.capturedAt)>=p.captured&&
      Date.parse(c.capturedAt)<p.kickoff&&Date.parse(c.kickoff)===p.kickoff&&
      c.rankScore===p.x&&Number.isFinite(c.probability)&&c.probability>0&&c.probability<1;
    const prob=display?c.probability:p.raw;
    include(p.kickoff,w=>{
      add(w.picks,key,status);
      if(!Number.isFinite(prob)||prob<=0||prob>=1||!['hit','miss'].includes(status))return;
      const bin=add(w.confidence,key+'|'+(display?'display':'raw')+'|'+Math.floor(prob*10)*10,status);
      bin.sum=(bin.sum||0)+prob;
      bin.error=(bin.error||0)+(prob-r.y)**2;
    });
  }
  const eligible=boards.filter(b=>b?.sportsOnly===true&&!b.researchOnly&&!b.legacyStatsOnly&&
    !b.quotesAvailable&&b.personnelVerified===true&&Array.isArray(b.legs)&&
    b.legs.every(x=>x?.quote===null&&!x.market&&!x.ticker));
  for(const b of firstBoards(eligible,now)){
    const grades=b.legs.map(l=>stat(b,l,gradeMap.get(b.id),now));
    include(Date.parse(b.kickoff),w=>{
      for(const [i,leg] of b.legs.entries()){
        if(!leg.metric||!leg.playerId||!safe.test(leg.metric)||!safe.test(leg.playerId))continue;
        const key=[b.sport,leg.metric,leg.direction].join('|');
        add(w.props,key,grades[i]);
        add(w.players,key+'|'+leg.playerId,grades[i]);
      }
      if(grades.length>=2)add(w.tickets,b.sport+'|'+grades.length,
        grades.every(Boolean)?(grades.every(x=>x==='hit')?'hit':'miss'):'unresolved');
    });
  }
  const summaries={};
  for(const [k,w] of Object.entries(ranges)){
    const output=Object.fromEntries(Object.entries(w).map(([name,items])=>[name,rates(items)]));
    output.players=output.players.filter(x=>x.n>=3);
    summaries[k]={...output,roi:null,pricedCount:0};
  }
  return {version:1,asOf:at,windows:summaries,integrity:{repeated,conflicts:conflicts.size,
    conflictingResults:[...outcomes.values()].filter(x=>x===null).length,coverage:coverage(coverageReport)}};
}
module.exports={aggregate,windows};
