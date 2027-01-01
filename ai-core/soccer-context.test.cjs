const test=require('node:test'),assert=require('node:assert/strict'),M=require('./soccer-context.js');
const input={away:[1.3,1,1,.92,1,1,1,1,1],home:[1.3,1,1,1.08,1,1,1,1,1],layerAway:0,layerHome:0,restVerified:false,domesticAway:0,domesticHome:0,leagueEdge:0};
test('normalized three-way distribution and representative score agree',()=>{for(const a of [.15,.5,1.3,3,4.8])for(const h of [.15,.5,1.3,3,4.8]){const q=M.distribution(a,h);assert.ok(Math.abs(q.away+q.home+q.draw-1)<1e-10);assert.equal(q.side,q.awayScore===q.homeScore?'draw':q.awayScore>q.homeScore?'away':'home')}});
test('bounded factors and missing rest neutral',()=>{const q=M.predict(input);assert.deepEqual(q,M.predict({...input,away:[...input.away.slice(0,8),1.08]}));assert.equal(M.predict({...input,leagueEdge:.2}),null);assert.ok(M.predict(input,{attack:99}).weights.attack<=.85*1.05);assert.equal(M.report([],[],null,Date.now()).profiles['uefa.champions'].state,'hold')});
test('cross-competition evidence insufficient stays neutral',()=>{const g={date:'2026-12-10',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'h'}}]},x=M.context(new Map(),new Map(),new Map(),new Map(),g,Date.parse('2026-12-09'),'soccer/uefa.champions');assert.equal(x.domesticAway,0);assert.equal(x.leagueEdge,0)});

test('competition labels require explicit matching event metadata',()=>{const R=require('../dashboard/matchup-recent-evidence.js'),r={gameId:'x',date:'2026-12-01',scored:2,allowed:0},event={id:'x',league:{slug:'eng.1'},competitions:[{competitors:[{team:{id:'a'}},{team:{id:'b'}}]}]},data={events:[event]};assert.equal(R.soccerContextRows(data,[r],'a','soccer/eng.1')[0].sourcePath,'soccer/eng.1');assert.equal(R.soccerContextRows(data,[r],'a','soccer/esp.1')[0].sourcePath,null);assert.equal(R.soccerContextRows({events:[{...event,league:null}]},[r],'a','soccer/eng.1')[0].sourcePath,null)});

test('domestic predictions use verified tournament form and congestion in both directions',()=>{const now=Date.parse('2026-12-09T20:00Z'),day=86400000,g={id:'target',date:new Date(now+day).toISOString(),competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'h'}}]},row=(id,n,scored,allowed,sourcePath='soccer/uefa.champions')=>({gameId:id,date:new Date(now-n*day).toISOString(),scored,allowed,sourcePath,regulationVerified:true,opponentId:'o'}),form=new Map([['a',[row('a1',1,3,0),row('a2',4,2,0,'soccer/eng.fa'),row('a3',6,1,0),row('future',-2,20,0),row('target',2,20,0)]],['h',[row('h1',1,0,2),row('h2',5,0,3)]]]),ctx=M.context(new Map(),form,form,new Map(),g,now,'soccer/eng.1');assert.ok(ctx.tournamentAway>0);assert.ok(ctx.tournamentHome<0);assert.equal(ctx.coverage.awayTournament.n,3);assert.equal(ctx.loadAway,-.01);const q=M.predict({...input,...ctx}),b=M.predict(input);assert.ok(q.awayXg>b.awayXg);assert.ok(q.homeXg<b.homeXg);assert.equal(M.context(new Map(),new Map(),new Map(),new Map(),g,now,'soccer/eng.1').tournamentAway,0);});
test('continental targets still use domestic league form, not tournament scores as domestic identity',()=>{const now=Date.parse('2026-12-09'),day=86400000,g={id:'target',date:new Date(now+day).toISOString(),competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'h'}}]},rs=Array.from({length:8},(_,i)=>({gameId:'d'+i,date:new Date(now-(i+1)*day).toISOString(),sourcePath:'soccer/eng.1',scored:i<4?3:0,allowed:1})),cups=rs.slice(0,4).map((r,i)=>({...r,gameId:'cup'+i,sourcePath:'soccer/eng.fa',regulationVerified:true})),form=new Map([['a',[...rs,...cups]],['h',[]]]),x=M.context(new Map(),form,form,new Map(),g,now,'soccer/uefa.champions');assert.ok(x.domesticAway>0);assert.equal(x.coverage.awayLeague,'soccer/eng.1');assert.equal(x.tournamentAway,0);});
test('single, unverified or future tournament results cannot become form evidence; combined fatigue stays bounded',()=>{const now=Date.parse('2026-12-09'),g={id:'target',date:'2026-12-10',competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'h'}}]},r={gameId:'x',date:'2026-12-08',sourcePath:'soccer/uefa.europa',scored:5,allowed:0,regulationVerified:true},form=new Map([['a',[r,{...r,gameId:'y',regulationVerified:false},{...r,gameId:'z',date:'2026-12-11'}]]]),x=M.context(new Map(),form,form,new Map(),g,now,'soccer/eng.1');assert.equal(x.tournamentAway,0);const q=M.predict({...input,restVerified:true,away:[...input.away.slice(0,8),.98],loadAway:-.015});assert.ok(Math.abs(q.awayXg-M.predict(input).awayXg*.98)<1e-10);assert.equal(M.predict({...input,tournamentAway:.1}),null);});

