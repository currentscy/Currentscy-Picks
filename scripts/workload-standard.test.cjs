const test=require('node:test'),assert=require('node:assert/strict'),T=require('../ai-core/tactical-intelligence.js'),W=require('../ai-core/workload-standard.js'),S=require('./workload-standard.cjs'),U=require('../dashboard/calibration-ui.js');
const now=Date.parse('2026-12-06T05:00Z'),kick='2026-12-06T18:00Z',g={scope:'nba',gameId:'g',eventId:'g',kickoff:kick,sides:[{id:'a',side:'away'},{id:'b',side:'home'}]};
function summary(g,completed,minutes=30){return {header:{competitions:[{id:g.gameId,date:g.kickoff,status:{type:{completed}},competitors:g.sides.map(x=>({team:{id:x.id},homeAway:x.side}))}]},boxscore:{players:g.sides.map(x=>({team:{id:x.id},statistics:[{name:'general',keys:['min','fg'],athletes:Array.from({length:5},(_,i)=>({athlete:{id:x.id+i,displayName:x.id+i},starter:true,stats:[String(minutes),'5-10']}))}]}))},injuries:g.sides.map(x=>({team:{id:x.id},injuries:[]}))}}
test('all nine sports and 18 competition scopes have explicit profiles',()=>{assert.equal(Object.keys(W.profiles).length,9);assert.equal(T.scopes.length,18);assert.ok(T.scopes.every(x=>W.profile(x)));assert.equal(W.profile('tennis:atp').starterCount,null);assert.equal(W.profile('ufc').starterCount,null)});
test('parse actual minutes, shot attempts, football workload and hockey clock; no invented values',()=>{assert.equal(W.number('20:30','toi'),20.5);assert.equal(W.number('5-12','fga'),12);assert.equal(W.number('6/3','passAtt'),null);assert.equal(W.values('nfl',{name:'passing',keys:['c/att']},{stats:['20/30']}).passAtt,30);assert.equal(W.values('mlb',{name:'pitching',keys:['pc-st']},{stats:['95-60']}).pitches,95);assert.equal(W.values('nba',{keys:['min']},{stats:['—']}).minutes,undefined);assert.equal(W.values('nhl',{keys:['toi']},{stats:['15:20']}).toi,15+20/60)});
const hist=Array.from({length:5},(_,i)=>{const f={...g,gameId:'h'+i,eventId:'h'+i,kickoff:new Date(now-(i+2)*86400000).toISOString()};return W.historical(f,summary(f,true,30+i),Date.parse(f.kickoff)+3600000)});
test('five prior appearances, explicit lineup, no future data or injured participant, bound candidate',()=>{const p=T.personnel(g,summary(g,false),now);p.sides.away.injuries=[{id:'a0',status:'Out'}];const x=W.expectations(g,hist,p,now);assert.ok(x.length);assert.ok(x.every(v=>v.playerId!=='a0'&&v.n===5&&Math.abs(v.candidate/v.baseline-1)<=.0500001));assert.equal(W.expectations(g,hist.slice(0,4),p,now).length,0);assert.equal(W.expectations(g,hist.map(x=>({...x,observedAt:kick})),p,now).length,0)});
test('capture and grade exact completed matchup; missing and conflicting player values not fabricated',()=>{const c=S.capture(g,summary(g,false),hist,[],now),end=Date.parse(kick)+4*3600000,v=W.historical(g,summary(g,true,31),end),r=W.grade(c,v,end);assert.ok(r.metrics.length);assert.equal(r.lineup.length,2);assert.equal(r.lineup.reduce((n,x)=>n+x.matched,0),10);assert.equal(W.grade(c,{...v,gameId:'wrong'},end),null);assert.equal(S.capture(g,summary(g,true),hist,[],now),null);const q=S.cohort([c,{...c,id:'later',capturedAt:new Date(now+1000).toISOString()}],[r],end);assert.equal(q.length,1);assert.equal(S.cohort([c],[r,{...r,source:'wrong'}],end).length,0)});
test('frozen chronological adaptive gate never promotes on small or reused samples; degradation latches rollback',()=>{const t=now-400*86400000,rows=Array.from({length:200},(_,i)=>({id:String(i),kickoff:new Date(t+i*86400000).toISOString(),capturedAt:new Date(t+i*86400000-3600000).toISOString(),observedAt:new Date(t+i*86400000+3600000).toISOString(),metrics:[{baseError:.2,candidateError:.1}]}));assert.equal(S.gate(rows.slice(0,20),null,now).state,'hold');const p=S.gate(rows.slice(0,150),null,now);assert.equal(p.state,'prospective');assert.equal(S.gate(rows,p,now).state,'prospective');const f=rows.slice(0,50).map((x,i)=>({...x,id:'future'+i,capturedAt:new Date(now+(i+1)*86400000).toISOString(),kickoff:new Date(now+(i+1)*86400000+3600000).toISOString(),observedAt:new Date(now+(i+1)*86400000+7200000).toISOString()}));const q=S.gate([...rows,...f],p,now+51*86400000);assert.equal(q.state,'advisory-qualified');const bad=f.map((x,i)=>({...x,id:'bad'+i,capturedAt:new Date(now+(i+52)*86400000).toISOString(),kickoff:new Date(now+(i+52)*86400000+3600000).toISOString(),observedAt:new Date(now+(i+52)*86400000+7200000).toISOString(),metrics:[{baseError:.1,candidateError:.2}]}));const rollback=S.gate([...rows,...f,...bad],q,now+104*86400000);assert.equal(rollback.state,'rolled_back');assert.equal(S.gate(rows,rollback,now+105*86400000).state,'rolled_back')});
test('individual recent history needs pregame observation and does not invent duration or lineups',()=>{const x={...g,scope:'tennis:atp'},rows=[{id:'x',ids:['a','b'],start:now-3*86400000,observedAt:new Date(now-1000).toISOString(),outcome:'0'}],c=S.capture(x,null,[],rows,now);assert.equal(c.individual.away.wins,1);assert.deepEqual(c.expectations,[]);assert.deepEqual(c.lineups,{});assert.equal(W.individualContext(x,[{...rows[0],observedAt:kick}],now).away.recent,0)});
test('all scope dashboard and empty samples honest',()=>{const r=S.report([],[],[],{}, {},{},null,now);assert.equal(Object.keys(r.groups).length,18);assert.equal(r.groups.ncaab.independentTests,null);assert.equal(r.groups.ufc.lineupApplicable,false);assert.equal(r.productionChanged,false);assert.match(U.renderWorkloadStandard(r,'nba',false,null),/Workload &amp; lineup validation/);assert.match(U.renderWorkloadStandard(r,'tennis',false,null),/not applicable/)});

