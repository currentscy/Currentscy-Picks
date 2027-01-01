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

test('matched sport opponent tactical evidence changes only independently validated spread estimates',()=>{
 const T=require('../ai-core/tactical-intelligence.js'),b=[],r=[],packets=[],future=start+300*day;
 for(let i=0;i<240;i++){
  const k=start+i*day,id='nhl-tactical'+i,positive=i%2===0,at=iso(k-7200000),sides=[{side:'away',id:'a'},{side:'home',id:'h'}];
  const p={id,scope:'nhl',kind:'matchup',gameId:id,modelVersion:'tactical-v1',kickoff:iso(k),capturedAt:at,winnerId:'h',rankScore:.65,sides,projected:{a:2,h:3}};b.push(p);
  r.push({id,status:positive?'miss':'hit',actualWinnerId:positive?'a':'h',actual:{a:positive?5:1,h:positive?1:5},observedAt:iso(k+3600000),source:'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=20260101'});
  packets.push({version:T.VERSION,schemaVersion:1,productionChanged:false,scope:p.scope,gameId:id,kickoff:p.kickoff,capturedAt:iso(k-3600000),sides,baseline:{id,capturedAt:at,modelVersion:p.modelVersion,winnerId:p.winnerId,projected:p.projected},metrics:[{key:'shots',status:'identity-checked historical ESPN summaries',sample:[5,5],away:positive?37:23,home:positive?23:37,awayAgainst:positive?23:37,homeAgainst:positive?37:23}]});
 }
 const report=M.fixtureLearning(b,r,future,packets),group=report.groups['nhl|tactical-v1'];
 assert.equal(group.tacticalObservations,240);assert.equal(group.score.tacticalCoverage.train,168);assert.equal(group.score.spread.tactical.feature,'sport-opponent-tactics-v1');
 const raw=b[0],fixture={id:raw.id,gameId:raw.gameId,kickoff:raw.kickoff,capturedAt:raw.capturedAt,modelVersion:raw.modelVersion,winnerId:'h',awayId:'a',homeId:'h',awayScore:2,homeScore:3};
 const futureFixture={...fixture,gameId:'next',id:'next',kickoff:iso(future+day),capturedAt:iso(future-3600000)},packet={...packets[0],gameId:'next',kickoff:futureFixture.kickoff,capturedAt:iso(future),baseline:{...packets[0].baseline,id:'next',capturedAt:futureFixture.capturedAt}};
 const f=M.tacticalFeature('nhl',packet,futureFixture,future),p={fixtureId:'next',start:(future+day)/1000,awayId:'a',homeId:'h',modelVersion:'tactical-v1',awayScore:2,homeScore:3,tacticalFeature:f};
 const a=M.fixtureEstimate(report,'nhl',p,'spread',1,future);assert.equal(a.kind,'validated sport-specific opponent-tactical residual');assert.ok(a.higher>.9);
 assert.notEqual(M.fixtureEstimate(report,'nhl',{...p,tacticalFeature:{...f,awayId:'wrong'}},'spread',1,future).kind,a.kind);
 // Winner reliability gets an independently qualified adjustment in the exact
 // confidence bucket only, and neither replaces the published winner nor
 // changes any missing/invalid-packet fallback.
 assert.equal(group.winnerTacticalCoverage.train,168);
 assert.equal(group.winner.tactical.feature,'winner-tactical-alignment-v1');
 const win={...p,winnerSide:'home',rankScore:.65},w=M.fixtureEstimate(report,'nhl',win,'moneyline',null,future);
 assert.equal(w.kind,'validated opponent-tactical winner reliability');assert.ok(w.probability<.1);
 const aligned=M.tacticalFeature('nhl',{...packet,metrics:packets[1].metrics},futureFixture,future);
 assert.ok(M.fixtureEstimate(report,'nhl',{...win,tacticalFeature:aligned},'moneyline',null,future).probability>.9);
 for(const x of [{...win,tacticalFeature:null},{...win,tacticalFeature:{...f,winnerId:'a'}},{...win,tacticalFeature:{...f,gameId:'wrong'}},{...win,winnerSide:'draw'}])assert.equal(M.fixtureEstimate(report,'nhl',x,'moneyline',null,future).kind,'winner reliability');
 const insufficient=structuredClone(report);insufficient.groups['nhl|tactical-v1'].winner.tactical.bins[6].buckets.opposed.holdout=7;
 assert.equal(M.fixtureEstimate(insufficient,'nhl',win,'moneyline',null,future).kind,'winner reliability');
 assert.notEqual(M.fixtureEstimate(report,'nhl',{...win,rankScore:.75},'moneyline',null,future).kind,w.kind);
 assert.equal(M.tacticalFeature('nhl',{...packet,capturedAt:futureFixture.kickoff},futureFixture,future+day),null);
 assert.equal(M.tacticalFeature('nhl',{...packet,baseline:{...packet.baseline,projected:{a:3,h:3}}},futureFixture,future),null);
 assert.deepEqual(M.tacticalFeature('nhl',{...packet,market:{odds:.99}},futureFixture,future),f);
 assert.equal(M.tacticalFeature('nhl',{...packet,metrics:packet.metrics.map(x=>({...x,sample:[2,5]}))},futureFixture,future),null);
 const reversed=r.map((x,i)=>i<168?x:{...x,status:x.status==='hit'?'miss':'hit',actualWinnerId:x.actualWinnerId==='a'?'h':'a',actual:{a:x.actual.h,h:x.actual.a}});
 assert.equal(M.fixtureLearning(b,reversed,future,packets).groups['nhl|tactical-v1'].score.spread.tactical,undefined);
 assert.equal(M.fixtureLearning(b,reversed,future,packets).groups['nhl|tactical-v1'].winner?.tactical,undefined);
 assert.equal(M.fixtureLearning(b,r,future,[]).groups['nhl|tactical-v1'].score.spread.tactical,undefined);
});

