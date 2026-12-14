const test=require('node:test'),assert=require('node:assert/strict'),D=require('./soccer-draw-risk.js'),P=require('../scripts/soccer-draw-policy.cjs');
const now=Date.parse('2026-12-13T20:00Z'),DAY=86400000,base={home:.39,away:.34,draw:.27,awayXg:1.15,homeXg:1.25,side:'home',homeScore:1,awayScore:0,sensitivityFloor:.32};
test('bounded draw adjustment activates by default, conserves mass and respects imbalance',()=>{
 const q=D.apply(base,null,'eng.1',now,null);assert.ok(q.draw>base.draw);assert.ok(Math.abs(q.draw+q.home+q.away-1)<1e-10);assert.equal(q.side,'draw');assert.equal(q.homeScore,q.awayScore);assert.ok(q.sensitivityFloor<=base.sensitivityFloor);assert.ok(D.adjust(base,.4,3,null,'eng.1',now).multiplier<q.drawRisk.multiplier);
 assert.equal(D.apply(base,null,'eng.1',now,{version:D.VERSION,generatedAt:new Date(now).toISOString(),leagues:{'eng.1':{state:'baseline'}}}).draw,base.draw);
 assert.equal(D.apply({...base,awayXg:null},null,'eng.1',now,null).draw,base.draw);
});
test('verified historical prior influences only supported league and cannot use future data',()=>{
 const p={schemaVersion:1,generatedAt:new Date(now-DAY).toISOString(),leagues:{'eng.1':{validated:true,n:300,drawRate:.34}}};assert.ok(D.adjust(base,1,1,p,'eng.1',now).leagueFactor>1);assert.equal(D.adjust(base,1,1,p,'esp.1',now).leagueFactor,1);p.generatedAt=new Date(now+DAY).toISOString();assert.equal(D.adjust(base,1,1,p,'eng.1',now).leagueFactor,1);
});
function sample(n,oldWins){
 const predictions=[],results=[];
 for(let i=0;i<n;i++){
  const id='m'+i,kick=now-(n-i+2)*DAY,at=kick-DAY,q=D.apply(base,null,'eng.1',at,null),actual=i<oldWins?'h':'draw',a=actual==='h'?0:1,h=1;
  predictions.push({id,scope:'soccer:eng.1',kind:'matchup',gameId:id,kickoff:new Date(kick).toISOString(),capturedAt:new Date(at).toISOString(),modelVersion:D.MODEL,sides:[{side:'away',id:'a'},{side:'home',id:'h'}],winnerId:'draw',outcomeModel:{home:q.home,away:q.away,draw:q.draw},soccerDrawRisk:q.drawRisk});
  results.push({id,status:actual==='draw'?'hit':'miss',actualOutcome:actual,actual:{a,h},regulationVerified:true,observedAt:new Date(kick+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary'});
 }
 return {predictions,results};
}
test('rollback and reinstatement require paired verified prospective outcomes',()=>{
 const run=(n,oldWins,prior=null)=>{const {predictions,results}=sample(n,oldWins);return P.report(predictions,results,prior,now)};
 assert.equal(run(10,10).leagues['eng.1'].state,'draw');const r=run(40,39);assert.equal(r.leagues['eng.1'].state,'baseline');assert.equal(run(10,0,r).leagues['eng.1'].state,'baseline');assert.equal(run(40,1,r).leagues['eng.1'].state,'baseline'); // require fresh captures after switch
 const {predictions,results}=sample(40,39);results.forEach(r=>r.regulationVerified=false);assert.deepEqual(P.report(predictions,results,null,now).leagues,{});
});
