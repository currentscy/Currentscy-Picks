/* NCAA football: independent drive and score-fallback production policies. */
(function(root){
'use strict';
const sharedPolicy=()=>root.CurrentscyFactorPolicy||(typeof require==='function'?require('./factor-policy.js'):null);
const VERSION='ncaa-production-v1',BASE='website-v4.2.9',DRIVE='ncaa-drive-scoring-1.05-v1',FALLBACK='ncaa-opponent-defense-1.05-v1',finite=Number.isFinite,ts=Date.parse;
const deps=()=>({events:root.CurrentscyEvents||(typeof require==='function'?require('./events.js'):null),scoring:root.CurrentscyProductionLearning||(typeof require==='function'?require('./production-learning.js'):null)});
function active(config,policy,now){const m=config?.policies?.[policy],v=m?.validation;if(![DRIVE,FALLBACK].includes(policy)||config?.adapter!==VERSION||config.schemaVersion!==1||!finite(ts(config.generatedAt))||ts(config.generatedAt)>now||now-ts(config.generatedAt)>48*3600000||m?.state!=='active'||m.policy!==policy||m.multiplier!==1.05||!m.activationId||!finite(ts(m.activatedAt))||ts(m.activatedAt)>now||!v||!finite(v.train)||!finite(v.holdout)||v.train<100||v.holdout<50||!finite(v.trainingDelta)||v.trainingDelta<=0||!finite(v.delta)||v.delta<.05||v.equalCoverage!==true||v.productionParity!==true||!finite(v.holdoutMetrics?.baselineError)||!finite(v.holdoutMetrics?.candidateError)||v.holdoutMetrics.candidateError>v.holdoutMetrics.baselineError||!finite(ts(v.lastResultAt))||ts(v.lastResultAt)>ts(m.activatedAt))return null;return sharedPolicy()?.valid(config,m,now)?m:null}
function compact(a,h,rank){return {awayScore:a,homeScore:h,margin:Math.abs(a-h),side:a===h?null:a>h?'away':'home',rankScore:rank}}
function same(a,b){return !!a&&!!b&&finite(a.rankScore)&&finite(b.rankScore)&&a.awayScore===b.awayScore&&a.homeScore===b.homeScore&&Math.abs(a.rankScore-b.rankScore)<1e-12}
function paired(input){const {events,scoring}=deps();if(!input)return null;let baseline,candidate,simulation=null,policy;
 if(input.mode==='drive'){if(!events||!input.drive)return null;const b=events.simulate('ncaa',input.drive),c=events.simulate('ncaa',input.drive,1.05);if(!b||!c)return null;baseline=compact(b.away,b.home,Math.max(b.awayWin,b.homeWin));candidate=compact(c.away,c.home,Math.max(c.awayWin,c.homeWin));simulation=c;policy=DRIVE}
 else if(input.mode==='fallback'){if(!scoring)return null;baseline=scoring.predict(input.scoring,1);candidate=scoring.predict(input.scoring,1.05);policy=FALLBACK}
 else return null;
 if(!baseline?.side||!candidate)return null;const retained=!candidate.side;if(retained){candidate=baseline;simulation=null}return {baseline,candidate,policy,retained,simulation}
}
function apply(g,p,scoring,drive,config,now=Date.now()){
 if(!g?.id||!finite(ts(g.date))||now>=ts(g.date)||!p||!finite(p.historySample)||p.historySample<3)return p;
 const away=g.competitors?.find(c=>c.homeAway==='away')?.team,home=g.competitors?.find(c=>c.homeAway==='home')?.team;if(!away?.id||!home?.id||String(away.id)===String(home.id))return p;
 const input=p.eventSimulation?{mode:'drive',drive}: {mode:'fallback',scoring},pair=paired(input);if(!pair||!same(pair.baseline,p)||p.winner!==(pair.baseline.side==='away'?away:home).displayName)return p;
 const m=active(config,pair.policy,now),chosen=m?pair.candidate:pair.baseline,team=chosen.side==='away'?away:home;
 const trace={adapter:VERSION,policy:pair.policy,gameId:String(g.id),kickoff:new Date(ts(g.date)).toISOString(),capturedAt:new Date(now).toISOString(),awayId:String(away.id),homeId:String(home.id),input,baseline:pair.baseline,candidate:pair.candidate,retained:pair.retained,activationId:m?.activationId||null};
 // Top 5 continues to use its unchanged original model until its own selection-level validation exists.
 const out={...p,ncaaLearning:trace,ncaaDailyBaseline:p};
 if(!m)return out;
 return {...out,awayScore:chosen.awayScore,homeScore:chosen.homeScore,margin:chosen.margin,rankScore:chosen.rankScore,winProbability:chosen.rankScore,winner:team.displayName,winnerId:String(team.id),modelVersion:BASE+'+'+pair.policy,eventSimulation:pair.simulation||p.eventSimulation,method:p.method+' Validated NCAA scoring policy.',reason:p.reason+' · NCAA-specific validated scoring adjustment.'}
}
function dailyForecasts(f){return Object.fromEntries(Object.entries(f||{}).map(([k,p])=>{
 const selected=p.ncaaOffense?.policy==='ncaa-offense-phase1-v1'&&p.ncaaOffense.active?p:p.ncaaDailyBaseline||p;
 const d=p.ncaaOffense?.defensiveContext;
 // The board's independent scoring baseline stays unchanged; qualified research-only context travels with it.
 return [k,selected!==p&&d?.policy==='ncaa-fbs-defensive-context-v1'&&d.scoringEffect===false&&d.gameId===String(k)?{...selected,ncaaOffense:{...selected.ncaaOffense,defensiveContext:d}}:selected];
 }))}
// Recovered exact V102 research calculation. Shadow-only; never changes published picks.
const LEGACY='ncaa-v102-exact-shadow-v1';
function recoveredBootstrap(away,home){
 const valid=x=>Number.isFinite(x)&&x>=0;
 const a=(away||[]).filter(x=>valid(x.scored)&&valid(x.allowed)),h=(home||[]).filter(x=>valid(x.scored)&&valid(x.allowed));
 if(a.length<3||h.length<3)return null;
 let aw=0,hw=0,ties=0,as=0,hs=0;
 for(const x of a)for(const y of h){
  const ap=Math.max(0,Math.round((x.scored+y.allowed)/2)),hp=Math.max(0,Math.round((y.scored+x.allowed)/2));
  as+=ap;hs+=hp;if(ap>hp)aw++;else if(hp>ap)hw++;else ties++;
 }
 const n=a.length*h.length;
 return {pairs:n,awayWinShare:aw/n,homeWinShare:hw/n,tieShare:ties/n,awayScore:as/n,homeScore:hs/n,pick:aw>hw?'0':hw>aw?'1':null};
}

function legacyCapture(g,p,awayRows,homeRows,now=Date.now()){
 const kick=ts(g?.date),away=g?.competitors?.find(x=>x.homeAway==='away')?.team,home=g?.competitors?.find(x=>x.homeAway==='home')?.team;
 if(!g?.id||!away?.id||!home?.id||String(away.id)===String(home.id)||!finite(kick)||!finite(now)||now>=kick||!p||![p.awayScore,p.homeScore,p.rankScore].every(finite)||p.awayScore<0||p.homeScore<0||p.awayScore===p.homeScore||p.rankScore<0||p.rankScore>1||p.winner!==(p.awayScore>p.homeScore?away:home).displayName)return null;
 const compactRows=rows=>{
  if(!Array.isArray(rows)||rows.length<3||rows.length>5)return null;
  const out=[],seen=new Set();for(const x of rows){const t=ts(x.date),id=String(x.gameId||''),opp=String(x.opponentId||'');
   if(!id||!opp||id===String(g.id)||seen.has(id)||!finite(t)||t>=now||t>=kick||![x.scored,x.allowed].every(v=>Number.isInteger(v)&&v>=0)||x.scored===x.allowed)return null;
   seen.add(id);out.push({gameId:id,opponentId:opp,date:new Date(t).toISOString(),scored:x.scored,allowed:x.allowed});
  }return out;
 };
 const a=compactRows(awayRows),h=compactRows(homeRows);if(!a||!h||a.some(x=>x.opponentId===String(away.id))||h.some(x=>x.opponentId===String(home.id)))return null;
 const candidate=recoveredBootstrap(a,h);if(!candidate)return null;
 return {version:LEGACY,gameId:String(g.id),kickoff:new Date(kick).toISOString(),capturedAt:new Date(now).toISOString(),awayId:String(away.id),homeId:String(home.id),source:'ESPN college-football scoreboard; same pregame history as current forecast',baseline:{modelVersion:String(p.version||p.modelVersion||BASE),winnerId:String((p.awayScore>p.homeScore?away:home).id),awayScore:p.awayScore,homeScore:p.homeScore,rankScore:p.rankScore},inputs:{away:a,home:h},candidate,productionChanged:false};
}
const api={VERSION,BASE,DRIVE,FALLBACK,active,compact,same,paired,apply,dailyForecasts,LEGACY,recoveredBootstrap,legacyCapture};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyNCAAProductionLearning=api;
})(typeof window!=='undefined'?window:globalThis);
