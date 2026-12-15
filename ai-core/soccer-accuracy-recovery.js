/* V4.6.13 Soccer Accuracy Recovery: immutable pregame archive audit and fixed shadow challengers.
   No historical predictions rewritten; no market orders, automatic promotion, or calibration claim. */
(function(root){'use strict';
const VERSION='soccer-recovery-v4613',K=['home','away','draw'],ts=Date.parse,finite=Number.isFinite;
const valid=p=>!!p&&K.every(k=>finite(p[k])&&p[k]>=0&&p[k]<=1)&&Math.abs(K.reduce((a,k)=>a+p[k],0)-1)<1e-6;
const pick=p=>K.reduce((a,b)=>p[b]>p[a]?b:a);
const normalize=p=>{const sum=K.reduce((a,k)=>a+p[k],0);return Object.fromEntries(K.map(k=>[k,p[k]/sum]))};
const mix=(a,b,w)=>Object.fromEntries(K.map(k=>[k,a[k]*(1-w)+b[k]*w]));
function market(p,kick,at){const m=p.marketComparison,t=ts(m?.observedAt);if(!valid(m?.market)||!valid(m.model)||!finite(t)||t>=kick||t>at||at-t>30*60000||!m.eventTicker||!K.every(k=>Math.abs(m.model[k]-p.outcomeModel[k])<1e-6))return null;return m.market}
// Derive score inputs only from an exact replay of the frozen pregame
// context, optional hybrid mixture and optional draw adjustment.
function scoreReplay(p,a,h,league,at,kick,actualA,actualH){
 const C=typeof require==='function'?require('./soccer-context.js'):root.CurrentscySoccerContext,H=typeof require==='function'?require('./soccer-hybrid.js'):root.CurrentscySoccerHybrid,D=typeof require==='function'?require('./soccer-draw-risk.js'):root.CurrentscySoccerDrawRisk;
 const x=p.soccerContextLearning,model=p.modelVersion,eq=(u,v)=>valid(u)&&valid(v)&&K.every(k=>Math.abs(u[k]-v[k])<1e-8);
 if(!C||!H||!D||![C.VERSION,H.VERSION,D.MODEL].includes(model)||x?.adapter!==C.ADAPTER||x.league!==league||String(x.gameId)!==String(p.gameId)||x.awayId!==a||x.homeId!==h||ts(x.kickoff)!==kick||!finite(ts(x.capturedAt))||ts(x.capturedAt)>at||at>=kick)return null;
 const override=x.activationId&&Object.hasOwn(C.weights,x.factor)&&[.95,.975,1.025,1.05].includes(x.multiplier)?{[x.factor]:C.weights[x.factor]*x.multiplier}:x.activationId?null:{};
 if(!override)return null;const base=C.predict(x.input,override);if(!base)return null;
 let q=Object.fromEntries(K.map(k=>[k,base[k]]));
 if(model!==C.VERSION){
  const t=p.soccerHybrid;
  if(t){if(t.version!==H.VERSION||!eq(t.base,q)||!Array.isArray(t.parts)||new Set(t.parts.map(v=>v.name)).size!==t.parts.length||t.parts.some(v=>!Object.hasOwn(H.nominal,v.name)||!valid(v.p)||!finite(v.w)||v.w<=0||v.w>.12)||t.parts.reduce((s,v)=>s+v.w,0)>.250001)return null;
   q=Object.fromEntries(K.map(k=>[k,q[k]+t.parts.reduce((s,v)=>s+v.w*(v.p[k]-q[k]),0)]));
  }else if(model===H.VERSION)return null;
 }
 if(model===D.MODEL){
  const d=p.soccerDrawRisk,observed=ts(d?.observedAt);
  if(d?.version!==D.VERSION||!eq(d.baseline,q)||!finite(observed)||observed>at||observed<ts(x.capturedAt)||typeof d.active!=='boolean'||!finite(d.multiplier)||d.multiplier<1.05||d.multiplier>1.6||Math.abs(d.awayXg-base.awayXg)>1e-8||Math.abs(d.homeXg-base.homeXg)>1e-8||!finite(d.awayXg)||!finite(d.homeXg))return null;
  const den=1+q.draw*(d.multiplier-1),adjusted=Object.fromEntries(K.map(k=>[k,q[k]*(k==='draw'?d.multiplier:1)/den]));if(!eq(adjusted,d.candidate))return null;if(d.active)q=adjusted;
 }
 if(!eq(q,p.outcomeModel)||![actualA,actualH].every(v=>Number.isInteger(v)&&v>=0))return null;
 const reference=C.scoreDistribution(base.awayXg,base.homeXg,q,false),challenger=C.scoreDistribution(base.awayXg,base.homeXg,q,true);if(!reference||!challenger)return null;
 const compact=z=>({prob:Object.fromEntries(K.map(k=>[k,z[k]])),modeA:z.modeAway,modeH:z.modeHome,representativeA:z.awayScore,representativeH:z.homeScore,actualProbability:z.cells.find(c=>c.a===actualA&&c.h===actualH)?.p||0});
 return {reference:compact(reference),challenger:compact(challenger),independent:Object.fromEntries(K.map(k=>[k,base[k]]))};
}
function scoreComparison(rs){
 const rows=rs.filter(r=>r.scoreReplay),n=rows.length,metrics=key=>({modeHits:rows.filter(r=>r.scoreReplay[key].modeA===r.actualA&&r.scoreReplay[key].modeH===r.actualH).length,representativeHits:rows.filter(r=>r.scoreReplay[key].representativeA===r.actualA&&r.scoreReplay[key].representativeH===r.actualH).length,goalMAE:n?rows.reduce((s,r)=>s+Math.abs(r.scoreReplay[key].modeA-r.actualA)+Math.abs(r.scoreReplay[key].modeH-r.actualH),0)/(2*n):null,scoreLogloss:n?rows.reduce((s,r)=>s-Math.log(Math.max(1e-12,r.scoreReplay[key].actualProbability)),0)/n:null});
 return {n,publishedExactHits:rows.filter(r=>r.projectedA===r.actualA&&r.projectedH===r.actualH).length,reference:metrics('reference'),challenger:metrics('challenger'),productionChanged:false};
}
// Strict four-way comparison: the independent context replay contains no
// Kalshi blend, and the tactical arm uses only the fixed pregame tactical
// challenger. No substitutions for missing tactical or market evidence.
function strictMarket(p,m){
 const q=p.marketComparison?.quotes,event=p.marketComparison?.eventTicker;
 if(!valid(m)||!q||typeof event!=='string'||!K.every(k=>{const x=q[k];return x&&typeof x.ticker==='string'&&x.ticker.startsWith(event+'-')&&[x.bid,x.ask,x.mid].every(v=>finite(v)&&v>=0&&v<=1)&&x.ask>=x.bid&&x.ask-x.bid<=.12&&Math.abs(x.mid-(x.bid+x.ask)/2)<1e-8})||new Set(K.map(k=>q[k].ticker)).size!==3)return null;
 const sum=K.reduce((n,k)=>n+q[k].mid,0);return sum>=.85&&sum<=1.15&&K.every(k=>Math.abs(m[k]-q[k].mid/sum)<1e-8)?m:null;
}
function independentFour(rs,prior,now){
 const T=typeof require==='function'?require('./soccer-tactical-interactions.js'):root.CurrentscySoccerTactics;
 const groups={},names=['independent','market','hybrid','tactical'],policy='soccer-independent-four-v1';
 for(const r of rs){
  const key=r.league+'|'+r.version,g=groups[key]??={league:r.league,modelVersion:r.version,settled:0,independentAvailable:0,marketAvailable:0,tacticalAvailable:0,rows:[]};g.settled++;
  const independent=r.scoreReplay?.independent,m=r.strictMarket,t=T?.conditionalProbability(r.tacticalTrace?.leagueConditional,independent,r.league);
  g.independentAvailable+=Number(valid(independent));g.marketAvailable+=Number(valid(m));g.tacticalAvailable+=Number(valid(t));
  if([independent,m,t].every(valid))g.rows.push({...r,arms:{independent,market:m,hybrid:mix(independent,m,.5),tactical:t}});
 }
 const evaluate=rows=>Object.fromEntries(names.map(k=>[k,metrics(rows,r=>r.arms[k])]));
 const sorted=rows=>[...rows].sort((a,b)=>a.settled-b.settled||a.id.localeCompare(b.id));
 for(const [key,g] of Object.entries(groups)){
  const rows=sorted(g.rows),old=prior?.version===policy?prior.groups?.[key]?.validation:null,baseline='independent';
  g.paired=evaluate(rows);g.commonN=rows.length;
  const better=(m,k,threshold)=>m[k].n>=1&&m[k].accuracy>=m[baseline].accuracy&&m[k].drawHits>=m[baseline].drawHits&&m[k].brier<=m[baseline].brier*(1-threshold)&&m[k].logloss<=m[baseline].logloss;
  let v={state:'collecting',trainN:Math.min(rows.length,100),holdoutN:0,promotion:false};
  if(old?.candidate&&names.slice(1).includes(old.candidate)&&Array.isArray(old.trainingIds)&&old.trainingIds.length===100&&new Set(old.trainingIds).size===100&&finite(ts(old.frozenAt))&&ts(old.frozenAt)<=now){
   const train=rows.filter(r=>old.trainingIds.includes(r.id)&&r.settled<=ts(old.frozenAt)),tm=evaluate(train);
   const hold=rows.filter(r=>r.at>ts(old.frozenAt)&&r.kick>ts(old.frozenAt)&&!old.trainingIds.includes(r.id));
   const pinned=Array.isArray(old.holdoutIds)&&old.holdoutIds.length===50,chosen=pinned?hold.filter(r=>old.holdoutIds.includes(r.id)):hold.slice(0,50),hm=evaluate(chosen);
   if(train.length!==100||!better(tm,old.candidate,.03)||pinned&&chosen.length!==50)v={...old,state:'invalid-cohort',promotion:false};
   else v={...old,holdoutIds:chosen.map(r=>r.id),holdoutN:chosen.length,holdout:hm,state:chosen.length<50?'awaiting-holdout':hm.independent.draws>=5&&better(hm,old.candidate,.05)?'eligible-for-review':'holdout-failed',promotion:false};
  }else if(rows.length>=100){
   const train=rows.slice(0,100),tm=evaluate(train),candidate=names.slice(1).filter(k=>tm.independent.draws>=5&&better(tm,k,.03)).sort((a,b)=>tm[a].brier-tm[b].brier||a.localeCompare(b))[0];
   v=candidate?{state:'awaiting-holdout',candidate,trainN:100,trainingIds:train.map(r=>r.id),training:tm,frozenAt:new Date(now).toISOString(),holdoutIds:[],holdoutN:0,promotion:false}:{...v,state:'no-qualified-candidate'};
  }
  g.validation=v;delete g.rows;
 }
 return {version:policy,groups,productionChanged:false,automaticPromotion:false,additionalProviderRequests:0};
}
function rows(predictions,results,now=Date.now()){
 const by=new Map(),bad=new Set();for(const r of results||[]){const old=by.get(r.id);if(old&&(old.status!==r.status||old.actualOutcome!==r.actualOutcome||JSON.stringify(old.actual)!==JSON.stringify(r.actual)))bad.add(r.id);else if(!old)by.set(r.id,r)}
 const out=[],seen=new Set();
 for(const p of [...(predictions||[])].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)))){
  const r=by.get(p.id),l=p.scope?.split(':')[1],kick=ts(p.kickoff),at=ts(p.capturedAt),settled=ts(r?.observedAt),a=p.sides?.find(s=>s.side==='away')?.id,h=p.sides?.find(s=>s.side==='home')?.id,group=l+'|'+p.gameId+'|'+kick;
  if(p.kind!=='matchup'||!/^soccer:[a-z0-9]+(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)+$/.test(p.scope||'')||!p.id||!p.gameId||!a||!h||a===h||!finite(at)||!finite(kick)||at>=kick||!finite(settled)||settled<kick||settled>now||!r||bad.has(p.id)||seen.has(group)||r.regulationVerified!==true||!['hit','miss'].includes(r.status)||!String(r.source||'').startsWith('https://site.api.espn.com/apis/site/v2/sports/soccer/'+l+'/')||![r.actual?.[a],r.actual?.[h]].every(v=>Number.isInteger(v)&&v>=0))continue;
  const actual=r.actual[a]===r.actual[h]?'draw':r.actual[a]>r.actual[h]?'away':'home',chosen=p.winnerId==='draw'?'draw':p.winnerId===a?'away':p.winnerId===h?'home':null;
  if(!chosen||r.actualOutcome!==(actual==='draw'?'draw':actual==='away'?a:h)||(chosen===actual)!==(r.status==='hit'))continue;
  seen.add(group);
  const prob=valid(p.outcomeModel)?Object.fromEntries(K.map(k=>[k,p.outcomeModel[k]])):null,m=prob?market(p,kick,at):null;
  const cov=p.soccerEvidence?.coverage,ctx=p.soccerContextLearning?.coverage,t=p.soccerEvidence?.tactical,ta=ts(t?.observedAt),tacticalTrace=['soccer-tactical-interactions-v1','soccer-tactical-interactions-v2'].includes(t?.version)&&String(t.gameId)===String(p.gameId)&&t.awayId===a&&t.homeId===h&&ts(t.kickoff)===kick&&finite(ta)&&ta<=at&&ta<kick?t:null;
  out.push({id:p.id,league:l,version:p.modelVersion,gameId:p.gameId,kick,at,settled,actual,chosen,prob,market:m,strictMarket:strictMarket(p,m),actualA:r.actual[a],actualH:r.actual[h],projectedA:p.projected?.[a],projectedH:p.projected?.[h],lineups:p.soccerEvidence?.lineupsReported===true,tactical:Array.isArray(cov?.available)?cov.available:[],crossDomestic:!!(ctx?.awayLeague&&ctx?.homeLeague),crossBridge:(ctx?.bridgeAway||0)>=6&&(ctx?.bridgeHome||0)>=6,trace:p.soccerContextLearning||null,tacticalTrace,scoreReplay:scoreReplay(p,a,h,l,at,kick,r.actual[a],r.actual[h])});
 }return out.sort((a,b)=>a.kick-b.kick||String(a.id).localeCompare(String(b.id)))
}
function candidates(r,context){
 if(!r.prob)return {};
 const p=r.prob,out={archived:p,draw120:normalize({...p,draw:p.draw*1.2}),draw150:normalize({...p,draw:p.draw*1.5}),draw180:normalize({...p,draw:p.draw*1.8}),shrink25:mix(p,{home:1/3,away:1/3,draw:1/3},.25)};
 if(valid(r.scoreReplay?.challenger?.prob))out.sharedGoal10=r.scoreReplay.challenger.prob;
 if(r.market){out.market=r.market;out.market25=mix(p,r.market,.25);out.market50=mix(p,r.market,.5)}
 const Tactics=typeof require==='function'?require('./soccer-tactical-interactions.js'):root.CurrentscySoccerTactics;
 const conditional=Tactics?.conditionalProbability(r.tacticalTrace?.leagueConditional,p,r.league);if(valid(conditional))out.sameLeagueConditionalXg=conditional;
 const coaching=Tactics?.coachingProbability(r.tacticalTrace?.coachingContext,p,r.league);if(valid(coaching))out.coachLineupContinuity=coaching;
 // Replay only exact-version trace verified against the archived probabilities.
 const x=r.trace,b=x&&context&&x.adapter===context.ADAPTER&&r.version===context.VERSION&&!x.activationId?context.predict(x.input):null;
 if(b&&K.every(k=>Math.abs(b[k]-p[k])<1e-9)){
  for(const f of ['defense','venue','leagueStrength','domesticForm','tournamentForm','rest']){const q=context.ablate(x.input,f);if(valid(q))out['omit_'+f]=q}
  const core=typeof require==='function'?require('./soccer-recovery-core.js'):root.CurrentscySoccerRecoveryCore;
  if(core&&x.recoveryAux?.version===core.VERSION){for(const name of core.choices){const q=core.predict(x.input,x.recoveryAux.input,b,context,name);if(valid(q))out['core_'+name]=q}}
  // Conditional xG residuals only, shrink small samples and avoid counting overlapping splits twice.
  const t=r.tacticalTrace,edge=side=>{const own=t?.[side],opp=t?.[side==='away'?'home':'away'];if(!own?.coach?.id||!opp?.coach?.id||own.n<3||opp.n<3)return null;const matches=(t.interactions||[]).filter(z=>z.side===side&&z.metric==='xg'&&z.n>=3&&z.opponentN>=3&&finite(z.attackRelative)&&finite(z.defenseRelative));const z=matches.sort((a,b)=>Number(b.condition.startsWith('formation:'))-Number(a.condition.startsWith('formation:'))||b.n-a.n)[0];return z?{attack:z.attackRelative*z.n/(z.n+10),concede:z.defenseRelative*z.n/(z.n+10)}:null};
  const a=edge('away'),h=edge('home'),cap=v=>Math.max(.15,Math.min(4.8,v)),bound=v=>Math.max(-.3,Math.min(.3,v));const T=typeof require==='function'?require('./soccer-tactical-interactions.js'):root.CurrentscySoccerTactics;const state=t?.version===T?.VERSION&&T?T.simulate(t,b):null;if(valid(state))out.gameState=Object.fromEntries(K.map(k=>[k,state[k]]));
  if(a&&h)for(const w of [.5,1]){const q=context.distribution(cap(b.awayXg+bound(w*(a.attack+h.concede)/2)),cap(b.homeXg+bound(w*(h.attack+a.concede)/2)));if(valid(q))out['tactical'+(w*100)]=q}
 }
 return out
}
function metrics(rs,get,choose=pick){let n=0,hits=0,draws=0,drawHits=0,brier=0,logloss=0;for(const r of rs){const p=get(r);if(!valid(p))continue;const k=choose(p,r);n++;hits+=+(k===r.actual);draws+=+(r.actual==='draw');drawHits+=+(r.actual==='draw'&&k==='draw');brier+=K.reduce((s,k)=>s+(p[k]-Number(k===r.actual))**2,0);logloss-=Math.log(Math.max(1e-8,p[r.actual]))}return {n,hits,accuracy:n?hits/n:null,draws,drawHits,drawRecall:draws?drawHits/draws:null,brier:n?brier/n:null,logloss:n?logloss/n:null}}
function summary(rs){const n=rs.length,hits=rs.filter(r=>r.actual===r.chosen).length,draws=rs.filter(r=>r.actual==='draw').length,drawHits=rs.filter(r=>r.actual==='draw'&&r.chosen==='draw').length,validScore=rs.filter(r=>finite(r.projectedA)&&finite(r.projectedH)),coverage=key=>rs.filter(r=>r[key]).length;
 return {n,hits,misses:n-hits,accuracy:n?hits/n:null,homeBaselineHits:rs.filter(r=>r.actual==='home').length,draws,drawHits,exactScores:validScore.filter(r=>r.projectedA===r.actualA&&r.projectedH===r.actualH).length,scoreSample:validScore.length,goalMAE:validScore.length?validScore.reduce((s,r)=>s+Math.abs(r.projectedA-r.actualA)+Math.abs(r.projectedH-r.actualH),0)/(2*validScore.length):null,coverage:{probabilities:coverage('prob'),markets:coverage('market'),lineups:coverage('lineups'),crossDomestic:coverage('crossDomestic'),crossBridge:coverage('crossBridge')},missDiagnostics:rs.filter(r=>r.actual!==r.chosen).map(r=>({id:r.id,league:r.league,version:r.version,actual:r.actual,predicted:r.chosen,drawMiss:r.actual==='draw',marketDisagreed:r.market?pick(r.market)!==r.chosen:null,marketCorrect:r.market?pick(r.market)===r.actual:null,lineups:r.lineups,tactical:r.tactical,crossDomestic:r.crossDomestic,crossBridge:r.crossBridge}))}
}
function compare(rs,context){const mapped=rs.map(r=>({...r,c:candidates(r,context)})),names=[...new Set(mapped.flatMap(r=>Object.keys(r.c)))].filter(k=>k!=='archived'),out={};
 for(const k of names){const paired=mapped.filter(r=>valid(r.c[k])&&valid(r.c.archived));out[k]={baseline:metrics(paired,r=>r.c.archived,(_,r)=>r.chosen),candidate:metrics(paired,r=>r.c[k])}}
 return out
}
// Freeze a candidate using only earlier verified results; future observations must be
// both captured and played after the freeze. Never use the holdout to re-select a candidate.
function prospective(rs,context,prior,now){
 const profiles={},keys=[...new Set(rs.map(r=>r.league+'|'+r.version))];
 const approved=['draw120','draw150','draw180','shrink25','market25','market50','omit_defense','omit_venue','omit_leagueStrength','omit_domesticForm','omit_tournamentForm','omit_rest','core_elo25','core_elo50','core_elo75','core_elo100','core_poisson50','core_poisson100','core_hybrid','tactical50','tactical100','gameState','sameLeagueConditionalXg','coachLineupContinuity','sharedGoal10'];
 for(const key of keys){
  const all=rs.filter(r=>r.league+'|'+r.version===key),old=prior?.version===VERSION?prior.prospective?.[key]:null;
  const pairs=(a,name)=>a.map(r=>({...r,c:candidates(r,context)})).filter(r=>valid(r.c.archived)&&valid(r.c[name]));
  const evaluate=(a,name)=>({baseline:metrics(a,r=>r.c.archived,(_,r)=>r.chosen),candidate:metrics(a,r=>r.c[name])});
  const improvement=(m,threshold)=>m.baseline.n>0&&m.candidate.accuracy>=m.baseline.accuracy&&m.candidate.drawHits>=m.baseline.drawHits&&m.candidate.brier<=m.baseline.brier*(1-threshold)&&m.candidate.logloss<=m.baseline.logloss;
  if(old?.candidate&&approved.includes(old.candidate)&&finite(ts(old.frozenAt))&&ts(old.frozenAt)<=now&&Array.isArray(old.trainingIds)&&old.trainingIds.length===100){
   const training=pairs(all,old.candidate).filter(r=>old.trainingIds.includes(r.id)&&r.settled<=ts(old.frozenAt));
   if(training.length!==100){profiles[key]={...old,state:'invalid-training-cohort',promotion:false};continue}
   const hold=pairs(all,old.candidate).filter(r=>r.at>ts(old.frozenAt)&&r.kick>ts(old.frozenAt)&&!old.trainingIds.includes(r.id)).slice(0,50);
   const hm=evaluate(hold,old.candidate),ready=hold.length===50&&hm.baseline.draws>=5&&improvement(hm,.05);
   profiles[key]={...old,holdout:hm,holdoutIds:hold.map(r=>r.id),state:hold.length<50?'awaiting-prospective-holdout':ready?'eligible-for-review':'holdout-failed',promotion:false};
   continue;
  }
  const trials=approved.map(name=>{const a=pairs(all,name).filter(r=>r.settled<=now).slice(0,100);return {name,a,m:evaluate(a,name)}});
  const best=trials.filter(t=>t.a.length===100&&t.m.baseline.draws>=5&&improvement(t.m,.03)).sort((a,b)=>a.m.candidate.brier/a.m.baseline.brier-b.m.candidate.brier/b.m.baseline.brier||a.name.localeCompare(b.name))[0];
  profiles[key]=best?{state:'awaiting-prospective-holdout',candidate:best.name,frozenAt:new Date(now).toISOString(),trainingIds:best.a.map(r=>r.id),training:best.m,holdoutIds:[],promotion:false}:{state:'insufficient-training-or-no-improvement',available:all.length,promotion:false};
 }
 return profiles
}
// Reliability diagnostics use frozen three-way forecasts, never realized goals as a feature.
function drawReliability(rs,get=r=>r.prob){
 const bins=Array.from({length:10},(_,i)=>({lower:i/10,upper:(i+1)/10,n:0,expected:0,actual:0}));
 let n=0,expected=0,actual=0,loss=0,called=0,correct=0;
 for(const r of rs){const p=get(r);if(!valid(p))continue;const y=Number(r.actual==='draw'),b=bins[Math.min(9,Math.floor(p.draw*10))];n++;expected+=p.draw;actual+=y;loss+=(p.draw-y)**2;b.n++;b.expected+=p.draw;b.actual+=y;called+=Number(pick(p)==='draw');correct+=Number(y&&pick(p)==='draw')}
 return {n,meanForecast:n?expected/n:null,observedRate:n?actual/n:null,bias:n?(expected-actual)/n:null,brier:n?loss/n:null,drawCalls:called,drawPrecision:called?correct/called:null,drawRecall:actual?correct/actual:null,bins:bins.filter(b=>b.n).map(b=>({...b,meanForecast:b.expected/b.n,observedRate:b.actual/b.n}))};
}
function drawCalibration(rs){
 const eligible=rs.filter(r=>valid(r.prob)).sort((a,b)=>a.at-b.at||String(a.id).localeCompare(String(b.id)));
 const train=eligible.slice(0,100),ready=train.length===100?Math.max(...train.map(r=>r.settled)):Infinity;
 const hold=eligible.filter(r=>r.at>ready&&r.kick>ready).slice(0,50);
 const adjust=(p,m)=>normalize({...p,draw:p.draw*m});
 const baseline=drawReliability(eligible);
 if(train.length<100||train.filter(r=>r.actual==='draw').length<10)return {state:'insufficient-training',baseline,train:train.length,holdout:hold.length,promotion:false};
 const trials=[.7,.85,1,1.15,1.3,1.5,1.8].map(m=>({m,loss:drawReliability(train,r=>adjust(r.prob,m)).brier})).sort((a,b)=>a.loss-b.loss||Math.abs(a.m-1)-Math.abs(b.m-1));
 const m=trials[0].m,b=metrics(hold,r=>r.prob),c=metrics(hold,r=>adjust(r.prob,m)),db=drawReliability(hold),dc=drawReliability(hold,r=>adjust(r.prob,m));
 const pass=hold.length===50&&b.draws>=5&&dc.brier<db.brier&&c.brier<=b.brier&&c.logloss<=b.logloss&&c.hits>=b.hits&&c.drawHits>=b.drawHits;
 return {state:hold.length<50?'awaiting-chronological-holdout':pass?'retrospective-review-only':'holdout-failed',baseline,multiplier:m,train:train.length,trainingReadyAt:new Date(ready).toISOString(),holdout:hold.length,holdoutBaseline:b,holdoutCandidate:c,holdoutDrawBaseline:db,holdoutDrawCandidate:dc,promotion:false};
}
function report(predictions,results,now=Date.now(),context=null,prior=null){
 const rs=rows(predictions,results,now),leagues={},versions={};
 for(const l of [...new Set(rs.map(r=>r.league))]){const a=rs.filter(r=>r.league===l);leagues[l]={...summary(a),comparisons:compare(a,context),scoreComparison:scoreComparison(a)}}
 for(const v of [...new Set(rs.map(r=>r.version))]){const a=rs.filter(r=>r.version===v);versions[v]={...summary(a),comparisons:compare(a,context),scoreComparison:scoreComparison(a)}}
 // No historical tuning/holdout claims: these archived comparisons are exploratory.
 return {schemaVersion:1,version:VERSION,generatedAt:new Date(now).toISOString(),productionChanged:false,automaticPromotion:false,prospective:prospective(rs,context,prior,now),overall:summary(rs),independentFour:independentFour(rs,prior?.independentFour,now),scoreComparison:scoreComparison(rs),drawCalibration:{overall:drawReliability(rs),byVersion:Object.fromEntries(Object.keys(versions).map(v=>[v,drawCalibration(rs.filter(r=>r.version===v))])),byLeagueVersion:Object.fromEntries([...new Set(rs.map(r=>r.league+'|'+r.version))].map(k=>[k,drawCalibration(rs.filter(r=>r.league+'|'+r.version===k))]))},comparisons:compare(rs,context),leagues,versions,limitations:'Exploratory matched archived comparisons; no causal attribution or independent prospective validation. Missing market/tactical evidence not imputed.'}
}
const api={VERSION,valid,pick,rows,candidates,metrics,summary,compare,scoreReplay,scoreComparison,strictMarket,independentFour,prospective,drawReliability,drawCalibration,report};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySoccerRecovery=api;
})(typeof window!=='undefined'?window:globalThis);
