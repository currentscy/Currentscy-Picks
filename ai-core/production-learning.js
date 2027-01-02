/* Exact shared scoring-model adapter. V4.2.28.1. No probability calibration claims. */
(function(root){
'use strict';
const sharedPolicy=()=>root.CurrentscyFactorPolicy||(typeof require==='function'?require('./factor-policy.js'):null);
const VERSION='team-score-defense-v1',BASE_VERSION='website-v4.2.9',POLICY='defense-weight-1.05-v1',sports=['nba','ncaab','nhl','mlb'],finite=Number.isFinite,ts=Date.parse;
function supported(scope){return sports.includes(scope)}
function counterInput(x){return x.counterA==null&&x.counterH==null||finite(x.counterA)&&finite(x.counterH)&&Math.abs(x.counterA)<=.75&&Math.abs(x.counterH)<=.75&&Math.abs(x.counterA+x.counterH)<1e-9}
function inputValid(x){return x&&[x.as,x.aa,x.hs,x.ha,x.venueA,x.venueH,x.restA,x.strengthA,x.strengthH,x.scale].every(finite)&&x.scale>0&&[x.as,x.aa,x.hs,x.ha].every(v=>v>=0)&&counterInput(x)}
function normalCdf(x){const t=1/(1+0.2316419*Math.abs(x)),d=0.3989422804014327*Math.exp(-x*x/2),v=1-d*(0.319381530*t-0.356563782*t*t+1.781477937*t*t*t-1.821255978*t*t*t*t+1.330274429*t*t*t*t*t);return x>=0?v:1-v}
function predict(x,multiplier=1,omit=null,scope=null,response=null){
 if(!inputValid(x)||![1,1.05].includes(multiplier)||scope&&!['nba','ncaab'].includes(scope)&&(x.counterA||x.counterH))return null;
 const omitted=k=>Array.isArray(omit)?omit.includes(k):omit===k;
 // Both scoring inputs omitted leaves no defensible baseline.
 if(omitted('offense')&&omitted('defense'))return null;
 // Identical arithmetic to the production formula at multiplier 1.
 const baselineAway=omitted('offense')?x.ha:omitted('defense')?x.as:multiplier===1?(x.as+x.ha)/2:(x.as+multiplier*x.ha)/(1+multiplier),baselineHome=omitted('offense')?x.aa:omitted('defense')?x.hs:multiplier===1?(x.hs+x.aa)/2:(x.hs+multiplier*x.aa)/(1+multiplier);
 const adjAway=baselineAway+(omitted('venue')?0:x.venueA)+(omitted('rest')?0:x.restA)+(omitted('opponentStrength')?0:x.strengthA)+(response?.away||0)+(omitted('halftimeResponse')?0:x.counterA||0),adjHome=baselineHome+(omitted('venue')?0:x.venueH)-(omitted('rest')?0:x.restA)+(omitted('opponentStrength')?0:x.strengthH)+(response?.home||0)+(omitted('halftimeResponse')?0:x.counterH||0),homeChance=normalCdf((adjHome-adjAway)/x.scale),rankScore=Math.max(homeChance,1-homeChance);
 let awayScore=Math.max(0,Math.round(adjAway)),homeScore=Math.max(0,Math.round(adjHome));
 // Basketball and NHL must resolve a rounded full-game tie. Use the
 // unrounded independent model edge, never a market or arbitrary tie breaker.
 // Exact equality remains unresolved; legacy replay without scope is unchanged.
 if(['nba','ncaab','nhl'].includes(scope)&&awayScore===homeScore&&adjAway!==adjHome){if(adjAway>adjHome)awayScore++;else homeScore++;}
 return {awayScore,homeScore,margin:Math.abs(homeScore-awayScore),side:awayScore===homeScore?null:awayScore>homeScore?'away':'home',rankScore};
}
// NBA/NCAA basketball: estimate the *change from* observed own halftime-state
// mix when facing today's opponent's observed state mix. This is not a second
// game scoring model. Full-game scoring already contains second-half scoring;
// only a shrunk, conditional margin residual is incorporated. Overlap between
// the two teams is excluded, and totals are not adjusted from margin-only data.
function basketballCounter(scope,g,history,now=Date.now()){
 if(!['nba','ncaab'].includes(scope)||!finite(now)||!Array.isArray(history)||!g?.id||!(now<ts(g.date)))return null;
 const T=root.CurrentscyTacticalIntelligence||(typeof require==='function'?require('./tactical-intelligence.js'):null);
 const sides=g.competitors||[],a=sides.filter(x=>x.homeAway==='away'),h=sides.filter(x=>x.homeAway==='home'),aid=String(a[0]?.team?.id||''),hid=String(h[0]?.team?.id||'');
 if(!T||sides.length!==2||a.length!==1||h.length!==1||!aid||!hid||aid===hid)return null;
 const map=new Map(),bad=new Set(),states=['trailing','competitive','leading'],mean=x=>x.reduce((n,v)=>n+v,0)/x.length;
 const source=T.BASE+T.route(scope)+'/scoreboard';
 for(const r of history){
  const id=String(r?.id||''),start=ts(r?.kickoff),at=ts(r?.observedAt);
  if(!id||id===String(g.id)||r.scope!==scope||r.source!==source||!finite(start)||!finite(at)||!(start<at&&at<=now&&at<ts(g.date))||now-start>45*86400000||r.ids?.length!==2||r.ids[0]!==r.flow?.awayId||r.ids[1]!==r.flow?.homeId||!r.ids.some(v=>v===aid||v===hid)||!T.flowFor(scope,r.flow,r.ids[0]))continue;
  const old=map.get(id);if(old&&(old.kickoff!==r.kickoff||JSON.stringify(old.flow)!==JSON.stringify(r.flow)))bad.add(id);else if(!old)map.set(id,r);
 }
 const usable=[...map.values()].filter(r=>!bad.has(String(r.id))&&!(r.ids.includes(aid)&&r.ids.includes(hid)));
 const rows=id=>usable.filter(r=>r.ids.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)||String(a.id).localeCompare(String(b.id))).flatMap(r=>{const f=T.flowFor(scope,r.flow,id);return f&&Math.abs(f.lateSwing)<=(scope==='nba'?90:70)?[{id:String(r.id),state:f.state,swing:f.lateSwing}]:[]}).slice(0,10);
 const away=rows(aid),home=rows(hid);if(away.length<8||home.length<8)return null;
 const contrast=(own,opp)=>{
  const base=mean(own.map(r=>r.swing)),out=states.map((state,i)=>{
   const group=own.filter(r=>r.state===state),n=group.length,m=opp.filter(r=>r.state===states[2-i]).length;
   const ownShare=n/own.length,opponentShare=m/opp.length,mix=(ownShare+opponentShare)/2;
   const observedMean=n>=3?mean(group.map(r=>r.swing)):null,residual=observedMean===null?0:(observedMean-base)*n/(n+5);
   return {state,ownGames:n,opponentGames:m,ownShare,opponentShare,mix,observedMean,residual,contribution:(mix-ownShare)*residual,events:group.map(r=>r.id)};
  });
  if(out.filter(x=>x.ownGames>=3).length<2)return null;
  return {sample:own.length,baselineLateSwing:base,states:out,events:own.map(r=>r.id),residual:out.reduce((s,x)=>s+x.contribution,0)};
 };
 const x=contrast(away,home),y=contrast(home,away);if(!x||!y)return null;
 // Both sides estimate the same relative score-margin quantity. Blend them
 // instead of summing correlated evidence. Cap one point/1.5 points of margin.
 const cap=scope==='nba'?1.5:1,margin=Math.max(-cap,Math.min(cap,(x.residual-y.residual)*.5)),awayAdjustment=margin/2;
 return {policy:'basketball-half-time-counter-v1',scope,gameId:String(g.id),kickoff:g.date,observedAt:new Date(now).toISOString(),awayId:aid,homeId:hid,checkpoint:scope==='nba'?2:1,source,away:x,home:y,awayAdjustment,homeAdjustment:-awayAdjustment,marginAdjustment:margin,cap,calibrated:false};
}
const ABLATION_FACTORS=Object.freeze(['offense','defense','venue','rest','opponentStrength']);
function ablate(x,factor,multiplier=1){return ABLATION_FACTORS.includes(factor)||factor==='halftimeResponse'&&finite(x?.counterA)?predict(x,multiplier,factor):null;}
function same(a,b){return !!a&&!!b&&a.awayScore===b.awayScore&&a.homeScore===b.homeScore&&Math.abs(a.rankScore-b.rankScore)<1e-12}
function paired(x){const baseline=predict(x,1),raw=predict(x,1.05);if(!baseline?.side||!raw)return null;const candidate=raw.side?raw:baseline;return {baseline,candidate,retainedForCoverage:!raw.side}}
function activation(config,scope,now){
 if(!supported(scope)||config?.schemaVersion!==1||config.adapter!==VERSION||!finite(ts(config.generatedAt))||ts(config.generatedAt)>now||now-ts(config.generatedAt)>48*3600000)return null;
 const m=config.scopes?.[scope],v=m?.validation;
 if(m?.state!=='active'||m.policy!==POLICY||m.baseVersion!==BASE_VERSION||m.multiplier!==1.05||!m.activationId||!finite(ts(m.activatedAt))||ts(m.activatedAt)>now||!v||![v.train,v.holdout,v.trainingDelta,v.delta].every(finite)||v.train<100||v.holdout<50||v.trainingDelta<=0||v.delta<.05||v.equalCoverage!==true||v.productionParity!==true||!finite(ts(v.lastResultAt))||ts(v.lastResultAt)>ts(m.activatedAt))return null;
 return sharedPolicy()?.valid(config,m,now)?m:null;
}
function apply(scope,g,p,x,config,now=Date.now()){
 if(!supported(scope)||!g?.id||!finite(ts(g.date))||now>=ts(g.date)||!p)return p;
 const pair=paired(x),away=g.competitors?.find(c=>c.homeAway==='away')?.team,home=g.competitors?.find(c=>c.homeAway==='home')?.team;
 if(!pair||!away?.id||!home?.id||!away.displayName||!home.displayName||!same(pair.baseline,p)||p.winner!==(pair.baseline.side==='away'?away:home).displayName)return p;
 const active=activation(config,scope,now),chosen=active?pair.candidate:pair.baseline,team=chosen.side==='away'?away:home;
 const trace={adapter:VERSION,policy:POLICY,baseVersion:BASE_VERSION,scope,gameId:String(g.id),kickoff:new Date(ts(g.date)).toISOString(),capturedAt:new Date(now).toISOString(),awayId:String(away.id),homeId:String(home.id),input:{...x},baseline:pair.baseline,candidate:pair.candidate,retainedForCoverage:pair.retainedForCoverage,activationId:active?.activationId||null,chosen:active?'candidate':'baseline'};
 if(!active)return {...p,productionLearning:trace,productionBoardBaseline:p};
 return {...p,productionBoardBaseline:p,awayScore:chosen.awayScore,homeScore:chosen.homeScore,margin:chosen.margin,rankScore:chosen.rankScore,winProbability:chosen.rankScore,winner:team.displayName,winnerId:String(team.id),modelVersion:BASE_VERSION+'+'+POLICY,productionLearning:trace,reason:p.reason+' · Validated defense-weight policy '+POLICY+'.'};
}
// Regulation third-period (NHL) / late-inning (MLB) score-state response.
// Use existing completed records only. No goalie, bullpen or coaching attribution.
const RESPONSE_POLICY='period-score-state-response-v1',responseConfig={nhl:{periods:3,checkpoint:2,cap:.35,label:'third-period regulation response'},mlb:{periods:9,checkpoint:5,cap:.50,label:'late-inning response'}},states=['leading','level','trailing'];
const mean=v=>v.reduce((a,b)=>a+b,0)/v.length,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function responseRows(scope,rows,g,now){
 const cfg=responseConfig[scope],cutoff=Math.min(ts(g?.date),now),out=[];
 if(!cfg||!finite(cutoff)||!Array.isArray(rows))return out;
 const int=x=>Number.isSafeInteger(x)&&x>=0&&x<=100,sum=xs=>xs.reduce((n,x)=>n+x,0),counts=new Map();
 for(const r of rows)if(r?.gameId!=null){const key=String(r.gameId);counts.set(key,(counts.get(key)||0)+1);}
 for(const r of [...rows].sort((a,b)=>ts(b?.date)-ts(a?.date))){
  const id=String(r?.gameId||''),at=ts(r?.date);
  if(!id||counts.get(id)!==1||id===String(g.id)||!finite(at)||at>=cutoff||cutoff-at>42*86400000||!r.opponentId||![r.scored,r.allowed].every(int)||r.scored===r.allowed)continue;
  if(scope==='nhl'&&r.hockeyRegulationVerified!==true)continue;
  const a=r.quarters,b=r.opponentQuarters,valid=x=>Array.isArray(x)&&x.length===cfg.periods&&x.every(int);
  if(!valid(a)||!valid(b))continue;
  const totals=scope==='nhl'?[r.regulationScored,r.regulationAllowed]:[r.scored,r.allowed];
  if(!totals.every(int)||sum(a)!==totals[0]||sum(b)!==totals[1])continue;
  if(scope==='nhl'&&(totals[0]>r.scored||totals[1]>r.allowed||totals[0]!==totals[1]&&(totals[0]!==r.scored||totals[1]!==r.allowed)||totals[0]===totals[1]&&r.scored+r.allowed-totals[0]-totals[1]!==1))continue;
  const m=sum(a.slice(0,cfg.checkpoint))-sum(b.slice(0,cfg.checkpoint));
  out.push({id,state:m>0?'leading':m<0?'trailing':'level',lateFor:sum(a.slice(cfg.checkpoint)),lateAgainst:sum(b.slice(cfg.checkpoint))});
  if(out.length===12)break;
 }
 return out;
}
// Match offense's scoring by checkpoint state to the opposing defense's
// score-state goals/runs allowed. Subtract own and opponents' late-production
// baseline before applying bounded adjustment; correlated averages don't stack.
function responseSide(own,opponent,cap){
 const ownIds=new Set(own.map(r=>r.id)),opp=opponent.filter(r=>!ownIds.has(r.id));
 if(own.length<8||opp.length<8)return null;
 const reverse=s=>s==='leading'?'trailing':s==='trailing'?'leading':'level';
 const cells=states.map(state=>{
  const a=own.filter(r=>r.state===state),d=opp.filter(r=>reverse(r.state)===state);
  return a.length>=3&&d.length>=3?{state,ownN:a.length,defenseN:d.length,lateFor:mean(a.map(x=>x.lateFor)),lateAllowed:mean(d.map(x=>x.lateAgainst)),ownIds:a.map(x=>x.id),defenseIds:d.map(x=>x.id)}:null;
 }).filter(Boolean);
 if(cells.length<2)return null;
 const n=cells.reduce((s,r)=>s+r.ownN,0),m=cells.reduce((s,r)=>s+r.defenseN,0);if(n<8||m<8)return null;
 for(const c of cells){c.ownShare=c.ownN/n;c.defenseShare=c.defenseN/m;c.matchupShare=(c.ownShare+c.defenseShare)/2;}
 const ownBaseline=cells.reduce((s,c)=>s+c.ownShare*c.lateFor,0),opponentBaseline=cells.reduce((s,c)=>s+c.defenseShare*c.lateAllowed,0),matchup=cells.reduce((s,c)=>s+c.matchupShare*(c.lateFor+c.lateAllowed)/2,0);
 const reliability=Math.min(n,m)/(Math.min(n,m)+8),residual=matchup-(ownBaseline+opponentBaseline)/2,adjustment=clamp(residual*reliability,-cap,cap);
 return {cells,ownSample:n,opponentSample:m,ownBaseline,opponentBaseline,matchup,residual,reliability,adjustment};
}
function applyResponse(scope,g,p,x,history,now=Date.now()){
 const cfg=responseConfig[scope],kick=ts(g?.date),away=g?.competitors?.find(c=>c.homeAway==='away')?.team,home=g?.competitors?.find(c=>c.homeAway==='home')?.team;
 if(!cfg||!g?.id||!finite(now)||!finite(kick)||now>=kick||g.completed||!away?.id||!home?.id||String(away.id)===String(home.id)||!inputValid(x)||!p||p.periodResponse)return p;
 const multiplier=p.productionLearning?.chosen==='candidate'?1.05:1,base=predict(x,multiplier,null,scope),team=base?.side==='away'?away:home;
 if(!base||!same(base,p)||!base.side||p.winner!==team.displayName)return p;
 const a=responseRows(scope,history?.away,g,now),h=responseRows(scope,history?.home,g,now),ar=responseSide(a,h,cfg.cap),hr=responseSide(h,a,cfg.cap);
 if(!ar||!hr)return p;
 const candidate=predict(x,multiplier,null,scope,{away:ar.adjustment,home:hr.adjustment}),chosen=candidate?.side?candidate:base,winner=chosen.side==='away'?away:home;
 const trace={policy:RESPONSE_POLICY,scope,gameId:String(g.id),kickoff:g.date,capturedAt:new Date(now).toISOString(),awayId:String(away.id),homeId:String(home.id),definition:cfg.label,source:'Identity-checked ESPN completed linescores; native final conflicts quarantined when available',checkpoint:cfg.checkpoint,away:ar,home:hr,baseline:base,candidate,retainedForCoverage:!candidate?.side,active:!!candidate?.side,cap:cfg.cap};
 if(!candidate?.side)return {...p,periodResponse:trace};
 return {...p,periodResponse:trace,awayScore:chosen.awayScore,homeScore:chosen.homeScore,margin:chosen.margin,rankScore:chosen.rankScore,winProbability:chosen.rankScore,winner:winner.displayName,winnerId:String(winner.id),modelVersion:(p.modelVersion||BASE_VERSION)+'+'+RESPONSE_POLICY,reason:p.reason+' · Measured '+cfg.label+' versus opposing defense: '+ar.adjustment.toFixed(2)+' / '+hr.adjustment.toFixed(2)+' '+(scope==='nhl'?'goals':'runs')+'. Observational, not a verified coaching or personnel effect.'};
}
const api={VERSION,BASE_VERSION,POLICY,sports,supported,predict,basketballCounter,ABLATION_FACTORS,ablate,paired,same,activation,apply,RESPONSE_POLICY,responseRows,responseSide,applyResponse};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyProductionLearning=api;
})(typeof window!=='undefined'?window:globalThis);
