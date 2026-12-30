const test=require('node:test'),assert=require('node:assert/strict'),T=require('../ai-core/tactical-intelligence.js'),C=require('./collect-tactical-intelligence.cjs'),A=require('./pick-audit.cjs');
const now=Date.parse('2026-12-05T18:00Z'),kick='2026-12-06T18:00:00Z',sides=[{id:'a',name:'A',side:'away'},{id:'h',name:'H',side:'home'}],g={scope:'nba',gameId:'1',eventId:'1',kickoff:kick,sides},p={...g,id:'p',kind:'matchup',capturedAt:new Date(now-1000).toISOString(),winnerId:'a',winner:'A',modelVersion:'v',rankScore:.7};
test('collector recognizes only future genuine archives, never backdates tactical collection',()=>{const items=C.candidates([p,{...p,id:'bad',capturedAt:kick}],[],now);assert.equal(items.length,1);assert.equal(items[0].p.id,'p');assert.equal(C.candidates([p],[],Date.parse(kick)).length,0)});
test('report accounts for all scopes without claiming missing feeds complete',()=>{const x=T.build(g,p,[],null,null,now),r=C.report([x,x],[p],[],now,[{g,p}]);assert.equal(r.competitionAdapters,18);assert.equal(r.totals.fixtures,1);assert.equal(r.totals.withMetrics,0);assert.equal(r.productionChanged,false);assert.equal(r.coverageComplete,false)});
test('native archive inputs preserve factor direction and original model version',()=>{const a=A.makeRecord('tennis',{id:'tennis/atp:1',sourcePath:'tennis/atp',date:kick,competitors:sides.map(x=>({homeAway:x.side,team:{id:x.id,displayName:x.name}}))},{winner:'A',version:'4.1.7-tennis-1',rankScore:.2,features:[{label:'Court surface',value:.2,weight:20}]},now);assert.equal(a.tacticalInputs.ids.join('|'),'a|h');assert.equal(a.tacticalInputs.factors[0].value,.2);assert.equal(a.modelVersion,'4.1.7-tennis-1')});

test('browser tactical tab renders exact archived record and escapes source text',()=>{const U=require('../dashboard/tactical-intelligence-ui.js'),x=T.build(g,p,[],null,null,now);assert.equal(U.latest([x],g,now).id,x.id);assert.equal(U.latest([x],{...g,gameId:'wrong'},now),null);assert.match(U.renderPacket({...x,baseline:{...x.baseline,winner:'<script>'}},g,now),/&lt;script&gt;/);assert.match(U.renderPacket(x,g,now),/no production change/)});

test('tactical details are closed and do not fetch before explicit expansion',async()=>{const U=require('../dashboard/tactical-intelligence-ui.js');assert.match(U.disclosure(),/Advanced tactical evidence/);assert.doesNotMatch(U.disclosure(),/\bopen\b|Matchup evidence|Loading/);let calls=0,handler;const body={textContent:'',innerHTML:''},details={open:false,isConnected:true,querySelector:()=>body,addEventListener:(name,fn)=>{handler=fn}},view={querySelector:()=>details},fixture={id:g.gameId,date:g.kickoff,competitors:g.sides.map(x=>({homeAway:x.side,team:{id:x.id,displayName:x.name}}))},x=T.build(g,p,[],null,null,now);U.mount(view,'nba',fixture,null,async()=>{calls++;return {ok:true,json:async()=>[x]}});assert.equal(calls,0);await handler();assert.equal(calls,0);details.open=true;await handler();assert.equal(calls,1);assert.match(body.innerHTML,/Detailed matchup statistics/);assert.doesNotMatch(body.innerHTML,/<details[^>]* open/)});


test('NCAA historical workload renders only verified pregame player samples and never confirmed lineups',()=>{
 const U=require('../dashboard/tactical-intelligence-ui.js'),cg={...g,scope:'ncaab'},x=T.build(cg,{...p,scope:'ncaab'},[],null,null,now);
 const workload={name:'<Player A>',games:5,through:'2026-12-04',minutes:31,points:18,rebounds:7,assists:3,fga:12,historicalStarts:4};
 const source={status:'verified-payload',observedAt:new Date(now-1000).toISOString()};
 const evidence={version:'ncaab-keyless-v1',observedAt:new Date(now-2000).toISOString(),productionChanged:false,providers:{'sportsdataverse-player':source},sides:{away:{teamId:'a',recentPlayers:{123:workload,124:{...workload,name:'Future player',through:'2026-12-05'},125:{...workload,name:'Small sample',games:2,historicalStarts:2}}},home:{teamId:'wrong',recentPlayers:{126:{...workload,name:'Wrong team'}}}}};
 const html=U.renderPacket({...x,keylessEvidence:evidence},cg,now);
 assert.match(html,/College player workload/);assert.match(html,/&lt;Player A&gt;/);assert.match(html,/31 MIN/);assert.match(html,/4\/5 historical starts/);assert.match(html,/not confirmed availability/);assert.doesNotMatch(html,/Future player|Small sample|Wrong team/);
 assert.doesNotMatch(U.renderPacket({...x,keylessEvidence:{...evidence,providers:{'sportsdataverse-player':{...source,observedAt:new Date(now+1000).toISOString()}}}},cg,now),/College player workload/);
 assert.doesNotMatch(U.renderPacket({...x,keylessEvidence:{...evidence,providers:{'sportsdataverse-player':{...source,observedAt:new Date(now-37*3600000).toISOString()}}}},cg,now),/College player workload/);
});