test('verified pregame NBA schedule archive supplies missing minutes and rotations without inventing starters',()=>{const data={schemaVersion:1,sport:'nba',gameId:'g',kickoff:kick,awayId:'a',homeId:'b',generatedAt:new Date(now-1000).toISOString(),teams:['a','b'].map(id=>({id,games:Array.from({length:7},(_,i)=>({gameId:'archive'+i,date:new Date(now-(i+2)*86400000).toISOString(),players:[{id:id+'9',name:'Rotation player',stats:{minutes:28,fga:12}}],allowed:{}}))}))};const sup=S.matchupSupplement(g,data,now);assert.equal(sup.away.length,7);assert.equal(sup.away[0].players[0].starter,null);assert.equal(S.matchupSupplement(g,{...data,generatedAt:kick},now).away.length,0);const c=S.capture(g,summary(g,false),[],[],now,sup);assert.ok(c.expectations.some(x=>x.metric==='minutes'&&x.playerId==='a9'));assert.equal(c.expectations.find(x=>x.playerId==='a9').role,'recent participant; upcoming role unconfirmed')});
test('unplayed basketball and soccer bench players do not become zero workload observations',()=>{const nba=summary(g,true,0);assert.equal(W.players('nba',nba,'a').length,0);const soccer={rosters:[{team:{id:'a'},roster:[{athlete:{id:'p'},starter:false,stats:[{name:'shots',value:0}]},{athlete:{id:'q'},starter:true,stats:[{name:'shots',value:0}]}]}]};assert.deepEqual(W.players('soccer:eng.1',soccer,'a').map(x=>x.id),['q'])});

test('game-specific workload disclosure rejects unrelated or postgame snapshots',()=>{const UI=require('../dashboard/workload-standard-ui.js'),c=S.capture(g,summary(g,false),hist,[],now),key={scope:g.scope,gameId:g.gameId,kickoff:g.kickoff,sides:g.sides};assert.equal(UI.latest([c],key,now).id,c.id);assert.equal(UI.latest([c],{...key,gameId:'other'},now),null);assert.equal(UI.latest([{...c,capturedAt:kick}],key,Date.parse(kick)+1000),null);assert.match(UI.render(c,key),/historical mean/)});

