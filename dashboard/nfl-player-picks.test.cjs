const test=require('node:test');
const assert=require('node:assert/strict');
const {RULES,parseBox,depthRoles,candidates,wilson,gameRole,selectRules}=require('./nfl-player-picks.js');
const NOW=Date.parse('2026-12-04T20:00:00Z');
const event={id:'week13-A-B',date:new Date(NOW+2*86400000).toISOString(),awayId:'A',homeId:'B'};
function rows(players,n=10){
 return Array.from({length:n},(_,i)=>({date:new Date(NOW-(i+1)*86400000).toISOString(),
  players,allowed:{'WR:recYds':150,'RB:rushYds':90,'QB:passYds':235}}));
}
function athlete(id,pos,stats){return {id,name:'Player '+id,pos,stats}}
function team(id,players,n=10){return {id,name:'Team '+id,games:rows(players,n),rosterIds:[]}}
function depth(pos,ids){return ids.map((id,i)=>({id,name:'Player '+id,pos,rank:i+1}))}
function entry(id,chart,players=[],extra={}){
 return {id,depthVerified:true,reported:true,statusFetchedAt:new Date(NOW).toISOString(),
  depth:chart,players,...extra}
}
const quiet=team('B',[]);
function board(a,b=quiet,sideA=entry('A',[]),sideB=entry('B',[]),fix=event){
 return candidates({now:NOW,fixtures:[fix],
  teams:new Map([['A',a],['B',b]]),
  personnel:{[fix.id]:{teams:[sideA,sideB]}}});
}
function findPick(data,id){return data.picks.find(x=>x.playerId===id)}
test('role floors for first/backup offensive skills are distinct',()=>{
 assert.deepEqual(RULES.QB.map(x=>x[1]),[200,16,20]);
 assert.deepEqual(RULES.RB.map(x=>x[1]),[71,3,20]);
 assert.deepEqual(RULES.RB2.map(x=>x[1]),[55,2,15]);
 assert.deepEqual(RULES.RB3.map(x=>x[1]),[35,2,10]);
 assert.deepEqual(RULES.FB.map(x=>x[1]),[15,2,10]);
 assert.deepEqual(RULES.WR2.map(x=>x[1]),[30,3,10]);
 assert.deepEqual(RULES.WR4.map(x=>x[1]),[20,2,10]);
 assert.deepEqual(RULES.TE2.map(x=>x[1]),[30,3,10]);
 assert.deepEqual(RULES.TE3.map(x=>x[1]),[20,2,10]);
});
test('ESPN passing/receiving box score and fullback position are parsed',()=>{
 const data={boxscore:{players:[{team:{id:'A'},statistics:[
  {name:'passing',labels:['C/ATT','YDS'],athletes:[{athlete:{id:'q',displayName:'Q',position:{abbreviation:'QB'}},stats:['22/32','245']}]},
  {name:'receiving',labels:['REC','YDS','TGTS'],athletes:[{athlete:{id:'w',displayName:'W',position:{abbreviation:'WR'}},stats:['5','76','9']},
   {athlete:{id:'f',displayName:'F',position:{abbreviation:'FB'}},stats:['2','16','2']}]}
 ]}]}};const p=parseBox(data)[0].players;
 assert.equal(p.find(x=>x.id==='q').stats.passCmp,22);
 assert.equal(p.find(x=>x.id==='q').stats.passAtt,32);
 assert.equal(p.find(x=>x.id==='q').stats.passYds,245);
 assert.equal(p.find(x=>x.id==='w').stats.targets,9);
 assert.equal(p.find(x=>x.id==='f').pos,'FB');
});
test('WR2 qualifies at WR2 threshold, not WR1 threshold',()=>{
 const a=team('A',[athlete('w2','WR',{recYds:38,receptions:3,targets:6})]);
 const result=board(a,quiet,entry('A',depth('WR',['w1','w2'])));
 assert.equal(findPick(result,'w2').role,'WR2');
 assert.equal(findPick(result,'w2').label,'30+ receiving yards');
});
test('unknown depth and missing injury feed both fail closed',()=>{
 const a=team('A',[athlete('w','WR',{recYds:79,receptions:6})]);
 assert.equal(board(a,quiet,entry('A',[])).picks.length,0);
 assert.equal(board(a,quiet,entry('A',depth('WR',['w']),[],{reported:false})).picks.length,0);
});
test('a confirmed QB1 absence can elevate QB2; questionable or doubtful cannot',()=>{
 const a=team('A',[athlete('q2','QB',{passYds:240,passCmp:21,passAtt:35})]);
 const chart=depth('QB',['q1','q2']);
 const out=board(a,quiet,entry('A',chart,[{id:'q1',name:'Player q1',status:'Out — illness'}]));
 assert.match(findPick(out,'q2').role,/QB2 → QB1 opportunity/);
 assert.equal(board(a,quiet,entry('A',chart,[{id:'q1',name:'Player q1',status:'Questionable'}])).picks.length,0);
 assert.equal(board(a,quiet,entry('A',chart,[{id:'q1',name:'Player q1',status:'Doubtful'}])).picks.length,0);
});
test('RB2 qualifies from repeat usage even if RB1 active; confirmed absence updates role',()=>{
 const a=team('A',[athlete('r2','RB',{rushYds:63,rushAtt:14,receptions:2,recYds:18,targets:3}),athlete('r1','RB',{rushAtt:12})]);
 a.games.forEach((g,i)=>g.gameId='rb-'+i);
 const chart=depth('RB',['r1','r2']);
 const normal=board(a,quiet,entry('A',chart));
 assert.equal(findPick(normal,'r2').role,'RB2');
 assert.ok(selectRules('RB',2).some(rule=>rule[0]==='rushYds'&&rule[1]===55), 'RB2 rushing floor is 55 yards');
 assert.ok(['55+ rushing yards','2+ receptions','15+ receiving yards'].includes(findPick(normal,'r2').label), 'rank chooses the strongest qualifying RB2 metric');
 const elevated=board(a,quiet,entry('A',chart,[{id:'r1',name:'Player r1',status:'Inactive'}]));
 assert.match(findPick(elevated,'r2').role,/RB2 → RB1 opportunity/);
});
test('WR4 and TE3 can qualify or elevate when higher-ranked player is confirmed out',()=>{
 const a=team('A',[
  athlete('w4','WR',{recYds:25,receptions:2,targets:4}),
  athlete('t3','TE',{recYds:26,receptions:2,targets:3})]);
 const chart=[...depth('WR',['w1','w2','w3','w4']),...depth('TE',['t1','t2','t3'])];
 const report=entry('A',chart,[{id:'w1',name:'Player w1',status:'Out'},{id:'t1',name:'Player t1',status:'Out'}]);
 const result=board(a,quiet,report);
 assert.match(findPick(result,'w4').role,/WR4 → WR3 opportunity/);
 assert.match(findPick(result,'t3').role,/TE3 → TE2 opportunity/);
});
test('FB picks require chart and individual games; no invented backfield promotion',()=>{
 const a=team('A',[athlete('f','FB',{rushYds:20,rushAtt:5,receptions:2,recYds:15,targets:3})]);
 const result=board(a,quiet,entry('A',depth('FB',['f'])));
 assert.equal(findPick(result,'f').position,'FB');
 assert.equal(findPick(result,'f').role,'FB1');
});
test('currently out/doubtful players are never selected, even with perfect histories',()=>{
 const a=team('A',[athlete('w1','WR',{recYds:110,receptions:9,targets:13})]);
 for(const status of ['Out','Doubtful','Injured Reserve','Inactive']){
  assert.equal(board(a,quiet,entry('A',depth('WR',['w1']),[{id:'w1',name:'Player w1',status}])).picks.length,0);
 }
});
test('questionable earlier this week lowers ranking rather than excluding player',()=>{
 const a=team('A',[athlete('w1','WR',{recYds:110,receptions:9,targets:13})]);
 const chart=depth('WR',['w1']);
 const standard=board(a,quiet,entry('A',chart,[{id:'w1',name:'Player w1',status:'Active'}]));
 const flagged=board(a,quiet,entry('A',chart,[{id:'w1',name:'Player w1',status:'Active',questionableThisWeek:true}]));
 assert.ok(findPick(standard,'w1')&&findPick(flagged,'w1'));
 assert.ok(findPick(standard,'w1').score>findPick(flagged,'w1').score+.15);
 assert.equal(findPick(flagged,'w1').questionableThisWeek,true);
});
test('top ten can include two offensive playmakers from the same team',()=>{
 const a=team('A',[
  athlete('q','QB',{passYds:260,passCmp:23,passAtt:34}),
  athlete('r','RB',{rushYds:95,rushAtt:19,receptions:3,recYds:28,targets:4})]);
 const chart=[...depth('QB',['q']),...depth('RB',['r'])];
 assert.equal(board(a,quiet,entry('A',chart)).picks.length,2);
});
test('no candidate from insufficient games or after the kickoff',()=>{
 const a=team('A',[athlete('w','WR',{recYds:93,receptions:7})],5);
 assert.equal(board(a,quiet,entry('A',depth('WR',['w']))).picks.length,0);
 const good=team('A',[athlete('w','WR',{recYds:93,receptions:7})]);
 assert.equal(board(good,quiet,entry('A',depth('WR',['w'])),entry('B',[]),
   {...event,date:new Date(NOW-5000).toISOString()}).picks.length,0);
});
test('Wilson confidence bound remains below observed rate',()=>{
 assert.ok(wilson(8,10)<.8);
 assert.ok(wilson(10,10)<1);
});