test('same-version pooled soccer tactical residuals reject duplicates, local reversals and mismatched current evidence',()=>{
 const T=require('../ai-core/tactical-intelligence.js'),b=[],r=[],packets=[],future=start+400*day,leagues=['eng.1','esp.1','ita.1','ger.1','fra.1','por.1'];
 for(let i=0;i<360;i++){
  const k=start+i*day,id='soc-tactics'+i,scope='soccer:'+leagues[i%leagues.length],positive=Math.floor(i/leagues.length)%2===0,at=iso(k-7200000),sides=[{side:'away',id:'a'},{side:'home',id:'h'}],winner=positive?'a':'h';
  const p={id,scope,kind:'matchup',gameId:id,modelVersion:'soc-tactical-v1',kickoff:iso(k),capturedAt:at,winnerId:'h',rankScore:.65,sides,projected:{a:1,h:2}};b.push(p);
  r.push({id,status:positive?'miss':'hit',regulationVerified:true,actualWinnerId:winner,actual:{a:positive?4:0,h:positive?0:4},observedAt:iso(k+3600000),source:'https://site.api.espn.com/apis/site/v2/sports/soccer/'+scope.slice(7)+'/scoreboard?dates=20260101'});
  packets.push({version:T.VERSION,schemaVersion:1,productionChanged:false,scope,gameId:id,kickoff:p.kickoff,capturedAt:iso(k-3600000),sides,baseline:{id,capturedAt:at,modelVersion:p.modelVersion,winnerId:p.winnerId,projected:p.projected},metrics:[{key:'sot',status:'identity-checked historical ESPN summaries',sample:[5,5],away:positive?8:2,home:positive?2:8,awayAgainst:positive?2:8,homeAgainst:positive?8:2}]});
 }
 const report=M.fixtureLearning(b,r,future,packets),pool=report.soccerPools['soc-tactical-v1'],scope='soccer:eng.1';
 assert.equal(pool.tacticalCoverage.train,pool.train);assert.equal(pool.tacticalCoverage.holdout,pool.holdout);assert.equal(pool.train+pool.holdout,360);
 assert.equal(pool.spread.tactical.feature,'sport-opponent-tactics-v1');
 assert.ok(pool.leagues[scope].spread.tactics['away-tactical'].holdout>=3);
 assert.equal(report.groups[scope+'|soc-tactical-v1'].score,undefined);
 const fixture={id:'next',gameId:'next',kickoff:iso(future+day),capturedAt:iso(future-3600000),modelVersion:'soc-tactical-v1',winnerId:'h',awayId:'a',homeId:'h',awayScore:1,homeScore:2};
 const packet={...packets[0],gameId:'next',kickoff:fixture.kickoff,capturedAt:iso(future),baseline:{...packets[0].baseline,id:'next',capturedAt:fixture.capturedAt}};
 const f=M.tacticalFeature(scope,packet,fixture,future),p={fixtureId:'next',start:(future+day)/1000,awayId:'a',homeId:'h',modelVersion:fixture.modelVersion,awayScore:1,homeScore:2,tacticalFeature:f};
 const a=M.fixtureEstimate(report,scope,p,'spread',1,future);assert.equal(a.kind,'pooled opponent-tactical residual, league-checked');assert.ok(a.higher>.9);
 assert.notEqual(M.fixtureEstimate(report,scope,{...p,tacticalFeature:{...f,gameId:'wrong'}},'spread',1,future).kind,a.kind);
 assert.equal(M.fixtureEstimate(report,'soccer:aus.1',p,'spread',1,future),null);
 assert.notEqual(M.fixtureEstimate(report,scope,{...p,tacticalFeature:null},'spread',1,future).kind,a.kind);
 const noGate=structuredClone(report);delete noGate.soccerPools[fixture.modelVersion].leagues[scope].spread.tactics;
 assert.notEqual(M.fixtureEstimate(noGate,scope,p,'spread',1,future).kind,a.kind);
 const reversed=r.map((x,i)=>i<252||i%leagues.length!==0?x:{...x,status:x.status==='hit'?'miss':'hit',actualWinnerId:x.actualWinnerId==='a'?'h':'a',actual:{a:x.actual.h,h:x.actual.a}});
 const local=M.fixtureLearning(b,reversed,future,packets).soccerPools[fixture.modelVersion];
 assert.ok(local.spread.tactical);assert.equal(local.leagues[scope]?.spread?.tactics,undefined);
 const duplicate={...b[0],id:'duplicate',scope:'soccer:esp.1'},dupResult={...r[0],id:'duplicate',source:'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard?dates=20260101'};
 const dedup=M.fixtureLearning([...b,duplicate],[...r,dupResult],future,packets).soccerPools[fixture.modelVersion];
 assert.equal(dedup.train+dedup.holdout,359);
 const reversedAll=r.map((x,i)=>i<252?x:{...x,status:x.status==='hit'?'miss':'hit',actualWinnerId:x.actualWinnerId==='a'?'h':'a',actual:{a:x.actual.h,h:x.actual.a}});
 assert.equal(M.fixtureLearning(b,reversedAll,future,packets).soccerPools[fixture.modelVersion]?.spread.tactical,undefined);
});