test('college supplement admits only exact observed ESPN finals and never invents starters',()=>{
 const cg={...g,scope:'ncaab',sides:[{id:'1',side:'away'},{id:'2',side:'home'}]};
 const source='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=20261201';
 const rows=Array.from({length:7},(_,i)=>{const start=now-(i+3)*86400000,gameId=String(100+i);return {gameId,teamId:'1',kickoff:new Date(start).toISOString(),finalObservedAt:new Date(start+4*3600000).toISOString(),players:Array.from({length:5},(_,j)=>({id:String(10+j),name:'College player '+j,starter:true,metrics:{minutes:26,fga:9}}))}});
 const finals=rows.map(x=>({id:'ncaab:'+x.gameId,sport:'ncaab',start:Date.parse(x.kickoff),observedAt:x.finalObservedAt,ids:['1','2'],outcome:'0',source}));
 const data={version:'ncaab-sdv-workload-v1',generatedAt:new Date(now-1000).toISOString(),productionChanged:false,source:'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_mens_college_basketball_player_boxscores/player_box_2027.csv',teams:{1:rows}};
 const sup=S.collegeSupplement(cg,data,finals,now);
 assert.equal(sup.away.length,7);assert.equal(sup.away[0].players[0].starter,null);assert.equal(sup.home.length,0);
 const pregame=summary(cg,false);pregame.boxscore.players=[];const c=S.capture(cg,pregame,[],[],now,sup);assert.ok(c.expectations.some(x=>x.playerId==='10'&&x.metric==='minutes'&&x.baseline===26&&x.role==='recent participant; upcoming role unconfirmed'));const reported=S.capture(cg,summary(cg,false),[],[],now,sup);assert.equal(reported.expectations.find(x=>x.playerId==='10'&&x.metric==='minutes').role,'source-reported starter');
 assert.equal(S.collegeSupplement(cg,{...data,generatedAt:kick},finals,now).away.length,0);
 assert.equal(S.collegeSupplement(cg,{...data,generatedAt:new Date(now-49*3600000).toISOString()},finals,now).away.length,0);
 assert.equal(S.collegeSupplement(cg,data,finals.slice(1),now).away.length,6);
 assert.equal(S.collegeSupplement(cg,data,[...finals,{...finals[0],outcome:'1'}],now).away.length,6);
 assert.equal(S.collegeSupplement(cg,{...data,teams:{1:rows.map(x=>({...x,teamId:'2'}))}},finals,now).away.length,0);
});
test('supplemental overlap fills missing metrics without overwriting directly observed workload',()=>{
 const p=T.personnel(g,summary(g,false),now);
 const sup={away:hist.map(x=>({gameId:x.gameId,kickoff:x.kickoff,teamId:'a',players:[{id:'a0',name:'Supplement',starter:null,metrics:{minutes:99,fta:4}}]})),home:[]};
 const values=W.expectations(g,hist,p,now,sup).filter(x=>x.playerId==='a0');
 assert.equal(values.find(x=>x.metric==='minutes').baseline,32);
 assert.equal(values.find(x=>x.metric==='fta').baseline,4);
 assert.equal(values.find(x=>x.metric==='minutes').recentStarts,5);
});

