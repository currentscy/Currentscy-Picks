'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),M=require('../ai-core/margin-learning.js');
const day=86400000,start=Date.parse('2026-01-01T00:00:00Z'),iso=n=>new Date(n).toISOString(),now=start+130*day;
test('tier buffers are normalized, and aggressive prioritizes a narrower expected hit',()=>{
 const wide={line:100,projectedMean:50,direction:'under'},close={line:55,projectedMean:50,direction:'under'};
 assert.ok(M.tierBufferOrder(wide,close,'conservative')<0);
 assert.ok(M.tierBufferOrder(wide,close,'moderate')<0);
 assert.ok(M.tierBufferOrder(wide,close,'aggressive')>0);
 assert.ok(M.tierBufferOrder({line:3,projectedMean:5,direction:'over'},wide,'conservative')>0);
});
test('tier learning changes preference only after independent, earlier matched sports results',()=>{
 const b=[],r=[];for(let i=0;i<100;i++){let k=start+i*day,id='game'+i,p={key:id+'a',line:9,projectedMean:8,direction:'under',modelProbability:.956,stressProbability:.94},c={...p,key:id+'b',line:12,modelProbability:.953,replaceKeys:[p.key]};
 b.push({id,sport:'nfl',gameId:id,capturedAt:iso(k-60000),kickoff:iso(k),sportsOnly:true,personnelVerified:true,scriptTiers:{tiers:[{id:'conservative',legs:[p],reserves:[c]}]}});
 r.push({id,sport:'nfl',gameId:id,source:'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+id,observedAt:iso(k+3600000),scriptTierResults:[{key:p.key,actual:10,status:'miss',marketSettlement:false,observedAt:iso(k+3600000)},{key:c.key,actual:10,status:'hit',marketSettlement:false,observedAt:iso(k+3600000)}]});}
 let report={generatedAt:iso(now),tierMargins:M.playerLearning(b,r,now,()=>true)};
 assert.equal(M.tierMode(report,'nfl','conservative',now),'bucket');
 assert.equal(M.tierMode(report,'nfl','conservative',now+3*day),'exact');
 assert.equal(M.tierMode({generatedAt:iso(now),tierMargins:M.playerLearning(b.slice(0,1),r,now,()=>true)},'nfl','conservative',now),'exact');
 assert.equal(M.tierMode(report,'nba','conservative',now),'exact');
});
test('fixture score residue learning is scope/version specific and rejects hindsight',()=>{
 const b=[],r=[];for(let i=0;i<120;i++){const k=start+i*day,id='n'+i;
 b.push({id,scope:'nba',kind:'matchup',gameId:id,modelVersion:'v',kickoff:iso(k),capturedAt:iso(k-60000),winnerId:'h',rankScore:.9,sides:[{side:'away',id:'a'},{side:'home',id:'h'}],projected:{a:100,h:105}});
 const a=100+i%3,h=112+i%3;
 r.push({id,status:'hit',actualWinnerId:'h',actual:{a,h},observedAt:iso(k+3600000),source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20260101'});
 }
 const report=M.fixtureLearning(b,r,now),g=report.groups['nba|v'];assert.equal(g.observations,120);assert.ok(g.score.train>=60&&g.score.holdout>=30);assert.ok(g.score.spread.adjusted);
 const p={start:(now+day)/1000,modelVersion:'v',awayScore:100,homeScore:105,rankScore:.9};
 const est=M.fixtureEstimate(report,'nba',p,'spread',5,now);assert.ok(est.lower>est.higher);assert.ok(Math.abs(est.lower+est.equal+est.higher-1)<1e-9);
 assert.equal(M.fixtureEstimate(report,'nba',{...p,archived:true},'spread',5,now),null);
 assert.equal(M.fixtureEstimate(report,'ncaab',p,'spread',5,now),null);
 assert.equal(M.fixtureEstimate(report,'nba',{...p,modelVersion:'other'},'total',215,now),null);
 assert.equal(M.fixtureEstimate(report,'nba',p,'total',215,now+3*day),null);
 assert.equal(M.fixtureLearning(b.slice(0,1),r,now).groups['nba|v'].score,undefined);
});

test('soccer learns pooled same-version goal residuals only when the league has later evidence',()=>{
 const b=[],r=[],leagues=['eng.1','esp.1','ita.1'];
 for(let i=0;i<180;i++){const k=start+Math.floor(i/3)*day,id='s'+i,league=leagues[i%3];
  b.push({id,scope:'soccer:'+league,kind:'matchup',gameId:id,modelVersion:'soc-v',kickoff:iso(k),capturedAt:iso(k-60000),winnerId:'h',rankScore:.8,sides:[{side:'away',id:'a'},{side:'home',id:'h'}],projected:{a:0,h:1}});
  r.push({id,status:'hit',regulationVerified:true,actualWinnerId:'h',actual:{a:0,h:3},observedAt:iso(k+3600000),source:'https://site.api.espn.com/apis/site/v2/sports/soccer/'+league+'/scoreboard?dates=20260101'});
 }
 const report=M.fixtureLearning(b,r,now),pool=report.soccerPools['soc-v'];
 assert.ok(pool.train>=90&&pool.holdout>=40);assert.ok(pool.leagues['soccer:eng.1'].total.allowed);
 assert.equal(report.groups['soccer:eng.1|soc-v'].score,undefined);
 const p={start:(now+day)/1000,modelVersion:'soc-v',awayScore:0,homeScore:1,winnerSide:'home'};
 const est=M.fixtureEstimate(report,'soccer:eng.1',p,'total',2.5,now);
 assert.ok(est.higher>est.lower);assert.equal(est.kind,'pooled soccer residual, league-checked');
 assert.equal(M.fixtureEstimate(report,'soccer:fra.1',p,'total',2.5,now),null);
 assert.equal(M.fixtureEstimate(report,'soccer:eng.1',{...p,modelVersion:'different'},'total',2.5,now),null);
 assert.equal(M.fixtureLearning(b,r.map(x=>({...x,regulationVerified:false})),now).soccerPools['soc-v'],undefined);
});

test('situation residuals are learned from earlier verified fixtures, and actually change future estimates',()=>{
 const b=[],r=[];for(let i=0;i<160;i++){const k=start+i*day,id='state'+i,away=i%2?110:100,home=i%2?100:110,pace=i%4>=2?20:0;
  const pa=away+pace,ph=home+pace,spreadError=i%2?16:-16,totalError=pace?12:-12,a=pa+(totalError+spreadError)/2,h=ph+(totalError-spreadError)/2,winnerId=i%2?'a':'h';
  b.push({id,scope:'nba',kind:'matchup',gameId:id,modelVersion:'state-v1',kickoff:iso(k),capturedAt:iso(k-60000),winnerId,rankScore:.65,sides:[{side:'away',id:'a'},{side:'home',id:'h'}],projected:{a:pa,h:ph}});
  r.push({id,status:'hit',actualWinnerId:winnerId,actual:{a,h},observedAt:iso(k+3600000),source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20260101'});
 }
 const future=start+200*day,report=M.fixtureLearning(b,r,future),score=report.groups['nba|state-v1'].score;
 assert.equal(score.spread.situation.feature,'projected-favorite-side');
 assert.equal(score.total.situation.feature,'projected-scoring-environment');
 assert.ok(score.spread.situation.holdoutBrier<score.spread.situation.baselineBrier);
 const p={start:(future+day)/1000,modelVersion:'state-v1',awayScore:100,homeScore:110};
 const a=M.fixtureEstimate(report,'nba',p,'spread',10,future),h=M.fixtureEstimate(report,'nba',{...p,awayScore:110,homeScore:100},'spread',-10,future);
 assert.equal(a.kind,'validated favorite-side residual');assert.ok(a.lower>.9&&h.higher>.9);
 const low=M.fixtureEstimate(report,'nba',p,'total',210,future),high=M.fixtureEstimate(report,'nba',{...p,awayScore:120,homeScore:130},'total',250,future);
 assert.equal(low.kind,'validated scoring-environment residual');assert.ok(low.lower>.9&&high.higher>.9);
 assert.equal(M.fixtureEstimate(report,'ncaab',p,'total',210,future),null);
 // An apparent historical relation that reverses in later fixtures cannot deploy.
 const reversed=r.map((x,i)=>i<112?x:{...x,actual:{a:b[i].projected.a-(r[i].actual.a-b[i].projected.a),h:b[i].projected.h-(r[i].actual.h-b[i].projected.h)},status:'miss',actualWinnerId:b[i].winnerId==='a'?'h':'a'});
 const testReport=M.fixtureLearning(b,reversed,future);
 assert.equal(testReport.groups['nba|state-v1'].score.spread.situation,undefined);
 assert.equal(testReport.groups['nba|state-v1'].score.total.situation,undefined);
});

test('late-game response changes pregame spread distribution only after chronological validation',()=>{
 const b=[],r=[],future=start+300*day;
 for(let i=0;i<240;i++){const k=start+i*day,id='response'+i,positive=i%2===0;
  const win=(teamId,swing,tag)=>({teamId,windows:{10:{sample:10,events:Array.from({length:10},(_,j)=>tag+j),averageLateSwing:swing,checkpointCounts:{leading:4,trailing:4,competitive:2}}}});
  const flow={policy:'observed-team-score-response-v1',scope:'nba',gameId:id,kickoff:iso(k),sides:{away:win('a',positive?8:-8,'away'),home:win('h',positive?-8:8,'home')}};
  b.push({id,scope:'nba',kind:'matchup',gameId:id,modelVersion:'response-v1',kickoff:iso(k),capturedAt:iso(k-60000),winnerId:'h',rankScore:.65,sides:[{side:'away',id:'a'},{side:'home',id:'h'}],projected:{a:100,h:105},scoreResponse:flow});
  r.push({id,status:positive?'miss':'hit',actualWinnerId:positive?'a':'h',actual:{a:positive?110:90,h:positive?95:115},observedAt:iso(k+3600000),source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20260101'});
 }
 const report=M.fixtureLearning(b,r,future),g=report.groups['nba|response-v1'].score;
 assert.equal(g.responseCoverage.train,168);assert.equal(g.responseCoverage.holdout,72);
 assert.equal(g.spread.response.feature,'verified-late-score-response');
 const p={start:(future+day)/1000,modelVersion:'response-v1',awayScore:100,homeScore:105};
 const a=M.fixtureEstimate(report,'nba',{...p,responseFeature:{scope:'nba',value:'away-response'}},'spread',5,future);
 const h=M.fixtureEstimate(report,'nba',{...p,responseFeature:{scope:'nba',value:'home-response'}},'spread',5,future);
 assert.equal(a.kind,'validated late-game score-response residual');assert.ok(a.higher>.9&&h.lower>.9);
 assert.notEqual(M.fixtureEstimate(report,'nba',p,'spread',5,future).kind,a.kind);
 assert.notEqual(M.fixtureEstimate(report,'nba',{...p,responseFeature:{scope:'nhl',value:'away-response'}},'spread',5,future).kind,a.kind);
 const flow=b[0].scoreResponse,stamp=Date.parse(flow.kickoff);
 assert.equal(M.lateResponse('nba',flow,flow.gameId,stamp,'a','h'),'away-response');
 assert.equal(M.lateResponse('nba',flow,flow.gameId,stamp,'h','a'),null);
 assert.equal(M.lateResponse('ncaab',flow,flow.gameId,stamp,'a','h'),null);
 assert.equal(M.lateResponse('nba',flow,flow.gameId,stamp+day,'a','h'),null);
 const invalid=structuredClone(flow);invalid.sides.away.windows[10].events[0]=flow.gameId;
 assert.equal(M.lateResponse('nba',invalid,flow.gameId,stamp,'a','h'),null);
 const reversed=r.map((x,i)=>i<168?x:{...x,status:x.status==='hit'?'miss':'hit',actualWinnerId:x.actualWinnerId==='a'?'h':'a',actual:{a:200-x.actual.a,h:210-x.actual.h}});
 assert.equal(M.fixtureLearning(b,reversed,future).groups['nba|response-v1'].score.spread.response,undefined);
 const noContext=b.map(x=>({...x,scoreResponse:null}));
 assert.equal(M.fixtureLearning(noContext,r,future).groups['nba|response-v1'].score.spread.response,undefined);
});
