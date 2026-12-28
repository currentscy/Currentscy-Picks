const test=require('node:test'),assert=require('node:assert/strict'),D=require('./tennis-daily.js');
const now=Date.parse('2026-12-05T08:00:00Z'),p=(i,score=.2,stamp=now+3600000)=>({matchId:'m'+i,asOf:new Date(now-1000).toISOString(),target:{id:'m'+i,stamp,ids:['a'+i,'b'+i],names:['A'+i,'B'+i]},score,coverage:80,summaries:[{n:20},{n:20}],winner:0});
test('midnight Pacific uses DST correctly',()=>{assert.equal(D.day(now-1),'20261204');assert.equal(D.day(now),'20261205');assert.equal(D.day(Date.parse('2026-07-01T06:59:59Z')),'20260630');assert.equal(D.day(Date.parse('2026-07-01T07:00:00Z')),'20260701')});
test('rank ten, exclude other days and unsupported or post-start forecasts',()=>{const rows=Array.from({length:14},(_,i)=>p(i,(i+1)/20));rows.push(p(20,.99,now-3600000),{...p(21,.99),winner:null},{...p(22,.99),asOf:new Date(now+7200000).toISOString()});const b=D.build(rows,now);assert.equal(b.qualified,14);assert.equal(b.entries.length,10);assert.equal(b.entries[0].matchId,'m13');assert.equal(b.calibrated,false);assert.equal(D.current(b,now+86400000),false)});
test('small samples and lower coverage reduce ranking',()=>{const x=p(1),y={...x,coverage:50,summaries:[{n:10},{n:10}]};assert.ok(D.rank(x)>D.rank(y));assert.equal(D.rank({...x,summaries:[{n:3},{n:20}]}),null)});
test('new board excludes started matches while existing published board remains valid',()=>{const t=p(1,.2,now+1000),b=D.build([t,t],now);assert.equal(b.entries.length,1);assert.equal(D.build([t,t],now+5000).entries.length,0);assert.equal(D.current(b,now+5000),true)});

test('daily ranking excludes placeholders and rejects boards containing them',()=>{const x=p(1),bad={...p(2,.9),target:{...p(2).target,names:['TBD','TBA']}};const b=D.build([x,bad],now);assert.equal(b.entries.length,1);assert.equal(D.current({...b,entries:[{...b.entries[0],names:['TBD','TBA']}]},now),false)});

test('one tennis board checkpoint per match, earliest approved model wins and shadow rows never rank',()=>{const x=p(1),late={...x,asOf:new Date(now).toISOString(),winner:1},shadow={...x,asOf:new Date(now-2000).toISOString(),competitionShadow:true,winner:1};const b=D.build([late,shadow,x],now);assert.equal(b.entries.length,1);assert.equal(b.entries[0].winner,'A1');assert.equal(D.current(b,now),true);assert.equal(D.current({...b,entries:[{...b.entries[0],winner:'B1'}]},now),false);assert.equal(D.current({...b,entries:[{...b.entries[0],model:shadow}]},now),false)});

test('saved winner settlement requires exact archive identity, preserves original pick and rejects conflicts',()=>{
 const stamp=now+3600000,t={id:'tennis/atp:42',stamp,ids:['a','b'],names:['Alpha Player','Beta Player']},p={matchId:t.id,forecastId:t.id+'|v1',target:t,asOf:new Date(now).toISOString(),winner:0};
 const o={forecastId:p.forecastId,matchId:p.matchId,ids:t.ids,stamp,actualWinner:'a',observedAt:new Date(stamp+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'},after=stamp+7200000;
 assert.equal(D.settlement(p,[],now).status,'pending');assert.equal(D.settlement(p,[o],after).status,'hit');assert.equal(D.settlement(p,[{...o,actualWinner:'b'}],after).status,'miss');assert.equal(D.settlement(p,[o,{...o,actualWinner:'b'}],after).status,'unverified');assert.equal(D.settlement(p,[{...o,exceptional:true}],after).status,'void');assert.equal(D.settlement(p,[{...o,forecastId:'wrong'}],after).status,'unverified');
 const lower={...p,matchId:'live-tennis:42',shadowOnly:false,target:{...t,id:'live-tennis:42',providerIds:['101','102']}},result={matchId:lower.matchId,asOf:p.asOf,stamp,observedAt:o.observedAt,predicted:0,actual:1,status:'miss',providerIds:['101','102'],source:'live-tennis-detail'};
 assert.equal(D.lowerSettlement(lower,result,after).status,'miss');assert.equal(D.lowerSettlement(lower,{...result,providerIds:['102','101']},after).status,'unverified');
});

test('market archive preserves original quotes, rejects mismatched fixtures, and grades model and market on common results',()=>{
 const K=require('./tennis-market.js'),stamp=now+3600000,t={id:'tennis/atp:42',stamp,ids:['a','b'],names:['Alpha Player','Beta Player']},p={matchId:t.id,forecastId:t.id+'|v1',target:t,asOf:new Date(now-2000).toISOString(),winner:0};
 const id='KXATPMATCH-TEST',f={id,tour:'ATP',start:new Date(stamp).toISOString(),playerNames:t.names.slice().reverse(),winnerMarket:{source:'Kalshi public markets',eventTicker:id,observedAt:new Date(now-1000).toISOString(),quotes:[{ticker:id+'-B',name:'Beta Player',bid:.58,ask:.62},{ticker:id+'-A',name:'Alpha Player',bid:.38,ask:.42}]}},d={observedAt:new Date(now).toISOString(),matches:[f]};
 const verified=K.marketsForFixtures([t],d,now);assert.equal(verified[t.id].quotes.away.mid,.4);assert.equal(K.marketsForFixtures([t,{...t,id:'tennis/atp:43'}],d,now)[t.id],undefined);
 const initial=K.report(null,[p],d,[],[],now),q=K.lookup(p,initial.rows);assert.equal(q.quotes[0].mid,.4);assert.equal(q.favorite,1);assert.equal(q.quoteTiming,'later-pregame');assert.equal(initial.added,1);
 const later={...d,matches:[{...f,winnerMarket:{...f.winnerMarket,quotes:[{...f.winnerMarket.quotes[0],bid:.48,ask:.52},{...f.winnerMarket.quotes[1],bid:.48,ask:.52}]}}]};
 assert.deepEqual(K.report(initial,[p],later,[],[],now).rows,initial.rows);
 assert.equal(K.report(null,[p],{...d,matches:[f,{...f,id:'KXATPMATCH-OTHER'}]},[],[],now).rows.length,0);
 assert.equal(K.quote(p,{...f,tour:'WTA'},now),null);assert.equal(K.quote(p,{...f,start:new Date(stamp+3*3600000).toISOString()},now),null);assert.equal(K.quote(p,f,stamp+1),null);
 const o={forecastId:p.forecastId,matchId:p.matchId,ids:t.ids,stamp,actualWinner:'a',observedAt:new Date(stamp+3600000).toISOString(),source:'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard'};
 const graded=K.report(initial,[p],d,[o],[],stamp+7200000);assert.equal(graded.groups.ATP.n,1);assert.equal(graded.groups.ATP.modelHits,1);assert.equal(graded.groups.ATP.marketHits,0);assert.equal(graded.groups.ATP.disagreements,1);
});