test('measured tactical scoring environment learns balanced high and low chance games without hindsight',()=>{
 const T=require('../ai-core/tactical-intelligence.js'),b=[],r=[],packets=[],future=start+400*day;
 for(let i=0;i<360;i++){
  const k=start+i*day,id='total-tactics'+i,high=Math.floor(i/6)%2===0,at=iso(k-7200000),sides=[{side:'away',id:'a'},{side:'home',id:'h'}],scope='soccer:'+['eng.1','esp.1','ita.1','ger.1','fra.1','por.1'][i%6];
  const p={id,scope,kind:'matchup',gameId:id,modelVersion:'total-tactical-v1',kickoff:iso(k),capturedAt:at,winnerId:'h',rankScore:.65,sides,projected:{a:1,h:2}};b.push(p);
  r.push({id,status:'hit',regulationVerified:true,actualWinnerId:'h',actual:{a:high?2:0,h:high?4:1},observedAt:iso(k+3600000),source:'https://site.api.espn.com/apis/site/v2/sports/soccer/'+scope.slice(7)+'/scoreboard?dates=20260101'});
  const v=high?9:2;packets.push({version:T.VERSION,schemaVersion:1,productionChanged:false,scope,gameId:id,kickoff:p.kickoff,capturedAt:iso(k-3600000),sides,baseline:{id,capturedAt:at,modelVersion:p.modelVersion,winnerId:p.winnerId,projected:p.projected},metrics:[{key:'sot',status:'identity-checked historical ESPN summaries',sample:[5,5],away:v,home:v,awayAgainst:v,homeAgainst:v}]});
 }
 const report=M.fixtureLearning(b,r,future,packets),pool=report.soccerPools['total-tactical-v1'],scope='soccer:eng.1';
 assert.equal(pool.tacticalCoverage.train,0);assert.equal(pool.environmentCoverage.train,pool.train);assert.equal(pool.environmentCoverage.holdout,pool.holdout);assert.equal(pool.total.environment.feature,'sport-tactical-environment-v1');
 const fixture={id:'next',gameId:'next',kickoff:iso(future+day),capturedAt:iso(future-3600000),modelVersion:'total-tactical-v1',winnerId:'h',awayId:'a',homeId:'h',awayScore:1,homeScore:2};
 const packet={...packets[0],gameId:'next',kickoff:fixture.kickoff,capturedAt:iso(future),baseline:{...packets[0].baseline,id:'next',capturedAt:fixture.capturedAt}};
 const f=M.tacticalFeature(scope,packet,fixture,future),p={fixtureId:'next',start:(future+day)/1000,awayId:'a',homeId:'h',modelVersion:fixture.modelVersion,awayScore:1,homeScore:2,tacticalFeature:f};
 assert.equal(f.value,null);const a=M.fixtureEstimate(report,scope,p,'total',3,future);assert.equal(a.kind,'pooled tactical scoring-environment residual, league-checked');assert.ok(a.higher>.9);
 const low=M.tacticalFeature(scope,{...packet,metrics:packet.metrics.map(x=>({...x,away:2,home:2,awayAgainst:2,homeAgainst:2}))},fixture,future);
 assert.ok(M.fixtureEstimate(report,scope,{...p,tacticalFeature:low},'total',3,future).lower>.9);
 assert.notEqual(M.fixtureEstimate(report,scope,{...p,tacticalFeature:{...f,gameId:'wrong'}},'total',3,future).kind,a.kind);
 assert.notEqual(M.fixtureEstimate(report,scope,{...p,tacticalFeature:{...f,environment:2}},'total',3,future).kind,a.kind);
 const noGate=structuredClone(report);delete noGate.soccerPools[fixture.modelVersion].leagues[scope].total.environments;assert.notEqual(M.fixtureEstimate(noGate,scope,p,'total',3,future).kind,a.kind);
 const reverse=x=>({...x,actual:x.actual.a===2?{a:0,h:1}:{a:2,h:4}});
 const local=M.fixtureLearning(b,r.map((x,i)=>i>=252&&i%6===0?reverse(x):x),future,packets).soccerPools[fixture.modelVersion];
 assert.ok(local.total.environment);assert.equal(local.leagues[scope]?.total?.environments,undefined);
 assert.equal(M.fixtureLearning(b,r.map((x,i)=>i>=252?reverse(x):x),future,packets).soccerPools[fixture.modelVersion]?.total.environment,undefined);
 const duplicate={...packets[0],metrics:packets[0].metrics.map(x=>({...x,away:2,home:2,awayAgainst:2,homeAgainst:2}))};
 assert.equal(M.fixtureLearning(b,r,future,[...packets,duplicate]).soccerPools[fixture.modelVersion].environmentCoverage.train,pool.train-1);
 // League-specific learning also consumes this exact feature without pooling.
 const ownB=b.map(x=>({...x,scope})),ownR=r.map(x=>({...x,source:'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=20260101'})),ownPackets=packets.map(x=>({...x,scope}));
 const own=M.fixtureLearning(ownB,ownR,future,ownPackets);
 assert.equal(M.fixtureEstimate(own,scope,p,'total',3,future).kind,'validated sport-specific tactical scoring-environment residual');
});

