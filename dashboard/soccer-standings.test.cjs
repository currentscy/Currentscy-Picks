'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const S=require('./soccer-standings.js');
const NOW=Date.parse('2026-12-22T12:00:00Z'),iso=t=>new Date(t).toISOString();
const mk=(league='ger.1')=>({id:'987',date:iso(NOW+60000),sourcePath:'soccer/'+league,competitors:[{homeAway:'away',team:{id:'1',displayName:'Dortmund'}},{homeAway:'home',team:{id:'2',displayName:'Bayern'}}]});
function entry(id,rank,played,w,d,l,gf,ga,points){
 return {team:{id,displayName:id==='1'?'Dortmund':id==='2'?'Bayern':'Other'},stats:Object.entries({rank,gamesPlayed:played,wins:w,ties:d,losses:l,pointsFor:gf,pointsAgainst:ga,pointDifferential:gf-ga,points}).map(([name,value])=>({name,value}))};
}
const payload=(league='ger.1')=>({slug:league,name:'Bundesliga',children:[{id:'t',name:'League table',standings:{seasonDisplayName:'2026-27',entries:[entry('1',2,14,9,3,2,23,13,30),entry('2',3,14,8,5,1,34,13,29),entry('3',1,15,10,1,4,36,20,31)]}}]});
const table=()=>S.parse(payload(),'ger.1',iso(NOW));
test('provider rank, points, matches and goals preserved without deriving rank from xG',()=>{
 const t=table(),c=S.resolve(t,mk(),'ger.1');assert.equal(c.pair.away.rank,2);assert.equal(c.pair.home.points,29);assert.equal(c.pair.away.gf,23);assert.equal(c.pair.away.ga,13);assert.equal(c.pair.away.gamesBehindSchedule,1);assert.equal(c.pair.away.season,'2026-27');assert.equal(S.validSnapshot(mk(),'ger.1',c,NOW),true);
});
test('reject wrong competition, conflicting fixture, ambiguous group, duplicate identity, invalid stat and after-kickoff capture',()=>{
 assert.equal(S.parse(payload('esp.1'),'ger.1',iso(NOW)),null);
 const t=table(),g=mk(),c=S.resolve(t,g,'ger.1');assert.equal(S.resolve(t,mk('eng.1'),'ger.1'),null);
 assert.equal(S.validSnapshot({...g,date:iso(NOW+1)},'ger.1',c,NOW),false);
 assert.equal(S.validSnapshot(g,'ger.1',{...c,observedAt:g.date},NOW+70000),false);
 const p=payload();p.children.push({...p.children[0],id:'t2'});assert.equal(S.resolve(S.parse(p,'ger.1',iso(NOW)),g,'ger.1'),null);
 const bad=payload();bad.children[0].standings.entries[1].team.id='1';assert.equal(S.parse(bad,'ger.1',iso(NOW)),null);
 const inconsistent=payload();inconsistent.children[0].standings.entries[0].stats.find(s=>s.name==='wins').value=20;assert.equal(S.parse(inconsistent,'ger.1',iso(NOW)),null);
});
test('points deductions are not overwritten; missing values stay unavailable, not zero',()=>{
 const p=payload();let a=p.children[0].standings.entries[0];a.stats=a.stats.filter(x=>x.name!=='pointsFor'&&x.name!=='rank');a.stats.find(x=>x.name==='points').value=27;
 const c=S.resolve(S.parse(p,'ger.1',iso(NOW)),mk(),'ger.1');assert.equal(c.pair.away.points,27);assert.equal(c.pair.away.gf,null);assert.equal(c.pair.away.rank,null);
});
test('separate continental group ranks; never silently turn them into a league-wide table',()=>{
 const p={slug:'uefa.champions',name:'Champions League',children:[{id:'a',name:'A',standings:{entries:[entry('1',1,2,2,0,0,5,0,6),entry('4',2,2,0,0,2,0,5,0)]}},{id:'b',name:'B',standings:{entries:[entry('2',2,2,1,0,1,2,2,3),entry('5',1,2,2,0,0,4,0,6)]}}]};
 const c=S.resolve(S.parse(p,'uefa.champions',iso(NOW)),mk('uefa.champions'),'uefa.champions');assert.equal(c.sharedTable,false);assert.equal(c.pair.away.groupName,'A');assert.equal(c.pair.home.groupName,'B');
});
test('expected points computed from individual matches, never season totals or rounded goals',()=>{
 assert.ok(Math.abs(S.xPoints(0,0)-1)<1e-12);assert.ok(S.xPoints(2,1)>S.xPoints(1,2));assert.ok(Math.abs(S.xPoints(0,1)-Math.exp(-1))<1e-12);
 assert.equal(S.xPoints(null,1),null);
 const rows=[0,1,2].map((i)=>({gameId:String(i),date:iso(NOW-(i+1)*86400000),stats:{xg:2.1},against:{xg:1.2},verifiedScore:{gf:1,ga:2},venue:i?'home':'away'}));
 const r=S.recent(rows,NOW);assert.equal(r.xg.n,3);assert.equal(r.matched.points,0);assert.ok(Math.abs(r.matched.xpts-3*S.xPoints(2.1,1.2))<1e-10);assert.equal(r.away.n,1);assert.equal(r.home.n,2);
 assert.equal(S.recent([...rows,{...rows[0],stats:{xg:9}}],NOW).matched,null);
 assert.equal(S.recent([...rows.map((x,i)=>i?x:{...x,date:iso(NOW+1)})],NOW).matched,null);
});
test('no fake season xPTS when only aggregate xG or unverified scores are available',()=>{
 const g=mk(),html=S.section(g,'ger.1',S.resolve(table(),g,'ger.1'),null,'current',table(),{history:{away:{xg:{for:1.75,against:1.25,n:4}}}});
 assert.match(html,/1\.75/);assert.match(html,/not a season xPTS table/);assert.match(html,/full table/);assert.doesNotMatch(html,/Actual − expected points/);
});
test('network only on selected future fixture, cached league request, no lookahead or detached UI writes',async()=>{
 const league='eng.1',g=mk(league);let calls=0;const fetch=async url=>{calls++;assert.match(url,/soccer\/eng\.1\/standings$/);return{ok:true,json:async()=>payload(league)};};
 const element={isConnected:true,innerHTML:''},view={querySelector:()=>element},clock=()=>NOW;
 await S.mount(view,g,league,null,fetch,clock);assert.equal(calls,1);assert.match(element.innerHTML,/Current provider standings/);assert.match(element.innerHTML,/League position/);
 await S.mount(view,g,league,null,fetch,clock);assert.equal(calls,1);
 S.mount(view,{...g,completed:true},league,null,fetch,clock);assert.equal(calls,1);assert.match(element.innerHTML,/No verified pregame table/);
 const c=S.resolve(S.parse(payload(league),league,iso(NOW)),g,league),ev={gameId:g.id,kickoff:g.date,observedAt:iso(NOW),awayId:'1',homeId:'2',standingsContext:c};
 S.mount(view,{...g,completed:true},league,ev,fetch,clock);assert.match(element.innerHTML,/Saved pregame standings/);assert.equal(calls,1);
 const detached={isConnected:false,innerHTML:'untouched'};await S.mount({querySelector:()=>detached},g,league,null,fetch,clock);assert.equal(detached.innerHTML,'untouched');
});
test('mount isolated to soccer game Matchup; descriptive data not in model pipeline',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),collector=fs.readFileSync(path.join(__dirname,'../scripts/soccer-evidence.cjs'),'utf8');
 assert.match(html,/BUILD v6\.9/);assert.match(html,/state\.tab==='Matchup'\?\(sp\.id==='soccer'\?window\.CurrentscySoccerStandings/);assert.match(html,/state\.page!=='game'\|\|state\.sport!=='soccer'\|\|state\.tab!=='Matchup'/);
 const model=html.slice(html.indexOf('function soccerTeamStrength'),html.indexOf('function compactSoccerAuditRows'));
 assert.doesNotMatch(model,/CurrentscySoccerStandings|standingsContext|performanceContext/);
 assert.match(collector,/standingsContext,performanceContext,source:'ESPN summary'/);
});
test('on-demand shot quality uses only already-loaded same-competition verified final matches and reconciled scores',async()=>{
 const E=require('./soccer-evidence.js'),g=mk(),teamIds=['1','2'],rows=new Map(),summaries=new Map();
 for(const id of teamIds){const a=[];for(let i=0;i<5;i++){const gameId=id+'0'+i,date=iso(NOW-(i+1)*86400000),venue=i%2?'home':'away',opponentId='9'+i;
  a.push({gameId,date,venue,opponentId,scored:1,allowed:2,sourcePath:'soccer/ger.1',regulationVerified:true});
  const own={homeAway:venue,team:{id},score:'1'},opp={homeAway:venue==='home'?'away':'home',team:{id:opponentId},score:'2'};
  summaries.set(gameId,{header:{competitions:[{id:gameId,date,competitors:[own,opp],status:{type:{completed:true,name:'STATUS_FINAL'}}}]},boxscore:{teams:[{team:{id},statistics:[{name:'expectedGoals',value:2.1}]},{team:{id:opponentId},statistics:[{name:'expectedGoals',value:1.2}]}]}});
 }a.push({...a[0],gameId:'cup'+id,sourcePath:'soccer/ger.dfb_pokal'});rows.set(id,a);}
 let calls=0;const request=async url=>{calls++;const key=new URL(url).searchParams.get('event');assert.ok(summaries.has(key));return {ok:true,json:async()=>summaries.get(key)};};
 const p=await S.performanceFromRecords(g,'ger.1',rows,request,()=>NOW,E);assert.equal(calls,10);assert.equal(p.away.xg.n,5);assert.equal(p.home.matched.points,0);assert.ok(Math.abs(p.home.matched.xpts-5*S.xPoints(2.1,1.2))<1e-10);
 await S.performanceFromRecords(g,'ger.1',rows,request,()=>NOW,E);assert.equal(calls,10);
 assert.equal(await S.performanceFromRecords(g,'ger.1',rows,request,()=>NOW+70000,E),null);
});
