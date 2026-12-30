const test=require('node:test'),assert=require('node:assert/strict'),D=require('../dashboard/dynamic-parlay.js'),P=require('../dashboard/matchup-parlays.js'),V=require('../dashboard/matchup-board.js'),A=require('./matchup-board.cjs'),GR=require('./matchup-grade-reconcile.cjs'),M=require('../dashboard/market-access.js');
const now=Date.parse('2026-12-19T17:00:00Z'),date='2026-12-20T18:00:00Z',g={id:'g',date,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},fixture={awayId:'a',homeId:'b',date};
function candidate(sport,i,patch={}){
 const nfl=sport==='nfl',metric=nfl?'recYds':'pts',line=nfl?50:15,values=nfl?[105,120,90,110,90,115,80,75,90,40]:[31,35,24,30,25,29,26,20,21,10];
 return {gameId:'g',date,playerId:String(i),teamId:i%2?'a':'b',name:'Player '+i,position:nfl?'WR':'G',metric,...(nfl?{threshold:line}:{line}),direction:'over',label:line+'+ '+metric,hit:9,sample:10,recentHit:5,recentSample:5,matchupInputs:{values,workloads:Array(10).fill(nfl?8:31),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true,datedValues:values.map((value,j)=>({gameId:(i%2?'away':'home')+j,value}))},...patch};
}
function rank(sport,candidates,extra={}){return P.rank({sport,gameId:'g',fixture,candidates,qualityGate:true,dynamicPolicy:true,conservativePolicy:true,...extra})}
function archive(sport,r){return A.archive(sport,g,r,now,{modelVersion:'matchup-v5.2.1-sports-conservative-v2',sportsOnly:true,personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1'})}
for(const sport of ['nfl','nba']){
 test(sport+' qualifies ten without requiring historical games shared across opponents',()=>{
  const pool=Array.from({length:12},(_,i)=>candidate(sport,i+1)),r=rank(sport,pool,{quoteFor:()=>{throw Error('unauthorized quote requested')}});assert.equal(r.legs.length,10);assert.equal(r.dynamicParlay.selectionRule,'qualified-depth-first');assert.ok(D.valid(r.dynamicParlay,r.legs));assert.ok(r.dependencySummary.unresolvedPairs>0);assert.equal(r.dynamicParlay.jointProbability,null);assert.equal(r.dynamicParlay.expectedValue,null);
  const b=archive(sport,r);assert.ok(V.valid(b,sport,g,now));assert.ok(V.valid(M.sportsOnly(b),sport,g,now));assert.equal(b.legs.length,10);assert.ok(b.higherThresholds.length>0);assert.ok(b.higherThresholds.every(p=>p.quote===null&&!b.legs.some(x=>x.key===p.key)));
  const bad={...b,higherThresholds:[{...b.higherThresholds[0],quote:{ask:.2}}]};assert.equal(V.valid(bad,sport,g,now),false);
  for(const size of [7,5,3,2,1,0]){const q=rank(sport,pool.slice(0,size));assert.equal(q.legs.length,size);assert.equal(q.dynamicParlay.legCount,size===1?0:size);}
 });
 test(sport+' excludes uncertain, inconsistent, insufficient and duplicate candidates without padding',()=>{
  const pool=[candidate(sport,1),candidate(sport,2),candidate(sport,3,{questionable:true}),candidate(sport,4,{hit:8}),candidate(sport,5,{sample:6}),candidate(sport,1)];
  const r=rank(sport,pool);assert.equal(r.legs.length,2);assert.ok(r.selectionAudit.selected===2);
  assert.equal(rank(sport,[candidate(sport,1,{injuryVerified:false})]).legs.length,0);
 });
}
test('higher NFL milestones are observed, separately graded and never a price or implied probability',()=>{
 const qb=candidate('nfl',1,{position:'QB',metric:'passYds',threshold:200,label:'200+ passing yards',matchupInputs:{values:[365,370,340,355,280,360,290,340,320,190],workloads:Array(10).fill(35),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true}});
 const wr=candidate('nfl',2),r=rank('nfl',[qb,wr]),b=archive('nfl',r);
 assert.ok(r.higherThresholds.some(p=>p.metric==='passYds'&&p.line===350));assert.ok(r.higherThresholds.some(p=>p.metric==='recYds'&&p.line===100));
 const final={header:{competitions:[{id:'g',date,competitors:g.competitors,status:{type:{completed:true}}}]},boxscore:{players:[{team:{id:'a'},statistics:[{name:'passing',keys:['yds'],athletes:[{athlete:{id:'1',displayName:'Player 1'},stats:['371']}]}]},{team:{id:'b'},statistics:[{name:'receiving',keys:['yds'],athletes:[{athlete:{id:'2',displayName:'Player 2'},stats:['119']}]}]}]}};
 const result=A.grade(b,final,Date.parse(date)+4*3600000);assert.equal(result.legs.length,2);assert.equal(result.higherThresholds.length,b.higherThresholds.length);assert.ok(result.higherThresholds.every(x=>x.status==='hit'&&x.marketSettlement===false));assert.ok(GR.complete(b,result));assert.equal(GR.complete(b,{...result,higherThresholds:[]}),false);
 const merged=GR.merge({...result,higherThresholds:[]},result);assert.deepEqual(merged.higherThresholds,result.higherThresholds);assert.equal(GR.merge(result,{...result,higherThresholds:result.higherThresholds.map(x=>({...x,status:'miss'}))}).higherThresholds[0].status,'hit');
});
test('legacy scope remains separate and provisional status never marks an official hit',()=>{
 const x={closed:true,actual:160,line:160,direction:'over',fresh:true};
 assert.deepEqual(V.liveTargetStatus(x),{status:'Target reached · awaiting final results',cls:'hit'});
 assert.equal(V.liveTargetStatus({...x,fresh:false}).status,'Awaiting live data');assert.equal(V.liveTargetStatus({...x,final:true}).status,'Final stat · grade pending');assert.match(V.liveTargetStatus({...x,grade:'hit'}).status,/Correct/);assert.match(V.liveTargetStatus({...x,direction:'under'}).status,/exceeded/);
 const old= D.select([], {kind:'league',sportsOnly:true});assert.equal(old.policy,D.VERSION);assert.ok(D.valid(old,[]));
});

test('fixed depth policy rejects overlapping player categories and incompatibilities',()=>{
 const pool=Array.from({length:11},(_,i)=>({gameId:'g',playerId:String(i),teamId:i%2?'a':'b',metric:'pts',line:15,direction:'over',confidence:.9,hit:9,sample:10,recentHit:5,recentSample:5,selectionQuality:{passed:true,sample:10,stressHits:9,stressRate:.9}}));
 const same={...pool[0],metric:'pra',line:35},duplicate={...pool[0],line:16};
 const b=D.conservative([same,duplicate,...pool],{compatible:(a,b)=>a.playerId!=='8'&&b.playerId!=='8'});
 assert.equal(b.legCount,10);assert.equal(b.legs.filter(p=>p.playerId==='0').length,1);assert.ok(b.legs.every(p=>p.playerId!=='8'));
});

for(const sport of ['nfl','nba']){
 test(sport+' accepts 8/10 and 4/5 without a second history cutoff, including a single pick',()=>{
  const base=candidate(sport,1),other=candidate(sport,2);
  const withHistory=(values)=>({...base,hit:8,recentHit:4,matchupInputs:{...base.matchupInputs,values,datedValues:values.map((value,i)=>({gameId:'away'+i,value}))}});
  // Baltimore receiver's 50-yard sample, and equivalent basketball evidence.
  const values=sport==='nfl'?[104,110,97,74,6,0,137,66,53,118]:[20,24,30,22,12,8,25,26,22,24];
  const pick=withHistory(values),single=rank(sport,[pick]),card=rank(sport,[pick,other]);
  assert.equal(single.legs.length,1);assert.equal(single.dynamicParlay.legCount,0);
  assert.equal(card.dynamicParlay.legCount,2);assert.equal(card.dynamicParlay.thresholds.historical,null);
  assert.equal(card.dynamicParlay.qualifiedCandidates,2);assert.equal(card.dynamicParlay.policy,'matchup-conservative-v2');
  assert.ok(V.valid(M.sportsOnly(archive(sport,card)),sport,g,now));
  assert.ok(!D.valid({...card.dynamicParlay,thresholds:{...card.dynamicParlay.thresholds,historical:.85}},card.legs));
  const p=card.legs.find(x=>x.playerId==='1');
  assert.equal(D.conservativeEligible({...p,recentHit:3}),false);
  assert.equal(D.conservativeEligible({...p,confidence:.67}),false);
  assert.equal(D.conservativeEligible({...p,selectionQuality:{...p.selectionQuality,stressHits:7,stressRate:.7}}),false);
  assert.equal(D.conservativeEligible({...p,hit:11}),false);
  assert.equal(D.conservativeEligible({...p,questionable:true}),false);
  assert.equal(rank(sport,[{...pick,hit:6,matchupInputs:{...pick.matchupInputs,values:[...values.slice(0,8),0,0]}}]).legs.length,0);
 });
 test(sport+' preserves historical matchup validation and distinguishes the new selection policy',()=>{
  const card=archive(sport,rank(sport,[candidate(sport,1),candidate(sport,2)]));
  const legacy={...card,modelVersion:'matchup-v5.1-sports-conservative-v1',dynamicParlay:{...card.dynamicParlay,policy:'matchup-conservative-v1',thresholds:{...card.dynamicParlay.thresholds,historical:.85}}};
  assert.ok(V.valid(legacy,sport,g,now));assert.ok(V.valid(card,sport,g,now));
  assert.equal(V.valid({...legacy,legs:legacy.legs.map(p=>({...p,hit:8}))},sport,g,now),false);
  assert.equal(V.valid({...card,dynamicParlay:legacy.dynamicParlay},sport,g,now),false);
  assert.equal(V.latest([legacy,{...card,capturedAt:new Date(now+1000).toISOString()}],sport,g,now+1000).modelVersion,card.modelVersion);
 });
}

test('matchup display reports screened, eligible and selected separately and does not invent a percentage',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const render=require('node:vm').runInNewContext(html.slice(html.indexOf('function qualityNote('),html.indexOf('function closedBasketballHTML('))+';dynamicMatchupNote',{esc:String});
 const card=archive('nfl',rank('nfl',[candidate('nfl',1),candidate('nfl',2)]));
 const note=render({...card,selectionAudit:{qualified:14},dynamicParlay:{...card.dynamicParlay,qualifiedCandidates:5}});
 assert.match(note,/14 screened · 5 eligible · 2 selected/);
 assert.doesNotMatch(note,/historical consistency filter|85%|NaN|0%/);
 assert.match(render(archive('nfl',rank('nfl',[candidate('nfl',1)]))),/One individual pick/);
});

test('two individually eligible 8/10 picks that hit together only 6/10 times cannot form a card',()=>{
 function history(id,misses){
  const p=candidate('nfl',id),values=Array.from({length:10},(_,n)=>misses.includes(n)?10:90);
  return {...p,hit:8,recentHit:4,matchupInputs:{...p.matchupInputs,values,datedValues:values.map((value,i)=>({gameId:'game'+i,value}))}};
 }
 const r=rank('nfl',[history(1,[0,6]),history(3,[1,7])]);
 assert.equal(r.dynamicParlay.qualifiedCandidates,2);assert.equal(r.dynamicParlay.legCount,0);assert.equal(r.legs.length,1);
});

test('pregame summary shows matchup projection and recent performance while retaining the detailed factors',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const render=require('node:vm').runInNewContext(html.slice(html.indexOf('function premiumParlayLeg('),html.indexOf('function higherThresholdPanel('))+';premiumParlayLeg',{esc:String,playerPortrait:()=>'',liveLegActual:()=>null});
 const p=archive('nfl',rank('nfl',[candidate('nfl',1)])).legs[0];
 const card=render({...p,reason:['Adaptive offensive factors']},0,null,null,'nfl',g,false);
 assert.match(card,/Projected [\d.]+ receiving yards · Hit in 5 of the last 5 games/);
 assert.match(card,/Detailed tactical analysis.*Adaptive offensive factors/);
 assert.match(card,/Locks at kickoff/);
});

test('matchup refresh picks the latest verified pregame record across Pages and main, preserving freshness and fixture checks',async()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 const src=html.slice(html.indexOf('async function matchupLedgerRows('),html.indexOf('function liveLegActual('));
 const game={...g,id:'12345'},base=archive('nfl',rank('nfl',[candidate('nfl',1),candidate('nfl',2)]));
 const old=JSON.parse(JSON.stringify(base).replaceAll('"g:', '"12345:').replaceAll('"gameId":"g"', '"gameId":"12345"'));
 const latest={...old,id:'updated',capturedAt:new Date(now+1000).toISOString()};
 const load=async(site,main,at=now+2000)=>{
  const boards=new Map(),vm=require('node:vm');
  const run=vm.runInNewContext(src+';loadMatchupParlays',{window:{CurrentscyMatchupBoard:V},matchupParlayBoards:boards,
   parlayKey:()=>game.id,parlayIsVisible:()=>false,isCompletedGame:()=>false,AbortSignal,Date:class extends Date{static now(){return at}},
   fetch:async url=>{const body=url.startsWith('./')?site:main;if(!body)throw Error('offline');return {ok:true,json:async()=>url.includes('research-predictions')?[]:body}}});
  await run('nfl',game);return boards.get(game.id);
 };
 assert.equal((await load([old],[latest])).board.id,latest.id);
 assert.equal((await load([latest],[old])).board.id,latest.id);
 assert.equal((await load(null,[latest])).board.id,latest.id);
 assert.equal((await load([old],null)).board.id,old.id);
 for(const bad of [{awayId:'z'},{gameId:'99'},{capturedAt:new Date(now+9000).toISOString()},{personnelVerified:false},{kickoff:'2026-12-25T18:00Z'}]){
  assert.equal((await load([old],[{...latest,...bad}])).board.id,old.id);
 }
 assert.equal((await load([old],[latest],now+96*60000)).status,'error');
});