test('winner-oriented tactical fallback learns against the actual residual incumbent without forcing a draw or overriding rank reliability',()=>{
 const T=require('../ai-core/tactical-intelligence.js'),b=[],r=[],packets=[],future=start+400*day,scope='nhl';
 for(let i=0;i<300;i++){
  const k=start+i*day,id='winner-residual'+i,away=i%2===0,aligned=Math.floor(i/2)%2===0,tacticalAway=away===aligned,at=iso(k-7200000),sides=[{side:'away',id:'a'},{side:'home',id:'h'}];
  const winner=away?'a':'h',projected={a:away?3:2,h:away?2:3},actual=aligned?projected:{a:projected.h,h:projected.a};
  const p={id,scope,kind:'matchup',gameId:id,modelVersion:'winner-residual-v1',kickoff:iso(k),capturedAt:at,winnerId:winner,sides,projected};b.push(p);
  r.push({id,status:aligned?'hit':'miss',actualWinnerId:aligned?winner:away?'h':'a',actual,observedAt:iso(k+3600000),source:'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=20260101'});
  packets.push({version:T.VERSION,schemaVersion:1,productionChanged:false,scope,gameId:id,kickoff:p.kickoff,capturedAt:iso(k-3600000),sides,baseline:{id,capturedAt:at,modelVersion:p.modelVersion,winnerId:winner,projected},metrics:[{key:'shots',status:'identity-checked historical ESPN summaries',sample:[5,5],away:tacticalAway?37:23,home:tacticalAway?23:37,awayAgainst:tacticalAway?23:37,homeAgainst:tacticalAway?37:23}]});
 }
 const report=M.fixtureLearning(b,r,future,packets),group=report.groups['nhl|winner-residual-v1'],q=group.score.spread.winnerResidual;
 assert.equal(group.winner,undefined);assert.equal(group.score.winnerResidualCoverage.train,210);
 assert.equal(q.feature,'winner-oriented-tactical-residual-v1');assert.ok(q.holdoutBrier<q.baselineBrier*.95);
 const fixture={id:'next',gameId:'next',kickoff:iso(future+day),capturedAt:iso(future-3600000),modelVersion:'winner-residual-v1',winnerId:'a',awayId:'a',homeId:'h',awayScore:3,homeScore:2};
 const packet={...packets[0],gameId:'next',kickoff:fixture.kickoff,capturedAt:iso(future),baseline:{...packets[0].baseline,id:'next',capturedAt:fixture.capturedAt}};
 const f=M.tacticalFeature(scope,packet,fixture,future),p={fixtureId:'next',start:(future+day)/1000,awayId:'a',homeId:'h',modelVersion:fixture.modelVersion,awayScore:3,homeScore:2,winnerSide:'away',tacticalFeature:f};
 const result=M.fixtureEstimate(report,scope,p,'moneyline',null,future);assert.equal(result.kind,'validated tactical winner residual');assert.ok(result.probability>.9);
 const opposed=M.tacticalFeature(scope,{...packet,metrics:packets[2].metrics},fixture,future);
 assert.ok(M.fixtureEstimate(report,scope,{...p,tacticalFeature:opposed},'moneyline',null,future).probability<.1);
 for(const x of [{...p,tacticalFeature:null},{...p,tacticalFeature:{...f,winnerId:'h'}},{...p,tacticalFeature:{...f,gameId:'wrong'}},{...p,winnerSide:'draw'}])assert.notEqual(M.fixtureEstimate(report,scope,x,'moneyline',null,future).kind,result.kind);
 const noGate=structuredClone(report);noGate.groups['nhl|winner-residual-v1'].score.spread.winnerResidual.buckets.aligned.holdout=7;
 assert.notEqual(M.fixtureEstimate(noGate,scope,p,'moneyline',null,future).kind,result.kind);
 const reverse=r.map((x,i)=>i<210?x:{...x,actual:{a:x.actual.h,h:x.actual.a},status:x.status==='hit'?'miss':'hit',actualWinnerId:x.actualWinnerId==='a'?'h':'a'});
 assert.equal(M.fixtureLearning(b,reverse,future,packets).groups['nhl|winner-residual-v1'].score.spread.winnerResidual,undefined);
 const inconsistent=r.map((x,i)=>({...x,actual:{a:x.actual.h,h:x.actual.a}}));
 assert.equal(M.fixtureLearning(b,inconsistent,future,packets).groups['nhl|winner-residual-v1'].score.winnerResidualCoverage.train,0);
 const ranked=b.map(x=>({...x,rankScore:.85}));assert.equal(M.fixtureLearning(ranked,r,future,packets).groups['nhl|winner-residual-v1'].score.spread.winnerResidual,undefined);
});

