const test=require('node:test'),assert=require('node:assert/strict'),A=require('./pick-audit.cjs'),S=require('./settle-pick-audit.cjs');
const date='2026-12-05T20:00:00Z',before='2026-12-05T08:00:00Z',now=Date.parse('2026-12-06T02:00:00Z');
const teams=[{homeAway:'away',team:{id:'1',displayName:'Away'}},{homeAway:'home',team:{id:'2',displayName:'Home'}}],g={id:'g1',date,competitors:teams};
const p={winner:'Away',rankScore:.8,awayScore:110,homeScore:100,comparison:{awayScored:111,homeScored:98,awayAllowed:99,homeAllowed:105},reason:'Better recent scoring'};
const r=A.makeRecord('nba',g,p,before,'top',1,'20261205');
function source(a,b,status={name:'STATUS_FINAL',completed:true,description:'Final'},route='basketball/nba'){return [{url:'https://site.api.espn.com/apis/site/v2/sports/'+route+'/scoreboard',data:{events:[{id:'g1',date,competitions:[{id:'g1',date,status:{type:status,period:2},competitors:teams.map((x,i)=>({...x,score:i?String(b):String(a)}))}]}]}}]}
test('actual decision saved with immutable identity, concise reasons and no raw game history',()=>{assert.equal(r.winnerId,'1');assert.equal(r.rank,1);assert.equal(r.reason,p.reason);assert.equal(r.factors[0].favors,'1');assert.equal(A.makeRecord('nba',g,p,date,'top',1),null);assert.equal(A.makeRecord('nba',g,{...p,winner:'Draw'},before),null);assert.equal(A.makeRecord('nba',g,{...p,rankScore:.9},before,'top',1,'20261205').id,r.id);assert.equal(r.competitors,undefined)});
test('hit/miss/draw and source-final identity are independently settled, never inferred from elapsed time',()=>{assert.equal(S.finalFrom(r,source(110,100),now).status,'hit');const miss=S.finalFrom(r,source(90,100),now);assert.equal(miss.status,'miss');assert.equal(miss.actualWinnerId,'2');assert.match(S.makeReview(r,miss,null),/decisive tactical cause is not verified/);assert.equal(S.finalFrom(r,source(100,100),now),null);assert.equal(S.finalFrom(r,source(1,0,{completed:false}),now),null);const bad=source(1,0);bad[0].data.events[0].competitions[0].competitors[0].team={id:'3'};assert.equal(S.finalFrom(r,bad,now),null)});
test('accuracy does not double-count a top selection in the all-matchup denominator and never claims 90 from small samples',()=>{const m=A.makeRecord('nba',g,p,before);const v=S.report([r,m],[{id:r.id,status:'hit',actualWinnerId:'1'},{id:m.id,status:'hit',actualWinnerId:'1'}],now).scopes.nba;assert.equal(v.top.graded,1);assert.equal(v.matchup.graded,1);assert.equal(v.factors[0].n,1);assert.equal(v.target.threshold,null)});
test('candidate threshold is chronological and remains inactive',()=>{const rows=Array.from({length:120},(_,i)=>({kickoff:new Date(Date.UTC(2025,0,i+1)).toISOString(),rankScore:i%2?.95:.5,status:i%2?'hit':'miss'}));const t=S.target(rows);assert.equal(t.active,false);assert.ok(t.holdoutCoverage<1);assert.equal(t.holdoutAccuracy,1)});

test('soccer draw archived and reversed venue rejected',()=>{const p2={...p,winner:'Draw most likely',winnerId:'draw',rankScore:.4,awayScore:1,homeScore:1,modelVersion:'soccer-v4.2.11',soccerIntelligence:{awayWin:.3,homeWin:.3,draw:.4}};const rec=A.makeRecord('soccer:eng.1',g,p2,before);assert.equal(rec.winnerId,'draw');assert.equal(S.finalFrom(rec,source(1,1,undefined,'soccer/eng.1'),now).status,'hit');const wrong=source(1,1,undefined,'soccer/eng.1');wrong[0].data.events[0].competitions[0].competitors[0].homeAway='home';assert.equal(S.finalFrom(rec,wrong,now),null);assert.equal(S.finalFrom(rec,source(2,1,undefined,'soccer/eng.1'),now).status,'miss')});

