const test=require('node:test'),assert=require('node:assert/strict'),L=require('./basketball-lineups.cjs'),I=require('./basketball-lineup-context.cjs'),T=require('../ai-core/tactical-intelligence.js'),U=require('../dashboard/tactical-intelligence-ui.js');
const now=Date.parse('2026-12-10T18:00Z'),g={scope:'nba',gameId:'99',kickoff:'2026-12-11T20:00Z',sides:[{id:'1',name:'Away',side:'away'},{id:'2',name:'Home',side:'home'}]};
function sample(id,day){
 const x={...g,gameId:String(id),kickoff:'2026-12-0'+day+'T20:00Z'},competitors=x.sides.map(t=>({team:{id:t.id},homeAway:t.side,score:t.side==='away'?'8':'12'})),plays=[];
 let a=0,h=0;
 function play(period,clock,type,text,team){plays.push({id:String(plays.length+1),period:{number:period},clock:{displayValue:clock},type:{text:type},text,team:team?{id:team}:undefined,awayScore:a,homeScore:h})}
 for(let p=1;p<=4;p++){
  play(p,'12:00','Start Period','Start');
  a+=2;play(p,'9:00','Layup','Made shot','1');h+=3;play(p,'8:00','Jump Shot','Made shot','2');
  if(p===1)play(p,'6:00','Substitution','A Reserve enters the game for A Starter','1');
  if(p===2)play(p,'6:00','Substitution','A Starter enters the game for A Reserve','1');
  play(p,'0.0','End Period','End');
 }
 const summary={header:{competitions:[{id:x.gameId,date:x.kickoff,status:{type:{completed:true}},competitors}]},plays,boxscore:{players:x.sides.map((t,i)=>({team:{id:t.id},statistics:[{keys:['min'],athletes:Array.from({length:i===0?6:5},(_,j)=>({starter:j<5,athlete:{id:String(i*10+j+1),displayName:i===0?(j===0?'A Starter':j===5?'A Reserve':'A Player '+j):'H Player '+j},stats:[String(i===0&&j===0?36:i===0&&j===5?12:48)]}))}]}))}};
 return {x,summary,observed:Date.parse(x.kickoff)+4*3600000}
}
test('NBA reconstruction reconciles score, substitutions and all individual minutes',()=>{
 const {x,summary,observed}=sample(11,4),r=L.historical(x,summary,observed);assert.ok(r);assert.equal(r.teams['1'].units.length,2);assert.equal(r.teams['1'].players.find(p=>p.id==='1').seconds,2160);assert.equal(r.teams['1'].players.find(p=>p.id==='1').stints,2);assert.equal(r.teams['1'].units.reduce((n,u)=>n+u.oppPoints,0),12);assert.equal(r.teams['2'].units[0].seconds,2880);
 const wrong=JSON.parse(JSON.stringify(summary));wrong.boxscore.players[0].statistics[0].athletes[0].stats=['40'];assert.equal(L.historical(x,wrong,observed),null);
 const bad=JSON.parse(JSON.stringify(summary));bad.plays.find(p=>p.type.text==='Substitution').text='Unknown enters the game for A Starter';assert.equal(L.historical(x,bad,observed),null);assert.equal(L.historical(x,{...summary,plays:summary.plays.slice(0,-1)},observed),null);
});
test('NBA pregame rates use time, distinct games and verified player minutes',()=>{
 const rows=[4,5,6].map((day,i)=>{const x=sample(10+i,day);return L.historical(x.x,x.summary,x.observed)});
 const v=L.build(g,rows,now);assert.equal(v.sides.away.games,3);assert.equal(v.sides.home.lineups[0].pointsPer48,12);assert.equal(v.sides.home.lineups[0].allowedPer48,8);assert.equal(v.sides.away.players.find(p=>p.id==='1').meanMinutes,36);assert.equal(v.sides.away.players.find(p=>p.id==='1').meanStints,2);assert.equal(L.build(g,rows.slice(0,1),now).sides.away.lineups.length,0);assert.equal(L.build(g,rows.map(r=>({...r,observedAt:g.kickoff})),now),null);
 const p=T.build(g,null,[],null,null,now),context=I.build(g,{...p,nbaLineups:v},now);assert.equal(context.sides.home.lineups[0].basis,'per48');assert.equal(context.sides.home.lineups[0].net,4);assert.equal(context.sides.away.coverage.workload,true);assert.match(U.renderPacket({...p,basketballLineupContext:context},g,now),/Integrated offensive/);assert.doesNotMatch(U.renderPacket({...p,basketballLineupContext:{...context,gameId:'wrong'}},g,now),/Integrated offensive/);
});
test('NCAA possession ratings stay separate from team shooting and stale evidence',()=>{
 const cg={...g,scope:'ncaab'},stamp=new Date(now-1000).toISOString(),base={scope:'ncaab',gameId:cg.gameId,kickoff:cg.kickoff,observedAt:stamp,productionChanged:false},players=Array.from({length:5},(_,i)=>({id:String(i+1),name:'Player '+i})),z={attempts:20,fgPct:.5,share:.3};
 const rotationEvidence={...base,version:'ncaab-cbbd-rotations-v1',sides:{away:{teamId:'1',lineups:[{players,games:2,seconds:900,possessions:25,oppPossessions:20,points:30,oppPoints:18}]}}};
 const basketballShooting={...base,version:'basketball-shooting-v1',sides:{away:{teamId:'1',games:3,offense:{zones:{three:z}}},home:{teamId:'2',games:3,allowed:{zones:{three:{...z,fgPct:.4}}}}}};
 const v=I.build(cg,{rotationEvidence,basketballShooting},now);assert.equal(v.sides.away.lineups[0].basis,'per100');assert.equal(v.sides.away.lineups[0].offense,120);assert.equal(v.sides.away.lineups[0].defense,90);assert.equal(v.sides.away.shotMatchups[0].opponentAllowedFgPct,.4);assert.equal(v.lineupSpecificShotLocations,false);assert.equal(v.productionChanged,false);
 assert.equal(I.build(cg,{rotationEvidence:{...rotationEvidence,observedAt:new Date(now-49*3600000).toISOString()}},now),null);
 assert.equal(I.build(cg,{rotationEvidence:{...rotationEvidence,gameId:'wrong'}},now),null)
});

test('only explicitly labeled starter groups can replace missing starter flags',()=>{
 const {x,summary,observed}=sample(11,4);
 const labeled=JSON.parse(JSON.stringify(summary));
 for(const t of labeled.boxscore.players){const group=t.statistics[0],starters=group.athletes.filter(p=>p.starter),bench=group.athletes.filter(p=>!p.starter);for(const p of group.athletes)delete p.starter;t.statistics=[{...group,name:'Starters',athletes:starters},{...group,name:'Bench',athletes:bench}]}
 assert.ok(L.historical(x,labeled,observed));
 const unlabeled=JSON.parse(JSON.stringify(labeled));for(const t of unlabeled.boxscore.players)t.statistics[0].name='General';
 let reason;assert.equal(L.historical(x,unlabeled,observed,r=>reason=r),null);assert.equal(reason,'missing-starters');
});

test('completed box-score starter flags take precedence over generic roster status',()=>{
 const {x,summary,observed}=sample(11,4);
 summary.rosters=summary.boxscore.players.map(t=>({team:t.team,roster:t.statistics[0].athletes.map(p=>({athlete:p.athlete,starter:!p.starter}))}));
 const row=L.historical(x,summary,observed);
 assert.ok(row);assert.equal(row.teams['1'].players.find(p=>p.id==='1').seconds,2160)
});