test('matchup WR1 four receptions and market lines do not change standard picks',()=>{const a=team('A',[athlete('w','WR',{recYds:62,receptions:4,targets:7})]),side=entry('A',depth('WR',['w']));const input={now:NOW,fixtures:[event],teams:new Map([['A',a],['B',quiet]]),personnel:{[event.id]:{teams:[side,entry('B',[])]}}};assert.ok(!candidates(input).pool.some(x=>x.metric==='receptions'));const result=candidates({...input,matchupOnly:true,linesFor:p=>p.metric==='recYds'?[45,55]:[4]});assert.ok(result.pool.some(x=>x.metric==='receptions'&&x.threshold===4));assert.ok(result.pool.some(x=>x.metric==='recYds'&&x.threshold===55));assert.equal(RULES.WR1[1][1],5)});

test('multiple WR depth starters have unique observed target usage labels without changing thresholds',()=>{const a=team('A',[athlete('w1','WR',{recYds:90,receptions:7,targets:10}),athlete('w2','WR',{recYds:60,receptions:5,targets:6})]),chart=[{id:'w1',name:'Player w1',pos:'WR',rank:1},{id:'w2',name:'Player w2',pos:'WR',rank:1}],input={now:NOW,fixtures:[event],teams:new Map([['A',a],['B',quiet]]),personnel:{[event.id]:{teams:[entry('A',chart),entry('B',[])]}}};const standard=candidates(input),result=candidates({...input,matchupOnly:true});assert.ok(standard.pool.every(x=>!x.receivingRole));assert.equal(result.pool.find(x=>x.playerId==='w1').receivingRole.label,'WR usage 1');assert.equal(result.pool.find(x=>x.playerId==='w2').receivingRole.label,'WR usage 2');assert.equal(result.pool.find(x=>x.playerId==='w2').depthRole,'WR1')});