test('shared goal distributions preserve probability mass and distinguish score mode from outcome',()=>{
 for(const a of [.15,1.2,4.8])for(const h of [.15,1.2,4.8]){
  const base=M.distribution(a,h),b=M.scoreDistribution(a,h,base),c=M.scoreDistribution(a,h,base,true);
  assert.ok(Math.abs(c.cells.reduce((s,x)=>s+x.p,0)-1)<1e-10);
  for(const k of ['away','home','draw'])assert.ok(Math.abs(b[k]-base[k])<1e-10);
  assert.equal(c.side,c.awayScore===c.homeScore?'draw':c.awayScore>c.homeScore?'away':'home');
  assert.ok(c.cells.every(x=>Number.isFinite(x.p)&&x.p>=0));
  assert.equal(c.sharedLambda,Math.min(.15,.1*Math.min(a,h)));
 }
 const base=M.distribution(1.2,1.2),b=M.scoreDistribution(1.2,1.2,base),c=M.scoreDistribution(1.2,1.2,base,true);
 assert.ok(c.draw>b.draw);assert.ok(Math.abs(c.home-c.away)<1e-10);assert.equal(M.scoreDistribution(0,1.2,base,true),null);
});

test('competition profiles independently measure scoring, draws and local venue evidence without cross-league leakage',()=>{
 const records=new Map(),cut=Date.parse('2027-01-01'),add=(path,i,a,h,neutral=false,date=new Date(cut-(120-i)*86400000).toISOString(),id=path+':'+i)=>{
 const row=(team,opp,venue,scored,allowed)=>{const rs=records.get(team)||[];rs.push({sourcePath:path,gameId:id,date,opponentId:opp,venue,scored,allowed,neutralSite:neutral,regulationVerified:true});records.set(team,rs)};
 row('a','h','away',a,h);row('h','a','home',h,a);
 };
 for(let i=0;i<100;i++){add('soccer/eng.1',i,1,3);add('soccer/ita.1',i,1,1);}
 add('soccer/eng.1',100,12,12,true);add('soccer/eng.1',101,99,99,false,new Date(cut+86400000).toISOString());
 add('soccer/eng.1',102,1,4);add('soccer/eng.1',102,4,1);
 add('soccer/eng.1',0,1,3);
 const e=M.competitionProfile(records,'soccer/eng.1',cut),i=M.competitionProfile(records,'soccer/ita.1',cut);
 assert.equal(e.games,101);assert.equal(e.venueGames,100);assert.equal(i.games,100);assert.equal(i.drawRate,1);assert.ok(e.meanGoals>i.meanGoals);assert.ok(e.homeVenueFactor>1.08);assert.equal(e.venuePolicy,'local-historical-venue-gate');assert.ok(i.homeVenueFactor<1.08);assert.equal(e.venueEvidence.holdout,20);
 assert.equal(M.competitionProfile(records,'soccer/fra.1',cut).venuePolicy,'default-venue-prior');
 assert.equal(M.competitionProfile(records,'soccer/all',cut),null);
});
test('sparse, unverified and same-time venue samples cannot activate a competition adjustment',()=>{
 const records=new Map(),cut=Date.parse('2027-01-01');for(const [id,opp,venue,scored,allowed] of [['a','h','away',0,6],['h','a','home',6,0]])records.set(id,Array.from({length:90},(_,i)=>({sourcePath:'soccer/eng.2',gameId:String(i),date:'2026-12-01',venue,opponentId:opp,scored,allowed,neutralSite:false,regulationVerified:i!==0})));
 const p=M.competitionProfile(records,'soccer/eng.2',cut);assert.equal(p.games,89);assert.equal(p.homeVenueFactor,1.08);assert.equal(p.venuePolicy,'default-venue-prior');
});
test('league-local profile reaches the production context goal terms, rather than only reporting statistics',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 assert.match(html,/contextEngine\?\.competitionProfile\(records,historyAdapter,Math\.min\(Date\.now\(\),Date\.parse\(g\.date\)\)\)/);
 assert.match(html,/awayDefenseFactor,neutralSite\?1:\(competitionProfile\?\.awayVenueFactor\?\?\.92\)/);
 assert.match(html,/homeDefenseFactor,neutralSite\?1:\(competitionProfile\?\.homeVenueFactor\?\?1\.08\)/);
});

test('provider omitted neutral site is designated domestic evidence, never confirmed venue or implicit cup evidence',()=>{const records=new Map(),cut=Date.parse('2027-01-01');for(const [id,opp,venue,scored,allowed] of [['a','h','away',1,3],['h','a','home',3,1]])records.set(id,['soccer/eng.1','soccer/uefa.champions'].flatMap(path=>Array.from({length:100},(_,i)=>({sourcePath:path,gameId:path+i,date:new Date(cut-(110-i)*86400000).toISOString(),venue,opponentId:opp,scored,allowed,regulationVerified:true}))));const domestic=M.competitionProfile(records,'soccer/eng.1',cut),cup=M.competitionProfile(records,'soccer/uefa.champions',cut);assert.equal(domestic.designatedDomesticGames,100);assert.equal(domestic.confirmedVenueGames,0);assert.equal(domestic.venuePolicy,'local-historical-venue-gate');assert.equal(cup.games,100);assert.equal(cup.venueGames,0);assert.equal(cup.venuePolicy,'default-venue-prior')});
