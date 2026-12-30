const test=require('node:test'),assert=require('node:assert/strict'),A=require('./pick-audit.cjs'),S=require('./settle-pick-audit.cjs'),V=require('../dashboard/v4814-settlement.js');
const date='2026-12-15T22:00:00Z',cap='2026-12-15T14:00:00Z',now=Date.parse(date)+14400000;
const sides=[{homeAway:'away',team:{id:'1',displayName:'Away'}},{homeAway:'home',team:{id:'2',displayName:'Home'}}];
const routes={nfl:'football/nfl',nba:'basketball/nba',ncaa:'football/college-football',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb',ufc:'mma/ufc',tennis:'tennis/atp','soccer:all':'soccer/eng.1'};
function setup(scope,kind='top'){
 const special=['tennis','ufc'].includes(scope),g={id:special?routes[scope]+':123':'123',sourceEventId:special?'456':'123',sourcePath:routes[scope],date,competitors:sides},p=A.makeRecord(scope,g,{winner:'Away',winnerId:'1',rankScore:.8},cap,kind,1,'20261215'),state={name:'STATUS_FINAL',description:'Final',completed:true},c={id:'123',date,status:{period:2,type:state},competitors:sides.map((x,i)=>({...x,winner:!i,...(!special?{score:String(i?1:2)}:{})}))},board={url:'https://site.api.espn.com/apis/site/v2/sports/'+routes[scope]+'/scoreboard',data:{events:[{id:g.sourceEventId,date,competitions:[c]}]}};
 return {g,p,c,board};
}
test('same immutable team and individual winner contract across nine sports with actual report-to-card path',()=>{
 for(const scope of Object.keys(routes))for(const kind of ['top','upset']){
  const {g,p,board}=setup(scope,kind),q=S.finalFrom(p,[board],now);assert.ok(q,scope);assert.equal(q.status,'hit',scope);
  const report=S.report([p],[{id:p.id,...q,observedAt:new Date(now).toISOString()}],now),result=V.grade(report,scope,g,p.winner,kind,cap,now);
  assert.equal(result?.status,'hit',scope+' '+kind);
  if(['tennis','ufc'].includes(scope))assert.match(V.panel(result,g,null),/Winner: Away/);
  assert.equal(V.grade(report,scope,g,p.winner,kind,'2026-12-15T14:01:00Z',now),null);
 }
});
test('source, exact team kickoff, opposite home/away, conflicting finals, regulation and late predictions fail closed',()=>{
 const {p,c,board}=setup('soccer:all'),wrap=x=>({...board,data:{events:[{...board.data.events[0],competitions:[x]}]}});
 assert.equal(S.finalFrom(p,[{...board,url:'https://wrong.example/scoreboard'}],now),null);assert.equal(S.finalFrom({...p,scope:'soccer:esp.1'},[board],now),null);
 assert.equal(S.finalFrom(p,[wrap({...c,date:'2026-12-15T23:00Z'})],now),null);
 assert.equal(S.finalFrom(p,[wrap({...c,status:{...c.status,period:4}})],now),null);
 assert.equal(S.finalFrom(p,[wrap({...c,status:{...c.status,type:{...c.status.type,detail:'After extra time'}}})],now),null);
 assert.equal(S.finalFrom(p,[board,wrap({...c,competitors:c.competitors.map((x,i)=>({...x,winner:!!i,score:i?'2':'1'}))})],now),null);
 assert.equal(S.finalFrom({...p,capturedAt:date},[board],now),null);
});
test('unverified results remain pending; player summary separates scheduled and void; duplicate grades rejected',()=>{
 const {g}=setup('nba'),p={gameId:g.id,date,playerId:'p',metric:'pts',line:10,direction:'over'},q={key:V.playerKey(p),status:'hit',actual:10,marketSettlement:false,observedAt:new Date(now).toISOString()};
 assert.equal(V.playerGrade(p,[q],now),q);assert.equal(V.playerGrade(p,[q,q],now),null);assert.equal(V.playerGrade(p,[{...q,status:'miss'}],now),null);assert.equal(V.playerGrade(p,[{...q,marketSettlement:true}],now),null);
 assert.equal(V.pending(g,cap,now).status,'pending');assert.match(V.panel(V.pending(g,cap,now),g),/Awaiting verified result/);
 assert.deepEqual(V.playerCounts([{pick:p,grade:q},{pick:p,grade:{status:'void'}},{pick:p},{pick:{...p,date:'2026-12-17T20:00Z'}}],now),{hit:1,miss:0,void:1,pending:1,scheduled:1});
});