test('matchup allows unders without changing standalone overs and rejects questionable players',()=>{const a=team('A',[athlete('w','WR',{recYds:45,receptions:4,targets:8})]),chart=depth('WR',['w']),input={now:NOW,fixtures:[event],teams:new Map([['A',a],['B',quiet]]),personnel:{[event.id]:{teams:[entry('A',chart),entry('B',[])]}},linesFor:p=>p.metric==='recYds'?[60]:[]};assert.ok(candidates({...input,matchupOnly:true}).pool.some(p=>p.direction==='under'&&p.threshold===60));assert.ok(candidates(input).pool.every(p=>p.direction!=='under'));assert.equal(candidates({...input,matchupOnly:true,personnel:{[event.id]:{teams:[entry('A',chart,[{id:'w',name:'Player w',status:'Questionable'}]),entry('B',[])]}}}).pool.length,0)});

test('standalone NFL ranking applies only exact fresh canonical tactical residual',()=>{const M=require('./nfl-player-picks.js'),now=Date.parse('2026-12-10T18:00:00Z'),p={gameId:'g',date:'2026-12-10T23:00:00Z',playerId:'p',teamId:'1',opponentId:'2',metric:'recYds',threshold:50,score:.8};const b={id:'b',schemaVersion:1,sport:'nfl',personnelVerified:true,gameId:'g',kickoff:p.date,awayId:'1',homeId:'2',capturedAt:'2026-12-10T17:50:00Z',legs:[{playerId:'p',teamId:'1',metric:'recYds',line:50,direction:'over',context:{projectedMean:60,unifiedTactical:{policy:'nfl-unified-overlap-v1',baselineMean:50,combinedMean:60}}}]};assert.ok(Math.abs(M.sharedTacticalRank(p,[b],now).score-.82)<1e-9);assert.equal(M.sharedTacticalRank({...p,threshold:51},[b],now).score,.8);assert.equal(M.sharedTacticalRank(p,[{...b,capturedAt:'2026-12-10T14:00:00Z'}],now).score,.8);assert.equal(M.sharedTacticalRank({...p,questionableThisWeek:true},[b],now).score,.8);});