const Fixtures=require('./verified-fixtures.cjs');
function soccerFixture(){
 const teams=['10','20'].map((id,i)=>({homeAway:i?'home':'away',team:{id,displayName:'Club '+id}}));
 const game={id:'400',date:kick,competitors:teams,statusState:'pre'};
 const competition={id:'ind.1',label:'India',series:[],games:[{game,id:game.id,league:'ind.1',date:kick}]};
 const snapshot={schemaVersion:1,observedAt:new Date(now-100).toISOString(),competitions:[competition]};
 const summary={header:{league:{slug:competition.id},competitions:[{id:game.id,date:kick,competitors:teams,status:{type:{completed:false,state:'pre'}}}]}};
 return {snapshot,summary};
}
test('live registry adds verified soccer competitions without changing the fixed adapters',()=>{
 const {snapshot}=soccerFixture(),games=Fixtures.soccerGames(snapshot,now),x=games[0];
 assert.equal(games.length,1);assert.equal(T.route(x.scope),'soccer/ind.1');
 for(const invalid of ['soccer:../other','soccer:ind.1?x','soccer:ind.1/','constructor','toString',null])assert.equal(T.route(invalid),null);
 const upcoming=C.candidates([],[],now,games);
 assert.equal(upcoming[0].p,null);
 assert.equal(C.plan(upcoming,now)[0].g.gameId,'400');
 assert.equal(C.report([],[],[],now,upcoming).groups[x.scope].upcoming,1);
 assert.equal(T.scopes.length,18);
 for(const t of [now-1000,now+86400000])assert.deepEqual(Fixtures.soccerGames(snapshot,t),[]);
 snapshot.competitions[0].games[0].league='eng.1';assert.deepEqual(Fixtures.soccerGames(snapshot,now),[]);
});
test('rescheduled fixtures cannot inherit old picks, ambiguous schedules are left out',()=>{
 const [x]=Fixtures.soccerGames(soccerFixture().snapshot,now),pick={...p,...x,winnerId:'10'};
 const other={...x,kickoff:new Date(Date.parse(kick)+60000).toISOString()};
 assert.equal(C.candidates([pick],[],now,[x,x])[0].p.id,pick.id);
 assert.equal(C.candidates([pick],[],now,[other])[0].p,null);
 assert.deepEqual(C.candidates([pick],[],now,[x,other]),[]);
});
test('recent soccer events must match side, time and opponent, then pass final competition checks',()=>{
 const {snapshot,summary}=soccerFixture(),[x]=Fixtures.soccerGames(snapshot,now);
 const past={id:'399',awayTeamId:'10',homeTeamId:'90',opponent:{id:'90'},gameDate:new Date(now-86400000).toISOString()};
 summary.lastFiveGames=[{team:{id:'10'},events:[past,{...past,id:'22',gameDate:kick},{...past,id:'23',opponent:{id:'91'}},{...past,id:'24',awayTeamId:'25'}]}];
 const list=Fixtures.recentSoccer(x,summary,now);assert.deepEqual(list.map(j=>j.gameId),['399']);
 const prev=list[0],c={id:'399',date:past.gameDate,status:{type:{completed:true,state:'post'}},competitors:prev.sides.map(t=>({homeAway:t.side,team:{id:t.id},score:'1'}))};
 const result={header:{league:{slug:'ind.1'},competitions:[c]},boxscore:{teams:c.competitors}};
 assert.ok(T.historical(prev,result,now));result.header.league.slug='eng.1';assert.equal(T.historical(prev,result,now),null);
 summary.header.league.slug='ind.2';assert.deepEqual(Fixtures.recentSoccer(x,summary,now),[]);
 delete summary.header.league;assert.equal(T.identity(x,summary,false),null);
});
