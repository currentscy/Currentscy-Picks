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