test('passing volume survives machine-key aliases and displayed C/ATT; invalid pair is not a zero',()=>{
 const make=(key,label,value)=>{const row={athlete:{id:'q',displayName:'Q',position:{abbreviation:'QB'}},stats:[value,'245']};const section={name:'passing',keys:[key,'passingYards'],labels:[label,'YDS'],athletes:[row]};return {boxscore:{players:[{team:{id:'A'},statistics:[section]}]}}};const stat=(k,l,v)=>parseBox(make(k,l,v))[0].players[0].stats;
 assert.deepEqual(stat('completions/passingAttempts','C/ATT','22/32'),{passCmp:22,passAtt:32,passYds:245});
 assert.deepEqual(stat('unrecognizedMachineKey','C/ATT','22-32'),{passCmp:22,passAtt:32,passYds:245});
 assert.deepEqual(stat('completionsPassingAttempts','',' 22 / 32 '),{passCmp:22,passAtt:32,passYds:245});
 assert.deepEqual(stat('completionsPassingAttempts','C/ATT','33/32'),{passYds:245});
 assert.deepEqual(stat('completionsPassingAttempts','C/ATT','—'),{passYds:245});
});
test('NFL ranking excludes future/opponent or duplicate games and refuses different-ID name aliases',()=>{
 const a=team('A',[athlete('w','WR',{recYds:72,receptions:6,targets:10})],8),b=team('B',[]);
 a.games=a.games.map((g,i)=>({...g,gameId:'a'+i}));
 b.games=b.games.map((g,i)=>({...g,gameId:'b'+i}));
 const side=entry('A',depth('WR',['w']));
 const original=board(a,b,side);
 assert.ok(original.pool.length);
 const polluted={...b,games:[...b.games,{...b.games[0],gameId:'future',date:event.date,allowed:{'WR:recYds':99999}},b.games[0]]};
 assert.deepEqual(board(a,polluted,side),original);
 assert.equal(board(a,b,entry('A',[{id:'wrong',name:'Player w',pos:'WR',rank:1}])).pool.length,0);
 assert.deepEqual(board(a,b,entry('A',depth('WR',['w']),[{id:'other',name:'Player w',status:'Out'}])).pool.map(p=>p.playerId),original.pool.map(p=>p.playerId));
 const conflicted={...a,games:[...a.games,{...a.games[0],players:[athlete('w','WR',{recYds:110,receptions:9,targets:15})]}]};
 assert.equal(board(conflicted,b,side).pool.length,0);
});

test('Phase 2 sustained actual target opportunity can qualify a higher depth slot for existing receiving thresholds',()=>{
 const a=team('A',[athlete('w','WR',{recYds:95,receptions:7,targets:9})]);a.games=a.games.map((g,i)=>({...g,gameId:'role'+i}));
 const side=entry('A',depth('WR',['one','two','w'])),r=board(a,quiet,side);
 assert.ok(r.pool.some(p=>p.playerId==='w'&&p.functionalReceiving&&p.threshold===RULES.WR1[0][1]&&p.metric==='recYds'));
 assert.ok(r.pool.every(p=>!p.promoted));
 const low={...a,games:a.games.map(g=>({...g,players:[athlete('w','WR',{recYds:95,receptions:7,targets:3})]}))};assert.ok(!board(low,quiet,side).pool.some(p=>p.functionalReceiving));
});

