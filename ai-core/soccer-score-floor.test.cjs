'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./soccer-score-floor.js'),A=require('../scripts/pick-audit.cjs'),fs=require('node:fs'),path=require('node:path');
const now=Date.parse('2026-12-20T21:30:00Z'),kick=Date.parse('2026-12-21T14:45:00Z'),g={id:'hil-riy',date:new Date(kick).toISOString(),competitors:[{homeAway:'away',team:{id:'hil',displayName:'Al Hilal'}},{homeAway:'home',team:{id:'riy',displayName:'Al Riyadh'}}],completed:false,status:'Scheduled',sourcePath:'soccer/sau.1'};
const p=()=>({awayScore:2,homeScore:1,winner:'Al Hilal',winnerId:'hil',rankScore:.81,modelVersion:'soccer-v4.6.14-draw-v1',comparison:{awayScored:2,homeScored:.4,awaySample:5,homeSample:5},soccerIntelligence:{awayXg:2.5,homeXg:.5,awayWin:.81,homeWin:.15,draw:.04}});
test('Al Hilal / Al Riyadh example projects 2–0, not 2–1; original means, probabilities and model winner remain intact',()=>{
 const q=p(),before=JSON.stringify(q),t=F.legacyProject(g,q,null,now);assert.deepEqual(t.applied,{away:2,home:0});assert.deepEqual(t.base,{away:2,home:1});assert.equal(t.home.recent.mean,.4);assert.equal(JSON.stringify(q),before);assert.equal(F.outcome(t.applied),'away');
});
test('threshold is strict: 0.8499 is zero, 0.85 and higher do not force zero',()=>{
 const q=p();q.comparison.homeScored=.85;q.soccerIntelligence.homeXg=.85;assert.equal(F.legacyProject(g,q,null,now),null);
 q.comparison.homeScored=.8499;assert.equal(F.legacyProject(g,q,null,now).applied.home,0);
 q.comparison.homeScored=1.2;q.soccerIntelligence.homeXg=.8499;assert.equal(F.legacyProject(g,q,null,now).applied.home,0);
});
test('both low scoring sides produce 0–0, even if the separate outcome model favors one side',()=>{
 const q=p();q.comparison.awayScored=.8;q.comparison.homeScored=.6;const t=F.legacyProject(g,q,null,now);
 assert.deepEqual(t.applied,{away:0,home:0});assert.equal(F.outcome(t.applied),'draw');assert.equal(q.winnerId,'hil');
});
test('reliable pregame recent form can override older league form; missing or insufficient samples do not invent zero',()=>{
 const q=p();q.comparison.homeScored=1.2;q.soccerIntelligence.homeXg=1.1;assert.equal(F.legacyProject(g,q,{homeScored:0,homeSample:1},now),null);
 assert.equal(F.legacyProject(g,q,{homeScored:.8,homeSample:5},now).applied.home,0);
 q.comparison={};q.historySample=undefined;q.soccerIntelligence={};assert.equal(F.legacyProject(g,q,{homeScored:.2,homeSample:2},now),null);
});
test('only pregame identity-matched correction may enter the archive; original prediction remains intact',()=>{
 const q=p();q.soccerScoreFloor=F.legacyProject(g,q,null,now);const archived=A.makeRecord('soccer:sau.1',g,q,now+20);
 assert.deepEqual(archived.projected,{hil:2,riy:1});assert.deepEqual(archived.soccerScoreFloor.applied,{away:2,home:0});
 assert.equal(F.legacyProject(g,q,null,kick),null);assert.equal(F.legacyProject({...g,completed:true},q,null,now),null);
 const altered={...g,id:'other'};assert.equal(F.saved(altered,q,now),null);
 const corrupt={...q,soccerScoreFloor:{...q.soccerScoreFloor,applied:{away:3,home:0}}};assert.equal(A.makeRecord('soccer:sau.1',g,corrupt,now+20).soccerScoreFloor,undefined);
 assert.ok(F.saved(g,q,kick+1000));
 const r={id:archived.id,status:'hit',regulationVerified:true,observedAt:new Date(kick+7200000).toISOString(),actual:{hil:2,riy:0}};
 const grade=F.evaluate(archived,r,kick+7300000);assert.equal(grade.baseError,1);assert.equal(grade.appliedError,0);assert.equal(grade.appliedExact,true);assert.equal(grade.automaticPromotion,false);assert.equal(r.status,'hit');
 assert.equal(F.evaluate(archived,{...r,regulationVerified:false},kick+7300000),null);
 assert.equal(F.evaluate({...archived,soccerScoreFloor:undefined},r,kick+7300000),null);
});
test('source preserves authoritative forecast and retains score floor as separate headless research',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),server=fs.readFileSync(path.join(__dirname,'../scripts/daily-winners.cjs'),'utf8');
 assert.match(html,/BUILD v6\.9/);assert.match(html,/esc\(displayedAway\+displayedHome\)/);assert.match(html,/Separate scoreline research checkpoint/);assert.match(html,/soccerView\(p,soccerFloor\)/);assert.match(html,/CurrentscySoccerScoreFloor\?\.project\(g,p,floorComparison,floorAt\)/);assert.match(server,/require\('\.\.\/ai-core\/soccer-score-floor\.js'\)/);
});

