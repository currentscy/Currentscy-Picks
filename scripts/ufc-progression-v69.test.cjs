'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),P=require('../ai-core/ufc-progression-v69.js'),fs=require('node:fs'),path=require('node:path');
const U=require('../ai-core/ufc.js'),F=require('../ai-core/ufc-factor-learning.js'),A=require('./pick-audit.cjs');
const now=Date.parse('2026-12-20T18:00Z'),opts={now,kickoff:new Date(now+86400000).toISOString(),rounds:3};
function profile(id,n=6){return {fighterId:'ufcstats:'+id,observedAt:new Date(now-1000).toISOString(),history:Array.from({length:n},(_,i)=>({boutKey:id+i,date:new Date(now-(i+1)*86400000).toISOString(),scheduledRounds:3,method:['ko','submission','decision'][i%3],won:i%2===0,stats:{seconds:[240,540,900][i%3],sl:20,sa:40,al:15,aa:30,head:12,body:5,leg:3,tl:2,ta:4,ol:1,oa:2,sub:1}}))}}
test('method and ending round masses match, duration respects scheduled rounds, strike projection uses observed duration',()=>{
 const a=profile('aaaa'),b=profile('bbbb'),q=P.estimate(a,b,opts);assert.ok(q);assert.equal(q.calibrated,false);assert.equal(q.sample.distinct,12);assert.equal(q.expectedMinutes,(240+540+900)/180);assert.ok(Math.abs(Object.values(q.methodShares).reduce((x,y)=>x+y,0)-1)<1e-9);assert.ok(Math.abs(q.roundShares.reduce((x,y)=>x+y.share,0)-1)<1e-9);assert.ok(q.strikes.left>=0&&q.strikes.right>=0);assert.ok(q.expectedMinutes<15);assert.equal(q.strikes.left,q.strikes.right);assert.ok(Math.abs(q.roundsDetail.reduce((s,r)=>s+r.strikes.left,0)-q.strikes.left)<1e-8);assert.ok(Math.abs(['head','body','leg'].reduce((s,k)=>s+q.targets[k].left,0)-q.strikes.left)<1e-8);assert.ok(q.takedowns.left>0&&q.submissionAttempts.right>0);
});
test('missing rate is not zero, debut or missing round format cannot create a forecast',()=>{
 const a=profile('aaaa'),b=profile('bbbb');for(const x of a.history)delete x.stats.sl;
 const q=P.estimate(a,b,opts);assert.equal(q.strikes.left,null);assert.ok(q.strikes.right>0);assert.equal(P.estimate(a,profile('cccc',2),opts),null);assert.equal(P.estimate(a,b,{...opts,rounds:null}),null);assert.equal(P.estimate(a,b,{...opts,now:Date.parse(opts.kickoff)}),null);
});
test('reject identity, future observation, duplicate conflict and wrong duration; no invented extra rounds',()=>{
 const a=profile('aaaa'),b=profile('bbbb');assert.equal(P.estimate(a,a,opts),null);assert.equal(P.estimate({...a,observedAt:opts.kickoff},b,opts),null);
 const row=a.history[0];a.history.push({...row,stats:{...row.stats,seconds:100}});assert.equal(P.observe(a,now,3).some(r=>r.id===row.boutKey),false);
 a.history.push({...a.history[1],boutKey:'future',date:opts.kickoff});assert.equal(P.observe(a,now,3).some(r=>r.id==='future'),false);
 assert.equal(P.estimate(profile('aaaa'),profile('bbbb'),{...opts,rounds:5}),null);
});
test('one native engine and pane are connected to current browser and release verifiers',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');assert.doesNotMatch(html,/<script[^>]+ufc-progression-v69\.js/);assert.match(html,/ufcProgressionResearch\(g,progress/);assert.equal(P.estimate,U.estimateProgression);assert.match(html,/CurrentscyUFC\?\.forecast\(/);assert.match(html,/unvalidated|uncalibrated/);assert.match(fs.readFileSync(path.join(__dirname,'phase5-live-site-check.cjs'),'utf8'),/ufc-progression-v69\.js/);
});

test('a future-to-observation bout or contradictory mirrored win cannot affect fight progression',()=>{
 const a=profile('aaaa',7),b=profile('bbbb',7);
 const stale={...a,observedAt:new Date(now-2*86400000).toISOString()};
 assert.ok(P.observe(stale,now,3).every(r=>r.at<=Date.parse(stale.observedAt)));
 b.history[0]={...a.history[0]};
 const q=P.estimate(a,b,opts);
 assert.ok(q);assert.equal(q.sample.left,6);assert.equal(q.sample.right,6);assert.equal(q.sample.distinct,12);
 b.history[0]={...a.history[0],won:!a.history[0].won};
 assert.equal(P.estimate(a,b,opts).sample.distinct,13);
});

test('only verified scheduled rounds count; legacy full-distance decisions remain usable',()=>{
 const a=profile('aaaa'),b=profile('bbbb');for(const p of [a,b])for(const r of p.history)delete r.scheduledRounds;
 assert.equal(P.estimate(a,b,opts),null);assert.equal(P.observe(a,now,3).length,2);
});
test('native fixture forecast, original archive and separately saved progression share exact identity',()=>{
 const l={...profile('aaaa',12),name:'Away'},r={...profile('bbbb',12),name:'Home'};
 for(const x of l.history){x.won=true;Object.assign(x.stats,{sl:45,sa:60,al:10,aa:30,head:27,body:12,leg:6,tl:3,ta:5,ol:0,oa:3})}
 for(const x of r.history){x.won=false;Object.assign(x.stats,{sl:9,sa:40,al:40,aa:60,head:4,body:3,leg:2,tl:0,ta:4,ol:4,oa:5})}
 const g={id:'fight123',date:opts.kickoff,scheduledRounds:3,status:'Scheduled',competitors:[{homeAway:'away',team:{id:'1',displayName:'Away'}},{homeAway:'home',team:{id:'2',displayName:'Home'}}]};
 const p=U.forecast(g,{stats:[l,r]},now);assert.ok(p?.eligible);assert.equal(p.winner,'Away');assert.equal(p.winnerId,'1');assert.ok(U.savedProgression(p.fightProgression,g,now));
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]))}static now(){return now}}
 const runner=require('./daily-winners.cjs').make(async()=>{throw Error('Unexpected provider call')},Clock,{scope:'ufc',ufcProfiles:{fighters:[l,r],careers:[]}});
 const headless=runner.ufcProjection(g);assert.deepEqual(headless.fightProgression,p.fightProgression);assert.equal(headless.winner,p.winner);assert.equal(headless.rankScore,p.rankScore);
 assert.equal(U.savedProgression(p.fightProgression,{...g,id:'other'},now),null);assert.equal(U.savedProgression(p.fightProgression,{...g,scheduledRounds:5},now),null);assert.equal(U.savedProgression(p.fightProgression,g,now-1),null);
 assert.equal(U.savedProgression({...p.fightProgression,targets:{...p.fightProgression.targets,head:{left:999,right:0}}},g,now),null);
 const rec=A.makeRecord('ufc',g,p,now,'matchup');assert.ok(rec?.fightProgression);const archived=F.archived(g,[rec],now+1000);assert.deepEqual(archived.fightProgression,p.fightProgression);assert.equal(archived.winner,'Away');
 assert.equal(U.forecast(g,{stats:[l,r]},Date.parse(g.date)),null);
 assert.equal(U.forecast(g,{stats:[l,{...r,observedAt:opts.kickoff}]},now)?.fightProgression,undefined);
});
