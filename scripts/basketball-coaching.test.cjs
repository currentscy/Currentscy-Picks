const test=require('node:test'),assert=require('node:assert/strict'),C=require('./basketball-coaching.cjs'),T=require('../ai-core/tactical-intelligence.js'),U=require('../dashboard/tactical-intelligence-ui.js');
const now=Date.parse('2026-12-10T18:00Z'),g={scope:'ncaab',gameId:'99',kickoff:'2026-12-11T20:00Z',sides:[{id:'1',name:'Away',side:'away'},{id:'2',name:'Home',side:'home'}]};
function sample(scope,id,day){
 const x={...g,scope,gameId:String(id),kickoff:'2026-12-0'+day+'T20:00Z'},reg=scope==='nba'?4:2,min=scope==='nba'?48:40,length=scope==='nba'?12:20;
 const competitors=x.sides.map(t=>({team:{id:t.id},homeAway:t.side,score:t.side==='away'?'70':'75'}));
 const plays=Array.from({length:reg},(_,i)=>({id:'p'+i,period:{number:i+1},clock:{displayValue:length+':00'},type:{text:'Start Period'},awayScore:0,homeScore:0}));
 for(const t of x.sides)for(let i=0;i<6;i++)plays.push({id:t.id+'s'+i,team:{id:t.id},period:{number:1},clock:{displayValue:(length-3-i)+':00'},type:{text:'Substitution'},text:'Player enters the game for Player B',awayScore:4,homeScore:6});
 plays.push({id:'end',period:{number:reg},clock:{displayValue:'0.0'},type:{text:'End Game'},awayScore:70,homeScore:75});
 const summary={header:{competitions:[{id:x.gameId,date:x.kickoff,status:{type:{completed:true}},competitors}]},plays,boxscore:{players:x.sides.map(t=>({team:{id:t.id},statistics:[{keys:['min'],athletes:Array.from({length:5},(_,i)=>({starter:true,athlete:{id:String(i+1),displayName:'Player '+i},stats:[String(min)]}))}]}))}};
 return {x,summary,observed:Date.parse(x.kickoff)+4*3600000}
}
test('rotation minutes and explicit bench events use actual final game identity and league-specific clocks',()=>{
 for(const scope of ['nba','ncaab']){
  const {x,summary,observed}=sample(scope,11,4),r=C.historical(x,summary,observed);assert.ok(r);assert.equal(r.teams['1'].rotation.participants,5);assert.equal(r.teams['1'].rotation.topFiveMinuteShare,1);assert.equal(r.teams['1'].bench.entries,6);assert.equal(r.teams['1'].bench.firstEntryMinute,3);assert.equal(r.teams['1'].bench.entryScoreStates.behind,6);
  assert.equal(C.historical({...x,gameId:'wrong'},summary,observed),null);
  assert.equal(C.historical(x,{...summary,plays:summary.plays.slice(0,-1)},observed).teams['1'].bench,null);
  assert.deepEqual(C.historical(x,{...summary,plays:[...summary.plays.slice(0,-1),summary.plays[scope==='nba'?4:2],summary.plays.at(-1)]},observed).teams['1'].bench,r.teams['1'].bench);
 }
 assert.equal(C.clock({period:{number:3},clock:{displayValue:'5:00'}},'ncaab').elapsed,2400);
 assert.equal(C.clock({period:{number:1},clock:{displayValue:'20:00'}},'nba'),null)
});
test('team coaching evidence requires distinct pregame samples and never asserts coach identity',()=>{
 const rows=[4,5,6].map((day,i)=>{const x=sample('ncaab',10+i,day);return C.historical(x.x,x.summary,x.observed)});
 const v=C.build(g,rows,now);assert.equal(v.sides.away.metrics.entries.value,6);assert.equal(v.sides.away.metrics.entries.games,3);assert.equal(v.coachIdentityVerified,false);assert.equal(v.productionChanged,false);
 assert.equal(C.build(g,rows.slice(0,2),now),null);assert.equal(C.build(g,rows.map(r=>({...r,observedAt:g.kickoff})),now),null);assert.equal(C.build(g,[...rows,{...rows[0],teams:{}}],now),null);
 const p=T.build(g,null,[],null,null,now);assert.match(U.renderPacket({...p,basketballCoaching:v},g,now),/Historical team rotation/);assert.doesNotMatch(U.renderPacket({...p,basketballCoaching:{...v,gameId:'wrong'}},g,now),/Historical team rotation/);
});
