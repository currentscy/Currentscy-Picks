const test=require('node:test'),assert=require('node:assert/strict'),A=require('./basketball-accuracy.cjs'),T=require('../ai-core/tactical-intelligence.js');
const now=Date.parse('2026-12-10T18:00Z'),g={scope:'nba',gameId:'99',kickoff:'2026-12-11T20:00Z',sides:[{id:'1',name:'Away',side:'away'},{id:'2',name:'Home',side:'home'}]};
function setup(scope='nba'){
 const f={...g,scope},p={...f,id:'p-'+scope,kind:'matchup',modelVersion:'base',winnerId:'2',capturedAt:new Date(now-1000).toISOString()},packet=T.build(f,null,[],null,null,now);
 packet.baseline={id:p.id,winnerId:p.winnerId,modelVersion:p.modelVersion};
 const z=(fgPct,share)=>({attempts:40,fgPct,share}),prof=(id,a,b)=>({teamId:id,games:4,offense:{zones:{rim:z(a,.5),three:z(b,.4)}},allowed:{zones:{rim:z(.5,.5),three:z(.35,.4)}}});
 packet.basketballShooting={version:'basketball-shooting-v1',scope,gameId:f.gameId,kickoff:f.kickoff,observedAt:new Date(now).toISOString(),productionChanged:false,sides:{away:prof('1',.65,.45),home:prof('2',.40,.25)}};
 packet.basketballAccuracyCandidate=A.candidate(f,packet,now);
 const r={id:p.id,status:'miss',actualWinnerId:'1',observedAt:'2026-12-12T00:00Z',source:T.BASE+T.route(scope)+'/summary?event=99'};
 return {f,p,packet,r};
}
test('independent candidate compares identical eligible shot zones and abstains when insufficient',()=>{
 for(const scope of ['nba','ncaab']){
  const {f,packet}=setup(scope),c=packet.basketballAccuracyCandidate;
  assert.ok(c);assert.equal(c.winnerId,'1');assert.equal(c.productionChanged,false);assert.deepEqual(c.commonZones,['rim','three']);assert.equal(c.away.coverage,.9);
  assert.equal(A.candidate(f,packet,Date.parse(f.kickoff)),null);
  const insufficient=structuredClone(packet);insufficient.basketballShooting.sides.away.offense.zones.rim.share=.1;assert.equal(A.candidate(f,insufficient,now),null);
  const stale=structuredClone(packet);stale.basketballShooting.observedAt=new Date(now-49*3600000).toISOString();assert.equal(A.candidate(f,stale,now),null)
 }
});
test('matched outcome grading is prospective, immutable, isolated by league, and counts first candidate once',()=>{
 const {p,packet,r}=setup(),later=Date.parse('2026-12-12T01:00Z'),college=setup('ncaab');
 assert.deepEqual(A.grade(packet,p,r,later),{baselineHit:0,candidateHit:1,changed:true});
 assert.equal(A.grade(packet,p,{...r,status:'hit'},later),null);
 assert.equal(A.grade({...packet,basketballAccuracyCandidate:{...packet.basketballAccuracyCandidate,winnerId:'2'}},p,r,later),null);
 const x=A.report([packet,structuredClone(packet),college.packet],[p,college.p],[r],later);
 assert.equal(x.groups.nba.settled,1);assert.equal(x.groups.nba.candidateHits,1);assert.equal(x.groups.nba.changedWins,1);assert.equal(x.groups.ncaab.pending,1);assert.equal(x.groups.ncaab.candidateAccuracy,null);assert.equal(x.productionChanged,false);
});
