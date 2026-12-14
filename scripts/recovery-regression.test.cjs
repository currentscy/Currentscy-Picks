/* Deterministic cross-module regression: actual capture/selection paths, no provider requests. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const D=require('../ai-core/soccer-draw-risk.js'),P=require('./soccer-draw-policy.cjs'),A=require('./pick-audit.cjs'),T=require('../ai-core/tennis.js'),I=require('../ai-core/tennis-integrated-learning.js'),Daily=require('../ai-core/tennis-daily.js');
const now=Date.parse('2026-12-13T17:00:00Z'),DAY=86400000;
test('soccer production output survives archive and verified regulation settlement, and never learns from altered trace',()=>{
 const t=now-DAY,at=t-3600000,base={home:.39,away:.34,draw:.27,awayXg:1.15,homeXg:1.25,side:'home',awayScore:0,homeScore:1,sensitivityFloor:.32},q=D.apply(base,null,'eng.1',at,null);
 const g={id:'fixture',date:new Date(t).toISOString(),sourcePath:'soccer/eng.1',competitors:[{homeAway:'away',team:{id:'a',displayName:'Away'}},{homeAway:'home',team:{id:'h',displayName:'Home'}}]};
 const p={winner:'Draw most likely',winnerId:'draw',modelVersion:D.MODEL,rankScore:q.rankScore,awayScore:q.awayScore,homeScore:q.homeScore,soccerIntelligence:{homeWin:q.home,awayWin:q.away,draw:q.draw},soccerDrawRisk:q.drawRisk};
 const r=A.makeRecord('soccer:eng.1',g,p,new Date(at).toISOString());assert.ok(r);assert.equal(r.winnerId,'draw');assert.deepEqual(r.soccerDrawRisk,q.drawRisk);
 const final={id:r.id,status:'hit',actualOutcome:'draw',actual:{a:1,h:1},regulationVerified:true,observedAt:new Date(t+7200000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary'};
 assert.equal(P.report([r],[final],null,now).leagues['eng.1'].newHits,1);
 assert.deepEqual(P.report([{...r,soccerDrawRisk:{...r.soccerDrawRisk,multiplier:1.01}}],[final],null,now).leagues,{});
 assert.deepEqual(P.report([r],[{...final,regulationVerified:false}],null,now).leagues,{});
});
test('tennis actual upgraded prediction reaches daily board without stale set projections',()=>{
 const target={id:'tennis/atp:fixture',stamp:now+3600000,ids:['a','b'],names:['Alpha Player','Beta Player'],bestOf:3,surface:'Clay'};
 const base={version:T.VERSION,matchId:target.id,target,asOf:new Date(now-1000).toISOString(),winner:1,score:-.3,coverage:70,summaries:[{n:30},{n:30}],features:[{label:'Historical strength',weight:70,value:-.3}],projected:'0–2',sets:[1,1,null]};
 const c={version:I.VERSION,matchId:target.id,stamp:target.stamp,ids:target.ids,asOf:base.asOf,surface:'Clay',components:['surface'],features:[{label:'Historical strength',weight:70,value:.4}],score:.4,winner:0,baselineWinner:1,baselineScore:-.3};
 const p=I.apply(base,c,null,now);assert.equal(p.winner,0);assert.equal(p.projected,null);const board=Daily.build([p],now);assert.equal(board.entries.length,1);assert.equal(board.entries[0].winner,'Alpha Player');assert.equal(board.entries[0].model.version,p.version);assert.equal(Daily.build([p],target.stamp).entries.length,0);assert.equal(base.winner,1);
});
test('browser and background soccer forecast load the same risk engine; tennis publisher routes through integrated engine',()=>{
 const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),html=read('index.html'),runner=read('scripts/daily-winners.cjs'),tennis=read('scripts/tennis-research.cjs');
 assert.match(html,/soccer-draw-risk\.js/);assert.match(html,/CurrentscySoccerDrawRisk\?\.apply\(incumbent/);assert.match(runner,/require\('\.\.\/ai-core\/soccer-draw-risk\.js'\)/);assert.match(tennis,/Integrated\.apply\(base,u,integratedPolicy,at\)/);assert.match(tennis,/write\('integrated-learning\.json'/);
});

test('NCAA empty FBS response uses bounded Saturday fallback and verified completed fixtures',async()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),start=html.indexOf('async function trendFetchHistory('),end=html.indexOf('function trendLoadTeams(',start),load=new Function(html.slice(start,end)+';return trendFetchHistory')();
 const clock=Date.parse('2026-12-13T20:00Z');let fallback=0;
 const fetcher=async url=>{const u=new URL(url),d=u.searchParams.get('dates');if(u.searchParams.has('groups'))return {ok:true,json:async()=>({events:[]})};fallback++;const at=d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8)+'T18:00:00Z';return {ok:true,json:async()=>({events:[{id:d,date:at,status:{type:{completed:true,name:'STATUS_FINAL'}},competitions:[{competitors:[{team:{id:'a',displayName:'A'},homeAway:'away',score:'21'},{team:{id:'h',displayName:'H'},homeAway:'home',score:'14'}]}]}]})}};
 const q=await load('ncaa','football/college-football',clock,fetcher);assert.ok(q.records.get('a').length>=5);assert.ok(fallback<=18);assert.ok(q.records.get('a').every(x=>x.scored===21&&x.allowed===14));
});
