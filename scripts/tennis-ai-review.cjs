'use strict';
// Advisory only. Both services receive anonymized, derived audit metrics.
// No names, event IDs, raw tennis data, odds, free text or final results leave the job.
const {risk}=require('../ai-core/tennis-evaluation.js'),D=require('../ai-core/tennis-daily.js');
const ts=Date.parse,iso=x=>new Date(x).toISOString(),DAY=86400000;
const reasons={sensitive:'The leading player changes or ties when one factor is removed',serve:'No comparable serve and return sample',surface:'No qualifying same-surface comparison',rank:'Ranking points the other way',mixed:'Features point in different directions',limited:'Evidence coverage is below 70%',aligned:'All recorded factors agree or are neutral'};
function facts(p){
 const r=risk(p);
 if(!r||r.coverage<0||r.coverage>100)return null;
 const checks=[];
 if(r.stable!==r.factors)checks.push('sensitive');
 if(!r.serve)checks.push('serve');
 if(!r.surface)checks.push('surface');
 if(r.rankOpposes)checks.push('rank');
 if(r.opposing)checks.push('mixed');
 if(r.coverage<70)checks.push('limited');
 if(!checks.length)checks.push('aligned');
 return {...r,checks};
}
function eligible(p,now,outcomes,settled){
 const t=p?.target;
 if(!p?.forecastId||!t||t.id!==p.matchId||!Number.isFinite(t.stamp)||!(ts(p.asOf)<t.stamp&&ts(p.asOf)<=now)||t.stamp<now-2*DAY||t.stamp>now+2*DAY||![0,1].includes(p.winner)||p.shadowOnly||p.researchOnly||p.analysisOnly||p.competitionShadow||p.productionEligible===false||p.marketComparison||p.market||!/^(tennis\/(wta|atp)|live-tennis):\d+$/.test(p.matchId))return false;
 const lower=p.matchId.startsWith('live-tennis:');
 if(lower&&(p.shadowOnly!==false||p.identityProof?.length!==2||!p.identityProof.every(x=>x.proofs?.length>=2)))return false;
 const grade=lower?D.lowerSettlement(p,settled.find(x=>x.matchId===p.matchId&&x.asOf===p.asOf),now):D.settlement(p,outcomes,now);
 return t.stamp>now?grade.status==='pending':['hit','miss'].includes(grade.status);
}
const prompt='Review tennis forecast robustness using these anonymized diagnostics. For each case choose the single most important caution from its checks. Stable counts how many single-factor exclusions preserved the selected side. Rank and mixed indicate opposing evidence, surface and serve mean missing comparisons. Sensitive means a reversal or tie; limited means low coverage. Return only JSON {"reviews":[{"id":0,"check":"serve"}]} with each supplied id exactly once. Never predict or change a winner.';
function parse(raw,cases){
 const rows=raw?.reviews;
 if(!Array.isArray(rows)||rows.length!==cases.length||new Set(rows.map(r=>r?.id)).size!==cases.length||!rows.every(x=>Number.isInteger(x?.id)&&cases[x.id]?.checks.includes(x.check)))return null;
 return cases.map((_,id)=>rows.find(r=>r.id===id).check);
}
async function ask(provider,cases,session,request,env){
 const groq=provider==='Groq',model=groq?env.GROQ_MODEL||'openai/gpt-oss-20b':env.GEMINI_MODEL||'gemini-3.5-flash-lite';
 if(!/^[a-zA-Z0-9._/-]+$/.test(model)||model.includes('..'))return null;
 const url=groq?'https://api.groq.com/openai/v1/chat/completions':'https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent';
 const data=JSON.stringify({cases,definitions:reasons});
 const body=groq?{model,temperature:.1,max_completion_tokens:1000,response_format:{type:'json_object'},messages:[{role:'system',content:prompt},{role:'user',content:data}]}:
 {systemInstruction:{parts:[{text:prompt}]},contents:[{role:'user',parts:[{text:data}]}],generationConfig:{temperature:.1,responseMimeType:'application/json',maxOutputTokens:1000}};
 const headers=groq?{Authorization:'Bearer '+env.GROQ_API_KEY}:{'x-goog-api-key':env.GEMINI_API_KEY};
 const response=await request(url,{method:'POST',redirect:'error',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)},provider,session);
 const s=groq?response.choices?.[0]?.message?.content:response.candidates?.[0]?.content?.parts?.filter(x=>!x.thought).map(x=>x.text).join('');
 try{return parse(JSON.parse(s),cases)}catch{return null}
}
async function review({forecasts,lower,outcomes,prior,session,request,env=process.env,clock=Date.now}){
 const now=clock(),rows=(prior?.rows||[]).filter(r=>ts(r.reviewedAt)<=now&&ts(r.reviewedAt)>now-14*DAY&&Object.hasOwn(reasons,r.check));
 const pool=new Map();
 for(const p of [...forecasts,...(lower?.forecasts||[])]){
  if(!eligible(p,now,outcomes,lower?.settlement?.results||[]))continue;
  const packet=facts(p);if(!packet)continue;
  const key=p.forecastId+'|'+p.asOf;
  if(!pool.has(key))pool.set(key,{p,key,packet});
 }
 const sorted=[...pool.values()].sort((a,b)=>Number(a.p.target.stamp<=now)-Number(b.p.target.stamp<=now)||Math.abs(a.p.target.stamp-now)-Math.abs(b.p.target.stamp-now));
 const providers={};
 for(const provider of ['Gemini','Groq']){
  const batch=sorted.filter(x=>!rows.some(r=>r.provider===provider&&r.key===x.key)).slice(0,6);
  if(!env[provider.toUpperCase()+'_API_KEY']){providers[provider]='unconfigured';continue}
  if(!batch.length){providers[provider]='no-new-cases';continue}
  if(session.cooldowns[provider]>clock()){providers[provider]='cooldown';continue}
  if(Object.values(session.calls).reduce((n,x)=>n+x,0)>=session.budget){providers[provider]='budget';continue}
  let checks;
  try{checks=await ask(provider,batch.map((x,id)=>({id,...x.packet})),session,request,env)}
  catch{providers[provider]=session.cooldowns[provider]>clock()?'cooldown':'unavailable';continue}
  if(!checks){providers[provider]='invalid';continue}
  const at=clock();providers[provider]='reviewed';
  batch.forEach(({key,p},i)=>{
   if(p.target.stamp>now&&p.target.stamp<=at)return;
   rows.push({key,provider,check:checks[i],note:reasons[checks[i]],reviewedAt:iso(at),phase:at<p.target.stamp?'pregame':'retrospective'});
  });
 }
 return {schemaVersion:1,observedAt:iso(clock()),providers,eligible:sorted.length,rows:rows.slice(-256),productionChanged:false};
}
module.exports={review,facts,eligible,parse};
