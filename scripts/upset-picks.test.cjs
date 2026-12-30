const test=require('node:test'),assert=require('node:assert/strict'),U=require('../dashboard/upset-picks.js');
const now=Date.parse('2026-12-05T18:00:00Z'),g={id:'1',date:'2026-12-05T20:00:00Z',status:'Scheduled',competitors:[{homeAway:'away',team:{id:'a',displayName:'Alpha'}},{homeAway:'home',team:{id:'b',displayName:'Beta'}}]},p={winner:'Beta',winProbability:.6,historySample:10,comparison:{awayScored:110,homeScored:105,awayAllowed:110,homeAllowed:100}},m={observedAt:new Date(now).toISOString(),source:'Kalshi public markets',normalized:{away:.3,home:.7}};
test('market underdog independently ranked, not a calibrated probability',()=>{const x=U.candidate(g,p,m,'nba',now);assert.equal(x.underdog,'Alpha');assert.equal(x.modelEstimate,.4);assert.equal(x.calibrated,false);assert.equal(x.signals[0],'Recent scoring advantage')});
test('reject postgame, missing market, no tactical evidence, stale quote, pickem',()=>{for(const [gg,pp,mm] of [[{...g,completed:true},p,m],[g,p,null],[g,{...p,comparison:{}},m],[g,p,{...m,observedAt:'2026-12-03T18:00:00Z'}],[g,p,{...m,normalized:{away:.5,home:.5}}]])assert.equal(U.candidate(gg,pp,mm,'nba',now),null)});
test('soccer keeps draw separate',()=>{const pp={...p,soccerIntelligence:{awayWin:.32,homeWin:.42,draw:.26,awayGames:10,homeGames:10,awayVenueGames:4,homeVenueGames:4}};const x=U.candidate(g,pp,{...m,normalized:{away:.2,home:.55,draw:.25}},'soccer',now);assert.equal(x.modelEstimate,.32);assert.equal(x.marketDraw,.25)});
test('no fabricated tennis probabilities',()=>{const x=U.candidate(g,{winner:'Alpha',rankScore:.2,eligible:true,features:[{label:'Return edge',value:.2}]},m,'tennis',now);assert.equal(x.modelEstimate,null);assert.equal(x.rankScore,.2);assert.equal(x.gap,null)});
test('exact market pair and date, reject ambiguity',()=>{const event={series_ticker:'KXNBAGAME',event_ticker:'KXNBAGAME-26DEC05AB',title:'Alpha vs Beta',markets:['Alpha','Beta'].map((t,i)=>({event_ticker:'KXNBAGAME-26DEC05AB',ticker:'T'+i,status:'active',yes_sub_title:t,yes_bid_dollars:i?.68:.28,yes_ask_dollars:i?.72:.32}))};assert.ok(U.marketFor(g,'nba',[event],new Date(now).toISOString()));assert.equal(U.marketFor(g,'nba',[event,{...event}],new Date(now).toISOString()),null);assert.equal(U.marketFor(g,'nba',[{...event,title:'Alpha vs Gamma'}],new Date(now).toISOString()),null)});
test('daily scope prevents next-day entries, no more than five',()=>{const list=Array.from({length:7},(_,i)=>({...g,id:String(i)}));const preds=Object.fromEntries(list.map(x=>[x.id,p])),markets=Object.fromEntries(list.map(x=>[x.id,m]));assert.equal(U.build('nba','20261205',list,preds,markets,now).entries.length,5);assert.equal(U.build('nba','20261206',list,preds,markets,now).entries.length,0)});

test('same-day rematch is ambiguous, do not guess market identity',()=>{assert.equal(U.uniqueDailyFixture(g,[g]),true);assert.equal(U.uniqueDailyFixture(g,[g,{...g,id:'2',date:'2026-12-05T22:00:00Z'}]),false)});

test('uncalibrated estimates do not publish value gaps or extreme longshot reversals',()=>{assert.equal(U.candidate(g,p,m,'nba',now).gap,null);assert.equal(U.candidate(g,p,{...m,normalized:{away:.03,home:.97}},'ncaab',now),null)});