test('older soccer picks cannot train the current model threshold',()=>{const scope='soccer:eng.1';const old=Array.from({length:120},(_,i)=>({...r,id:'old'+i,scope,modelVersion:'website-v4.2.9',kickoff:new Date(Date.UTC(2025,0,i+1)).toISOString()}));const results=old.map(x=>({id:x.id,status:'hit',actualWinnerId:'1'}));const x=S.report(old,results,now).scopes[scope];assert.equal(x.currentModel.total,0);assert.equal(x.currentModelThreshold.threshold,null)});


test('NCAA phase9 settlement requires exact event, competition, kickoff, venue and completed final status',()=>{
 const F=require('./ncaa-qb-feedback.cjs'),q={id:'ncaa-test',scope:'ncaa',kind:'matchup',gameId:'123',eventId:'123',kickoff:'2026-12-05T18:00:00Z',capturedAt:'2026-12-05T16:00:00Z',winnerId:'a',sides:[{id:'a',side:'away'},{id:'h',side:'home'}]},time=Date.parse('2026-12-05T23:00Z'),url='https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?dates=20261205';
 const c={id:'123',date:q.kickoff,status:{type:{name:'STATUS_FINAL',completed:true}},competitors:[{team:{id:'a'},homeAway:'away',score:'31',winner:true},{team:{id:'h'},homeAway:'home',score:'24',winner:false}]},board=(c,url2=url)=>[{url:url2,data:{events:[{id:'123',competitions:[c]}]}}];
 const x=S.finalFrom(q,board(c),time);assert.equal(x.status,'hit');assert.equal(x.provenance.predictionHash,F.predictionHash(q));assert.equal(x.provenance.awayId,'a');
 for(const bad of [{...c,id:'124'},{...c,date:'2026-12-05T19:00:00Z'},{...c,status:{type:{name:'STATUS_IN_PROGRESS',completed:true}}},{...c,competitors:c.competitors.map(t=>({...t,homeAway:t.homeAway==='away'?'home':'away'}))},{...c,competitors:c.competitors.map(t=>({...t,score:'24'}))}])assert.equal(S.finalFrom(q,board(bad),time),null);
 assert.equal(S.finalFrom(q,board(c,'https://example.com'),time),null);
});


test('NFL paired research capture is immutable, separate from matchup and requires strict settlement identity',()=>{const V=require('./contextual-feature-validation.cjs'),F=require('./ncaa-qb-feedback.cjs'),at=Date.parse(before),q={...p,awayScore:24,homeScore:20,scoreIntegrity:{hybrid:{policy:'nfl-hybrid-team-v1',jointRemovalPolicy:'nfl-fixed-family-replay-v1',combined:{away:24,home:20,expected:[24,20]},jointRemovals:[{factors:['pass','run'],without:{expected:[23,21]}}]}}},[trial]=A.nflTacticalCaptures({g1:q},[g],at);assert.ok(trial);assert.notEqual(trial.id,A.makeRecord('nfl',g,q,at).id);assert.equal(trial.id,A.nflTacticalCaptures({g1:q},[g],at+1000)[0].id);assert.equal(A.nflTacticalCaptures({g1:q},[g],Date.parse(date)).length,0);const b=source(24,20,{name:'STATUS_FINAL',completed:true});b[0].url='https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';b[0].data.events[0].competitions[0].id='g1';const r={...S.finalFrom(trial,b,now),id:trial.id,observedAt:new Date(now).toISOString()};assert.equal(r.contextualSettlement.predictionHash,F.predictionHash(trial));assert.equal(V.final(trial,r,now).proof,'exact_final');const legacy={...r};delete legacy.contextualSettlement;assert.equal(V.final(trial,legacy,now),null);assert.equal(V.final({...trial,rankScore:.51},r,now),null);});