test('sports-only script ladder provides conservative independent milestones without altering legacy or league thresholds',()=>{
 const L=require('../scripts/league-matchups.cjs'),a=team('A',[athlete('q','QB',{passYds:240,passCmp:22,passAtt:34}),athlete('w','WR',{recYds:78,receptions:6,targets:9}),athlete('r','RB',{rushYds:80,rushAtt:20,receptions:4,targets:5})]),chart=[...depth('QB',['q']),...depth('WR',['w']),...depth('RB',['r'])];
 const input={now:NOW,fixtures:[event],teams:new Map([['A',a],['B',quiet]]),personnel:{[event.id]:{teams:[entry('A',chart),entry('B',[])]}},matchupOnly:true};
 const plain=L.nflCandidates(input,false),script=L.nflCandidates(input,false,true),expanded=L.nflCandidates(input,true,true);
 const has=(pool,id,metric,threshold)=>pool.some(x=>x.playerId===id&&x.metric===metric&&x.threshold===threshold&&x.direction==='over');
 assert.ok(!has(plain,'q','passYds',125));assert.ok(has(script,'q','passYds',125));assert.ok(has(script,'w','receptions',1));assert.ok(has(script,'w','recYds',25));assert.ok(has(script,'r','rushYds',25));
 assert.ok(script.some(x=>x.playerId==='q'&&x.metric==='passYds'&&x.threshold===425&&x.direction==='under'&&x.scriptOnly));assert.ok(!plain.some(x=>x.threshold===425));for(const [id,metric,line] of [['q','passCmp',26],['r','rushYds',110],['w','receptions',11]])assert.ok(script.some(x=>x.playerId===id&&x.metric===metric&&x.threshold===line&&x.direction==='under'&&x.scriptOnly));
 assert.deepEqual(script.filter(x=>!x.scriptOnly),plain);
 assert.ok(expanded.some(x=>x.leagueOnly&&x.scriptEligible));assert.equal(new Set(expanded.map(x=>[x.playerId,x.metric,x.threshold,x.direction].join(':'))).size,expanded.length);
 const out={...input,personnel:{[event.id]:{teams:[entry('A',chart,[{id:'q',name:'Player q',status:'Out'}]),entry('B',[])]}}};
 assert.ok(!L.nflCandidates(out,false,true).some(x=>x.playerId==='q'));
});

test('wide independent NFL ladder evaluates both directions for secondary players without adding weak raw lines to ordinary picks',()=>{
 const w=athlete('w','WR',{recYds:46,receptions:4,targets:7}),secondary=athlete('s','WR',{recYds:32,receptions:3,targets:5}),a=team('A',[w,secondary]);
 a.games=a.games.map((g,i)=>({...g,gameId:'prior-'+i,players:[w,{...secondary,stats:{...secondary.stats,receptions:i%2===0?4:2}}]}));
 const input={now:NOW,fixtures:[event],teams:new Map([['A',a],['B',quiet]]),personnel:{[event.id]:{teams:[entry('A',depth('WR',['w','s'])),entry('B',[])]}},matchupOnly:true};
 const normal=candidates(input),wide=candidates({...input,scriptLadder:true});
 assert.ok(!normal.pool.some(p=>p.playerId==='s'&&p.metric==='receptions'&&p.threshold===4));
 const options=wide.pool.filter(p=>p.playerId==='s'&&p.metric==='receptions'&&p.threshold===4);
 assert.deepEqual(options.map(p=>p.direction).sort(),['over','under']);assert.ok(options.every(p=>p.scriptOnly&&p.sample===10));
 assert.ok(wide.picks.every(p=>!p.scriptOnly));
});

