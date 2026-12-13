const test=require('node:test'),assert=require('node:assert/strict'),A=require('./tennis-daily-coverage.cjs');
const now=Date.parse('2026-12-13T04:00Z'),start=Date.parse('2026-12-12T18:00Z'),base={id:'tennis/atp:1',stamp:start+40*60000,ids:['a','b'],names:['A','B'],completed:true,exceptional:false,winner:1,sets:[[0,4,2,3],[4,3,4,4]],stats:[{},{}],bestOf:5,tournament:'Next Gen ATP Finals'};
const f={forecastId:'f',matchId:base.id,asOf:'2026-12-12T10:00Z',target:{stamp:start,ids:['a','b']},winner:0,score:.1,sets:[null,null,null,null,null]};
test('daily coverage includes misses and finals without predictions independently of set-projection availability',()=>{
 const other={...base,id:'tennis/atp:2'},future={...base,id:'tennis/atp:3',stamp:now+3600000,completed:false,winner:null},retired={...base,id:'tennis/atp:4',exceptional:true};
 const r=A.report([base,other,future,retired],[f,{...f,asOf:'2026-12-12T19:00Z',winner:1}],[{forecastId:'f',matchId:base.id,ids:base.ids,observedAt:'2026-12-12T23:00Z',actualWinner:'b',exceptional:false}],{atp:{dailyOK:true}},now);
 assert.equal(r.tours.atp.discovered,4);assert.equal(r.tours.atp.miss,1);assert.equal(r.tours.atp.finalWithoutPrediction,1);assert.equal(r.tours.atp.scheduled,1);assert.equal(r.tours.atp.exceptional,1);assert.equal(r.tours.atp.missingSettlement,0);assert.equal(r.tours.atp.evaluation.setN,0);assert.equal(r.tours.wta.sourceState,'unavailable');assert.equal(r.calendarCompletenessVerified,false);
});
test('reject conflicting finals and preserve missing settlement explicitly',()=>{
 const r=A.report([base,{...base,winner:0}],[f],[],{atp:{dailyOK:true,dailyCapped:true}},now);
 assert.equal(r.tours.atp.finalUnverified,1);assert.equal(r.tours.atp.graded,0);assert.equal(r.tours.atp.sourceState,'capped');
 assert.equal(A.report([base],[f],[],{atp:{dailyOK:true}},now).tours.atp.missingSettlement,1);
 assert.equal(A.eligible({...f,asOf:'2026-12-12T18:10Z'},base,now),false);
});


test('empty late scoreboard never erases retained same-day finals',()=>{
 const x=A.report([base],[f],[],{atp:{dailyOK:true,dailySourceEvents:0,dailyNormalized:0}},now).tours.atp;
 assert.equal(x.sourceState,'empty_daily_feed_retained_history');assert.equal(x.discovered,1);assert.equal(x.miss,1);
});
