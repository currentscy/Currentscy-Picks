'use strict';
// Persist only the immutable minimum fields required by existing shadow scorecards.
// Narrative reviews remain bounded separately; neither output supplies model inputs.
const ts=x=>typeof x==='string'?Date.parse(x):NaN;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9._-]+$/.test(x);
const score=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
function compact(r){
 const e=r?.evidence,p=e?.projection,s=r?.analysis?.scenario;
 if(r?.status!=='reviewed'||!['Gemini','Groq'].includes(r.provider)||
  !id(r.gameId)||!id(r.sport)||r.gameKey!==r.sport+':'+r.gameId||
  e?.gameKey!==r.gameKey||e.sport!==r.sport||e.gameId!==r.gameId||
  !Number.isFinite(ts(r.kickoff))||ts(r.kickoff)!==ts(e.kickoff)||
  !(ts(r.reviewedAt)<ts(r.kickoff))||!id(e.away?.id)||!id(e.home?.id)||e.away.id===e.home.id||
  !['baseline','defensive','uncertain'].includes(s)||!score(p?.awayScore)||!score(p?.homeScore))return null;
 const projection={awayScore:p.awayScore,homeScore:p.homeScore};
 if(score(p.defensive?.away)&&score(p.defensive?.home))projection.defensive={away:p.defensive.away,home:p.defensive.home};
 return {gameKey:r.gameKey,gameId:r.gameId,sport:r.sport,kickoff:r.kickoff,
  reviewedAt:r.reviewedAt,provider:r.provider,status:'reviewed',analysis:{scenario:s},
  evidence:{gameKey:e.gameKey,gameId:e.gameId,sport:e.sport,kickoff:e.kickoff,
   away:{id:e.away.id},home:{id:e.home.id},projection}};
}
function merge(prior=[],fresh=[]){
 const map=new Map();
 // One compact material snapshot per fixture/provider; retain divergent
 // same-timestamp snapshots so downstream evaluators can reject ambiguities.
 for(const raw of [...prior,...fresh]){
  const r=compact(raw);if(!r)continue;
  const key=[r.gameKey,r.kickoff,r.provider].join('|'),old=map.get(key)||[];
  if(!old.length||ts(r.reviewedAt)>ts(old[0].reviewedAt))map.set(key,[r]);
  else if(ts(r.reviewedAt)===ts(old[0].reviewedAt)&&!old.some(x=>JSON.stringify(x)===JSON.stringify(r)))old.push(r);
 }
 return [...map.values()].flat().sort((a,b)=>a.gameKey.localeCompare(b.gameKey)||a.kickoff.localeCompare(b.kickoff)||a.provider.localeCompare(b.provider)||JSON.stringify(a).localeCompare(JSON.stringify(b)));
}
function reviewRows(doc){return merge(doc?.evaluationEvidence||[],doc?.reviews||[])}
// Prefer unseen fixtures within each sport; round-robin across sports. This
// eliminates the permanent first-five ceiling while preserving the call budget.
function reviewPool(all,prior){
 const reviewed=new Map();
 for(const r of prior||[])if(r?.gameKey){
  const at=ts(r.reviewedAt),old=reviewed.get(r.gameKey)||0;
  if(Number.isFinite(at))reviewed.set(r.gameKey,Math.max(old,at));
 }
 const groups=new Map();
 for(const row of all){const k=row.evidence.sport,list=groups.get(k)||[];list.push(row);groups.set(k,list)}
 for(const list of groups.values())list.sort((a,b)=>(reviewed.get(a.evidence.gameKey)||0)-(reviewed.get(b.evidence.gameKey)||0)||ts(a.evidence.kickoff)-ts(b.evidence.kickoff));
 const out=[];while(groups.size){for(const [k,list] of groups){out.push(list.shift());if(!list.length)groups.delete(k)}}
 return out;
}

const MAX_GROUP=4,MAX_GROUP_BYTES=16000;
const key=r=>r.evidence.gameKey+'|'+r.evidence.kickoff+'|'+r.hash;
function groupReviews(rows,limit){
 const groups=[],seen=new Set();
 for(const row of rows){
  if(seen.size>=limit)break;
  const e=row.evidence;
  if(seen.has(e.gameKey))continue;
  seen.add(e.gameKey);
  const bytes=Buffer.byteLength(JSON.stringify(row),'utf8');
  const group=groups.find(g=>g.sport===e.sport&&g.rows.length<MAX_GROUP&&g.bytes+bytes<=MAX_GROUP_BYTES);
  if(group){group.rows.push(row);group.bytes+=bytes}
  else groups.push({sport:e.sport,rows:[row],bytes});
 }
 return groups.map(g=>g.rows);
}
// Bind each independently generated review to its exact immutable input.
// Unknown rows cannot be reused, duplicated identities are ambiguous, and a
// valid answer for one fixture cannot conceal missing answers for another.
function acceptGroup(value,rows,sanitize){
 const accepted=new Map(),duplicates=new Set(),requested=new Map(rows.map(r=>[key(r),r]));
 if(!Array.isArray(value?.reviews)||value.reviews.length>MAX_GROUP*2)return accepted;
 for(const x of value.reviews){
  if(!x||typeof x.gameKey!=='string'||typeof x.kickoff!=='string'||typeof x.hash!=='string')continue;
  const k=x.gameKey+'|'+x.kickoff+'|'+x.hash,r=requested.get(k);
  if(!r)continue;
  if(duplicates.has(k)){accepted.delete(k);continue}
  duplicates.add(k);
  const analysis=sanitize(x.analysis,r.evidence);
  if(analysis)accepted.set(k,analysis);
 }
 return accepted;
}
async function reviewGroup(rows,session,request,sanitize,now=Date.now){
 const accepted=new Map();
 const providers=['Gemini','Groq'].sort((a,b)=>(session.calls[a]||0)-(session.calls[b]||0));
 for(const provider of providers){
  if((session.cooldowns[provider]||0)>now()||Object.values(session.calls).reduce((n,x)=>n+x,0)>=session.budget)continue;
  const pending=rows.filter(r=>!accepted.has(key(r))&&Date.parse(r.evidence.kickoff)>now());
  if(!pending.length)break;
  let value;try{value=await request(provider,pending,session)}catch{continue}
  const reviewedAt=new Date(now()).toISOString();
  for(const [k,analysis] of acceptGroup(value,pending,sanitize)){
   const r=pending.find(x=>key(x)===k);
   if(Date.parse(reviewedAt)<Date.parse(r.evidence.kickoff))accepted.set(k,{provider,analysis,reviewedAt});
  }
 }
 return accepted;
}
module.exports={compact,merge,reviewRows,reviewPool,key,groupReviews,acceptGroup,reviewGroup};
