/* NCAA offense phase 1: verified shared football efficiency, bounded live integration. */
(function(root){'use strict';
const VERSION='ncaa-offense-phase1-v1',QB_VERSION='ncaa-offense-phase2-v1',finite=Number.isFinite,ts=Date.parse,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),T=()=>root.CurrentscyTacticalIntelligence||(typeof require==='function'?require('./tactical-intelligence.js'):null);
function sides(g){const c=g?.competitors||[],a=c.find(x=>x.homeAway==='away')?.team,h=c.find(x=>x.homeAway==='home')?.team;return c.length===2&&a?.id&&h?.id&&String(a.id)!==String(h.id)?[{id:String(a.id),side:'away',name:a.displayName},{id:String(h.id),side:'home',name:h.displayName}]:null}
const season=t=>new Date(t).getUTCFullYear()-(new Date(t).getUTCMonth()<7?1:0);
function historical(g,summary,now=Date.now()){const s=sides(g),k=ts(g?.date);if(!s||!g.id||!finite(k)||!finite(now)||k>=now)return null;const x={scope:'ncaa',gameId:String(g.id),eventId:String(g.id),kickoff:g.date,sides:s},t=T(),verified=t?.identity(x,summary,true);if(!verified||!s.every(y=>{const a=g.competitors.find(c=>String(c.team?.id)===y.id),b=verified.competitors.find(c=>String(c.team?.id)===y.id);return a?.score!=null&&b?.score!=null&&String(a.score).trim()!==''&&String(b.score).trim()!==''&&Number.isInteger(+a.score)&&+a.score>=0&&+a.score===+b.score}))return null;
 if(!s.every(y=>summary.boxscore?.teams?.filter(z=>String(z.team?.id)===y.id).length===1))return null;
 const row=t.historical(x,summary,now);if(!row)return null;
 return {...row,quarterbacks:Object.fromEntries(s.map(y=>[y.id,passingBox(summary,y.id,row.values[y.id])]))};
}
// Only explicit athlete IDs and labeled passing box-score columns. No name matching,
 // inferred pressure splits, or substitution of missing values with zero.
const norm=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function integer(x){return /^\d+$/.test(String(x??'').trim())&&Number.isSafeInteger(+x)?+x:null}
function passingBox(summary,id,teamValues={}){
 const groups=(summary?.boxscore?.players||[]).filter(x=>String(x.team?.id)===String(id));if(groups.length!==1)return null;
 const sections=(groups[0].statistics||[]).filter(x=>norm(x.name||x.displayName)==='passing');if(sections.length!==1)return null;
 const section=sections[0],labels=section.keys?.length?section.keys:section.labels||[],rows=[],ids=new Set();
 for(const r of section.athletes||[]){if(r.didNotPlay===true||r.dnp===true||r.inactive===true)continue;const a=r.athlete||{},pid=String(a.id||'');if(!pid||ids.has(pid)||!Array.isArray(r.stats))return null;ids.add(pid);
  const v={id:pid,name:a.displayName||a.fullName||pid,position:norm(a.position?.abbreviation||a.position?.name)};
  for(let i=0;i<r.stats.length;i++){const k=norm(labels[i]),z=r.stats[i],n=integer(z);
   if(['catt','cmpatt','compatt','completionsattempts','completionspassingattempts'].includes(k)){const m=String(z).trim().match(/^(\d+)\s*\/\s*(\d+)$/);if(m){v.cmp=+m[1];v.att=+m[2];}}
   else if(['cmp','comp','completions','passingcompletions'].includes(k))v.cmp=n;
   else if(['att','attempts','passingattempts','passatt'].includes(k))v.att=n;
   else if(['yds','yards','passingyards','passyds','passyards'].includes(k))v.yards=n;
   else if(['td','tds','touchdowns','passingtouchdowns','passtd'].includes(k))v.td=n;
   else if(['int','ints','interceptions','passinginterceptions'].includes(k))v.int=n;
   else if(['sacks','sack','sackstaken','sacks-yardslost','sacksyardslost'].map(norm).includes(k)){const m=String(z).trim().match(/^(\d+)(?:-\d+)?$/);v.sacks=m?+m[1]:null;}
  }
  if(!Number.isInteger(v.att)||v.att<0||v.att>100)return null;if(v.att===0)continue;
  if(!Number.isInteger(v.cmp)||v.cmp<0||v.cmp>v.att||!Number.isInteger(v.yards)||v.yards>1500)return null;
  if(v.int!=null&&v.int>v.att-v.cmp)v.int=null;if(v.td!=null&&v.td>v.cmp)v.td=null;
  rows.push(v);
 }
 if(!rows.length)return null;const total=rows.reduce((n,x)=>n+x.att,0);if(total<1||total>100)return null;
 const ranked=rows.sort((a,b)=>b.att-a.att||a.id.localeCompare(b.id)),q=ranked[0];
 if(q.att<10||q.att/total<.70||ranked[1]?.att===q.att||q.position&&!['qb','quarterback'].includes(q.position))return {total,primary:null};
 // Team sacks are NOT attributed to a particular passer.
 return {total,teamYards:rows.reduce((n,x)=>n+x.yards,0),primary:{...q,share:q.att/total},teamSacks:Number.isInteger(teamValues.sacks)&&teamValues.sacks>=0?teamValues.sacks:null};
}
function qbProfile(id,history){
 const rows=history.filter(x=>x.ids?.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,5);
 const sample=rows.map(x=>({gameId:x.id,...x.quarterbacks?.[id]})),q=sample[0]?.primary;
 if(!q||sample[1]?.primary?.id!==q.id)return {eligible:false,reason:'Recent primary passer continuity not verified',games:sample.length};
 const same=sample.filter(x=>x.primary?.id===q.id),recent=same.slice(0,2),prior=same.slice(2);
 if(prior.length<2||recent.reduce((n,x)=>n+x.primary.att,0)<30||prior.reduce((n,x)=>n+x.primary.att,0)<30)return {eligible:false,reason:'Insufficient same-passer current-season comparison',playerId:q.id,games:same.length};
 const sum=(xs,k)=>xs.reduce((n,x)=>n+x.primary[k],0),rate=(xs,k)=>xs.every(x=>finite(x.primary[k]))?sum(xs,k)/sum(xs,'att'):null,teamRate=xs=>xs.reduce((n,x)=>n+x.teamYards,0)/xs.reduce((n,x)=>n+x.total,0);
 const terms=[],add=(key,a,b,scale,sign=1)=>{if(finite(a)&&finite(b))terms.push({key,recent:a,prior:b,edge:clamp((a-b)*sign/scale,-1,1)})};
 // Remove the same-game team passing trend from QB yards/attempt; the Phase 1
 // team efficiency vote has already used passing production.
 const a=rate(recent,'yards'),b=rate(prior,'yards'),teamRecent=teamRate(recent),teamPrior=teamRate(prior);
 if([a,b,teamRecent,teamPrior].every(finite))terms.push({key:'passingEfficiencyResidual',recent:a,prior:b,teamRecent,teamPrior,edge:clamp(((a-b)-(teamRecent-teamPrior))/3,-1,1)});
 add('completionRate',rate(recent,'cmp'),rate(prior,'cmp'),.15);
 add('interceptionRate',rate(recent,'int'),rate(prior,'int'),.06,-1);
 // Sack avoidance is a protection/execution proxy, not performance under pressure.
 const sackRate=xs=>xs.every(x=>finite(x.primary.sacks))?sum(xs,'sacks')/(sum(xs,'att')+sum(xs,'sacks')):null;
 add('individualSackRate',sackRate(recent),sackRate(prior),.10,-1);
 const teamSack=xs=>xs.every(x=>finite(x.teamSacks))?xs.reduce((n,x)=>n+x.teamSacks,0)/xs.reduce((n,x)=>n+x.total+x.teamSacks,0):null;
 const protection={recent:teamSack(recent),prior:teamSack(prior),scope:'Team sacks per attempt-plus-sack; not individual pressure attribution'};
 const reliability=(same.length/(same.length+5))*(Math.min(...recent.map(x=>x.primary.share)))*.65; // starter/availability unconfirmed
 // One fixed QB budget: correlated accuracy and efficiency share a suballocation.
 const by=k=>terms.find(x=>x.key===k)?.edge||0,edge=.20*by('passingEfficiencyResidual')+.30*by('completionRate')+.35*by('interceptionRate')+.15*by('individualSackRate');
 return {eligible:terms.some(x=>x.key!=='passingEfficiencyResidual'),playerId:q.id,name:q.name,role:'Recent primary passer; current starter and injury availability not confirmed',games:same.length,recentGames:recent.map(x=>x.gameId),priorGames:prior.map(x=>x.gameId),attempts:[sum(recent,'att'),sum(prior,'att')],terms,protection,reliability,edge,passingTdRate:{recent:rate(recent,'td'),prior:rate(prior,'td')},limitations:['Exact pressure splits, throw timing, coverage reads and scramble attribution unavailable from this feed']};
}
function quarterback(g,history,now,feedback){
 const s=sides(g),away=qbProfile(s[0].id,history),home=qbProfile(s[1].id,history),eligible=away.eligible&&home.eligible;
 const x=feedback?.quarterback,valid=feedback?.version==='ncaa-qb-feedback-v1'&&finite(ts(feedback.generatedAt))&&ts(feedback.generatedAt)<=now&&now-ts(feedback.generatedAt)<=7*86400000&&x&&Number.isInteger(x.games)&&x.games>0&&finite(x.weight)&&x.weight>=.75&&x.weight<=1.25&&finite(ts(x.latestResultAt))&&ts(x.latestResultAt)<=ts(feedback.generatedAt);
 const weight=valid?x.weight:1,adjustment=eligible?clamp((away.edge*away.reliability-home.edge*home.reliability)*.25*weight,-.25,.25):0;
 return {policy:QB_VERSION,eligible,active:eligible&&Math.abs(adjustment)>1e-9,away,home,adjustment,weight,feedbackGames:valid?x.games:0,feedbackResultAt:valid?x.latestResultAt:null,source:'Identity-checked ESPN final college passing box scores from shared summary cache'};
}
function profile(g,history,now=Date.now(),feedback=null){const s=sides(g),k=ts(g?.date),t=T();if(!t||!s||!g.id||!finite(k)||!finite(now)||now>=k)return null;
 const rows=(history||[]).filter(x=>x?.scope==='ncaa'&&x.id!==String(g.id)&&finite(ts(x.kickoff))&&season(ts(x.kickoff))===season(k)&&ts(x.kickoff)<now&&ts(x.kickoff)<ts(x.observedAt)&&ts(x.observedAt)<=now&&ts(x.observedAt)<k);
 const seen=new Map(),bad=new Set();for(const x of rows){const prior=seen.get(x.id);if(prior&&JSON.stringify([prior.ids,prior.values,prior.kickoff,prior.quarterbacks])!==JSON.stringify([x.ids,x.values,x.kickoff,x.quarterbacks]))bad.add(x.id);else seen.set(x.id,x);}
 const clean=[...seen.values()].filter(x=>!bad.has(x.id)&&x.source==='https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event='+encodeURIComponent(x.id)),fixture={scope:'ncaa',gameId:String(g.id),eventId:String(g.id),kickoff:g.date,sides:s},aggregates=t.aggregate(fixture,clean,now),metrics=t.compare(fixture,clean,now).filter(x=>['yp','pass','rush'].includes(x.key)&&finite(x.edge)&&x.sample.every(n=>n>=3)&&[x.away,x.home,x.awayAgainst,x.homeAgainst].every(v=>finite(v)&&v>=0&&v<=25));
 // A fixed efficiency budget: pass/rush split is corroboration, never three independent votes.
 const overall=metrics.find(x=>x.key==='yp'),parts=metrics.filter(x=>x.key!=='yp'),mean=v=>v.reduce((a,b)=>a+b,0)/v.length;
 const edge=overall?(parts.length?.8*overall.edge+.2*mean(parts.map(x=>x.edge)):overall.edge):parts.length?mean(parts.map(x=>x.edge)):0;
 const n=metrics.length?Math.min(...metrics.flatMap(x=>x.sample)):0,reliability=n/(n+4),adjustment=clamp(edge*reliability*.75,-.75,.75);
 const qb=quarterback(g,clean,now,feedback);
 return {policy:VERSION,quarterback:qb,gameId:String(g.id),kickoff:new Date(k).toISOString(),capturedAt:new Date(now).toISOString(),awayId:s[0].id,homeId:s[1].id,season:season(k),metrics,profiles:aggregates,eligible:metrics.length>0,edge,adjustment,weight:1,reliability,conflictingHistory:bad.size,source:'ESPN college-football verified final summaries; shared tactical parser; no extra fetches',limitations:['Team efficiency only; no individual routes, blocking or availability inference','Recent opponents are not identical; provisional matchup contrast, not causal or calibrated']};
}
function cdf(x){const t=1/(1+.2316419*Math.abs(x)),d=.3989422804014327*Math.exp(-x*x/2),v=1-d*(.319381530*t-.356563782*t*t+1.781477937*t**3-1.821255978*t**4+1.330274429*t**5);return x>=0?v:1-v}
function apply(g,p,history,scale,now=Date.now(),feedback=null){
 const q=profile(g,history,now,feedback),s=sides(g);if(!q||!p||![p.awayScore,p.homeScore,p.rankScore].every(finite)||!finite(scale)||scale<=0||p.historySample<3)return p;
 const base={away:p.awayScore,home:p.homeScore,rank:p.rankScore,modelVersion:p.modelVersion||p.version||'website-v4.2.9'},delta=clamp(q.adjustment+q.quarterback.adjustment,-.75,.75);
 if(!(q.eligible||q.quarterback.eligible)||Math.abs(delta)<1e-9)return {...p,ncaaOffense:{...q,active:false,baseline:base,combined:{away:base.away,home:base.home,rank:base.rank}}};
 const expected=[Math.max(0,base.away+delta),Math.max(0,base.home-delta)],a=Math.round(expected[0]),h=Math.round(expected[1]),side=a===h?null:a>h?0:1,oldSide=base.away===base.home?null:base.away>base.home?0:1;
 const prior=oldSide===null?.5:oldSide===0?clamp(p.winProbability??p.rankScore,.5,.99):1-clamp(p.winProbability??p.rankScore,.5,.99);
 const oldMargin=base.away-base.home,newMargin=expected[0]-expected[1],awayEstimate=clamp(prior+cdf(newMargin/scale)-cdf(oldMargin/scale),.01,.99);
 const rank=side===null?.5:clamp(side===0?awayEstimate:1-awayEstimate,.5,.99);
 const withoutQB=[Math.max(0,base.away+q.adjustment),Math.max(0,base.home-q.adjustment)],qb={...q.quarterback,appliedAdjustment:delta-q.adjustment,active:q.quarterback.active&&Math.abs(delta-q.adjustment)>1e-9,withoutExpected:withoutQB,combinedExpected:expected};
 const version=qb.active?QB_VERSION:VERSION;
 const trace={...q,quarterback:qb,combinedAdjustment:delta,active:true,baseline:base,combined:{away:a,home:h,rank,expected},outcome:{away:side===null?.5:side===0?rank:1-rank,home:side===null?.5:side===1?rank:1-rank,calibrated:false},priorPolicy:p.ncaaLearning||null};
 const out={...p,awayScore:a,homeScore:h,margin:Math.abs(a-h),winner:side===null?'Too close to call':s[side].name,winnerId:side===null?null:s[side].id,rankScore:rank,winProbability:rank,probabilityUncalibrated:true,version,modelVersion:version,ncaaOffense:trace,eventSimulation:null,periodModel:a===base.away&&h===base.home?p.periodModel:null,reason:(p.reason||'')+' · NCAA offense efficiency: '+(delta>=0?'+':'')+delta.toFixed(2)+' away points / '+(-delta).toFixed(2)+' home points before rounding.',method:(p.method||'')+' NCAA bounded team efficiency and eligible QB residual; uncalibrated.'};
 // Old exact-replay learning traces describe the prior formula, not this forecast.
 delete out.ncaaLearning;delete out.ncaaDailyBaseline;return out;
}
const api={VERSION,QB_VERSION,passingBox,qbProfile,historical,profile,apply};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyNCAAOffense=api;
})(typeof window!=='undefined'?window:globalThis);