test('pooled soccer winner residual requires exact local outcome validation and cannot override own or rank paths',()=>{
 const T=require('../ai-core/tactical-intelligence.js'),b=[],r=[],packets=[],future=start+600*day,leagues=['eng.1','esp.1','ita.1','ger.1','fra.1','por.1'];
 for(let i=0;i<480;i++){
  const j=Math.floor(i/leagues.length),k=start+i*day,id='pooled-winner'+i,away=j%2===0,aligned=Math.floor(j/2)%2===0,tacticalAway=away===aligned,at=iso(k-7200000),scope='soccer:'+leagues[i%leagues.length],sides=[{side:'away',id:'a'},{side:'home',id:'h'}];
  const winner=away?'a':'h',projected={a:away?2:1,h:away?1:2},actual=aligned?projected:{a:projected.h,h:projected.a},p={id,scope,kind:'matchup',gameId:id,modelVersion:'pooled-winner-v1',kickoff:iso(k),capturedAt:at,winnerId:winner,sides,projected};b.push(p);
  r.push({id,status:aligned?'hit':'miss',regulationVerified:true,actualWinnerId:aligned?winner:away?'h':'a',actual,observedAt:iso(k+3600000),source:'https://site.api.espn.com/apis/site/v2/sports/soccer/'+scope.slice(7)+'/scoreboard?dates=20260101'});
  packets.push({version:T.VERSION,schemaVersion:1,productionChanged:false,scope,gameId:id,kickoff:p.kickoff,capturedAt:iso(k-3600000),sides,baseline:{id,capturedAt:at,modelVersion:p.modelVersion,winnerId:winner,projected},metrics:[{key:'sot',status:'identity-checked historical ESPN summaries',sample:[5,5],away:tacticalAway?8:2,home:tacticalAway?2:8,awayAgainst:tacticalAway?2:8,homeAgainst:tacticalAway?8:2}]});
 }
 const report=M.fixtureLearning(b,r,future,packets),scope='soccer:eng.1',version='pooled-winner-v1',pool=report.soccerPools[version],q=pool.spread.winnerResidual;
 assert.equal(pool.winnerResidualCoverage.train,336);assert.equal(q.feature,'winner-oriented-tactical-residual-v1');
 assert.ok(pool.leagues[scope].spread.winnerResiduals.opposed.holdout>=3);assert.equal(report.groups[scope+'|'+version].score,undefined);
 const fixture={id:'next',gameId:'next',kickoff:iso(future+day),capturedAt:iso(future-3600000),modelVersion:version,winnerId:'a',awayId:'a',homeId:'h',awayScore:2,homeScore:1};
 const packet={...packets[0],gameId:'next',kickoff:fixture.kickoff,capturedAt:iso(future),baseline:{...packets[0].baseline,id:'next',capturedAt:fixture.capturedAt}};
 const f=M.tacticalFeature(scope,packet,fixture,future),p={fixtureId:'next',start:(future+day)/1000,awayId:'a',homeId:'h',modelVersion:version,awayScore:2,homeScore:1,winnerSide:'away',tacticalFeature:f};
 const alignedResult=M.fixtureEstimate(report,scope,p,'moneyline',null,future);assert.ok(alignedResult.probability>.9);
 const opposed=M.tacticalFeature(scope,{...packet,metrics:packets[12].metrics},fixture,future),opposedP={...p,tacticalFeature:opposed};
 const result=M.fixtureEstimate(report,scope,opposedP,'moneyline',null,future);assert.equal(result.kind,'pooled tactical winner residual, league-checked');assert.ok(result.probability<.1);
 const noGate=structuredClone(report);delete noGate.soccerPools[version].leagues[scope].spread.winnerResiduals;
 assert.notEqual(M.fixtureEstimate(noGate,scope,p,'moneyline',null,future).kind,result.kind);
 for(const x of [{...opposedP,tacticalFeature:{...opposed,winnerId:'h'}},{...opposedP,winnerSide:'draw'},{...opposedP,tacticalFeature:{...opposed,gameId:'wrong'}}])assert.notEqual(M.fixtureEstimate(report,scope,x,'moneyline',null,future).kind,result.kind);
 assert.equal(M.fixtureEstimate(report,'soccer:aus.1',p,'moneyline',null,future),null);
 const own=structuredClone(report);own.groups[scope+'|'+version].score={train:100,holdout:40,through:pool.through,spread:{histogram:[[0,100]],holdoutBrier:.2}};
 assert.equal(M.fixtureEstimate(own,scope,p,'moneyline',null,future).kind,'score-residual estimate');
 const ranked=structuredClone(report);ranked.groups[scope+'|'+version].winner={train:100,n:40,through:pool.through,rates:{7:.7}};
 assert.equal(M.fixtureEstimate(ranked,scope,{...p,rankScore:.75},'moneyline',null,future).kind,'winner reliability');
 const reversed=r.map((x,i)=>i<336||i%6!==0?x:{...x,actual:{a:x.actual.h,h:x.actual.a},status:x.status==='hit'?'miss':'hit',actualWinnerId:x.actualWinnerId==='a'?'h':'a'});
 const local=M.fixtureLearning(b,reversed,future,packets).soccerPools[version];assert.ok(local.spread.winnerResidual);
 assert.equal(local.leagues[scope]?.spread?.winnerResiduals,undefined);
 const dupe={...b[0],id:'dupe',scope:'soccer:esp.1'},dupResult={...r[0],id:'dupe',source:'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard?dates=20260101'};
 const dedup=M.fixtureLearning([...b,dupe],[...r,dupResult],future,packets).soccerPools[version];assert.equal(dedup.train+dedup.holdout,479);
});