test('returning lead back excludes replacement-volume games from matchup and daily estimates',()=>{
 const a=team('A',[] ,12),chart=depth('RB',['r1','r2']);
 a.games=a.games.map((g,i)=>({...g,gameId:'return-'+i,players:[
  athlete('r2','RB',{rushYds:i<4?95:20,rushAtt:i<4?20:5,targets:2,receptions:1,recYds:8}),
  ...(i<4?[]:[athlete('r1','RB',{rushAtt:16,targets:3})])]}));
 const person=entry('A',chart);
 const input={now:NOW,fixtures:[event],teams:new Map([['A',a],['B',quiet]]),personnel:{[event.id]:{teams:[person,entry('B',[])]}}};
 const daily=candidates(input);
 assert.ok(!daily.pool.some(x=>x.playerId==='r2'&&x.metric==='rushYds'));
 const matchup=candidates({...input,matchupOnly:true,scriptLadder:true});
 const rb=matchup.pool.filter(x=>x.playerId==='r2'&&x.metric==='rushYds');
 assert.ok(rb.length>0);
 assert.ok(rb.every(x=>x.mean===20&&x.sample===8&&x.matchupInputs.personnelWorkload.expectedCarries===5));
 assert.ok(!rb.some(x=>x.direction==='over'&&x.threshold>=50));
 const I=require('../ai-core/player-intelligence-v647.js'),extra=I.fromTeam('nfl',{...rb[0],direction:'over'},'rushAtt',10,a,NOW,null,true);
 assert.equal(extra.sample,8);assert.equal(extra.distribution.mean,5);
 assert.equal(I.fromTeam('nfl',{...rb[0],matchupInputs:{...rb[0].matchupInputs,personnelGameIds:[]}},'rushAtt',10,a,NOW,null,true),null);
 const uncertain=entry('A',chart,[{id:'r1',status:'Questionable'}]);
 assert.ok(!candidates({...input,personnel:{[event.id]:{teams:[uncertain,entry('B',[])]}},matchupOnly:true,scriptLadder:true}).pool.some(x=>x.playerId==='r2'));
 const insufficient={...a,games:a.games.slice(0,10)};
 assert.ok(!candidates({...input,teams:new Map([['A',insufficient],['B',quiet]]),matchupOnly:true,scriptLadder:true}).pool.some(x=>x.playerId==='r2'));
});

test('temporarily elevated RB1 still accounts for historically dominant returning RB2',()=>{
 const a=team('A',[],12),chart=depth('RB',['replacement','returning']);
 a.games=a.games.map((g,i)=>({...g,gameId:'role-'+i,players:[
  athlete('replacement','RB',{rushYds:i<4?95:20,rushAtt:i<4?20:5,targets:2,receptions:1,recYds:8}),
  ...(i<4?[]:[athlete('returning','RB',{rushAtt:16,targets:3})])]}));
 const input={now:NOW,fixtures:[event],teams:new Map([['A',a],['B',quiet]]),matchupOnly:true,scriptLadder:true};
 const run=(status)=>candidates({...input,personnel:{[event.id]:{teams:[entry('A',chart,status?[{id:'returning',status}]:[]),entry('B',[])]}}});
 const active=run('Active').pool.filter(x=>x.playerId==='replacement'&&x.metric==='rushYds');
 assert.ok(active.length>0&&active.every(x=>x.sample===8&&x.mean===20));
 assert.ok(!run('Questionable').pool.some(x=>x.playerId==='replacement'));
 assert.ok(run('Out').pool.some(x=>x.playerId==='replacement'&&x.metric==='rushYds'&&x.mean>20));
});
test('shared team history reconciles exact duplicate athlete rows but excludes conflicting records from NFL workload',()=>{
 const a=team('A',[athlete('w','WR',{recYds:72,receptions:6,targets:10})],8);
 a.games.forEach((g,i)=>g.gameId='integrity-'+i);
 const side=entry('A',depth('WR',['w'])),p=a.games[0].players[0];
 const identical={...a.games[0],players:[p,{...p,stats:{...p.stats}}]};
 assert.deepEqual(board({...a,games:[identical,...a.games.slice(1)]},quiet,side),board(a,quiet,side));
 const conflict={...identical,players:[p,{...p,stats:{...p.stats,targets:99}}]};
 assert.equal(board({...a,games:[conflict,...a.games.slice(1)]},quiet,side).pool.length,0);
 const wrongTeam={...identical,players:[{...p,teamId:'B'}]};
 assert.equal(board({...a,games:[wrongTeam,...a.games.slice(1)]},quiet,side).pool.length,0);
});
test('NFL source box merges distinct sections and exact duplicates, quarantines contradictory metrics and cross-team athlete IDs',()=>{
 const athlete={id:'r',displayName:'Runner',position:{abbreviation:'RB'}},row={athlete,stats:['12','64']},rush={name:'rushing',labels:['CAR','YDS'],athletes:[row,row]},receive={name:'receiving',labels:['REC','YDS','TGTS'],athletes:[{athlete,stats:['3','22','4']}]};
 const a={team:{id:'A'},statistics:[rush,receive]};
 assert.deepEqual(parseBox({boxscore:{players:[a]}})[0].players[0].stats,{rushAtt:12,rushYds:64,receptions:3,recYds:22,targets:4});
 const conflict={...rush,athletes:[row,{athlete,stats:['20','110']},row]};
 assert.equal(parseBox({boxscore:{players:[{...a,statistics:[conflict,receive]}]}})[0].players.length,0);
 const other={...a,team:{id:'B'}};
 assert.ok(parseBox({boxscore:{players:[a,other]}}).every(t=>t.players.length===0));
});

