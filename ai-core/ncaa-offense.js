/* NCAA offense phase 1: verified shared football efficiency, bounded live integration. */
(function(root){'use strict';
const VERSION='ncaa-offense-phase1-v1',finite=Number.isFinite,ts=Date.parse,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),T=()=>root.CurrentscyTacticalIntelligence||(typeof require==='function'?require('./tactical-intelligence.js'):null);
function sides(g){const c=g?.competitors||[],a=c.find(x=>x.homeAway==='away')?.team,h=c.find(x=>x.homeAway==='home')?.team;return c.length===2&&a?.id&&h?.id&&String(a.id)!==String(h.id)?[{id:String(a.id),side:'away',name:a.displayName},{id:String(h.id),side:'home',name:h.displayName}]:null}
const season=t=>new Date(t).getUTCFullYear()-(new Date(t).getUTCMonth()<7?1:0);
function historical(g,summary,now=Date.now()){const s=sides(g),k=ts(g?.date);if(!s||!g.id||!finite(k)||!finite(now)||k>=now)return null;const x={scope:'ncaa',gameId:String(g.id),eventId:String(g.id),kickoff:g.date,sides:s},t=T(),verified=t?.identity(x,summary,true);if(!verified||!s.every(y=>{const a=g.competitors.find(c=>String(c.team?.id)===y.id),b=verified.competitors.find(c=>String(c.team?.id)===y.id);return a?.score!=null&&b?.score!=null&&String(a.score).trim()!==''&&String(b.score).trim()!==''&&Number.isInteger(+a.score)&&+a.score>=0&&+a.score===+b.score}))return null;
 if(!s.every(y=>summary.boxscore?.teams?.filter(z=>String(z.team?.id)===y.id).length===1))return null;
 return t.historical(x,summary,now);
}
function profile(g,history,now=Date.now()){const s=sides(g),k=ts(g?.date),t=T();if(!t||!s||!g.id||!finite(k)||!finite(now)||now>=k)return null;
 const rows=(history||[]).filter(x=>x?.scope==='ncaa'&&x.id!==String(g.id)&&finite(ts(x.kickoff))&&season(ts(x.kickoff))===season(k)&&ts(x.kickoff)<now&&ts(x.kickoff)<ts(x.observedAt)&&ts(x.observedAt)<=now&&ts(x.observedAt)<k);
 const seen=new Map(),bad=new Set();for(const x of rows){const prior=seen.get(x.id);if(prior&&JSON.stringify([prior.ids,prior.values,prior.kickoff])!==JSON.stringify([x.ids,x.values,x.kickoff]))bad.add(x.id);else seen.set(x.id,x);}
 const clean=[...seen.values()].filter(x=>!bad.has(x.id)),fixture={scope:'ncaa',gameId:String(g.id),eventId:String(g.id),kickoff:g.date,sides:s},aggregates=t.aggregate(fixture,clean,now),metrics=t.compare(fixture,clean,now).filter(x=>['yp','pass','rush'].includes(x.key)&&finite(x.edge)&&x.sample.every(n=>n>=3)&&[x.away,x.home,x.awayAgainst,x.homeAgainst].every(v=>finite(v)&&v>=0&&v<=25));
 // A fixed efficiency budget: pass/rush split is corroboration, never three independent votes.
 const overall=metrics.find(x=>x.key==='yp'),parts=metrics.filter(x=>x.key!=='yp'),mean=v=>v.reduce((a,b)=>a+b,0)/v.length;
 const edge=overall?(parts.length?.8*overall.edge+.2*mean(parts.map(x=>x.edge)):overall.edge):parts.length?mean(parts.map(x=>x.edge)):0;
 const n=metrics.length?Math.min(...metrics.flatMap(x=>x.sample)):0,reliability=n/(n+4),adjustment=clamp(edge*reliability*.75,-.75,.75);
 return {policy:VERSION,gameId:String(g.id),kickoff:new Date(k).toISOString(),capturedAt:new Date(now).toISOString(),awayId:s[0].id,homeId:s[1].id,season:season(k),metrics,profiles:aggregates,eligible:metrics.length>0,edge,adjustment,weight:1,reliability,conflictingHistory:bad.size,source:'ESPN college-football verified final summaries; shared tactical parser; no extra fetches',limitations:['Team efficiency only; no individual routes, blocking or availability inference','Recent opponents are not identical; provisional matchup contrast, not causal or calibrated']};
}
function cdf(x){const t=1/(1+.2316419*Math.abs(x)),d=.3989422804014327*Math.exp(-x*x/2),v=1-d*(.319381530*t-.356563782*t*t+1.781477937*t**3-1.821255978*t**4+1.330274429*t**5);return x>=0?v:1-v}
function apply(g,p,history,scale,now=Date.now()){
 const q=profile(g,history,now),s=sides(g);if(!q||!p||![p.awayScore,p.homeScore,p.rankScore].every(finite)||!finite(scale)||scale<=0||p.historySample<3)return p;
 const base={away:p.awayScore,home:p.homeScore,rank:p.rankScore,modelVersion:p.modelVersion||p.version||'website-v4.2.9'},delta=q.adjustment;
 if(!q.eligible||Math.abs(delta)<1e-9)return {...p,ncaaOffense:{...q,active:false,baseline:base,combined:{away:base.away,home:base.home,rank:base.rank}}};
 const expected=[Math.max(0,base.away+delta),Math.max(0,base.home-delta)],a=Math.round(expected[0]),h=Math.round(expected[1]),side=a===h?null:a>h?0:1,oldSide=base.away===base.home?null:base.away>base.home?0:1;
 const prior=oldSide===null?.5:oldSide===0?clamp(p.winProbability??p.rankScore,.5,.99):1-clamp(p.winProbability??p.rankScore,.5,.99);
 const oldMargin=base.away-base.home,newMargin=expected[0]-expected[1],awayEstimate=clamp(prior+cdf(newMargin/scale)-cdf(oldMargin/scale),.01,.99);
 const rank=side===null?.5:clamp(side===0?awayEstimate:1-awayEstimate,.5,.99);
 const trace={...q,active:true,baseline:base,combined:{away:a,home:h,rank,expected},outcome:{away:side===null?.5:side===0?rank:1-rank,home:side===null?.5:side===1?rank:1-rank,calibrated:false},priorPolicy:p.ncaaLearning||null};
 const out={...p,awayScore:a,homeScore:h,margin:Math.abs(a-h),winner:side===null?'Too close to call':s[side].name,winnerId:side===null?null:s[side].id,rankScore:rank,winProbability:rank,probabilityUncalibrated:true,version:VERSION,modelVersion:VERSION,ncaaOffense:trace,eventSimulation:null,periodModel:a===base.away&&h===base.home?p.periodModel:null,reason:(p.reason||'')+' · NCAA offense efficiency: '+(delta>=0?'+':'')+delta.toFixed(2)+' away points / '+(-delta).toFixed(2)+' home points before rounding.',method:(p.method||'')+' NCAA Phase 1 bounded efficiency adjustment; uncalibrated.'};
 // Old exact-replay learning traces describe the prior formula, not this forecast.
 delete out.ncaaLearning;delete out.ncaaDailyBaseline;return out;
}
const api={VERSION,historical,profile,apply};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyNCAAOffense=api;
})(typeof window!=='undefined'?window:globalThis);
