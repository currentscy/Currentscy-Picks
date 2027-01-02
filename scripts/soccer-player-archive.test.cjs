'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),S=require('./soccer-player-archive.cjs'),P=require('../ai-core/production-forecast.js'),M=require('../ai-core/margin-learning.js');
const day=86400000,kick=Date.parse('2027-01-02T16:00:00Z'),now=kick-30*60000,iso=x=>new Date(x).toISOString(),scope='soccer:eng.1',sides=[{id:'1',name:'Away',side:'away'},{id:'2',name:'Home',side:'home'}],game={scope,id:'123',date:iso(kick),sourcePath:'soccer/eng.1',competitors:sides.map(s=>({homeAway:s.side,team:{id:s.id,displayName:s.name}}))},source='https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event=123';
const pred={id:'forecast',scope,kind:'matchup',gameId:game.id,eventId:game.id,kickoff:game.date,capturedAt:iso(now-60000),sourcePath:game.sourcePath,productionFixture:P.fixtureKey(scope,game),sides,winnerId:'1',winner:'Away',modelVersion:'soc-v',projected:{1:2,2:0},soccerIntelligence:{awayXg:2.5,homeXg:.5}};
function sum(final=false){const c={id:game.id,date:game.date,competitors:game.competitors.map((x,i)=>({...x,score:final?String(i?0:2):undefined})),status:{type:{state:final?'post':'pre',completed:final,name:final?'STATUS_FINAL':'STATUS_SCHEDULED'}}};return {header:{league:{slug:'eng.1'},competitions:[c]},rosters:sides.map(s=>({team:{id:s.id},formation:'4-4-2',roster:Array.from({length:11},(_,i)=>({starter:true,athlete:{id:s.id+String(i+10),displayName:'Player '+s.id+' '+i},stats:[{name:'goals',value:final&&i===0&&s.id==='1'?2:0},{name:'assists',value:0},{name:'minutes',value:90}]}))}))}}
const history=Array.from({length:10},(_,i)=>({scope,eventId:String(200+i),teamId:'1',kickoff:iso(now-(i+1)*day),observedAt:iso(now-1000),source:'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event='+String(200+i),regulationVerified:true,teamGoals:2,players:[{id:'110',name:'Player 1 0',started:true,opportunities:{minutes:90},values:{goals:2,assists:0}}]}));
test('archive locks exact published score, positive scoring side and verified starting lineup',()=>{
 const b=S.capture(pred,sum(),[{teamId:'1',research:history}],iso(now-500),now);
 assert.ok(b);assert.equal(b.selectedRows.length,1);assert.equal(b.selectedRows[0].playerId,'110');assert.equal(b.candidates.length,2);assert.equal(b.candidates.find(p=>p.metric==='goals').contextTrial.ratio,1.25);
 assert.equal(S.capture(pred,sum(),[{teamId:'1',research:history}],iso(now),kick+1),null);assert.equal(S.capture(pred,sum(true),[{teamId:'1',research:history}],iso(now),now),null);
 assert.equal(S.capture({...pred,sourcePath:'soccer/esp.1'},sum(),[{teamId:'1',research:history}],iso(now),now),null);
 assert.equal(S.capture(pred,sum(),[],iso(now),now),null);
 const results=S.grade(b,sum(true),kick+3*3600000);assert.equal(results.length,2);assert.equal(results.find(x=>x.key.endsWith('|goals')).status,'hit');assert.equal(results.find(x=>x.key.endsWith('|assists')).status,'miss');
 assert.deepEqual(S.grade(b,sum(),kick+3*3600000),[]);
});
test('soccer trial learns from chronological distinct fixtures before activation',()=>{
 const boards=[],results=[],n=kick+100*day;
 for(let i=0;i<80;i++){const k=kick+i*day,id=String(i+1),source='https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event='+id,capturedAt=iso(k-60000);
 boards.push({policy:'soccer-player-archive-v1',scope,gameId:id,id,modelVersion:'v',capturedAt,kickoff:iso(k),source,candidates:[{key:'p',metric:'goals',expected:.2,researchProbability:.2,contextTrial:{sample:10,expected:.4,probability:.4}}]});
 results.push({id,capturedAt,legs:[{key:'p',actual:1,status:'hit',observedAt:iso(k+3600000),marketSettlement:false,source}]});
 }
 const r=M.soccerPlayerLearning(boards,results,n);assert.equal(M.soccerPlayerMode(r,scope,'v','goals',n),true);assert.ok(!M.soccerPlayerMode(r,scope,'other','goals',n));assert.ok(!M.soccerPlayerMode(r,scope,'v','goals',n+3*day));
 assert.ok(!M.soccerPlayerMode(M.soccerPlayerLearning(boards.slice(0,10),results,n),scope,'v','goals',n));
});

test('reported role and formation select comparable historical workload in browser and immutable archive',()=>{
 const changed=sum();changed.rosters[0].formation='4-4-2';
 changed.rosters[0].roster[0].position={abbreviation:'M',displayName:'Midfielder'};
 const prior=Array.from({length:12},(_,i)=>({...history[i%history.length],eventId:String(300+i),kickoff:iso(now-(i+1)*day),source:'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event='+String(300+i),formation:i<4?'4-3-3':'4-4-2',players:[{id:'110',name:'Player 1 0',matchRole:i<4?'attack':'midfield',started:true,opportunities:{minutes:i<4?90:70},values:{goals:i<4?2:0,assists:0,shots:i<4?5:1}}]}));
 const run=(summary=changed,research=prior)=>S.capture(pred,summary,[{teamId:'1',research}],iso(now-500),now);
 const b=run(),goal=b.candidates.find(p=>p.metric==='goals');
 assert.equal(goal.sample,8);assert.equal(goal.expected,0);assert.equal(goal.roleContext.formation,'4-4-2');assert.equal(goal.roleContext.role,'midfield');assert.equal(goal.contextTrial,undefined);assert.equal(b.selected.length,0);
 assert.equal(run(changed,prior.slice(0,10)).candidates.length,0);
 const missing=structuredClone(changed);delete missing.rosters[0].roster[0].position;assert.equal(run(missing).candidates.length,0);
 const missingShape=structuredClone(changed);missingShape.rosters[0].formation='4-3-2';assert.equal(run(missingShape).candidates.length,0);
 const stable=prior.map(g=>({...g,players:g.players.map(p=>({...p,opportunities:{minutes:80},values:{...p.values,shots:2}}))}));
 const normal=run(changed,stable).candidates.find(p=>p.metric==='goals');assert.equal(normal.sample,12);assert.equal(normal.roleContext,undefined);assert.ok(normal.contextTrial);
 const H=require('../dashboard/historical-player-research.js'),final=sum(true),c=final.header.competitions[0];
 final.rosters[0].roster[0].athlete.position={abbreviation:'F'};final.rosters[0].roster[0].position={abbreviation:'M',displayName:'Midfielder'};
 const actual=H.readGame(scope,{id:game.id,date:game.date,competitions:[c]},final,'1',kick+3600000);
 assert.equal(actual.formation,'4-4-2');assert.equal(actual.players.find(p=>p.id==='110').matchRole,'midfield');
});
