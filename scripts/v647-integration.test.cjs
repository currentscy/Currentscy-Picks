'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),I=require('../ai-core/player-intelligence-v647.js'),S=require('../ai-core/sharp-money-v2.js'),D=require('../dashboard/dynamic-parlay.js'),A=require('../dashboard/market-access.js'),P=require('../dashboard/matchup-parlays.js'),M=require('./matchup-board.cjs'),V=require('../dashboard/matchup-board.js'),AV=require('./v647-performance.cjs'),UI=require('../dashboard/v647-dashboard.js');
const now=Date.parse('2026-12-01T12:00:00Z'),date=new Date(now+3600000).toISOString(),iso=t=>new Date(t).toISOString();
function row(i,opts={}){
 const p={gameId:'g',date,playerId:'p'+i,teamId:'a',name:'Player '+i,metric:'pts',line:15,direction:'over',position:'G',hit:9,sample:10,recentHit:5,recentSample:5,confidence:.9,selectionQuality:{passed:true,sample:10,stressHits:9,stressRate:.9},...opts};
 return p;
}
function forecast(p,base=.78,enhanced=.94,stress=.90){
 const out=v=>p.direction==='under'?{yes:1-v,no:v,push:0}:{yes:v,no:1-v,push:0};
 return {version:I.VERSION,sport:'nba',metric:p.metric,line:p.line,direction:p.direction,mode:'threshold',method:'bounded-context-replay',gameId:p.gameId,kickoff:p.date,capturedAt:iso(now),sample:10,availabilityVerified:true,roleStable:true,contextVerified:true,baselineProbability:base,enhancedProbability:enhanced,stressProbability:stress,estimatedEdge:enhanced-base,historicalInterval:[.55,.99],baseline:out(base),enhanced:out(enhanced),elite:{stars:0,status:'awaiting prospective validation'}};
}
test('V2 qualifies a single only on robust independent model improvement; malformed and future estimates fail',()=>{
 const p=row(1),x=forecast(p);p.intelligence=x;const b=D.sharpV2([p],{kind:'matchup',now});
 assert.equal(b.status,'research-ready');assert.equal(b.legCount,1);assert.equal(b.policy,S.VERSION);assert.ok(D.valid(b,b.legs));assert.equal(b.elite.stars,0);
 for(const bad of [{...x,estimatedEdge:.99},{...x,enhanced:{yes:.99,no:.99,push:0}},{...x,capturedAt:iso(now+1)},{...x,historicalInterval:{}},{...x,stressProbability:.7}]){
  const d=D.sharpV2([{...p,intelligence:bad}],{kind:'matchup',now});assert.notEqual(d.status,'research-ready');assert.equal(d.elite.stars,0);
 }
 assert.equal(D.valid({...b,jointModel:{...b.jointModel,enhanced:{lower:.99,upper:.99,estimate:.99}}},b.legs),false);
});
test('uncertain dependence uses bounds, paired histories positive and negative yields different estimates; no independence assumption',()=>{
 const a=forecast(row(1)),b=forecast(row(2),.75,.95,.92),unknown=S.jointModel([a,b]);
 assert.equal(unknown.enhanced.estimate,null);assert.ok(Math.abs(unknown.enhanced.lower-.89)<1e-8);assert.equal(unknown.enhanced.upper,.94);
 const pos=S.jointModel([a,b],[5,1,1,13]),neg=S.jointModel([a,b],[1,8,8,3]);
 assert.ok(pos.correlations[0].phi>0&&neg.correlations[0].phi<0);assert.ok(pos.enhanced.estimate>neg.enhanced.estimate);
 assert.equal(S.jointModel([a,b],[0,0,0,10]).enhanced.estimate,null);
});
test('same-player related categories can use paired samples but mismatched dates or repeated thresholds cannot',()=>{
 const p=row(1),q=row(1,{metric:'ast',line:3}),dates=Array.from({length:10},(_,i)=>({gameId:'past'+i,date:iso(now-(i+2)*86400000)}));
 const a={...p,intelligence:forecast(p),history:dates.map((r,i)=>({...r,value:i===0?12:20}))},b={...q,intelligence:forecast(q),history:dates.map((r,i)=>({...r,value:i===0?1:6}))};
 assert.deepEqual(S.countsFor([a,b],p=>p.history,now),[1,0,0,9]);
 assert.equal(S.countsFor([a,{...b,history:b.history.map(r=>({...r,date:iso(Date.parse(r.date)+1)}))}],p=>p.history,now),null);
 const c=D.sharpV2([a,b],{kind:'matchup',now,historyFor:p=>p.history});assert.ok(D.valid(c,c.legs));
 const repeated=D.sharpV2([a,{...a,line:16,intelligence:{...a.intelligence,line:16}}],{kind:'matchup',now,historyFor:p=>p.history});assert.equal(repeated.legCount,1);
});
test('V2 can select a high-reliability double when combined conservative improvement is stronger without forced minimum',()=>{
 const a=row(1,{gameId:'g1'}),b=row(2,{gameId:'g2'});a.intelligence=forecast(a,.91,.98,.96);b.intelligence=forecast(b,.72,.98,.96);
 const card=D.sharpV2([a,b],{kind:'league',now}); // strongest single may have more edge; equal rank uses edge as tie breaker
 assert.ok(D.valid(card,card.legs));assert.ok(card.viableSizes.includes(2));assert.ok(card.legCount<=2);
 const a2=row(3,{gameId:'g3'}),b2=row(4,{gameId:'g4'});a2.intelligence=forecast(a2,.94,.99,.97);b2.intelligence=forecast(b2,.75,.98,.95);
 const d=D.sharpV2([a2,b2],{kind:'league',now});assert.equal(d.legCount,2);assert.ok(D.valid(d,d.legs));
});
test('ordinary research preserves verified singles, no market dependency or fabricated stars',()=>{
 const p=row(1);p.intelligence=forecast(p,.86,.87,.84);
 const clean=D.sharpV2([p],{kind:'matchup',now}),dirty=D.sharpV2([{...p,market:{ask:.99},quote:{ticker:'KXTEST',ask:.01},marketProbability:.99,priceGap:.99}],{kind:'matchup',now});
 assert.equal(clean.status,'ordinary-research');assert.equal(clean.legCount,1);assert.equal(clean.elite.stars,0);assert.deepEqual(clean,dirty);assert.ok(D.valid(A.sportsOnly(clean),A.sportsOnly(clean).legs));
 assert.equal(D.sharpV2([{...p,questionable:true}],{kind:'matchup',now}).legCount,0);
});
test('archived V2 matchup validates, settles and contributes only first official evidence; prior records unchanged',()=>{
 const g={id:'g',date,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},fixture={awayId:'a',homeId:'b',date};
 const values=[35,31,28,24,27,29,26,29,28,23],p=row(1,{hit:10,matchupInputs:{values,datedValues:values.map((value,i)=>({gameId:'old'+i,date:iso(now-(i+2)*86400000),value})),workloads:Array(10).fill(30),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true}});
 const ranked=P.rank({sport:'nba',gameId:'g',fixture,candidates:[p],qualityGate:true,dynamicPolicy:true,conservativePolicy:true,sharpPolicy:true,sharpV2:true,now,quoteFor:()=>{throw Error('market access')}});
 const b=M.archive('nba',g,ranked,now,{modelVersion:'matchup-sharp-money-v2',sportsOnly:true,personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1',intelligenceCandidates:[p],intelligenceTeams:new Map()});
 assert.ok(V.valid(b,'nba',g,now));assert.ok(V.valid(A.sportsOnly(b),'nba',g,now));assert.ok(b.legs[0].intelligence);
 const end=Date.parse(date)+4*3600000,final={header:{competitions:[{id:'g',date,competitors:g.competitors,status:{type:{completed:true}}}]},boxscore:{players:[{team:{id:'a'},statistics:[{labels:['MIN','PTS'],athletes:[{athlete:{id:'p1',displayName:'Player 1'},stats:['30','25']}]}]}]}};
 const r=M.grade(b,final,end),original=JSON.stringify(b),report=AV.build([b,b],[r,r],[],[],end);
 assert.equal(report.sports.nba.n,1);assert.equal(report.sports.nba.hits,1);assert.equal(JSON.stringify(b),original);
 const Q=require('./dynamic-parlay-audit.cjs'),fs=require('node:fs'),path=require('node:path'),root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dynamic-v2-'));
 try{
  const save=(parts,value)=>{const f=path.join(root,...parts);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify(value));};
  assert.ok(Q.validMatchup(b,'nba',end));assert.equal(Q.validMatchup({...b,sportsOnly:false},'nba',end),false);
  save(['matchup-decisions','predictions','nba','first.json'],[b]);save(['matchup-decisions','results','nba','first.json'],[r]);
  // Duplicate archive across files must not count twice.
  save(['matchup-decisions','predictions','nba','duplicate.json'],[b]);save(['matchup-decisions','results','nba','duplicate.json'],[r]);
  const league=D.sharpV2([{...p,intelligence:forecast(p)}],{kind:'league',now}),games=[{gameId:'g',kickoff:date,awayId:'a',homeId:'b'}],card={policy:'league-matchups-v3',id:'day-opening',sport:'nba',capturedAt:iso(now),firstStart:date,games,legs:league.legs,sharpSelection:D.summary(league)};
  save(['matchup-decisions','league-predictions','nba','day.json'],[card]);save(['matchup-decisions','league-results','nba','day.json'],[{id:[card.id,card.capturedAt,'g'].join('|'),sport:'nba',gameId:'g',legs:r.legs}]);
  const audit=Q.build(root,end),actual=Object.values(audit.groups).find(x=>x.scope==='matchup:nba:sharp-money-v2'),context=Object.values(audit.groups).find(x=>x.scope==='context-league:nba:sharp-money-v2');
  assert.equal(actual.boards,1);assert.equal(actual.gradedLegs,1);assert.equal(actual.hitLegs,1);assert.equal(actual.allCorrectBoards,1);assert.equal(context.boards,1);assert.equal(context.hitLegs,1);
  assert.ok(Object.values(audit.groups).every(x=>!x.scope.endsWith('sharp-money-v1')));
  save(['matchup-decisions','results','nba','duplicate.json'],[{...r,legs:r.legs.map(q=>({...q,actual:1,status:'miss'}))}]);const conflicted=Object.values(Q.build(root,end).groups).find(x=>x.scope==='matchup:nba:sharp-money-v2');assert.equal(conflicted.boards,1);assert.equal(conflicted.gradedLegs,0);
 }finally{fs.rmSync(root,{recursive:true,force:true});}

 const tagged={...b,legs:b.legs.map(p=>({...p,roleEvidence:{policy:'matched-workload-role-v1',sport:'nba',gameId:b.gameId,kickoff:b.kickoff,playerId:String(p.playerId),teamId:String(p.teamId),sample:10,trend:'stable',stable:true,changed:false}}))};
 const cohort=AV.build([tagged],[r],[],[],end).roleOutcomes;assert.ok(Object.values(cohort).some(x=>x.n===1&&x.hits===1));
 const mismatched={...tagged,legs:tagged.legs.map(p=>({...p,roleEvidence:{...p.roleEvidence,playerId:'different'}}))};
 assert.deepEqual(AV.build([mismatched],[r],[],[],end).roleOutcomes,{});
 assert.equal(AV.build([b],[{...r,source:'unverified'}],[],[],end).sports.nba,undefined);
 assert.equal(AV.build([b],[{...r,legs:r.legs.map(q=>({...q,actual:1}))}],[],[],end).sports.nba,undefined);
 assert.match(UI.performance(report,'nba'),/Settled observations/);assert.match(UI.card(b.dynamicParlay),/Conservative research only/);
});
test('adaptive updates are withheld on unvalidated, stale and insufficient evidence; validated reductions preserve YES/NO complement',()=>{
 const p=row(1),rows=Array.from({length:10},(_,i)=>({gameId:'old'+i,date:iso(now-(i+2)*86400000),value:i<8?25:13})),input={sport:'nba',metric:'pts',line:15,gameId:p.gameId,kickoff:date,now,rows,availabilityVerified:true,contextMultiplier:1.1};
 const base=I.analyze(input);assert.equal(I.analyze({...input,adaptive:{version:'v647-performance-v1',generatedAt:iso(now),adaptive:{}}}).method,base.method);
 const proof={n:100,hits:80,brier:.15,logLoss:.4,ece:.03},report={version:'v647-performance-v1',generatedAt:iso(now),adaptive:{'nba|pts':{weight:.9,through:iso(now-1),train:proof,validation:proof,test:proof,incumbent:Array(3).fill({n:100,brier:.16,logLoss:.42,ece:.04})}}};
 const yes=I.analyze({...input,adaptive:report}),no=I.analyze({...input,direction:'under',adaptive:report});assert.equal(yes.method,'bounded-context-replay-adaptive-v1');assert.ok(Math.abs(yes.enhancedProbability+no.enhancedProbability-1)<1e-9);assert.equal(yes.elite.stars,0);
 assert.equal(I.analyze({...input,adaptive:{...report,generatedAt:iso(now-73*3600000)}}).method,base.method);assert.equal(AV.propose([]),null);
});
test('bounded statistical search regression and HTML display avoids fake probabilities',()=>{
 const pool=Array.from({length:1000},(_,i)=>{const p=row(i,{gameId:'g'+i});return {...p,intelligence:forecast(p,.75,.96,.92)}});
 const start=performance.now(),d=D.sharpV2(pool,{kind:'league',now});assert.ok(performance.now()-start<4000);assert.ok(D.valid(d,d.legs));assert.doesNotMatch(UI.card(d),/NaN|Infinity/);
});

function milestoneBoard(sport,change=()=>{},research=false){
 const nfl=sport==='nfl',g={id:'g',date,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},fixture={awayId:'a',homeId:'b',date};
 const values=nfl?[105,120,90,110,90,115,80,75,90,40]:[31,35,24,30,25,29,26,20,21,10];
 const p=row(1,{...(nfl?{metric:'recYds',position:'WR',line:50,threshold:50}:{hit:9}),matchupInputs:{values,datedValues:values.map((value,i)=>({gameId:'old'+i,date:iso(now-(i+2)*86400000),value})),workloads:Array(10).fill(nfl?8:30),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true}});
 change(p);
 const ranked=P.rank({sport,gameId:'g',fixture,candidates:[p],qualityGate:true,dynamicPolicy:true,conservativePolicy:true,sharpPolicy:true,sharpV2:true,now});
 const board=M.archive(sport,g,ranked,now,{...(research?{researchOnly:true,researchStage:'pregame',modelVersion:'matchup-sharp-money-research-v2'}:{modelVersion:'matchup-sharp-money-v2',sportsOnly:true}),personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1',intelligenceCandidates:[p],intelligenceTeams:new Map()});
 assert.ok((research?V.researchValid:V.valid)(board,sport,g,now));
 return {board,g};
}
for(const sport of ['nfl','nba'])test(sport+' higher targets use exact dated histories, separate evidence and V2 checkpoints',()=>{
 const {board}=milestoneBoard(sport),p=board.higherThresholds[0],x=p.intelligence;
 assert.equal(x.line,p.line);assert.ok(x.line>board.legs[0].line);assert.equal(x.playerId,p.playerId);
 assert.ok(Math.abs(x.baselineProbability-(p.hit+.5)/(p.sample+1))<1e-9);
 assert.equal(x.elite.stars,0);assert.match(I.groupKey(x),/higher-threshold$/);assert.equal(x.milestones,undefined);
 const check=milestoneBoard(sport,undefined,true).board;
 assert.deepEqual(check.higherThresholds,board.higherThresholds);assert.equal(check.dynamicParlay.policy,S.VERSION);
 assert.ok(check.legs[0].intelligence);
 const bad=milestoneBoard(sport,p=>{p.matchupInputs.datedValues[0].date=date}).board;
 assert.equal(bad.higherThresholds[0].intelligence,null);
});
test('paired report uses first model capture even after a legacy board and isolates higher outcomes',()=>{
 const {board:b}=milestoneBoard('nba'),hi=b.higherThresholds[0],end=Date.parse(date)+3600000;
 const grade=p=>({key:p.key,status:25>=p.line?'hit':'miss',actual:25,observedAt:iso(end),marketSettlement:false});
 const result={id:b.id,sport:b.sport,gameId:b.gameId,source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=g',observedAt:iso(end),legs:b.legs.map(grade),higherThresholds:[grade(hi)]};
 const legacy={...b,id:'first',intelligenceVersion:undefined,modelVersion:'matchup-v5.1-sports',capturedAt:iso(now-1000),dynamicParlay:{...b.dynamicParlay,capturedAt:iso(now-1000)}};
 const report=AV.build([legacy,b,b],[result,result],[],[],end);
 assert.equal(report.paired.nba.standard.n,1);assert.equal(report.paired.nba.higher.n,1);assert.equal(report.sports.nba.n,1);
 assert.equal(report.paired.nba.higher.enhancedBrier,(hi.intelligence.enhancedProbability-Number(25>=hi.line))**2);
 assert.match(UI.performance(report,'nba'),/Higher milestones.*Enhanced Brier/);
 for(const wrong of [{...result,higherThresholds:[grade(hi),grade(hi)]},{...result,higherThresholds:[{...grade(hi),observedAt:date}]}]){
  assert.equal(AV.build([b],[wrong],[],[],end).paired.nba.higher.n,0);
 }
});
test('mobile milestone panel distinguishes history from forecasts and rejects copied or malformed estimates',()=>{
 const {board,g}=milestoneBoard('nfl'),p=board.higherThresholds[0],x=p.intelligence;
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const source=html.slice(html.indexOf('function independentPlayerIntelligence('),html.indexOf('function independentAdvancedPanel('));
 const render=require('node:vm').runInNewContext(source+';higherThresholdPanel',{esc:String,CurrentscyPlayerIntelligence:I,CurrentscySharpMoneyV2:S,Date:class extends Date{static now(){return now}},parlayKey:()=>1,matchupParlayBoards:new Map([[1,{status:'ready',board}]]),isCompletedGame:()=>false,liveLegActual:()=>null,playerPortrait:()=>''});
 const draw=()=>render({id:'nfl'},g);
 assert.match(draw(),/Enhanced estimate.*Model evidence.*Independent baseline.*modeled difference/);
 assert.doesNotMatch(draw(),/★|NaN|History only|model equivalent|¢/);
 for(const bad of [undefined,board.legs[0].intelligence,{...x,playerId:'other'},{...x,capturedAt:iso(now-5)},{...x,estimatedEdge:.99},{...x,baselineProbability:NaN}]){
  p.intelligence=bad;assert.match(draw(),/History only/);assert.doesNotMatch(draw(),/★|model equivalent/);
 }
});
