/* Compare archived hybrid probabilities against identical-fixture baseline, and each ablated component. */
const H=require('../ai-core/soccer-hybrid.js'),D=require('../ai-core/soccer-draw-risk.js'),R=require('../ai-core/soccer-accuracy-recovery.js'),K=['home','away','draw'];
const valid=R.valid,ts=Date.parse,loss=(p,y)=>K.reduce((s,k)=>s+(p[k]-Number(y===k))**2,0);
function report(predictions,results,now=Date.now()){
 const rows=R.rows(predictions.filter(x=>x.modelVersion===H.VERSION||x.modelVersion===D.MODEL),results,now),by=new Map(predictions.map(p=>[p.id,p])),groups={};
 for(const r of rows){const record=by.get(r.id),trace=record?.soccerHybrid,draw=record?.soccerDrawRisk;if(record.modelVersion===D.MODEL){if(draw?.version!==D.VERSION||!valid(draw.baseline)||!valid(draw.candidate)||!K.every(k=>Math.abs((draw.active?draw.candidate:draw.baseline)[k]-r.prob?.[k])<1e-8))continue;r.prob=draw.baseline;}if(trace?.version!==H.VERSION||!valid(trace.base)||!valid(r.prob)||!Array.isArray(trace.parts)||trace.parts.some(p=>!Object.hasOwn(H.nominal,p.name)||!valid(p.p)||!Number.isFinite(p.w)||p.w<=0||p.w>.12)||new Set(trace.parts.map(p=>p.name)).size!==trace.parts.length)continue;
  const w=trace.parts.reduce((s,p)=>s+p.w,0);if(w>.250001||K.some(k=>Math.abs(trace.base[k]+trace.parts.reduce((s,p)=>s+p.w*(p.p[k]-trace.base[k]),0)-r.prob[k])>1e-8))continue;
  (groups[r.league]??=[]).push({...r,trace});
 }
 const leagues={},diagnostics={};
 for(const [league,rs] of Object.entries(groups)){const weights={},details={};for(const name of Object.keys(H.nominal)){const data=rs.filter(r=>r.trace.parts.some(p=>p.name===name)).sort((a,b)=>a.kick-b.kick),compare=rs=>{let delta=0,hit=0,draw=0;for(const r of rs){const p=r.trace.parts.find(p=>p.name===name),q=Object.fromEntries(K.map(k=>[k,r.prob[k]-p.w*(p.p[k]-r.trace.base[k])]));delta+=loss(q,r.actual)-loss(r.prob,r.actual);hit+=Number(R.pick(r.prob)===r.actual)-Number(R.pick(q)===r.actual);draw+=Number(r.actual==='draw'&&R.pick(r.prob)==='draw')-Number(r.actual==='draw'&&R.pick(q)==='draw')}return {n:rs.length,brierGain:rs.length?delta/rs.length:null,hitDelta:hit,drawDelta:draw}};
  // Disjoint chronological cohorts; later forecasts must be captured after all training results.
  const train=data.slice(0,100),cut=Math.max(-Infinity,...train.map(r=>r.settled)),hold=data.filter(r=>r.at>cut).slice(0,50),a=compare(train),b=compare(hold);
  if(a.n===100&&b.n===50){if(a.brierGain<0&&b.brierGain<0&&b.hitDelta<=0)weights[name]=0;else if(a.brierGain>0&&b.brierGain>0&&b.hitDelta>=0&&b.drawDelta>=0)weights[name]=1.25}
  details[name]={training:a,holdout:b,weight:weights[name]??1};
 }leagues[league]=weights;diagnostics[league]=details}
 return {schemaVersion:1,version:H.VERSION,generatedAt:new Date(now).toISOString(),leagues,diagnostics,n:rows.length,notes:'Component ablations on immutable matched pregame forecasts; 100 training/50 later captures; provisional until independent evidence. Zero disables component.'}
}
module.exports={report};
