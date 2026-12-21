'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./soccer-score-floor.js'),A=require('../scripts/pick-audit.cjs'),fs=require('node:fs'),path=require('node:path');
const now=Date.parse('2026-12-20T21:30:00Z'),kick=Date.parse('2026-12-21T14:45:00Z'),g={id:'hil-riy',date:new Date(kick).toISOString(),competitors:[{homeAway:'away',team:{id:'hil',displayName:'Al Hilal'}},{homeAway:'home',team:{id:'riy',displayName:'Al Riyadh'}}],completed:false,status:'Scheduled',sourcePath:'soccer/sau.1'};
const p=()=>({awayScore:2,homeScore:1,winner:'Al Hilal',winnerId:'hil',rankScore:.81,modelVersion:'soccer-v4.6.14-draw-v1',comparison:{awayScored:2,homeScored:.4,awaySample:5,homeSample:5},soccerIntelligence:{awayXg:2.5,homeXg:.5,awayWin:.81,homeWin:.15,draw:.04}});
test('Al Hilal / Al Riyadh example projects 2–0, not 2–1; original means, probabilities and model winner remain intact',()=>{
 const q=p(),before=JSON.stringify(q),t=F.project(g,q,null,now);assert.deepEqual(t.applied,{away:2,home:0});assert.deepEqual(t.base,{away:2,home:1});assert.equal(t.home.recent.mean,.4);assert.equal(JSON.stringify(q),before);assert.equal(F.outcome(t.applied),'away');
});
test('threshold is strict: 0.8499 is zero, 0.85 and higher do not force zero',()=>{
 const q=p();q.comparison.homeScored=.85;q.soccerIntelligence.homeXg=.85;assert.equal(F.project(g,q,null,now),null);
 q.comparison.homeScored=.8499;assert.equal(F.project(g,q,null,now).applied.home,0);
 q.comparison.homeScored=1.2;q.soccerIntelligence.homeXg=.8499;assert.equal(F.project(g,q,null,now).applied.home,0);
});
test('both low scoring sides produce 0–0, even if the separate outcome model favors one side',()=>{
 const q=p();q.comparison.awayScored=.8;q.comparison.homeScored=.6;const t=F.project(g,q,null,now);
 assert.deepEqual(t.applied,{away:0,home:0});assert.equal(F.outcome(t.applied),'draw');assert.equal(q.winnerId,'hil');
});
test('reliable pregame recent form can override older league form; missing or insufficient samples do not invent zero',()=>{
 const q=p();q.comparison.homeScored=1.2;q.soccerIntelligence.homeXg=1.1;assert.equal(F.project(g,q,{homeScored:0,homeSample:1},now),null);
 assert.equal(F.project(g,q,{homeScored:.8,homeSample:5},now).applied.home,0);
 q.comparison={};q.historySample=undefined;q.soccerIntelligence={};assert.equal(F.project(g,q,{homeScored:.2,homeSample:2},now),null);
});
test('only pregame identity-matched correction may enter the archive; original prediction remains intact',()=>{
 const q=p();q.soccerScoreFloor=F.project(g,q,null,now);const archived=A.makeRecord('soccer:sau.1',g,q,now+20);
 assert.deepEqual(archived.projected,{hil:2,riy:1});assert.deepEqual(archived.soccerScoreFloor.applied,{away:2,home:0});
 assert.equal(F.project(g,q,null,kick),null);assert.equal(F.project({...g,completed:true},q,null,now),null);
 const altered={...g,id:'other'};assert.equal(F.saved(altered,q,now),null);
 const corrupt={...q,soccerScoreFloor:{...q.soccerScoreFloor,applied:{away:3,home:0}}};assert.equal(A.makeRecord('soccer:sau.1',g,corrupt,now+20).soccerScoreFloor,undefined);
 assert.ok(F.saved(g,q,kick+1000));
 const r={id:archived.id,status:'hit',regulationVerified:true,observedAt:new Date(kick+7200000).toISOString(),actual:{hil:2,riy:0}};
 const grade=F.evaluate(archived,r,kick+7300000);assert.equal(grade.baseError,1);assert.equal(grade.appliedError,0);assert.equal(grade.appliedExact,true);assert.equal(grade.automaticPromotion,false);assert.equal(r.status,'hit');
 assert.equal(F.evaluate(archived,{...r,regulationVerified:false},kick+7300000),null);
 assert.equal(F.evaluate({...archived,soccerScoreFloor:undefined},r,kick+7300000),null);
});
test('source uses the same policy in the displayed score, total and headless archive',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),server=fs.readFileSync(path.join(__dirname,'../scripts/daily-winners.cjs'),'utf8');
 assert.match(html,/BUILD v5\.3\.4/);assert.match(html,/esc\(displayedAway\+displayedHome\)/);assert.match(html,/Scoreline outcome:/);assert.match(html,/CurrentscySoccerScoreFloor\?\.project\(g,p,floorComparison,floorAt\)/);assert.match(server,/require\('\.\.\/ai-core\/soccer-score-floor\.js'\)/);
});
