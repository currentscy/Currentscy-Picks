const test=require('node:test'),assert=require('node:assert/strict'),S=require('./basketball-shooting.cjs'),T=require('../ai-core/tactical-intelligence.js'),U=require('../dashboard/tactical-intelligence-ui.js');
const now=Date.parse('2026-12-10T18:00Z'),g={scope:'ncaab',gameId:'99',kickoff:'2026-12-11T20:00Z',sides:[{id:'1',name:'Away',side:'away'},{id:'2',name:'Home',side:'home'}]};
function sample(scope,id,day){
 const x={...g,scope,gameId:String(id),kickoff:'2026-12-0'+day+'T20:00Z'},competitors=x.sides.map(t=>({team:{id:t.id},homeAway:t.side,score:'7'}));
 const plays=x.sides.flatMap(t=>[
 {id:t.id+'a',team:{id:t.id},shootingPlay:true,scoringPlay:true,pointValue:2,text:'Player makes layup'},
 {id:t.id+'b',team:{id:t.id},shootingPlay:true,scoringPlay:true,pointValue:2,text:'Player makes 16-foot jump shot'},
 {id:t.id+'c',team:{id:t.id},shootingPlay:true,scoringPlay:true,pointValue:3,text:'Player makes 25-foot three point jumper'},
 {id:t.id+'d',team:{id:t.id},shootingPlay:true,scoringPlay:false,pointValue:2,text:'Player misses jump shot'},
 {id:t.id+'e',team:{id:t.id},shootingPlay:true,scoringPlay:false,pointValue:3,text:'Player misses three point jumper'},
 {id:t.id+'f',team:{id:t.id},shootingPlay:true,scoringPlay:false,pointValue:1,text:'Player misses free throw'}]);
 return {x,summary:{header:{competitions:[{id:x.gameId,date:x.kickoff,status:{type:{completed:true}},competitors}]},plays,boxscore:{teams:x.sides.map(t=>({team:{id:t.id},statistics:[{name:'fieldGoalsMade-fieldGoalsAttempted',displayValue:'3-5'},{name:'threePointFieldGoalsMade-threePointFieldGoalsAttempted',displayValue:'1-2'}]}))}},observed:Date.parse(x.kickoff)+4*3600000}
}
test('both leagues reconcile play counts, makes and threes; missing distance stays unknown',()=>{
 for(const scope of ['nba','ncaab']){
  const {x,summary,observed}=sample(scope,11,4),r=S.historical(x,summary,observed);assert.ok(r);
  assert.equal(r.teams['1'].zones.rim.made,1);assert.equal(r.teams['1'].zones.mid.made,1);assert.equal(r.teams['1'].zones.three.attempts,2);assert.equal(r.teams['1'].zones.unknown.attempts,1);
  assert.equal(S.historical({...x,gameId:'wrong'},summary,observed),null);
  assert.equal(S.historical(x,{...summary,plays:summary.plays.slice(1)},observed),null);
  assert.equal(S.historical(x,{...summary,plays:[...summary.plays,{...summary.plays[0],scoringPlay:false}]},observed),null);
  assert.deepEqual(S.historical(x,{...summary,plays:[...summary.plays,summary.plays[0]]},observed),r);
 }
});
test('shot profiles isolate pregame observations, require distinct games and disclose small samples',()=>{
 const rows=[4,5,6].map((day,i)=>{const x=sample('ncaab',10+i,day);return S.historical(x.x,x.summary,x.observed)});
 const v=S.build(g,rows,now);assert.equal(v.sides.away.games,3);assert.equal(v.sides.away.offense.zones.three.attempts,6);assert.equal(v.sides.away.offense.zones.three.fgPct,null);assert.equal(v.sides.away.allowed.zones.three.share,.4);assert.equal(v.productionChanged,false);
 assert.equal(S.build(g,rows.slice(0,2),now),null);assert.equal(S.build(g,rows.map(r=>({...r,observedAt:g.kickoff})),now),null);assert.equal(S.build({...g,scope:'nba'},rows,now),null);
 const p=T.build(g,null,[],null,null,now);assert.match(U.renderPacket({...p,basketballShooting:v},g,now),/Shot profile/);assert.doesNotMatch(U.renderPacket({...p,basketballShooting:{...v,gameId:'wrong'}},g,now),/Shot profile/);
});

test('explicit NBA three-point descriptions and source shot values take precedence over generic pointValue',()=>{
 const p={shootingPlay:true,scoringPlay:false,pointValue:2,text:'Player misses 3-pt jumper'};
 assert.equal(S.shot(p).value,3);assert.equal(S.shot(p).zone,'three');
 assert.equal(S.shot({...p,text:'Player misses jump shot',shotValue:3}).value,3);
 assert.equal(S.shot({...p,scoringPlay:true,text:'Player makes jump shot',scoreValue:3}).value,3);
 assert.equal(S.shot({...p,shotValue:2}),null);
});

test('NBA ambiguous misses reconcile only in aggregate and explicit excess heaves are isolated',()=>{
 const mk=(value,zone,made=false,missedHeave=false)=>({value,zone,made,missedHeave});
 const rows=[mk(2,'rim',true),mk(3,'three',true),mk(2,'mid'),mk(null,'unknown'),mk(null,'unknown'),mk(null,'unknown',false,true)];
 const v=S.reconcile(rows,[2,5],[1,2],'nba');
 assert.ok(v);assert.equal(v.aggregateOnlyThreeAttempts,1);assert.equal(v.excludedExplicitMissedHeaves,1);assert.equal(v.zones.three.attempts,2);assert.equal(v.zones.unknown.attempts,1);
 assert.equal(S.reconcile(rows,[2,5],[1,2],'ncaab'),null);
 assert.equal(S.reconcile(rows,[2,4],[1,2],'nba'),null);
 assert.equal(S.reconcile(rows,[2,5],[2,2],'nba'),null);
 assert.equal(S.shot({shootingPlay:true,scoringPlay:false,scoreValue:3,text:'Player misses 26-foot jumper'}).value,3);
 assert.equal(S.shot({shootingPlay:true,scoringPlay:false,scoreValue:0,text:'Player misses 25-foot running jump shot'}).zone,'unknown');
});
