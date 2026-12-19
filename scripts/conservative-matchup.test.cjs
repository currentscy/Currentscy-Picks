const test=require('node:test'),assert=require('node:assert/strict'),D=require('../dynamic-parlay.js'),P=require('../matchup-parlays.js'),V=require('../matchup-board.js'),A=require('./matchup-board.cjs'),GR=require('./matchup-grade-reconcile.cjs'),M=require('../market-access.js');
const now=Date.parse('2026-12-19T17:00:00Z'),date='2026-12-20T18:00:00Z',g={id:'g',date,competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]},fixture={awayId:'a',homeId:'b',date};
function candidate(sport,i,patch={}){
 const nfl=sport==='nfl',metric=nfl?'recYds':'pts',line=nfl?50:15,values=nfl?[105,120,90,110,90,115,80,75,90,40]:[31,35,24,30,25,29,26,20,21,10];
 return {gameId:'g',date,playerId:String(i),teamId:i%2?'a':'b',name:'Player '+i,position:nfl?'WR':'G',metric,...(nfl?{threshold:line}:{line}),direction:'over',label:line+'+ '+metric,hit:9,sample:10,recentHit:5,recentSample:5,matchupInputs:{values,workloads:Array(10).fill(nfl?8:31),opponentAllowed:100,opponentBaseline:100,opponentGames:10,available:true,datedValues:values.map((value,j)=>({gameId:(i%2?'away':'home')+j,value}))},...patch};
}
function rank(sport,candidates,extra={}){return P.rank({sport,gameId:'g',fixture,candidates,qualityGate:true,dynamicPolicy:true,conservativePolicy:true,...extra})}
function archive(sport,r){return A.archive(sport,g,r,now,{modelVersion:'matchup-v5.1-sports-conservative-v1',sportsOnly:true,personnelVerified:true,quotesAvailable:false,selectionValidation:'independent-selection-v1'})}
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
