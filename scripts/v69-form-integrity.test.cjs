'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('../ai-core/form-integrity-v69.js'),I=require('../ai-core/player-intelligence-v647.js'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const now=Date.parse('2026-12-27T20:00:00Z'),kickoff=now+3600000,options={fixtureId:'match',kickoff,now},day=86400000;
const rows=xs=>xs.map((result,i)=>({id:'g'+i,at:now-(i+1)*day,result,scored:result==='W'?2:result==='D'?1:0,allowed:1}));
test('order matters: same win counts, different recent trend and streak',()=>{
 const a=F.summarize(rows(['W','W','W','L','L','L','W','W','W','L']),options),b=F.summarize(rows(['L','L','L','W','W','W','W','W','W','L']),options);
 assert.equal(a.windows[10].w,b.windows[10].w);assert.equal(a.direction,'improving');assert.equal(b.direction,'declining');assert.equal(a.streak.length,3);assert.equal(b.streak.length,3);assert.equal(a.windows[20].n,10);
});
test('Sydney and Macarthur screenshot: recent streaks and draws preserved',()=>{
 const mac=F.summarize(rows(['L','W','W','W','L']),options),syd=F.summarize(rows(['W','W','D','D','W']),options);
 assert.equal(mac.windows[5].w,3);assert.equal(syd.windows[5].d,2);assert.equal(syd.windows[5].l,0);assert.deepEqual(syd.streak,{result:'W',length:2});assert.equal(mac.direction,'insufficient-sample');
});
test('current, future, duplicated and conflicting games do not become form evidence',()=>{
 const a=rows(['W','L','D']),bad={...a[1],result:'W',scored:2};const wrong={...a[2],id:'other',scored:3,result:'W'};
 const out=F.summarize([...a,a[0],bad,wrong,{...a[0],id:'match'},{...a[0],id:'future',at:kickoff}],options);
 assert.deepEqual(out.results,['W']);assert.ok(out.excluded>=4);
});
test('soccer expected total is not scoreline total; archived score and model remain unchanged',()=>{
 const p={awayScore:2,homeScore:1,winner:'Barcelona',soccerIntelligence:{awayXg:2.68,homeXg:1.18,awayWin:.72,draw:.15,homeWin:.13}};
 const before=JSON.stringify(p),s=F.soccerView(p,{base:{away:2,home:1},applied:{away:1,home:1}});
 assert.equal(s.scorelineTotal,3);assert.ok(Math.abs(s.goals.total-3.86)<1e-12);assert.equal(Math.round(s.goals.awayScoreChance*100),93);assert.equal(Math.round(s.goals.homeScoreChance*100),69);assert.deepEqual(s.score,{away:2,home:1});assert.equal(JSON.stringify(p),before);
 assert.equal(F.soccerView({...p,soccerIntelligence:{...p.soccerIntelligence,awayWin:.95}}).outcome,null);
 assert.equal(F.soccerView({awayScore:-1,homeScore:2}),null);
 assert.equal(F.soccerView({awayScore:2,homeScore:1},{base:{away:3,home:1},away:{xg:2},home:{xg:1}}).goals,null);
});
test('saved 1–2 prediction does not silently become 1–1; current evidence cannot overwrite trace',()=>{
 const p={awayScore:1,homeScore:2,winner:'Sydney FC'},saved={base:{away:1,home:2},applied:{away:1,home:1},away:{xg:1.24},home:{xg:1.57}};
 assert.deepEqual(F.soccerView(p,saved).score,{away:1,home:2});assert.equal(F.soccerView(p,saved).scorelineSide,'home');
});
test('player form captured for EXACT line both directions, no probability change or market input',()=>{
 const values=[92,79,65,48,35,20,28,15,24,18],history=values.map((value,i)=>({gameId:'old'+i,date:new Date(now-(i+1)*day).toISOString(),value}));
 const base={sport:'nfl',metric:'recYds',line:25,gameId:'match',kickoff:new Date(kickoff).toISOString(),now,rows:history};
 const over=I.analyze(base),under=I.analyze({...base,direction:'under'});assert.equal(over.chronologicalForm.windows[3].mean,(92+79+65)/3);assert.equal(over.chronologicalForm.windows[10].hits+under.chronologicalForm.windows[10].hits,10);assert.ok(over.chronologicalForm.productionDelta>0);assert.ok(Math.abs(over.enhancedProbability+under.enhancedProbability-1)<1e-12);
 assert.deepEqual(I.analyze({...base,marketPrice:.1}),over);
});
test('browser scripts parse and release includes live asset checker',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');assert.match(html,/BUILD v6\.9/);assert.match(html,/Last 10/);assert.match(html,/Expected total goals/);assert.match(html,/Separate cross-competition research/);assert.doesNotMatch(html,/Round up only when the fractional goal reaches/);
 for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)){if(m[1].trim())new vm.Script(m[1]);}
 assert.match(fs.readFileSync(path.join(__dirname,'../.github/workflows/publish-website-release.yml'),'utf8'),/scripts\/v69-form-integrity\.test\.cjs/);
 assert.match(fs.readFileSync(path.join(__dirname,'phase5-live-site-check.cjs'),'utf8'),/ai-core\/form-integrity-v69\.js/);
});
test('bounded form performance, no extra data-source calls by the pure module',()=>{
 const sample=rows(Array.from({length:182},(_,i)=>['W','L','D'][i%3]));const start=performance.now();for(let i=0;i<500;i++)F.summarize(sample,options);assert.ok(performance.now()-start<2500);
});

test('verified negative NFL yardage is retained in chronological milestone evidence',()=>{
 const F=require('../ai-core/form-integrity-v69.js');
 const rows=[{date:100,value:-3},{date:200,value:8},{date:300,value:4}];
 assert.equal(F.playerForm(rows,5,'under','threshold','rushYds').windows[3].hits,2);
 assert.equal(F.playerForm(rows,5,'over','threshold','rushYds').windows[3].mean,3);
 assert.equal(F.playerForm(rows,5,'over','threshold','pts'),null);
});
test('dominant and winless streaks are never classified mixed or stable across shared sport form',()=>{
 for(const results of [Array(10).fill('W'),['W','W','W','W','W','D','W','W','W','D']])assert.equal(F.summarize(rows(results),options).classification,'winning-streak');
 assert.equal(F.summarize(rows(Array(10).fill('L')),options).classification,'losing-streak');
 assert.equal(F.summarize(rows(['W','D','W','D','W']),options).classification,'unbeaten');
});