const Fixtures=require('./verified-fixtures.cjs');
test('skip a fresh capture before scheduling the next fixture, but reconsider a reschedule',()=>{
 const recent={...g,capturedAt:new Date(now-100).toISOString()};
 const second={...g,gameId:'other',kickoff:new Date(Date.parse(kick)+60000).toISOString()};
 assert.deepEqual(S.dueFixtures([g,second],[recent],now,1),[second]);
 assert.deepEqual(S.dueFixtures([g],[{...recent,kickoff:second.kickoff}],now,1),[g]);
 assert.equal(S.dueFixtures([g,second],[],now,32).length,2);
});
test('tennis fixtures require fresh unambiguous tour, schedule and player identity',()=>{
 const observedAt=new Date(now-5000).toISOString();
 const row={id:'tennis/wta:42',tourVerified:'wta',eventId:'12',stamp:Date.parse(kick),source:T.BASE+'tennis/wta/scoreboard?dates=20261206',names:['Jane Doe','Lina Diaz'],ids:['10','30'],status:'scheduled',completed:false,exceptional:false,schedulePending:false};
 const feed={observedAt,rows:[row]};
 const [match]=Fixtures.tennisGames('wta',feed,now);
 assert.equal(match.gameId,row.id);assert.equal(match.scope,'tennis:wta');
 for(const override of [{id:'tennis/atp:42'},{tourVerified:null},{schedulePending:true},{stamp:now},{completed:true},{names:['Winner of 1','Lina Diaz']},{ids:['20','20']},{source:'other'}]){
  assert.deepEqual(Fixtures.tennisGames('wta',{observedAt,rows:[{...row,...override}]},now),[]);
 }
 assert.deepEqual(Fixtures.tennisGames('wta',feed,now+86400000),[]);
});
test('historical observations use only nonempty verified same-tour receipts before capture',()=>{
 const range='20261127-20261203',source=T.BASE+'tennis/wta/scoreboard?dates='+range+'&limit=500';
 const row={id:'tennis-wta:42',sport:'tennis-wta',tourVerified:'wta',start:now-5*86400000,source,ids:['10','30'],outcome:'0'};
 const receipt={source,state:'nonempty',records:1,observedAt:new Date(now-2*86400000).toISOString()};
 const report={schemaVersion:1,generatedAt:new Date(now-200).toISOString(),tours:{wta:{[range]:receipt}}};
 const rows=Fixtures.tennisEvidence([row],'wta',report,now);
 assert.equal(rows[0].observedAt,receipt.observedAt);assert.equal(row.observedAt,undefined);
 assert.equal(Fixtures.tennisEvidence([row],'atp',report,now).length,0);
 for(const x of [{source:source+'x'},{observedAt:new Date(now+10).toISOString()},{observedAt:new Date(row.start).toISOString()},{tourVerified:'atp'}]){
  assert.deepEqual(Fixtures.tennisEvidence([{...row,...x}],'wta',report,now),[]);
 }
 receipt.state='capped';assert.deepEqual(Fixtures.tennisEvidence([row],'wta',report,now),[]);
});
test('recent result refresh deduplicates finals, rejects invalid outcomes and tolerates missing weeks',async()=>{
 const competitors=['11','22'].map((id,i)=>({id,winner:!i,athlete:{displayName:'Player Name '+id,gender:'female'}}));
 const final={id:'33',competitors,date:new Date(now-6*86400000).toISOString(),status:{type:{completed:true}}};
 const j={leagues:[{slug:'wta'}],events:[{id:'1',competitions:[final,{...final,id:'34',status:{type:{completed:true,name:'walkover'}}},{...final,id:'35',date:new Date(now-86400000).toISOString()}]}]};
 let n=0;
 const rows=await Fixtures.recentTennis('wta',now,async()=>{if(++n===1)throw Error('offline');return j},['11'],()=>now+1);
 assert.equal(n,6);assert.equal(rows.length,1);assert.equal(rows[0].id,'tennis-wta:33');assert.equal(Date.parse(rows[0].observedAt),now+1);
 assert.equal((await Fixtures.recentTennis('atp',now,async()=>j)).length,0);
});
test('daily team workload discovery survives a missing date and excludes ambiguous or postponed fixtures',async()=>{
 const calls=[],game={id:'45',competitions:[{date:kick,status:{type:{completed:false,state:'pre'}},competitors:g.sides.map(t=>({homeAway:t.side,team:{id:t.id}}))}]};
 const games=await S.teamSchedule('ncaab',now,async url=>{
  calls.push(url);if(calls.length===2)return null;
  return {events:[game,{id:'46',competitions:[{...game.competitions[0],date:calls.length===1?kick:new Date(Date.parse(kick)+3600000).toISOString()}]},
   {id:'47',competitions:[{...game.competitions[0],status:{type:{state:'pre',description:'Postponed'}}}]}]};
 });
 assert.equal(calls.length,3);assert.ok(calls.every(u=>/dates=\d{8}&limit=500&groups=50$/.test(u)));
 assert.deepEqual(games.map(g=>g.gameId),['45']);
 assert.deepEqual(await S.teamSchedule('tennis:atp',now,()=>assert.fail()),[]);
});
test('live report requires all baseline sports and validates each additional soccer competition',()=>{
 const base=S.report([],[],[],{}, {},{},null,now).groups;
 assert.equal(S.validGroups(base),true);
 const extended={...base,'soccer:eng.league_cup':base['soccer:eng.1']};
 assert.equal(S.validGroups(extended),true);
 const missing={...extended};delete missing.nfl;
 assert.equal(S.validGroups(missing),false);
 assert.equal(S.validGroups({...base,'soccer:../other':base.nba}),false);
 for(const bad of [{fixtures:-1},{lineupMatched:1},{individualContextFixtures:1},{workloadFixtures:1},{policy:{productionChanged:true}}]){
  assert.equal(S.validGroups({...base,'soccer:eng.league_cup':{...base.nba,...bad}}),false);
 }
});

