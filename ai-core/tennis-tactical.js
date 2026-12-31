/* Transient player tendency index; publishes only bounded matchup summaries. */
'use strict';
const M=require('./tennis.js'),S=require('./tennis-surface.js'),R=require('./tennis-serve-return.js'),F=require('./tennis-format.js'),DAY=86400000;
const VERSION='tennis-tactical-v1',finite=Number.isFinite,MIN=5,KEYS=['firstServe','secondServe','firstReturn','secondReturn','servePoints','returnPoints','hold','return','breakSave','breakConvert'];
const ratio=arr=>({n:arr.length,w:arr.filter(Boolean).length});
const avg=arr=>({n:arr.length,value:arr.length>=MIN?arr.reduce((a,b)=>a+b,0)/arr.length:null});
const surface=m=>m.surfaceInferred?null:M.surface(m.surfaceDetail||m.surface);
function index(rows,now){
 const cutoff=now-2*DAY,players=new Map(),data=S.clean(rows,cutoff),ratings=S.state(),styles=new Map(),courtStyles=new Map();let cursor=0;
 // A duplicate source can confirm a winner yet contradict the set path.
 // Preserve the winner sample, but do not select an arbitrary transition.
 const scoreProof=new Map(),scoreConflict=new Set();
 for(const m of rows||[]){if(!m?.id||!finite(m.stamp)||m.stamp>=cutoff||m.ids?.length!==2)continue;const r=F.result(m);if(!r)continue;const invert=m.ids[0]>m.ids[1],signature=JSON.stringify([F.rules(m)?.key,F.rules(m)?.bestOf,r.sets.map(x=>invert?[x.b,x.a]:[x.a,x.b])]),old=scoreProof.get(m.id);if(old&&old!==signature)scoreConflict.add(m.id);else scoreProof.set(m.id,signature)}
 const style=(id,court=null)=>{const a=court?courtStyles.get(id+'|'+court):styles.get(id);return a&&a.n>=5?{n:a.n,serve:a.serve/a.n,ret:a.ret/a.n}:null};
 const learnStyle=(map,key,v)=>{const a=map.get(key)||{n:0,serve:0,ret:0};a.n++;a.serve+=v.servePoints;a.ret+=v.returnPoints;map.set(key,a)};
 function ingest(m){S.ingest(ratings,m,false);const v=R.observed(m),court=S.getCourt(m);for(let i=0;i<2;i++){if(!finite(v[i].servePoints)||!finite(v[i].returnPoints))continue;learnStyle(styles,m.ids[i],v[i]);if(court)learnStyle(courtStyles,m.ids[i]+'|'+court,v[i])}}
 for(const m of data){
  while(cursor<data.length&&data[cursor].stamp<m.stamp-2*DAY)ingest(data[cursor++]);
  if(m.stamp<cutoff-365*DAY)continue;
  const rules=F.rules(m),score=scoreConflict.has(m.id)?null:F.result(m,rules),stats=R.observed(m),court=S.getCourt(m),pre=m.ids.map(id=>S.rating(ratings,id,court));
  for(let side=0;side<2;side++){
   const id=m.ids[side],list=players.get(id)||[];
   const own=pre[side],opp=pre[1-side],expected=1/(1+10**((opp.blended-own.blended)/400));
   list.push({stamp:m.stamp,opponent:m.ids[1-side],won:m.winner===side,tier:S.tier(m.tier),opponentRating:opp.overallN>=5?opp.blended:null,expected:own.overallN>=5&&opp.overallN>=5?expected:null,opponentStyle:style(m.ids[1-side]),opponentCourtStyle:court?style(m.ids[1-side],court):null,court,surface:surface(m),format:rules?rules.key+'|'+rules.bestOf:null,sets:score?.sets.map(s=>({won:s.winner===side,close:s.tiebreak||Math.abs(s.a-s.b)<=2,tie:s.tiebreak,deciding:s.deciding}))||null,stats:stats[side]});
   players.set(id,list);
  }
 }
 while(cursor<data.length)ingest(data[cursor++]);
 return {cutoff,players,ratings,style};
}
// Shrunk residuals measure wins above pre-match opponent expectation, not raw
// win percentage. Tournament and style evidence replace correlated weights.
const residual=(rows,cutoff,min=5)=>{let w=0,z=0,hits=0;for(const m of rows){const a=Math.exp(-Math.log(2)*(cutoff-m.stamp)/(90*DAY));w+=a;z+=a*(Number(m.won)-m.expected);hits+=Number(m.won)}return {n:rows.length,hits,value:rows.length>=min?z/(w+4):null}};
// Counter-style response is incremental to the existing serve/return factor.
// Compare like-for-like recorded courts, not match wins or raw player quality.
// Both groups must have distinct non-head-to-head opponents; this avoids
// assuming a particular shot pattern from repeated meetings or missing rates.
function counterStyle(idx,court,id,opponent,style,rating,metric,dimension){
 if(!court||!style||style.n<5||!finite(style[dimension])||rating.overallN<10)return null;
 const rows=(idx.players.get(id)||[]).filter(m=>m.stamp<idx.cutoff&&m.court===court&&m.opponent!==opponent&&m.opponentCourtStyle?.n>=5&&finite(m.opponentCourtStyle[dimension])&&finite(m.opponentRating)&&Math.abs(m.opponentRating-rating.blended)<=100&&finite(m.stats[metric])).slice(-40);
 const similar=rows.filter(m=>Math.abs(m.opponentCourtStyle[dimension]-style[dimension])<=.08),reference=rows.filter(m=>Math.abs(m.opponentCourtStyle[dimension]-style[dimension])>.08);
 const distinct=xs=>new Set(xs.map(m=>m.opponent)).size;
 if(similar.length<5||reference.length<5||distinct(similar)<3||distinct(reference)<3)return null;
 const measure=xs=>{let weight=0,sum=0;for(const x of xs){const w=Math.exp(-Math.log(2)*(idx.cutoff-x.stamp)/(90*DAY));weight+=w;sum+=w*x.stats[metric]}return {n:xs.length,opponents:distinct(xs),value:sum/weight,weight}};
 const a=measure(similar),b=measure(reference),effective=Math.min(a.weight,b.weight),raw=a.value-b.value;
 // A small, sample-shrunk residual, not an estimated future point probability.
 const value=Math.max(-.06,Math.min(.06,raw))*effective/(effective+8);
 return {similar:{n:a.n,opponents:a.opponents,value:a.value},reference:{n:b.n,opponents:b.opponents,value:b.value},value,scope:court,metric,opponentRate:style[dimension]};
}
// First-set state transitions are available from verified full scorelines
// even when providers do not publish point statistics. Require the same
// best-of/scoring format and comparable pre-match rating, excluding H2H.
function firstSetResponse(idx,id,opponent,rating,rules,court){
 const empty={wonFirst:null,lostFirst:null};
 if(!rules||rating.overallN<10||!court)return empty;
 const rows=(idx.players.get(id)||[]).filter(m=>m.stamp<idx.cutoff&&m.opponent!==opponent&&m.court===court&&m.format===rules.key+'|'+rules.bestOf&&m.sets?.length&&finite(m.opponentRating)&&Math.abs(m.opponentRating-rating.blended)<=100).slice(-40);
 const measure=xs=>{const opponents=new Set(xs.map(m=>m.opponent)).size;if(xs.length<5||opponents<3)return null;let weight=0,sum=0;for(const m of xs){const w=Math.exp(-Math.log(2)*(idx.cutoff-m.stamp)/(90*DAY));weight+=w;sum+=w*Number(m.won)}return {n:xs.length,w:xs.filter(m=>m.won).length,opponents,value:(sum+2)/(weight+4)}};
 return {wonFirst:measure(rows.filter(m=>m.sets[0].won)),lostFirst:measure(rows.filter(m=>!m.sets[0].won))};
}
function opponentContext(target,idx,now){
 if(!idx?.ratings||!M.confirmedPair(target.ids,target.names)||!finite(now)||!finite(idx.cutoff)||!finite(target.stamp)||now>=target.stamp||idx.cutoff>now-2*DAY)return null;
 const court=S.getCourt(target),tier=S.tier(target.tier),rules=F.rules(target),players=target.ids.map((id,i)=>{
  const opponent=target.ids[1-i],rating=S.rating(idx.ratings,opponent,court),style=idx.style(opponent),recent=(idx.players.get(id)||[]).filter(x=>finite(x.expected)&&finite(x.opponentRating)).slice(-40);
  const sameCourt=court?recent.filter(x=>x.court===court):[],sameTier=tier?recent.filter(x=>x.tier===tier):[],comparable=rating.overallN>=10?recent.filter(x=>Math.abs(x.opponentRating-rating.blended)<=100):[],styleRows=style?comparable.filter(x=>x.opponentStyle&&Math.abs(x.opponentStyle.serve-style.serve)<=.08&&Math.abs(x.opponentStyle.ret-style.ret)<=.08):[];
  return {id,opponentRating:rating.overallN>=10?Math.round(rating.blended):null,opponentStyle:style,adjusted:residual(recent.slice(-20),idx.cutoff),sameCourt:residual(sameCourt,idx.cutoff),sameTier:residual(sameTier,idx.cutoff),comparable:residual(comparable,idx.cutoff),comparableStyle:residual(styleRows,idx.cutoff),firstSetResponse:firstSetResponse(idx,id,opponent,rating,rules,court),counterStyle:{servePoints:counterStyle(idx,court,id,opponent,court?idx.style(opponent,court):null,rating,'servePoints','ret'),returnPoints:counterStyle(idx,court,id,opponent,court?idx.style(opponent,court):null,rating,'returnPoints','serve')}};
 });
 const matchedCounter=['servePoints','returnPoints'].filter(k=>players.every(p=>finite(p.counterStyle[k]?.value))),matchedState=['wonFirst','lostFirst'].filter(k=>players.every(p=>finite(p.firstSetResponse[k]?.value)));
 return {version:matchedCounter.length||matchedState.length?'tennis-opponent-context-v2':'tennis-opponent-context-v1',cutoff:new Date(idx.cutoff).toISOString(),tier,court,players,matchedCounter,matchedState,styleDefinition:'Observed pre-match serve and return point rates within eight percentage points; not a qualitative style label'};
}
function challenge(base,idx,now){
 const evidence=opponentContext(base.target,idx,now);if(!evidence||![0,1].includes(base.winner)||!finite(base.score)||base.coverage<50||!base.summaries?.every(s=>s.n>=10))return {model:null,evidence};
 const [a,b]=evidence.players,pair=k=>finite(a[k].value)&&finite(b[k].value),diff=k=>a[k].value-b[k].value,clamp=x=>Math.max(-1,Math.min(1,x));let changed=false;
 let counterApplied=false;
 const features=base.features.map(f=>{
  if(f.label==='Serve and return'&&evidence.matchedCounter.length){
   const values=evidence.matchedCounter.map(k=>a.counterStyle[k].value-b.counterStyle[k].value),delta=Math.max(-.12,Math.min(.12,3*values.reduce((x,y)=>x+y,0)/values.length));
   if(delta!==0){changed=true;counterApplied=true;return {...f,value:clamp(f.value+delta),reason:'Historical serve/return plus bounded same-court counter-style response against comparable opposing servers and returners; shared factor weight'}}
  }
  if(f.label==='Opponent-adjusted form'&&pair('adjusted')){changed=true;return {...f,value:clamp(diff('adjusted')),reason:'Recency-weighted wins above pre-match opponent expectation with sample shrinkage'}}
  if(f.label==='Comparable opponent strength'&&pair('comparable')){
   const parts=[['comparable',.6],['sameTier',.25],['comparableStyle',.15]].filter(([k])=>pair(k)),w=parts.reduce((n,x)=>n+x[1],0);
   const reference=parts.reduce((n,[k,v])=>n+v*diff(k),0)/w;
   // Small state-conditioned blend within the existing comparable-opponent
   // budget. Both closing and recovery samples are observations, not odds of
   // those states occurring in the upcoming match.
   const states=evidence.matchedState,weight=states.reduce((z,k)=>z+(k==='lostFirst'?.6:.4),0),state=weight?states.reduce((z,k)=>z+(k==='lostFirst'?.6:.4)*(a.firstSetResponse[k].value-b.firstSetResponse[k].value),0)/weight:null;
   const correction=finite(state)?.12*Math.max(-.25,Math.min(.25,state-reference)):0;
   changed=true;if(correction!==0)counterApplied=true;
   return {...f,value:clamp(reference+correction),reason:correction!==0?'Comparable opponent residual with bounded verified first-set recovery/closing response; shared factor weight':'Comparable opponent residual with verified tournament and measured style context'}
  }
  return {...f};
 });
 const score=M.featureScore(features);if(!changed||!finite(score)||Math.abs(score)<.08)return {model:null,evidence};
 const winner=score>0?0:1,version=base.version+'+'+(counterApplied?evidence.version:'tennis-opponent-context-v1');
 return {evidence,model:{...base,version,forecastId:base.matchId+'|'+version,features,score,winner,projected:null,sets:base.sets.map(()=>null),setScores:base.setScores.map(()=>null),simulation:null,opponentContext:evidence,calibrated:false}};
}
function inspect(target,idx,now){
 if(!idx||!M.confirmedPair(target.ids,target.names)||!finite(target.stamp)||now>=target.stamp||idx.cutoff>now-2*DAY)return null;
 const cutoff=Math.min(idx.cutoff,target.stamp-2*DAY),court=S.getCourt(target),general=surface(target),rules=F.rules(target);
 const players=target.ids.map((id,i)=>{
  const all=(idx.players.get(id)||[]).filter(m=>m.stamp<cutoff),recent=all.slice(-20),exact=court?all.filter(m=>m.court===court).slice(-20):[],broad=general?all.filter(m=>m.surface===general).slice(-20):[],format=rules?recent.filter(m=>m.format===rules.key+'|'+rules.bestOf&&m.sets?.length):[],sets=format.flatMap(m=>m.sets);
  const metrics=Object.fromEntries(KEYS.map(k=>{const same=exact.map(m=>m.stats[k]).filter(finite),general=recent.map(m=>m.stats[k]).filter(finite);return [k,same.length>=MIN?{...avg(same),scope:'matching recorded court'}:{...avg(general),scope:'all recent courts'}]}));
  // Compare against prior opponents with measured rates near today's
  // opponent, independently for serving and returning. Prefer same-court
  // samples when supported; never infer a shot-level style.
  const opponent=idx.style(target.ids[1-i]),similar=(key,profile,dimension)=>{
   const eligible=all.filter(m=>m.opponentStyle&&finite(m.opponentStyle[dimension])&&finite(profile)&&Math.abs(m.opponentStyle[dimension]-profile)<=.08&&finite(m.stats[key])).slice(-40);
   const onCourt=court?eligible.filter(m=>m.court===court):[],selected=onCourt.length>=MIN?onCourt:eligible;
   const ref=selected.map(m=>m.stats[key]);
   return {...avg(ref),observed:eligible.length,scope:onCourt.length>=MIN?'matching recorded court':'all recorded courts'};
  };
  const comparableRates={servePoints:similar('servePoints',opponent?.ret,'ret'),returnPoints:similar('returnPoints',opponent?.serve,'serve')};
  const first=format.filter(m=>m.sets[0].won),lost=format.filter(m=>!m.sets[0].won);
  const gameScriptWindows=Object.fromEntries([3,5,10].filter(n=>format.length>=n).map(n=>{const rs=format.slice(-n),a=rs.filter(m=>m.sets[0].won),b=rs.filter(m=>!m.sets[0].won);return [n,{sample:n,firstSet:ratio(rs.map(m=>m.sets[0].won)),afterWinningFirst:ratio(a.map(m=>m.won)),afterLosingFirst:ratio(b.map(m=>m.won))}]}));
  return {id,n:all.length,gameScriptWindows,recent:ratio(recent.map(m=>m.won)),exactCourt:ratio(exact.map(m=>m.won)),surface:ratio(broad.map(m=>m.won)),direct:ratio(all.filter(m=>m.opponent===target.ids[1-i]).map(m=>m.won)),firstSet:ratio(format.map(m=>m.sets[0].won)),afterWinningFirst:ratio(first.map(m=>m.won)),afterLosingFirst:ratio(lost.map(m=>m.won)),closeSets:ratio(sets.filter(s=>s.close).map(s=>s.won)),tiebreaks:ratio(sets.filter(s=>s.tie).map(s=>s.won)),deciding:ratio(sets.filter(s=>s.deciding).map(s=>s.won)),metrics,comparableRates};
 });
 const matchups=[];
 for(let i=0;i<2;i++)for(const [serve,ret,label] of [['firstServe','firstReturn','First serve vs first return'],['secondServe','secondReturn','Second serve vs second return'],['servePoints','returnPoints','Serve vs return points'],['hold','return','Service games vs return games'],['breakSave','breakConvert','Break-point save vs conversion']]){
  const a=players[i].metrics[serve],b=players[1-i].metrics[ret];
  if(a.n>=MIN&&b.n>=MIN&&finite(a.value)&&finite(b.value))matchups.push({side:i,label,serve:a,return:b,sameScope:a.scope===b.scope});
 }
 return {version:VERSION,capturedAt:new Date(now).toISOString(),cutoff:new Date(cutoff).toISOString(),court,surface:general,format:rules?rules.key+'|'+rules.bestOf:null,players,matchups,opponentContext:opponentContext(target,idx,now),styleVerified:false,rankingInfluence:false};
}
module.exports={VERSION,index,inspect,opponentContext,challenge};
