'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),X=require('./basketball-cross-engine.cjs'),T=require('../ai-core/tactical-intelligence.js');
const now=Date.parse('2026-12-10T18:00Z'),after=Date.parse('2026-12-12T01:00Z');
function fixture(scope='nba'){
 const g={scope,gameId:'99',kickoff:'2026-12-11T20:00Z',sides:[{id:'1',name:'Away',side:'away'},{id:'2',name:'Home',side:'home'}]},p=T.build(g,null,[],null,null,now),base={scope,gameId:g.gameId,kickoff:g.kickoff,observedAt:p.capturedAt,productionChanged:false};
 const z=(fgPct,share)=>({attempts:40,fgPct,share}),prof=(id,a,b)=>({teamId:id,games:4,offense:{zones:{rim:z(a,.5),three:z(b,.4)}},allowed:{zones:{rim:z(.5,.5),three:z(.35,.4)}}});
 p.basketballShooting={...base,version:'basketball-shooting-v1',sides:{away:prof('1',.65,.45),home:prof('2',.40,.25)}};
 p.basketballDefense={...base,version:'basketball-defense-v1',sides:{away:{teamId:'1',team:{pointsAllowedPer100:{games:4,value:100}}},home:{teamId:'2',team:{pointsAllowedPer100:{games:4,value:115}}}}};
 const players=Array.from({length:5},(_,i)=>({id:String(i+1),name:'Player '+i}));
 const unit=(id,a,b)=>({teamId:id,lineups:[{players,games:3,seconds:1800,pointsPer48:a,allowedPer48:b,possessions:50,oppPossessions:50,points:a/2,oppPoints:b/2}]});
 const line={...base,version:scope==='nba'?'nba-lineups-v1':'ncaab-cbbd-rotations-v1',sides:{away:unit('1',120,100),home:unit('2',100,110)}};
 p[scope==='nba'?'nbaLineups':'rotationEvidence']=line;
 p.basketballCrossEngine=X.capture(g,p,now);
 const board=kind=>({...g,id:scope+'-'+kind,kind,modelVersion:'baseline',winnerId:'2',capturedAt:new Date(now-1000).toISOString()});
 const r=b=>({id:b.id,status:'miss',actualWinnerId:'1',source:T.BASE+T.route(scope)+'/summary?event=99',observedAt:'2026-12-12T00:00Z'});
 return {g,p,board,r};
}
test('independent candidates use league-specific units and abstain from consensus on disagreement',()=>{
 for(const scope of ['nba','ncaab']){
  const {g,p}=fixture(scope),v=p.basketballCrossEngine.variants;
  assert.equal(v.length,4);assert.ok(v.every(x=>x.winnerId==='1'));
  assert.equal(v[1].details.basis,scope==='nba'?'per48':'per100');
  assert.equal(p.basketballCrossEngine.productionChanged,false);
  assert.equal(X.capture(g,p,now+1),null);
  const conflicting=structuredClone(p);conflicting.basketballDefense.sides.home.team.pointsAllowedPer100.value=90;
  assert.equal(X.capture(g,conflicting,now).variants.some(x=>x.policy==='tactical-agreement-v1'),false);
 }
});
test('cross-engine report joins exact fixture and grades independent boards without changing them',()=>{
 const {p,board,r}=fixture(),boards=['matchup','top','upset'].map(board),results=boards.map(r);
 const a=X.report([p,p],boards,results,after);
 assert.equal(a.coverage.nba.fixtures,1);assert.equal(a.coverage.nba.top,1);assert.equal(a.coverage.nba.upset,1);assert.equal(a.coverage.ncaab.fixtures,0);
 assert.equal(Object.keys(a.groups).length,12);
 const row=a.groups['nba|upset|baseline|shooting-v1'];assert.equal(row.settled,1);assert.equal(row.candidateHits,1);assert.equal(row.baselineHits,0);assert.equal(row.evidenceAtOrBeforeSelection,0);assert.equal(row.productionEligible,false);
 assert.equal(X.report([p],[{...boards[0],gameId:'wrong'}],results,after).coverage.nba.matchup,0);
 assert.equal(X.report([p],boards,[...results,{...results[0],status:'hit'}],after).groups['nba|matchup|baseline|shooting-v1'].settled,0);
 const bad=structuredClone(p);bad.basketballCrossEngine.variants[0].winnerId='2';assert.equal(X.report([bad],boards,results,after).invalidCaptures,1);
 assert.equal(X.report([p],boards,[],now).groups['nba|top|baseline|shooting-v1'].pending,1);
});

test('later pregame comparisons cannot count as selection-time training or holdout',()=>{
 const {p,board,r}=fixture(),early=board('top'),late={...board('matchup'),capturedAt:new Date(now+1000).toISOString()};
 const v=X.report([p],[early,late],[r(early),r(late)],after);
 const a=v.groups['nba|top|baseline|shooting-v1'],b=v.groups['nba|matchup|baseline|shooting-v1'];
 assert.equal(a.settled,1);assert.equal(a.selectionTime.settled,0);assert.equal(a.selectionTime.training.n,0);assert.equal(a.state,'insufficient_selection_time_samples');
 assert.equal(b.selectionTime.settled,1);assert.equal(b.selectionTime.training.n,1);assert.equal(b.productionEligible,false);
});

test('rotation v2 shrinks verified unique lineup samples, preserves v1 replay and rejects duplicate units',()=>{
 for(const scope of ['nba','ncaab']){
  const {g,p,board,r}=fixture(scope),old=p.basketballCrossEngine,source=p[scope==='nba'?'nbaLineups':'rotationEvidence'];
  for(const side of ['away','home'])Object.assign(source.sides[side],{games:3,gameIds:['101','102','103']});
  const fresh=X.capture(g,p,now),v=fresh.variants.find(x=>x.policy===X.ROTATION_POLICY);
  assert.ok(v);assert.equal(fresh.version,X.ROTATION_VERSION);assert.equal(v.winnerId,'1');assert.ok(v.details.away.reliability>0&&v.details.away.reliability<1);assert.ok(Math.abs(v.details.away.adjustedNet)<Math.abs(v.details.away.net));
  assert.deepEqual(X.capture(g,p,now,X.VERSION),old);
  p.basketballCrossEngine=fresh;
  const b=board('matchup'),report=X.report([p],[b],[r(b)],after);
  assert.equal(report.invalidCaptures,0);assert.equal(report.groups[scope+'|matchup|baseline|'+X.ROTATION_POLICY].candidateHits,1);
  source.sides.away.lineups.push(structuredClone(source.sides.away.lineups[0]));
  assert.equal(X.capture(g,p,now).variants.some(x=>x.policy===X.ROTATION_POLICY),false);
 }
});