test('conflicting athlete IDs and supplemental dates cannot create minutes or a graded lineup',()=>{
 const s=summary(g,true),after=Date.parse(kick)+3600000;
 s.boxscore.players[1].statistics[0].athletes[0].athlete.id='a0';
 const final=W.historical(g,s,after);
 for(const side of Object.values(final.sides)){
  assert.equal(side.lineupComplete,false);
  assert.ok(side.players.every(x=>x.id!=='a0'));
 }
 const capture=S.capture(g,summary(g,false),hist,[],now);
 assert.equal(W.grade(capture,{...final,observedAt:'unknown'},after),null);
 assert.equal(W.grade({...capture,capturedAt:null},final,after),null);
 for(const invalid of [{kickoff:kick},{teamId:'b'},{gameId:g.gameId}]){
  const away=hist.map(x=>({...x.sides.away,gameId:x.gameId,kickoff:x.kickoff,...invalid}));
  assert.equal(W.expectations(g,[],null,now,{away}).length,0);
 }
});

test('new verified capture uses qualified role forecast and grades it without rewriting historical rows',()=>{
 const history=Array.from({length:5},(_,i)=>{const f={...g,gameId:'role'+i,eventId:'role'+i,kickoff:new Date(now-(i+2)*86400000).toISOString()};return W.historical(f,summary(f,true,i<3?36:20),Date.parse(f.kickoff)+3600000)});
 const record={games:35,observations:70,baselineError:.4,incumbentError:.3,candidateError:.2,gainOverBaseline:.5,gainOverIncumbent:(.3-.2)/.3};
 const policy={version:W.ROLE_VERSION,state:'advisory-qualified',frozenAt:new Date(now-2*86400000).toISOString(),qualifiedAt:new Date(now-10000).toISOString(),train:record,holdout:record,forward:record};
 const report={version:W.VERSION,revision:W.REVISION,generatedAt:new Date(now-1000).toISOString(),roleCohorts:{version:W.ROLE_VERSION,policies:{'nba|minutes|expanding':policy}}};
 const original=S.capture(g,summary(g,false),history,[],now),updated=S.capture(g,summary(g,false),history,[],now,{},report);
 const a=original.expectations.find(x=>x.metric==='minutes'),b=updated.expectations.find(x=>x.metric==='minutes');assert.ok(a);assert.equal(a.roleForecast,undefined);assert.equal(b.roleForecast.expected,36);assert.equal(b.baseline,a.baseline);assert.equal(b.candidate,a.candidate);
 const end=Date.parse(kick)+4*3600000,v=W.historical(g,summary(g,true,35),end),r=W.grade(updated,v,end);assert.ok(r.metrics.some(x=>x.metric==='minutes'&&Number.isFinite(x.roleForecastError)));assert.ok(S.cohort([updated],[r],end)[0].metrics.some(x=>Number.isFinite(x.roleForecastError)));
 const ui=require('../dashboard/workload-standard-ui.js');assert.match(ui.render(updated,g),/36\.0 \(role forecast\)/);assert.doesNotMatch(ui.render(original,g),/36\.0 \(role forecast\)/);
});

test('independent NBA workload corroboration is consumed by new exact official grades only',()=>{
 const c=S.capture(g,summary(g,false),hist,[],now),end=Date.parse(kick)+4*3600000,v=W.historical(g,summary(g,true,31),end),r=W.grade(c,v,end),observedAt=new Date(end-1000).toISOString(),providerObservedAt=new Date(end-2000).toISOString();
 const x=r.metrics.find(x=>x.metric==='minutes'),y=r.metrics.find(x=>x.metric==='fga'),q={state:'verified-paired-workload',eventId:'g',providerGameId:'123',kickoff:kick,awayId:'a',homeId:'b',observedAt,providerObservedAt,evidence:[{teamId:x.teamId,playerId:x.playerId,providerPlayerId:'1',metric:x.metric,official:x.actual,provider:x.actual,status:'verified'},{teamId:y.teamId,playerId:y.playerId,providerPlayerId:'1',metric:y.metric,official:y.actual,provider:y.actual+1,status:'conflict'}]},report={version:'provider-verification-v452',generatedAt:observedAt,providers:{balldontlie:{workload:q}}};
 const checked=S.crossCheckGrade(c,r,report,end);assert.equal(checked.independentWorkload.checked.length,2);assert.ok(checked.metrics.some(m=>m.independentWorkloadVerified));assert.equal(checked.metrics.length,r.metrics.length-1);assert.equal(r.independentWorkload,undefined);
 assert.equal(S.crossCheckGrade(c,r,{...report,generatedAt:new Date(end+1).toISOString()},end),r);
 assert.equal(S.crossCheckGrade({...c,eventId:'other'},r,report,end),r);
 const duplicate=structuredClone(report);duplicate.providers.balldontlie.workload.evidence.push(q.evidence[1]);assert.equal(S.crossCheckGrade(c,r,duplicate,end).metrics.length,r.metrics.length);
});
