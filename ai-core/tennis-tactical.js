/* Transient player tendency index; publishes only bounded matchup summaries. */
'use strict';
const M=require('./tennis.js'),S=require('./tennis-surface.js'),R=require('./tennis-serve-return.js'),F=require('./tennis-format.js'),DAY=86400000;
const VERSION='tennis-tactical-v1',finite=Number.isFinite,MIN=5,KEYS=['firstServe','secondServe','firstReturn','secondReturn','servePoints','returnPoints','hold','return','breakSave','breakConvert'];
const ratio=arr=>({n:arr.length,w:arr.filter(Boolean).length});
const avg=arr=>({n:arr.length,value:arr.length>=MIN?arr.reduce((a,b)=>a+b,0)/arr.length:null});
const surface=m=>m.surfaceInferred?null:M.surface(m.surfaceDetail||m.surface);
function index(rows,now){
 const cutoff=now-2*DAY,players=new Map();
 for(const m of S.clean(rows,cutoff)){
  if(m.stamp<cutoff-365*DAY)continue;
  const rules=F.rules(m),score=F.result(m,rules),stats=R.observed(m),court=S.getCourt(m);
  for(let side=0;side<2;side++){
   const id=m.ids[side],list=players.get(id)||[];
   list.push({stamp:m.stamp,opponent:m.ids[1-side],won:m.winner===side,court,surface:surface(m),format:rules?rules.key+'|'+rules.bestOf:null,sets:score?.sets.map(s=>({won:s.winner===side,close:s.tiebreak||Math.abs(s.a-s.b)<=2,tie:s.tiebreak,deciding:s.deciding}))||null,stats:stats[side]});
   players.set(id,list);
  }
 }
 return {cutoff,players};
}
function inspect(target,idx,now){
 if(!idx||!M.confirmedPair(target.ids,target.names)||!finite(target.stamp)||now>=target.stamp||idx.cutoff>now-2*DAY)return null;
 const cutoff=Math.min(idx.cutoff,target.stamp-2*DAY),court=S.getCourt(target),general=surface(target),rules=F.rules(target);
 const players=target.ids.map((id,i)=>{
  const all=(idx.players.get(id)||[]).filter(m=>m.stamp<cutoff),recent=all.slice(-20),exact=court?all.filter(m=>m.court===court).slice(-20):[],broad=general?all.filter(m=>m.surface===general).slice(-20):[],format=rules?recent.filter(m=>m.format===rules.key+'|'+rules.bestOf&&m.sets?.length):[],sets=format.flatMap(m=>m.sets);
  const metrics=Object.fromEntries(KEYS.map(k=>{const same=exact.map(m=>m.stats[k]).filter(finite),general=recent.map(m=>m.stats[k]).filter(finite);return [k,same.length>=MIN?{...avg(same),scope:'matching recorded court'}:{...avg(general),scope:'all recent courts'}]}));
  return {id,n:all.length,recent:ratio(recent.map(m=>m.won)),exactCourt:ratio(exact.map(m=>m.won)),surface:ratio(broad.map(m=>m.won)),direct:ratio(all.filter(m=>m.opponent===target.ids[1-i]).map(m=>m.won)),firstSet:ratio(format.map(m=>m.sets[0].won)),afterWinningFirst:ratio(format.filter(m=>m.sets[0].won).map(m=>m.won)),afterLosingFirst:ratio(format.filter(m=>!m.sets[0].won).map(m=>m.won)),closeSets:ratio(sets.filter(s=>s.close).map(s=>s.won)),tiebreaks:ratio(sets.filter(s=>s.tie).map(s=>s.won)),deciding:ratio(sets.filter(s=>s.deciding).map(s=>s.won)),metrics};
 });
 const matchups=[];
 for(let i=0;i<2;i++)for(const [serve,ret,label] of [['firstServe','firstReturn','First serve vs first return'],['secondServe','secondReturn','Second serve vs second return'],['servePoints','returnPoints','Serve vs return points'],['hold','return','Service games vs return games'],['breakSave','breakConvert','Break-point save vs conversion']]){
  const a=players[i].metrics[serve],b=players[1-i].metrics[ret];
  if(a.n>=MIN&&b.n>=MIN&&finite(a.value)&&finite(b.value))matchups.push({side:i,label,serve:a,return:b});
 }
 return {version:VERSION,capturedAt:new Date(now).toISOString(),cutoff:new Date(cutoff).toISOString(),court,surface:general,format:rules?rules.key+'|'+rules.bestOf:null,players,matchups,styleVerified:false,rankingInfluence:false};
}
module.exports={VERSION,index,inspect};
