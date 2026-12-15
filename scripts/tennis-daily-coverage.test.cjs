const test=require('node:test'),assert=require('node:assert/strict'),A=require('./tennis-daily-coverage.cjs');
const now=Date.parse('2026-12-13T04:00Z'),start=Date.parse('2026-12-12T18:00Z'),base={id:'tennis/atp:1',stamp:start+40*60000,ids:['a','b'],names:['A','B'],completed:true,exceptional:false,winner:1,sets:[[0,4,2,3],[4,3,4,4]],stats:[{},{}],bestOf:5,tournament:'Next Gen ATP Finals'};
const f={forecastId:'f',matchId:base.id,asOf:'2026-12-12T10:00Z',target:{id:base.id,stamp:start,ids:['a','b'],names:['A','B']},winner:0,score:.1,sets:[null,null,null,null,null]};
const outcome={forecastId:'f',matchId:base.id,ids:base.ids,stamp:base.stamp,observedAt:'2026-12-12T23:00Z',actualWinner:'b',exceptional:false,source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'};
test('daily coverage includes misses and finals without predictions independently of set-projection availability',()=>{
 const other={...base,id:'tennis/atp:2'},future={...base,id:'tennis/atp:3',stamp:now+3600000,completed:false,winner:null},retired={...base,id:'tennis/atp:4',exceptional:true};
 const r=A.report([base,other,future,retired],[f,{...f,asOf:'2026-12-12T19:00Z',winner:1}],[outcome],{atp:{dailyOK:true}},now);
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
 assert.equal(x.sourceState,'empty_daily_feed_retained_history');assert.equal(x.discovered,1);assert.equal(x.miss,0);assert.equal(x.missingSettlement,1);
});

test('discovery audit counts feeds separately, deduplicates exact pairings and retains earlier observations',()=>{
 const t='2026-12-12T20:00Z',x={id:'live:1',start:t,playerNames:['Aoi Ito','Yuka Naito'],tour:'ITF',modelEligible:false},y={...x,id:'KX1',playerNames:['Yuka Naito','Aoi Ito']};
 const s={liveTennis:{observedAt:'2026-12-12T19:00Z',matches:[x]},kalshi:{observedAt:'2026-12-12T19:00Z',matches:[y,{...x,id:'tomorrow',start:'2026-12-13T20:00Z'}]}};
 const r=A.report([base],[f],[outcome],{},now,s);
 assert.equal(r.discoveryCoverage.sourceRows,2);assert.equal(r.discoveryCoverage.distinctExactNamePairs,1);assert.equal(r.discoveryCoverage.discoveryOnlyPairs,1);assert.equal(r.discoveryCoverage.verifiedFinals,null);assert.equal(r.tours.atp.graded,1);
 const next=A.report([],[],[],{},now+1000,{liveTennis:{observedAt:new Date(now).toISOString(),matches:[]}},r);
 assert.equal(next.discoveryCoverage.sourceRows,2);assert.equal(next.discoveryCoverage.distinctExactNamePairs,1);
 assert.equal(A.report([],[],[],{},now+86400000,null,r).discoveryCoverage.sourceRows,0);
});

test('daily accuracy excludes missing, contradictory, wrong-source and shadow-only settlements',()=>{
 for(const outcomes of [[],[outcome,{...outcome,actualWinner:'a'}],[{...outcome,source:'unverified'}]]){const t=A.report([base],[f],outcomes,{},now).tours.atp;assert.equal(t.graded,0);assert.equal(t.missingSettlement,1);assert.equal(t.accuracy,null)}
 assert.equal(A.report([base],[f],[outcome],{},now).tours.atp.miss,1);
 assert.equal(A.report([base],[{...f,competitionShadow:true}],[outcome],{},now).tours.atp.graded,0);
});
