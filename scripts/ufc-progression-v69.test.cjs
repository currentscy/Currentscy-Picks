'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),P=require('../ai-core/ufc-progression-v69.js'),fs=require('node:fs'),path=require('node:path');
const now=Date.parse('2026-12-20T18:00Z'),opts={now,kickoff:new Date(now+86400000).toISOString(),rounds:3};
function profile(id,n=6){return {fighterId:'ufcstats:'+id,observedAt:new Date(now-1000).toISOString(),history:Array.from({length:n},(_,i)=>({boutKey:id+i,date:new Date(now-(i+1)*86400000).toISOString(),method:['ko','submission','decision'][i%3],won:i%2===0,stats:{seconds:[240,540,900][i%3],sl:20,sa:40,al:15,aa:30}}))}}
test('method and ending round masses match, duration respects scheduled rounds, strike projection uses observed duration',()=>{
 const a=profile('aaaa'),b=profile('bbbb'),q=P.estimate(a,b,opts);assert.ok(q);assert.equal(q.calibrated,false);assert.equal(q.sample.distinct,12);assert.equal(q.expectedMinutes,(240+540+900)/180);assert.ok(Math.abs(Object.values(q.methodShares).reduce((x,y)=>x+y,0)-1)<1e-9);assert.ok(Math.abs(q.roundShares.reduce((x,y)=>x+y.share,0)-1)<1e-9);assert.ok(q.strikes.left>=0&&q.strikes.right>=0);assert.ok(q.expectedMinutes<15);assert.equal(q.strikes.left,q.strikes.right);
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
test('new script and pane connected to current browser and release verifiers',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');assert.match(html,/ufc-progression-v69\.js/);assert.match(html,/ufcProgressionResearch\(g,a,b\)/);assert.match(html,/unvalidated|uncalibrated/);assert.match(fs.readFileSync(path.join(__dirname,'phase5-live-site-check.cjs'),'utf8'),/ufc-progression-v69\.js/);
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