const League=require('./league-matchups.cjs');
const leagueAt=Date.parse(date)-3*3600000;
function leagueSlate(sport,n=4,patch={}){
 const scheduled=[],verified=new Map();
 for(let j=1;j<=n;j++){
  const game={...g,id:String(100+j)},scale=sport==='nfl'?5:1;
  const primary=candidate(sport,j,{gameId:game.id,threshold:10*scale,line:10*scale,label:(10*scale)+'+ test stat',hit:8,
    matchupInputs:{values:[12,12,13,11,10,10,10,11,8,6].map(v=>v*scale),workloads:Array(10).fill(5),opponentAllowed:128,opponentBaseline:100,opponentGames:10,available:true},...patch});
  const safe={...primary,playerId:'other'+j,threshold:5*scale,line:5*scale,hit:10};
  const opts={sport,gameId:game.id,fixture,candidates:[safe,primary],qualityGate:true,dynamicPolicy:true,conservativePolicy:true,quoteFor:()=>{throw Error('no market inputs')}};
  const r=P.rank(opts),pool=P.rank({...opts,leaguePoolOnly:true}).leaguePool;
  const board=A.archive(sport,game,r,leagueAt,{modelVersion:'matchup-v5.2.1-sports-conservative-v2',sportsOnly:true,personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1'});
  scheduled.push(game);verified.set(game.id,{board,pool});
 }
 return {scheduled,verified};
}
for(const sport of ['nfl','nba']){
 test(sport+' league favors a contextual single rather than padding with 8/10 legs',()=>{
  const {scheduled,verified}=leagueSlate(sport,12);
  const b=League.capture(sport,scheduled,verified,leagueAt);
  assert.equal(b.picks.length,10);assert.equal(b.legs.length,1);
  assert.equal(new Set(b.legs.map(x=>x.gameId)).size,1);
  assert.ok(b.legs.every(p=>p.hit===8&&p.lift>0&&p.projected>p.mean));
  assert.ok(b.legs.every(p=>p.playerId.indexOf('other')<0));
  const dirty=leagueSlate(sport,12,{market:{ask:.1},quote:{ask:.4},score:900,priceAdjustment:3});
  assert.deepEqual(League.capture(sport,dirty.scheduled,dirty.verified,leagueAt),b);
  assert.deepEqual(League.capture(sport,[...scheduled].reverse(),verified,leagueAt),b);
  assert.ok(!/"(?:ask|ticker|quote|priceAdjustment|market|matchupInputs)"\s*:/i.test(JSON.stringify(b)));
 });
 test(sport+' league excludes trivial, neutral, adverse and unverified legs without padding',()=>{
  const {scheduled,verified}=leagueSlate(sport,3),first=verified.get('101');
  const main=first.pool.find(p=>p.hit===8);
  for(const ratio of [1,1.00001,.99]){
   const q=League.project({...main,context:{...main.context,projectedMean:main.mean||main.matchupInputs.values.reduce((a,b)=>a+b,0)/10*ratio,opponent:ratio-1}});
   assert.ok(!q||q.dynamic===null);
  }
  assert.equal(League.project({...main,questionable:true}),null);
  assert.equal(League.project({...main,injuryVerified:false}),null);
  assert.equal(League.project({...main,selectionQuality:{...main.selectionQuality,passed:false}}),null);
  verified.get('102').board.personnelVerified=false;verified.get('103').board.kickoff='invalid';
  const only=League.capture(sport,scheduled,verified,leagueAt);
  assert.equal(only.games.length,1);assert.equal(only.legs.length,1);assert.ok(only.picks.length);
  assert.equal(League.capture(sport,scheduled,verified,Date.parse(date)),null);
  assert.equal(League.capture(sport,[{...scheduled[0],started:true},...scheduled.slice(1)],verified,leagueAt),null);
 });
}
test('the same-game pool is unchanged and the league tests whole stats for unders and overs',()=>{
 const input={...candidate('nba',1),metric:'threes',line:1,hit:8,recentHit:4,direction:'under',
  matchupInputs:{values:[1,0,0,0,0,0,0,0,1,0],workloads:Array(10).fill(20),opponentAllowed:91,opponentBaseline:100,opponentGames:10,available:true}};
 const original=rank('nba',[input]);
 const pool=rank('nba',[input],{leaguePoolOnly:true}).leaguePool;
 assert.deepEqual(rank('nba',[input]),original);
 const q=League.project(pool[0]);assert.equal(q.adjustedHits,8);assert.equal(q.stressHits,8);assert.equal(q.hit,8);
 const misleading={...pool[0],hit:7,matchupInputs:{...input.matchupInputs,values:[1,0,0,0,0,0,0,1,1,0]},context:{...pool[0].context,projectedMean:.29}};
 assert.equal(League.project(misleading),null);
});
test('league archives preserve the opening record, lock before first start and grade each unique target once',()=>{
 const {scheduled,verified}=leagueSlate('nfl',3);
 const opening=League.capture('nfl',scheduled,verified,leagueAt);
 assert.equal(League.capture('nfl',scheduled,verified,leagueAt+1,[opening]),null);
 const update=League.capture('nfl',scheduled,verified,Date.parse(date)-3600000,[opening]);
 assert.equal(update.phase,'pregame');assert.notEqual(opening.id,update.id);
 assert.equal(League.capture('nfl',scheduled,verified,Date.parse(date)-1,[opening,update]),null);
 const [game]=League.settlementBoards(update);
 assert.equal(game.legs.length,new Set(game.legs.map(p=>p.key)).size);
 const f={header:{competitions:[{id:'101',date,competitors:g.competitors,status:{type:{completed:true}}}]},boxscore:{players:[{team:{id:'a'},statistics:[{name:'receiving',keys:['yds'],athletes:[{athlete:{id:'1',displayName:'Player 1'},stats:['55']}]}]}]}};
 const grade=A.grade(game,f,Date.parse(date)+4*3600000);
 assert.equal(grade.legs.find(x=>x.key==='101:1:recYds:50:over').status,'hit');
 assert.equal(A.grade(game,f,leagueAt),null);
});
test('league display rejects future, wrong-day, duplicate and mismatched records',()=>{
 const html=require('node:fs').readFileSync(require.resolve('../index.html'),'utf8');
 const validate=require('node:vm').runInNewContext(html.slice(html.indexOf('function leagueEditionValid('),html.indexOf('function leagueState('))+';leagueEditionValid',
  {pacificDay:require('../dashboard/basketball-picks.js').ptDay,window:{CurrentscyDynamicParlay:D}});
 const {scheduled,verified}=leagueSlate('nba',3),b=League.capture('nba',scheduled,verified,leagueAt);
 assert.ok(validate(b,'nba',b.day,leagueAt));assert.ok(!validate(b,'nba',b.day,leagueAt-1));
 assert.ok(!validate(b,'nba','20261221',leagueAt));assert.ok(!validate(b,'nfl',b.day,leagueAt));
 for(const patch of [{legs:[b.legs[0],b.legs[0]]},{legs:[]},{picks:[{...b.picks[0],teamId:'wrong'}]},{legs:b.legs.map(p=>({...p,projected:p.mean}))}])assert.ok(!validate({...b,...patch},'nba',b.day,leagueAt));
});

test('identical whole-stat margins survive the same adverse scenario in either direction',()=>{
 for(const [direction,line,allowed,values] of [
  ['over',4,110,[5,5,5,5,4,4,4,4,3,3]],['under',5,90,[3,3,3,3,4,4,4,4,5,5]]
 ]){
  const c=candidate('nba',1,{line,direction,metric:'ast',hit:8,recentHit:5,matchupInputs:{values,workloads:Array(10).fill(25),opponentAllowed:allowed,opponentBaseline:100,opponentGames:10,available:true}});
  const q=rank('nba',[c],{leaguePoolOnly:true}).leaguePool;
  assert.equal(q.length,1);assert.equal(q[0].context.adjustedHits,8);assert.equal(q[0].selectionQuality.stressHits,8);
  assert.equal(League.project(q[0]).stressHits,8);
 }
});
test('new editions preserve prior version captures without permitting post-start changes',()=>{
 const {scheduled,verified}=leagueSlate('nfl',2),near=Date.parse(date)-45*60000;
 const b=League.capture('nfl',scheduled,verified,near);
 const prior={...b,id:b.id.slice(0,-3),policy:'league-matchups-v1'};
 assert.equal(League.capture('nfl',scheduled,verified,near+1,[prior]).policy,League.POLICY);
 assert.equal(League.capture('nfl',scheduled,verified,near+1,[prior,b]),null);
 assert.equal(League.capture('nfl',scheduled,verified,Date.parse(date),[prior]),null);
});

test('a full card favors ten players over two exposures when both qualify',()=>{
 const pool=Array.from({length:10},(_,i)=>candidate('nba',i+1));
 pool.push({...pool[0],metric:'reb',label:'15+ rebounds'});
 const r=rank('nba',pool);
 assert.equal(r.legs.length,10);
 assert.equal(new Set(r.legs.map(x=>x.playerId)).size,10);
 assert.equal(rank('nba',[pool[0],pool.at(-1)]).legs.length,2);
});
test('pregame range includes the tails and a perfect sample stays below certainty',()=>{
 const p=candidate('nfl',1);
 p.matchupInputs.values=[300,110,100,90,80,70,60,55,51];
 const q=P.evaluate(p,'nfl');
 assert.deepEqual(q.distribution,{sample:9,low:51,q1:60,median:80,q3:100,high:300});
 assert.equal(q.adjustedHits,9);
 assert.ok(q.score<1&&!q.calibrated);
 delete p.matchupInputs.opponentGames;
 assert.equal(P.evaluate(p,'nfl'),null);
});
test('return participation and balanced final receptions can resolve a missing row but never a partial box',()=>{
 const p={key:'g:p:receptions:3:under',playerId:'p',teamId:'a',line:3,metric:'receptions',direction:'under'};
 const b={id:'b',kickoff:date,gameId:'g',sport:'nfl',awayId:'a',homeId:'b',legs:[p]};
 const row=(id,stats)=>({athlete:{id,displayName:'Player '+id},stats:[stats]});
 const stats=[{name:'kickReturns',labels:['NO'],athletes:[row('p','2')]},
  {name:'passing',labels:['C/ATT'],athletes:[row('qb','17/28')]},
  {name:'receiving',labels:['REC'],athletes:[3,3,2,2,2,1,2,2].map((n,i)=>row('r'+i,String(n)))}];
 const receipt={header:{competitions:[{...g,status:{type:{completed:true}}}]},boxscore:{teams:[{team:{id:'a'},statistics:[{name:'completionAttempts',displayValue:'17-28'}]}],players:[{team:{id:'a'},statistics:stats}]}};
 const grade=x=>A.grade(b,x,Date.parse(date)+4*3600000)?.legs[0];
 assert.equal(grade(receipt).actual,0);
 assert.equal(grade(receipt).status,'hit');
 assert.equal(grade(receipt).reconciliation.credited,17);
 for(const edit of [s=>s[0].athletes[0].dnp=true,s=>s[0].athletes[0].stats=['0'],s=>s[1].athletes[0].stats=['16/28'],s=>s[2].athletes.pop(),s=>s[2].athletes.push(row('p','—')),s=>s[2].athletes[0].athlete.id='r1']){
  const x=structuredClone(receipt);edit(x.boxscore.players[0].statistics);
  assert.equal(grade(x).status,'unverified');
 }
 const live=structuredClone(receipt);live.header.competitions[0].status.type.completed=false;
 assert.equal(grade(live),undefined);
 const partial=structuredClone(receipt);partial.boxscore.teams=[];
 assert.equal(grade(partial).status,'unverified');
 p.direction='over';assert.equal(grade(receipt).status,'miss');
 p.metric='recYds';assert.equal(grade(receipt).status,'unverified');
});

