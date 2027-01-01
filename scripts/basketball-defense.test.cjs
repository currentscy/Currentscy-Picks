const test=require('node:test'),assert=require('node:assert/strict'),D=require('./basketball-defense.cjs'),T=require('../ai-core/tactical-intelligence.js'),U=require('../dashboard/tactical-intelligence-ui.js');
const now=Date.parse('2026-12-10T18:00Z'),g={scope:'ncaab',gameId:'99',kickoff:'2026-12-11T20:00Z',sides:[{id:'1',name:'Away',side:'away'},{id:'2',name:'Home',side:'home'}]};
function sample(scope,id,day){
 const x={...g,scope,gameId:String(id),kickoff:'2026-12-0'+day+'T20:00Z'},min=scope==='nba'?48:40;
 const competitors=x.sides.map(t=>({team:{id:t.id},homeAway:t.side,score:'50'}));
 const summary={header:{competitions:[{id:x.gameId,date:x.kickoff,status:{type:{completed:true}},competitors}]},boxscore:{teams:x.sides.map(t=>({team:{id:t.id},statistics:[]})),players:x.sides.map(t=>({team:{id:t.id},statistics:[{keys:['min','pts'],athletes:['G','G','F','F','C'].map((position,i)=>({athlete:{id:String(Number(t.id)*100+i+1),displayName:'Player '+t.id+' '+i,position:{abbreviation:position}},stats:[String(min),'10']}))}]}))}};
 return {x,summary,observed:Date.parse(x.kickoff)+4*3600000}
}
test('both sports use reconciled historical opponent positions, reject score and identity conflicts',()=>{
 for(const scope of ['nba','ncaab']){
  const {x,summary,observed}=sample(scope,11,4),r=D.historical(x,summary,observed);assert.ok(r);assert.equal(r.allowed['1'].positions.G.points,20);assert.equal(r.allowed['1'].positions.C.minutes,scope==='nba'?48:40);
  assert.equal(D.historical({...x,gameId:'wrong'},summary,observed),null);
  const cross=structuredClone(summary);cross.boxscore.players[1].statistics[0].athletes[0].athlete.id=cross.boxscore.players[0].statistics[0].athletes[0].athlete.id;assert.equal(D.historical(x,cross,observed),null);
  summary.boxscore.players[1].statistics[0].athletes[0].athlete.position={abbreviation:'unknown'};assert.equal(D.historical(x,summary,observed).allowed['1'],undefined);
  summary.boxscore.players[0].statistics[0].athletes[0].stats[1]='9';assert.equal(D.historical(x,summary,observed),null)
 }
});
test('defensive context uses multiple distinct pregame samples; conflicting and future rows fail closed',()=>{
 const rows=[4,5,6].map((day,i)=>{const x=sample('ncaab',10+i,day);return D.historical(x.x,x.summary,x.observed)});
 const x=D.build(g,[],rows,null,now);assert.equal(x.sides.away.positionGroups.find(p=>p.position==='G').pointsAllowedPerGame,20);assert.equal(x.sides.away.positionGroups.find(p=>p.position==='G').pointsAllowedPer40Minutes,10);assert.equal(x.productionChanged,false);assert.equal(x.individualAssignments,'unverified');
 assert.equal(D.build(g,[],rows.slice(0,2),null,now),null);
 assert.equal(D.build(g,[],[...rows,{...rows[0],allowed:{}}],null,now),null);
 assert.equal(D.build(g,[],rows.map(r=>({...r,observedAt:g.kickoff})),null,now),null);
 const p=T.build(g,null,[],null,null,now);assert.match(U.renderPacket({...p,basketballDefense:x},g,now),/Basketball defensive intelligence/);
 assert.doesNotMatch(U.renderPacket({...p,basketballDefense:{...x,gameId:'wrong'}},g,now),/Basketball defensive intelligence/)
});
test('college defensive lineup rates require two games and 20 possessions',()=>{
 const players=Array.from({length:5},(_,i)=>({id:String(i+1),name:'Player '+i}));
 const rotations={version:'ncaab-cbbd-rotations-v1',productionChanged:false,gameId:g.gameId,kickoff:g.kickoff,observedAt:new Date(now-1000).toISOString(),sides:{away:{teamId:'1',lineups:[{players,games:2,oppPossessions:25,oppPoints:20},{players,games:1,oppPossessions:40,oppPoints:20}]}}};
 const x=D.build(g,[],[],rotations,now);assert.equal(x.sides.away.lineups.length,1);assert.equal(x.sides.away.lineups[0].defensiveRating,80);
 assert.equal(D.build(g,[],[],{...rotations,gameId:'wrong'},now),null);
 assert.equal(D.build({...g,scope:'nba'},[],[],rotations,now),null)
});
