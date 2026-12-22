const test=require('node:test'),assert=require('node:assert/strict');
const F=require('../money-flow.js'), {sportsOnly}=require('../market-access.js');
const now=1797950000,start=now+3600,stamp=t=>new Date(t*1000).toISOString();
const game={id:'123',date:stamp(start),statusState:'pre',competitors:[{homeAway:'away',team:{id:'1',displayName:'Away Team'}},{homeAway:'home',team:{id:'2',displayName:'Home Team'}}]};
const spread={favorite:'home',sides:[{side:'away',money:44,tickets:53,line:3.5},{side:'home',money:56,tickets:47,line:-3.5}]};
const data={version:1,generatedAt:now,leagues:{nfl:{status:'connected',type:'splits',games:[{start,asOf:now-20,names:{away:'Away Team',home:'Home Team'},ids:{away:'espn.nfl:1',home:'espn.nfl:2'},offers:{spread}}]}}};
test('exact fixture and scope match, after existing sports-only filter',()=>{let m=F.match(sportsOnly(data),game,'nfl',now);assert.equal(m.offers.spread.favorite,'home');assert.equal(m.offers.spread.sides[1].money,56);assert.equal(F.match(data,game,'nba',now),null);assert.equal(F.match(data,{...game,date:stamp(start+1)},'nfl',now),null);});
test('no mismatched, poststart or stale observations',()=>{const wrong=structuredClone(game);wrong.competitors[1].team.id='3';assert.equal(F.match(data,wrong,'nfl',now),null);assert.equal(F.match(data,{...game,completed:true},'nfl',now),null);assert.equal(F.match(data,game,'nfl',start),null);let stale=structuredClone(data);stale.leagues.nfl.games[0].asOf=now-7201;assert.equal(F.match(stale,game,'nfl',now),null);let dup=structuredClone(data);dup.leagues.nfl.games.push(dup.leagues.nfl.games[0]);assert.equal(F.match(dup,game,'nfl',now),null);});
test('malformed split or line stays absent',()=>{let o=structuredClone(spread);o.sides[0].money=90;assert.equal(F.verifyOffer(o,'spread','nfl','splits'),null);o=structuredClone(spread);o.sides[0].line=1;assert.equal(F.verifyOffer(o,'spread','nfl','splits'),null);assert.equal(F.verifyOffer(spread,'spread','tennis','odds-only'),null);});
test('soccer draw is required and scope preserved',()=>{const sides=['away','home','draw'].map((s,i)=>({side:s,money:[30,40,30][i],tickets:[20,45,35][i],line:null}));assert.equal(F.verifyOffer({favorite:'home',sides},'moneyline','soccer:eng.1','splits').sides.length,3);assert.equal(F.verifyOffer({favorite:'home',sides:sides.slice(0,2)},'moneyline','soccer:eng.1','splits'),null);assert.equal(F.scopeFor('soccer','soccer:all',{sourcePath:'soccer:wrong'}),null);assert.equal(F.scopeFor('soccer','soccer:all',{sourcePath:'soccer/eng.1'}),'soccer:eng.1');});
test('schedule fallback is read-only, labeled and contains no guessed money share',()=>{const g={...game,sportsbookObservedAt:stamp(now-60),sportsbookOdds:[{provider:{name:'DraftKings'},awayTeamOdds:{moneyLine:125,spread:3.5},homeTeamOdds:{moneyLine:-145,spread:-3.5},overUnder:44.5}]};const q=F.fallback(g,'nfl',now);assert.equal(q.offers.moneyline.favorite,'home');assert.equal(q.offers.spread.sides[0].money,null);assert.equal(q.source,'DraftKings via schedule');assert.equal(F.fallback({...g,sportsbookObservedAt:stamp(now-200)},'nfl',now),null);g.sportsbookOdds[0].provider.name='Unknown';assert.equal(F.fallback(g,'nfl',now),null);});
test('new display has no prediction/learning writes or secret',()=>{let s=require('fs').readFileSync(require('path').join(__dirname,'../money-flow.js'),'utf8');assert.doesNotMatch(s,/PROPLINE_API_KEY|api\.prop-line\.com|localStorage|predictionCache|sendBeacon|method:\s*['"]POST/);});

test('NBA tipoff and NHL puck drop allow only a bounded verified team-pair offset',()=>{
 const nba=structuredClone(data);nba.leagues.nba=nba.leagues.nfl;delete nba.leagues.nfl;
 const r=nba.leagues.nba.games[0];r.start+=600;r.ids={home:null,away:null};
 assert.equal(F.match(nba,game,'nba',now).offers.spread.favorite,'home');
 r.start=start+901;assert.equal(F.match(nba,game,'nba',now),null);
 r.start=start+600;let wrong=structuredClone(game);wrong.competitors[1].team.displayName='Other Team';
 assert.equal(F.match(nba,wrong,'nba',now),null);
 let nhl=structuredClone(nba);nhl.leagues.nhl=nhl.leagues.nba;delete nhl.leagues.nba;
 const h=nhl.leagues.nhl.games[0];h.names={away:'St. Louis',home:'Tampa Bay'};
 const fixture={...game,competitors:[{homeAway:'away',team:{displayName:'St. Louis Blues',location:'St. Louis'}},{homeAway:'home',team:{displayName:'Tampa Bay Lightning',location:'Tampa Bay'}}]};
 assert.equal(F.match(nhl,fixture,'nhl',now).offers.spread.favorite,'home');
 h.names.home='New York';fixture.competitors[1].team={displayName:'New York Rangers',location:'New York'};
 assert.equal(F.match(nhl,fixture,'nhl',now),null);
 h.names.home='New York Rangers';assert.ok(F.match(nhl,fixture,'nhl',now));
 nhl.leagues.nhl.games.push({...h,start:start+300});assert.equal(F.match(nhl,fixture,'nhl',now),null);
});
