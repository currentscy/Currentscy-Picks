const test=require('node:test'),assert=require('node:assert/strict'),T=require('./tennis-tactical.js'),M=require('./tennis.js');
const DAY=86400000,now=Date.parse('2026-12-14T18:00Z'),target={id:'tennis/atp:target',ids:['a','b'],names:['Alpha Player','Beta Player'],stamp:now+DAY,tier:'ATP Challenger',surface:'Hard',bestOf:3};
const rows=Array.from({length:24},(_,i)=>({id:'tennis/atp:'+i,stamp:now-(100-i*3)*DAY,ids:['a','b'],names:target.names,winner:i<10?1:0,completed:true,exceptional:false,surface:'Hard',tier:i<6?'ITF M25':'ATP Challenger',bestOf:3,sets:i<10?[[4,3],[6,6]]:[[6,6],[4,3]],stats:[{servePoints:.64,returnPoints:.40},{servePoints:.60,returnPoints:.36}]}));
test('opponent context is chronological, shrunk and tier specific',()=>{
 const idx=T.index(rows,now),q=T.opponentContext(target,idx,now),a=q.players[0];
 assert.equal(q.tier,'challenger');assert.equal(idx.players.get('a')[0].expected,null);assert.ok(a.adjusted.n>=5);assert.ok(a.sameTier.n>=5);assert.ok(a.comparableStyle.n>=5);assert.ok(a.adjusted.value>0);assert.ok(Math.abs(a.adjusted.value)<1);
 const future={...rows[0],id:'future',stamp:now-DAY,winner:1};assert.deepEqual(T.opponentContext(target,T.index([...rows,future],now),now),q);
 assert.equal(T.opponentContext(target,idx,now-3*DAY),null);
 const noStats=T.opponentContext(target,T.index(rows.map(m=>({...m,stats:[{},{}]})),now),now);assert.equal(noStats.players[0].opponentStyle,null);assert.equal(noStats.players[0].comparableStyle.value,null);
});
test('challenger replaces existing weights without modifying baseline or forcing sparse picks',()=>{
 const features=[{label:'Historical strength',weight:10,value:.5},{label:'Court surface',weight:20,value:.5},{label:'Opponent-adjusted form',weight:20,value:.2},{label:'Comparable opponent strength',weight:15,value:.2}],base={target,matchId:target.id,version:M.VERSION,forecastId:target.id+'|'+M.VERSION,asOf:new Date(now).toISOString(),winner:0,score:M.featureScore(features),coverage:65,summaries:[{n:24},{n:24}],features,sets:[0,0,null],setScores:[null,null,null]};
 const idx=T.index(rows,now),q=T.challenge(base,idx,now);assert.ok(q.model);assert.equal(q.model.coverage,base.coverage);assert.deepEqual(q.model.features.map(f=>f.weight),features.map(f=>f.weight));assert.equal(base.features[2].value,.2);assert.equal(T.challenge({...base,winner:null},idx,now).model,null);assert.equal(T.challenge(base,T.index(rows.slice(0,2),now),now).model,null);
});

test('measured comparable serving and returning rates use chronological opponent profiles and suppress sparse evidence',()=>{
 const q=T.inspect(target,T.index(rows,now),now),a=q.players[0];
 assert.ok(a.comparableRates.servePoints.n>=5);assert.ok(a.comparableRates.returnPoints.n>=5);
 assert.ok(Math.abs(a.comparableRates.servePoints.value-.64)<1e-9);
 assert.ok(Math.abs(a.comparableRates.returnPoints.value-.40)<1e-9);
 assert.equal(a.comparableRates.servePoints.scope,'matching recorded court');
 assert.ok(q.matchups.some(x=>x.label==='Serve vs return points'&&x.sameScope));
 const sparse=T.inspect(target,T.index(rows.slice(0,4),now),now);
 assert.equal(sparse.players[0].comparableRates.servePoints.value,null);
 const future={...rows[0],id:'future',stamp:now-DAY,stats:[{servePoints:.1,returnPoints:.1},{servePoints:.9,returnPoints:.9}]};
 assert.deepEqual(T.inspect(target,T.index([...rows,future],now),now),q);
 const html=M.tacticalPanel({target,tactical:q});assert.match(html,/Measured performance against similar opponents/);assert.match(html,/64.0%/);
});