test('shared fresh market disagreement is separate from the upset rank and baseline',()=>{
 const quote={source:'Kalshi public markets',eventTicker:'EXACT',observedAt:new Date(now).toISOString(),quotes:{away:{ticker:'A',bid:.45,ask:.47},home:{ticker:'B',bid:.53,ask:.55}}};
 const before=JSON.stringify(p),winner={...p,winner:'Alpha'};
 const x=U.marketDisagreement(g,winner,quote,'nfl',now);
 assert.equal(x.disagreement,true);assert.equal(x.chosen,'away');assert.equal(x.favorite,'home');assert.equal(Math.round(x.values.away*100),46);
 assert.equal(U.marketDisagreement(g,p,quote,'nfl',now).disagreement,false);
 assert.equal(U.marketDisagreement(g,null,quote,'nfl',now).disagreement,false);
 assert.equal(U.marketDisagreement(g,winner,quote,'nfl',now+91000),null);
 assert.equal(U.marketDisagreement({...g,completed:true},winner,quote,'nfl',now),null);
 assert.equal(U.marketDisagreement(g,winner,{...quote,quotes:{...quote.quotes,home:{ticker:'A',bid:.53,ask:.55}}},'nfl',now),null);
 assert.equal(U.marketDisagreement(g,winner,{...quote,quotes:{away:{ticker:'A',bid:.49,ask:.51},home:{ticker:'B',bid:.49,ask:.51}}},'nfl',now).disagreement,false);
 assert.equal(JSON.stringify(p),before);
});
test('soccer compares against draw without fabricating missing outcome',()=>{
 const quote={source:'Kalshi public markets',eventTicker:'EXACT',observedAt:new Date(now).toISOString(),quotes:{away:{ticker:'A',bid:.19,ask:.21},home:{ticker:'B',bid:.29,ask:.31},draw:{ticker:'D',bid:.49,ask:.51}}};
 assert.equal(U.marketDisagreement(g,p,quote,'soccer',now).favorite,'draw');
 assert.equal(U.marketDisagreement(g,p,quote,'soccer',now).disagreement,true);
 assert.equal(U.marketDisagreement(g,{winner:'Draw'},quote,'soccer',now).disagreement,false);
 assert.equal(U.marketDisagreement(g,p,{...quote,quotes:{away:quote.quotes.away,home:quote.quotes.home}},'soccer',now),null);
});

test('hybrid NFL upset uses the exact shared directional estimate with no extra tactical bonus',()=>{const q={...p,winner:'Beta',winnerId:String(g.competitors.find(x=>x.homeAway==='home').team.id),awayScore:20,homeScore:24,scoreIntegrity:{hybrid:{policy:'nfl-hybrid-team-v1',combined:{away:20,home:24}}},nflIntelligence:{tacticalPolicy:'nfl-hybrid-team-v1',factorCount:3,modelWin:.6,outcome:{away:.4,home:.6},factors:[{family:'pass',label:'Pass matchup',edge:-.8}]}};const a=U.candidate(g,q,m,'nfl',now);assert.ok(a);assert.equal(a.rankScore,a.modelEstimate);assert.equal(a.modelEstimate,.4);assert.equal(U.candidate(g,{...q,awayScore:25},m,'nfl',now),null);assert.equal(U.candidate(g,{...q,winnerId:'a'},m,'nfl',now),null);});

test('current NFL hybrid weekly selection applies eligibility and preserves valid rank',()=>{
 const W=require('../dashboard/weekly-picks.js'),game={...g,week:14},p={modelVersion:'nfl-v4.7',winner:'Beta',winnerId:'b',awayScore:20,homeScore:24,rankScore:.75,scoreIntegrity:{hybrid:{policy:'nfl-hybrid-team-v1',combined:{away:20,home:24}}},nflIntelligence:{tacticalPolicy:'nfl-hybrid-team-v1',eligible:true,modelWin:.6,outcome:{away:.4,home:.6}}};
 const select=x=>W.selectNFLWeekly([game],{[game.id]:x},now).ranked.length;
 assert.equal(select(p),1);
 assert.equal(select({...p,nflIntelligence:{...p.nflIntelligence,eligible:false}}),0);
 assert.equal(select({...p,winnerId:'a'}),0);
 assert.equal(select({...p,awayScore:25}),0);
 assert.equal(select({...p,nflIntelligence:{...p.nflIntelligence,outcome:{away:.5,home:.6}}}),0);
});
