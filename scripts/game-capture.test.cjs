'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const C=require('./game-capture.cjs'),A=require('./pick-audit.cjs');
const kick=Date.parse('2026-12-21T00:00:00Z'),before=kick-7200000,after=kick+10800000,day=A.dateKey(kick);
const sides=[{homeAway:'away',team:{id:'a',displayName:'Away'},score:'1'},{homeAway:'home',team:{id:'h',displayName:'Home'},score:'2'}];
const game=(completed=true,id='42')=>({id,date:new Date(kick).toISOString(),completed,status:completed?'Final':'Scheduled',competitors:sides});
const root=()=>fs.mkdtempSync(path.join(os.tmpdir(),'capture-533-'));
test('fixture identity and outcome-only storage across every sports scope; no generated prediction',()=>{
 for(const [scope,route] of Object.entries({...C.ROUTES,'soccer:tur.1':'soccer/tur.1','soccer:ned.1':'soccer/ned.1'})){
  const dir=root();try{
   assert.equal(C.scopeFor(route),scope);
   C.save(scope,[game(false)],before,{root:dir,partial:true,reason:'forecast-unavailable-or-ineligible',day});
   C.save(scope,[game()],after,{root:dir,day});
   const saved=A.read(path.join(dir,A.scopePath(scope),day+'.json'),null);
   assert.equal(saved.fixtures.length,1);assert.equal(saved.fixtures[0].state,'final-observed');assert.equal(saved.fixtures[0].reason,'forecast-unavailable-or-ineligible');assert.equal(saved.partial,true);
   assert.deepEqual(saved.fixtures[0].scores,{a:1,h:2});assert.equal(saved.fixtures[0].firstObserved,new Date(before).toISOString());
   assert.equal(C.summarize(saved.fixtures,[],[],after).finalWithoutPregame,1);assert.equal(C.summarize(saved.fixtures,[],[],after).settled,0);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
 }
});
test('late or mismatched predictions never qualify; duplicates, shadows and device-only records cannot inflate results',()=>{
 const row=C.observation('nhl',game(),after),pred={id:'p',scope:'nhl',kind:'matchup',gameId:'42',kickoff:new Date(kick).toISOString(),capturedAt:new Date(before).toISOString(),sides:row.sides,winnerId:'h'};
 const r={id:'p',status:'hit',observedAt:new Date(after).toISOString()};
 for(const invalid of [{...pred,capturedAt:new Date(kick).toISOString()},{...pred,kind:'selection_shadow'},{...pred,scope:'nba'},{...pred,kickoff:new Date(kick+3600000).toISOString()},{...pred,sides:[{id:'other',side:'away'},row.sides[1]]}])assert.equal(C.summarize([row],[invalid],[r],after).settled,0);
 assert.equal(C.summarize([row],[pred],[],after).finalPending,1);
 const tally=C.summarize([row],[pred,{...pred,id:'t',kind:'top'}],[r],after);assert.equal(tally.hit,1);assert.equal(tally.archivedPregame,1);assert.equal(tally.finalWithoutPregame,0);
});
test('scoreboard discovery works without picks, retains Pacific midnight identity, handles individual match IDs',()=>{
 const event={id:'99',date:new Date(kick).toISOString(),competitions:[{id:'42',competitors:sides,status:{type:{name:'STATUS_FINAL',completed:true}}}]};
 for(const [scope,route] of Object.entries(C.ROUTES)){
  const individual=scope==='ufc'||scope.startsWith('tennis:'),list=C.scoreboardGames(route,[{data:{events:[event]}}],day);
  assert.equal(list.length,1);assert.equal(list[0].id,individual?route+':42':'99');assert.equal(list[0].completed,true);
  assert.equal(C.scoreboardGames(route,[{data:{events:[event]}}],'20261221').length,0);
 }
 assert.deepEqual(C.scoreboardGames('soccer/all',[{data:{events:[event]}}],day),[]);
});
test('fair bounded polling preserves old pending predictions and polls outcome-only fixtures',()=>{
 const groups=new Map([...Array(80)].map((_,i)=>['soccer/l'+i+'|'+(i<40?day:'20261201'),[i]]));const extra=C.coverageGroups(after,root());
 const selected=C.selectGroups(groups,{},after,extra);assert.equal(selected.length,48);assert.ok(selected.some(([k])=>k.endsWith('20261201')));assert.ok(selected.some(([,p])=>!p.length));
 assert.equal(new Set(selected.map(x=>x[0])).size,48);
});
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),globalUI=fs.readFileSync(path.join(__dirname,'../upset-ui.js'),'utf8');
const start=html.indexOf('function completedGrade('),end=html.indexOf('function completedGamesPanel(',start);
const ctx={Date,isCompletedGame:g=>g.completed===true};
vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
test('completed grade recognises exact NCAA archive, mismatched record is unverified, rejects late and device-only from shared settlement',()=>{
 const g=game(),p={id:'p',scope:'ncaab',kind:'matchup',gameId:'42',kickoff:g.date,capturedAt:new Date(before).toISOString(),sides:C.identity('ncaab',g).sides,winnerId:'h'};
 const grade=ctx.completedGrade('ncaab',g,'ncaab',[p],[],null,after);
 assert.equal(grade.status,'hit');assert.equal(grade.archiveId,'p');assert.equal(ctx.completedGradeReceipt(grade,[],after).receipt,'Saved pregame · settlement pending');
 assert.equal(ctx.completedGradeReceipt(grade,[{id:'p',status:'hit',observedAt:new Date(after).toISOString()}],after).sharedSettled,true);
 assert.equal(ctx.completedGradeReceipt(grade,[{id:'p',status:'miss',observedAt:new Date(after).toISOString()}],after).status,'unverified');
 assert.equal(ctx.completedGrade('ncaab',g,'ncaab',[{...p,kickoff:new Date(kick+1000).toISOString()}],[],null,after).label,'Saved record needs verification');
 assert.equal(ctx.completedGrade('ncaab',g,'ncaab',[{...p,capturedAt:g.date}],[],null,after).status,'missing');
 assert.match(ctx.completedGradeReceipt({...grade,device:true},[],after).receipt,/Device only/);
});
test('all-leagues soccer renders the shared completed grade panel, scoped archives, and preserves collapse state',()=>{
 assert.match(globalUI,/variant:'completed'/);assert.match(globalUI,/paintGlobalSoccerCompleted\(panel,shown\.filter/);
 assert.match(html,/entries\.map\(e=>'soccer:'\+e\.league\)/);assert.match(html,/completedEvidence\(scope,day\)/);assert.match(html,/BUILD v5\.(?:3\.[3-9]|4\.\d+)/);
 const g=game(),p={id:'p',scope:'soccer:tur.1',kind:'matchup',gameId:'42',kickoff:g.date,capturedAt:new Date(before).toISOString(),sides:C.identity('soccer:tur.1',g).sides,winnerId:'draw',sourcePath:'soccer/tur.1'};
 assert.equal(ctx.completedGrade('soccer',g,'soccer:tur.1',[p],[],null,after).status,'miss');
 assert.equal(ctx.completedGrade('soccer',g,'soccer:ned.1',[p],[],null,after).status,'missing');
});

test('recover only immutable board selections captured and published pregame; preserve original timestamp',()=>{
 const g=game(false),entry={id:g.id,date:g.date,game:g,capturedAt:new Date(before).toISOString(),forecast:{winner:'Home',rankScore:.7}},board={scope:'nhl',day,observedAt:new Date(before+1000).toISOString(),entries:[entry]};
 const rows=C.frozenBoardRecords('nhl',board,after);assert.equal(rows.length,1);assert.equal(rows[0].capturedAt,entry.capturedAt);assert.equal(rows[0].kind,'top');
 assert.equal(C.frozenBoardRecords('nhl',{...board,observedAt:new Date(after).toISOString()},after).length,0);
 assert.equal(C.frozenBoardRecords('nhl',{...board,entries:[{...entry,capturedAt:new Date(after).toISOString()}]},after).length,0);
});