test('material primary-passer change conditions receiver histories on observed current quarterback workload',()=>{
 const a=team('A',[],12),chart=[...depth('QB',['q1','q2']),...depth('WR',['w'])];
 a.games=a.games.map((g,i)=>({...g,gameId:'passer-'+i,players:[
  athlete('w','WR',{recYds:i<4?90:30,receptions:i<4?7:3,targets:i<4?10:4}),
  athlete(i<4?'q2':'q1','QB',{passAtt:32,passCmp:20,passYds:220})]}));
 const run=(statuses=[],source=a)=>candidates({now:NOW,fixtures:[event],teams:new Map([['A',source],['B',quiet]]),personnel:{[event.id]:{teams:[entry('A',chart,statuses),entry('B',[])]}},matchupOnly:true,scriptLadder:true}).pool.filter(x=>x.playerId==='w');
 const active=run([{id:'q1',status:'Active'}]);
 assert.ok(active.length>0&&active.every(x=>x.sample===8&&x.matchupInputs.personnelWorkload.primaryPasserId==='q1'&&x.matchupInputs.personnelWorkload.expectedTargets===4&&x.matchupInputs.roleChanged));
 assert.ok(active.filter(x=>x.metric==='recYds').every(x=>x.mean===30));
 assert.equal(run([{id:'q1',status:'Questionable'}]).length,0);
 assert.equal(run([{id:'q1',status:'Out'}]).length,0); // four comparable games, not eight
 assert.equal(run([], {...a,games:a.games.slice(0,10)}).length,0);
 const stable={...a,games:a.games.map(g=>({...g,players:[{...g.players[0],stats:{...g.players[0].stats,targets:6}},g.players[1]]}))};
 assert.ok(run([],stable).some(x=>x.sample===10&&!x.matchupInputs.personnelWorkload));
});


test('completed reconciled official NFL history records shadow zero opportunities only for offensive participants',()=>{
 const {parseHistoryBox}=require('./nfl-player-picks.js'),ath=(id,stats)=>({athlete:{id,displayName:id,position:{abbreviation:'RB'}},stats}),raw={header:{competitions:[{status:{type:{name:'STATUS_FINAL',completed:true}},competitors:[{team:{id:'A'}},{team:{id:'B'}}]}]},boxscore:{players:[{team:{id:'A'},statistics:[{name:'rushing',keys:['rushingAttempts','rushingYards'],totals:['3','12'],athletes:[ath('r',['3','12'])]},{name:'receiving',keys:['receptions','receivingYards','receivingTargets'],totals:['2','15','3'],athletes:[ath('w',['2','15','3'])]},{name:'defensive',keys:['totalTackles'],athletes:[ath('s',['1'])]}]},{team:{id:'B'},statistics:[]}]}};
 const check=x=>parseHistoryBox(x)[0].players;
 const baseline=parseBox(raw)[0].players,actual=check(raw);
 assert.deepEqual(actual.map(p=>p.stats),baseline.map(p=>p.stats));
 assert.deepEqual(actual.find(p=>p.id==='r').zeroOpportunityEvidence.receiving.fields,['targets','receptions','recYds']);
 assert.deepEqual(actual.find(p=>p.id==='w').zeroOpportunityEvidence.rushing.fields,['rushAtt','rushYds']);
 assert.equal(actual.find(p=>p.id==='s').zeroOpportunityEvidence,undefined);
 for(const modify of [x=>x.header.competitions[0].status.type.completed=false,x=>x.boxscore.players[0].statistics[1].totals[2]='4',x=>x.boxscore.players[0].statistics[1].athletes[0].stats[2]='--',x=>x.boxscore.players[0].statistics[1].athletes.push(ath('w',['0','0','0'])),x=>x.boxscore.players[0].statistics[1].athletes[0].dnp=true]){
  const bad=structuredClone(raw);modify(bad);assert.equal(check(bad).find(p=>p.id==='r').zeroOpportunityEvidence?.receiving,undefined);
 }
});