test('Pacific daily audit counts all immutable prediction records and only the first matchup per fixture',()=>{
 const day='20261212',now=Date.parse('2026-12-13T04:00Z'),p={id:'a',scope:'tennis',sourcePath:'tennis/atp',gameId:'tennis/atp:1',kind:'matchup',kickoff:'2026-12-12T18:00Z',capturedAt:'2026-12-12T08:00Z',winner:'A'};
 const rows=[p,{...p,id:'b',capturedAt:'2026-12-12T10:00Z'},{...p,id:'c',kind:'top'},{...p,id:'d',gameId:'tennis/atp:2',kickoff:'2026-12-13T05:00Z'},{...p,id:'e',gameId:'tennis/atp:3'},{...p,id:'f',gameId:'tennis/atp:4',capturedAt:p.kickoff}];
 const r=[{id:'a',status:'miss',actualWinnerId:'B',observedAt:'2026-12-12T22:00Z'},{id:'b',status:'hit',actualWinnerId:'A',observedAt:'2026-12-12T22:00Z'},{id:'c',status:'miss',observedAt:'2026-12-12T22:00Z'}];
 const x=S.dailyAudit(rows,r,day,now).scopes.tennis;
 assert.equal(x.kinds.matchup.records,4);assert.equal(x.kinds.matchup.hit,1);assert.equal(x.firstMatchups.records,3);assert.equal(x.firstMatchups.miss,1);assert.equal(x.firstMatchups.scheduled,1);assert.equal(x.firstMatchups.unresolved,1);assert.equal(x.firstMatchups.accuracy,0);assert.equal(x.kinds.top.miss,1);
 const y=S.dailyAudit(rows,[...r,{...r[0],status:'hit'}],day,now).scopes.tennis;
 assert.equal(y.firstMatchups.conflict,1);assert.equal(y.firstMatchups.graded,0);
});

test('NFL tactical revisions retain distinct verified adaptive weights without rewriting baseline or duplicating unchanged feedback',()=>{
 const at=Date.parse(before),t=new Date(at-3600000).toISOString(),f={family:'pass',weight:1.04,feedbackGames:5,feedbackResultAt:t,contribution:.02},q={...p,awayScore:24,homeScore:20,scoreIntegrity:{hybrid:{policy:'nfl-hybrid-team-v1',jointRemovalPolicy:'nfl-fixed-family-replay-v1',combined:{away:24,home:20},jointRemovals:[{factors:['pass','run']}],feedbackGeneratedAt:t,factors:[f]}}};
 const capture=x=>A.nflTacticalCaptures({g1:x},[g],at)[0].id,old={...q,scoreIntegrity:{hybrid:{...q.scoreIntegrity.hybrid,factors:[{...f,weight:1}]}}};
 assert.notEqual(capture(q),capture(old));assert.equal(capture(q),capture(q));
 const future={...q,scoreIntegrity:{hybrid:{...q.scoreIntegrity.hybrid,factors:[{...f,feedbackResultAt:date}]}}};assert.equal(capture(future),capture(old));
});

test('archive-only refresh reuses settled outcomes and never rewrites records or calls providers',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pick-audit-report-'));
 try{
  const pred=path.join(root,'predictions','nba','20261205.json'),result=path.join(root,'results','nba','20261205.json');
  const actual={id:r.id,status:'hit',actualWinnerId:'1',observedAt:new Date(now).toISOString()};
  A.write(pred,[r]);A.write(result,[actual]);const p0=fs.readFileSync(pred),r0=fs.readFileSync(result);
  const metrics=S.reportOnly(now,root);
  assert.deepEqual(metrics,{predictions:1,settled:1,providerCalls:0});
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'report.json'))),JSON.parse(JSON.stringify(S.report([r],[actual],now))));
  assert.deepEqual(fs.readFileSync(pred),p0);assert.deepEqual(fs.readFileSync(result),r0);
  assert.deepEqual(fs.readdirSync(root).sort(),['predictions','report.json','results']);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