test('contextual decimal scoreline preserves the original prediction and shows scoring probability, not percent-of-a-goal',()=>{
 const q=p(),before=JSON.stringify(q),t=F.project(g,q,null,now);
 assert.equal(t.version,F.VERSION);assert.deepEqual(t.applied,{away:2,home:0});
 assert.equal(t.home.xg,.5);assert.ok(Math.abs(t.home.estimate-(.5+(.4-.5)/3))<1e-12);
 assert.ok(Math.abs(t.home.scoreChance-(1-Math.exp(-t.home.estimate)))<1e-12);
 assert.ok(Math.abs(F.contextual({xg:.4,recent:null}).scoreChance-(1-Math.exp(-.4)))<1e-12);
 assert.equal(t.calibrated,false);assert.equal(JSON.stringify(q),before);
});
test('recent weak scoring tempers but does not veto a strong matchup; opponent concessions are not added a second time',()=>{
 const q=p();q.soccerIntelligence.homeXg=1.2;
 q.comparison.awayAllowed=.6;
 const a=F.project(g,q,null,now);assert.equal(a.applied.home,1);assert.ok(a.home.estimate>.85&&a.home.estimate<1.2);
 q.comparison.awayAllowed=3;
 const b=F.project(g,q,null,now);assert.equal(b.home.estimate,a.home.estimate);
 q.soccerIntelligence.homeXg=.7;
 assert.equal(F.project(g,q,null,now).applied.home,0);
});
test('upward rounding requires .85 of the next goal; no first or extra goal forced by the winner',()=>{
 const c=x=>F.contextual({xg:x,recent:null}).score;
 assert.deepEqual([.4,.8499,.85,1,1.5,1.8499,1.85,2.84,2.85].map(c),[0,0,1,1,1,1,2,2,3]);
 const q=p();q.soccerIntelligence.awayXg=.8;q.soccerIntelligence.homeXg=.5;
 assert.deepEqual(F.project(g,q,null,now).applied,{away:0,home:0});assert.equal(q.winnerId,'hil');
});
test('missing, insufficient or invalid evidence never fabricates a new contextual score estimate',()=>{
 const q=p();q.comparison={};q.historySample=undefined;
 const a=F.project(g,q,{homeScored:0,homeSample:2},now);assert.equal(a.home.recent,null);assert.equal(a.home.estimate,.5);
 q.soccerIntelligence.homeXg=null;assert.equal(F.project(g,q,null,now),null);
});
test('contextual estimates are captured even if score unchanged and evaluated separately from 1X2; reject tampered traces',()=>{
 const q=p();q.homeScore=0;q.soccerScoreFloor=F.project(g,q,null,now);
 const a=A.makeRecord('soccer:sau.1',g,q,now+20);
 assert.deepEqual(a.projected,{hil:2,riy:0});assert.equal(a.soccerScoreFloor.version,F.VERSION);
 const r={id:a.id,status:'hit',regulationVerified:true,observedAt:new Date(kick+7200000).toISOString(),actual:{hil:2,riy:0}};
 const grade=F.evaluate(a,r,kick+7300000);
 assert.equal(grade.appliedExact,true);assert.equal(grade.scored.home,false);assert.ok(grade.goalBrier.home>0);assert.equal(grade.automaticPromotion,false);
 assert.equal(F.evaluate({...a,soccerScoreFloor:{...a.soccerScoreFloor,away:{...a.soccerScoreFloor.away,scoreChance:1}}},r,kick+7300000),null);
 assert.equal(F.project(g,q,null,kick),null);
});


// v6.3: standings display must never alter frozen predictions or score-floor behavior.
require('../dashboard/soccer-standings.test.cjs');
// v6.4: all-sport competition context and rivalry checks in permanent regression gate.
require('../dashboard/competition-context.test.cjs');
