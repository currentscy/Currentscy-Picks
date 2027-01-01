const test=require('node:test');
const assert=require('node:assert/strict');
const {parseBox,select,bestMarket,marketDate,ptDay}=require('./basketball-picks.js');
const now=Date.parse('2026-12-04T18:00:00Z');
const game={id:'game1',date:'2026-12-05T02:30:00Z',awayId:'A',homeId:'B',
 awayAbbr:'SAS',homeAbbr:'DAL',comparison:{homeAllowed:115,awayAllowed:109}};
const player=(id,stats)=>({id,name:id,position:'C',stats});
const mk=(id,pts,ast,reb,threes=2)=>player(id,{pts,ast,reb,threes,minutes:32});
const team=(id,players,n=10,opp='C')=>({id,name:'Team '+id,games:Array.from({length:n},(_,i)=>({
 date:new Date(now-(i+1)*86400000).toISOString(),opponentId:opp,players
}))});
const injury=(status,name='Victor Wembanyama')=>({'game1':[{teamId:'A',name,status}]});
function evaluate(a,injuries={},markets=[],sport='nba'){
 return select({sport,fixtures:[game],teams:new Map([['A',a],['B',team('B',[])]]),
  injuries,markets,now});
}
test('scoreboard summary basketball parsing handles PTS, AST, REB, 3PT and minutes',()=>{
 const box={boxscore:{players:[{team:{id:'A'},statistics:[{
  labels:['MIN','FG','3PT','FT','REB','AST','STL','BLK','PTS'],
  athletes:[{athlete:{id:'1',displayName:'Victor Wembanyama',position:{abbreviation:'C'}},
   stats:['32','9-17','3-7','5-6','12','5','1','3','26']}]
 }]}]}};
 const [p]=parseBox(box,'A');
 assert.equal(p.stats.pts,26);assert.equal(p.stats.ast,5);assert.equal(p.stats.reb,12);
 assert.equal(p.stats.threes,3);assert.equal(p.stats.minutes,32);
});
test('minimum 80% observed and four of five recent hits for NBA, no invented probability',()=>{
 const a=team('A',[mk('Victor Wembanyama',25,6,10)]);
 const r=evaluate(a);
 assert.ok(r.picks.some(p=>p.label==='20+ points'));
 assert.ok(r.picks.length);
 for(const c of r.picks){assert.ok(c.rate>=.8);assert.ok(c.recentHit>=4);assert.ok(c.sample>=8);assert.ok(!('probability' in c))}
});
test('reject insufficient box-score appearances',()=>{
 assert.equal(evaluate(team('A',[mk('Victor Wembanyama',25,6,10)],4)).picks.length,0);
});
test('NBA supports over and under while NCAA has no prop recommendations',()=>{
 const a=team('A',[mk('Low Volume Guard',3,0,0,0)]);
 const nba=evaluate(a);assert.ok(nba.picks.some(p=>p.direction==='under'));
 const ncaa=evaluate(team('A',[mk('College Scorer',11,3,3)]),{},[],'ncaab');
 assert.equal(ncaa.picks.length,0);
 assert.equal(ncaa.mode,'college-player-statistics-only');
});
test('game-day status removes unavailable and penalizes questionable',()=>{
 const a=team('A',[mk('Victor Wembanyama',25,6,10)]);
 assert.equal(evaluate(a,injury('Out')).picks.length,0);
 assert.equal(evaluate(a,injury('Doubtful')).picks.length,0);
 const standard=evaluate(a).picks[0],risk=evaluate(a,injury('Questionable')).picks[0];
 assert.ok(standard.score>risk.score+.1);
});
test('exact Kalshi matching requires full player, fixture/date/line and ask price',()=>{
 const candidate={sport:'nba',date:game.date,awayAbbr:'SAS',homeAbbr:'DAL',
  name:'Victor Wembanyama',metric:'pts',line:20,direction:'over',rate:.9};
 const market={ticker:'KXNBAPTS-26DEC04SASDAL-SASVWEMBANYAMA1-20',
  event_ticker:'KXNBAPTS-26DEC04SASDAL',yes_sub_title:'Victor Wembanyama: 20+ points',
  yes_ask_dollars:'0.6800',no_ask_dollars:'0.3600',updated_time:'2026-12-04T18:00:00Z',status:'open'};
 const match=bestMarket(candidate,[market]);
 assert.equal(match.ask,.68);assert.equal(match.side,'YES');
 assert.equal(bestMarket({...candidate,direction:'under'},[market]).side,'NO');
 assert.equal(bestMarket({...candidate,line:25},[market]),null);
 assert.equal(bestMarket({...candidate,name:'Victor Other'},[market]),null);
 assert.equal(bestMarket({...candidate,homeAbbr:'LAL'},[market]),null);
 assert.equal(bestMarket({...candidate,sport:'ncaab'},[market]),null);
 assert.equal(bestMarket(candidate,[market,market]),null);
});
test('markets with no buy-side quote are NOT described as pricing edges',()=>{
 const c={sport:'nba',date:game.date,awayAbbr:'SAS',homeAbbr:'DAL',
  name:'Victor Wembanyama',metric:'pts',line:20,direction:'under',rate:.9};
 assert.equal(bestMarket(c,[{ticker:'KXNBAPTS-26DEC04SASDAL-A',event_ticker:'KXNBAPTS-26DEC04SASDAL',
  yes_sub_title:'Victor Wembanyama: 20+ points',yes_ask_dollars:'0.6400',status:'open'}]),null);
});

test('game-specific NBA requires a checked injury report, standalone stays independent',()=>{const a=team('A',[mk('Victor Wembanyama',25,6,10)]),input={sport:'nba',fixtures:[game],teams:new Map([['A',a],['B',team('B',[])]]),now,matchupOnly:true};assert.equal(select(input).pool.length,0);assert.ok(select({...input,injuryChecked:{game1:true}}).pool.length>0);assert.equal(select({...input,injuryChecked:{game1:true},injuries:injury('Questionable')}).pool.length,0)});

test('daily NBA board can select ten different players across a two-game slate',()=>{
 const other={...game,id:'game2',awayId:'C',homeId:'D'},teams=new Map(['A','B','C','D'].map(id=>[id,team(id,Array.from({length:5},(_,i)=>mk(id+' Player '+i,25,6,10)))]));
 const board=select({sport:'nba',fixtures:[game,other],teams,now});
 assert.equal(board.picks.length,10);assert.equal(new Set(board.picks.map(p=>p.playerId)).size,10);assert.equal(new Set(board.picks.map(p=>p.gameId)).size,2);
});

test('player evidence excludes future logs and quarantines conflicting duplicates',()=>{
 const {historicalGames}=require('./basketball-picks.js'),a=team('A',[mk('Player',25,6,10)],8);
 a.games=a.games.map((g,i)=>({...g,gameId:'old'+i}));
 const duplicate={...a.games[0]},future={...a.games[0],gameId:'future',date:new Date(now+60000).toISOString()};
 assert.equal(historicalGames({...a,games:[...a.games,duplicate,future]},game,now).length,8);
 assert.ok(evaluate({...a,games:[...a.games,duplicate,future]}).picks.length);
 const conflict={...a.games[0],players:[mk('Player',40,6,10)]};
 const bad={...a,games:[...a.games,conflict,future]};
 assert.equal(historicalGames(bad,game,now).length,7);assert.equal(evaluate(bad).picks.length,0);
});
test('basketball selects and scores props without consulting any market or quote',()=>{
 const a=team('A',[mk('Victor Wembanyama',28,7,12),mk('Another player',24,3,9)]);
 const clean=evaluate(a);
 assert.ok(clean.picks.length);
 const markets=new Proxy([],{get(){throw Error('market read during player scoring')}});
 assert.deepEqual(evaluate(a,{},markets),clean);
});
test('NBA measured minutes trend propagates to actual candidate and wrong-ID names do not remove players',()=>{
 const a=team('A',[mk('P',25,6,10)]);a.games=a.games.map((g,i)=>({...g,gameId:'old'+i,players:[player('P',{pts:25,ast:6,reb:10,threes:2,minutes:i<5?35:20})]}));
 const r=evaluate(a,{'game1':[{id:'other',name:'P',teamId:'A',status:'Out'}]});
 assert.ok(r.picks.length);assert.equal(r.picks[0].roleEvidence.trend,'expanding');assert.equal(r.picks[0].intelligence.roleStable,false);
 assert.equal(evaluate(a,{'game1':[{id:'P',name:'P',teamId:'A',status:'Available'},{id:'P',name:'P',teamId:'A',status:'Out'}]}).picks.length,0);
});

test('Phase 2 verified regular teammate absence gates contextual role without reallocating minutes',()=>{
 const a=team('A',[mk('P',25,6,10),mk('M',22,5,8)]);a.games=a.games.map((g,i)=>({...g,gameId:'role'+i}));
 const run=reports=>select({sport:'nba',fixtures:[game],teams:new Map([['A',a],['B',team('B',[])]]),injuries:{game1:reports},injuryChecked:{game1:true},now});
 const current=run([{id:'M',name:'M',teamId:'A',status:'Out'}]);const p=current.picks.find(q=>q.playerId==='P');assert.ok(p);assert.equal(p.roleEvidence.personnel.changed,true);assert.deepEqual(p.roleEvidence.personnel.absentIds,['M']);assert.deepEqual(p.roleEvidence.personnel.replacements,[]);assert.equal(p.roleEvidence.stable,false);assert.equal(p.minutes,32);assert.ok(!current.picks.some(q=>q.playerId==='M'));
 const wrong=run([{id:'different',name:'M',teamId:'A',status:'Out'}]);assert.ok(wrong.picks.some(q=>q.playerId==='M'));assert.ok(!wrong.picks.find(q=>q.playerId==='P').roleEvidence.personnel);
});

test('Phase 3 verified complete rotations influence the same active NBA projection in both directions',()=>{
 const H=require('./matchup-history.js'),P=require('./matchup-parlays.js');
 const fixture={...game,awayScore:125,homeScore:110},teams=new Map();
 const make=(id,opponent,i)=>{
  const date=new Date(now-(i+1)*86400000).toISOString(),gameId=id+'-old-'+i;
  const players=(team,own)=>Array.from({length:8},(_,j)=>{
   const minutes=30+(j===0&&own?(i<5?2:-2):j===1&&own?(i<5?-2:2):0),pts=own&&j===0?26:team==='A'?24:12;
   return {id:team+'-p'+j,name:team+'-'+j,position:'C',stats:{minutes,pts,fga:15,fta:4,reb:6,ast:3,threes:2,threeAtt:5,started:j<5}};
  });
  const a=players(id,true),b=players(opponent,false),competitors=[{homeAway:'away',team:{id},score:i%2?'110':'125'},{homeAway:'home',team:{id:opponent},score:'108'}];
  const event={id:gameId,date,competitions:[{competitors}]},summary={header:{competitions:[{id:gameId,date,competitors,status:{type:{completed:true,name:'STATUS_FINAL'}}}]}};
  const record=H.historyRecord('nba',event,summary,id,(_,team)=>team===id?a:b,now-1000,Date.parse(fixture.date));assert.ok(record);return record;
 };
 for(const id of ['A','B'])teams.set(id,{id,name:id,games:Array.from({length:10},(_,i)=>make(id,id==='A'?(i<3?'B':'X'):(i<3?'A':'Y'),i))});
 const result=select({sport:'nba',fixtures:[fixture],teams,now,matchupOnly:true,injuryChecked:{game1:true}});
 const p=result.pool.find(x=>x.playerId==='A-p0'&&x.metric==='pts'&&x.direction==='over'&&x.line===25);
 assert.ok(p?.basketballTactical?.individual);assert.ok(p.basketballTactical.scenario);assert.ok(p.basketballTactical.comparable);
 const withContext=P.evaluate(p,'nba',false,now),without=P.evaluate({...p,basketballTactical:null},'nba',false,now);
 assert.ok(withContext?.basketballTactical);assert.ok(without);assert.notEqual(withContext.projectedMean,without.projectedMean);
 assert.equal(without.script,0);assert.notEqual(withContext.opponent,without.opponent);
 const wrong=P.evaluate({...p,basketballTactical:{...p.basketballTactical,playerId:'different'}},'nba',false,now);assert.equal(wrong.projectedMean,without.projectedMean);
 const down={...p,line:30,direction:'under'},under=P.evaluate(down,'nba',false,now);assert.ok(under);assert.equal(under.projectedMean,withContext.projectedMean);
 assert.equal(H.basketballAdjustments(p.basketballTactical,p,now-5000,15),null);
 assert.equal(H.basketballAdjustments(p.basketballTactical,{...p,roleEvidence:{stable:false}},now,15),null);
});
test('Phase 3 historical basketball record rejects wrong identity and excludes unverified rotation rates',()=>{
 const H=require('./matchup-history.js'),date=new Date(now-86400000).toISOString(),competitors=[{homeAway:'away',team:{id:'A'},score:'101'},{homeAway:'home',team:{id:'B'},score:'90'}],event={id:'old',date,competitions:[{competitors}]},c={id:'old',date,competitors,status:{type:{completed:true,name:'STATUS_FINAL'}}},summary={header:{competitions:[c]}},parse=(_,id)=>[mk(id,25,3,6)];
 const r=H.historyRecord('nba',event,summary,'A',parse,now,Date.parse(game.date));assert.ok(r);assert.deepEqual(r.defenseRates,{});assert.equal(r.scoreFor,101);
 assert.equal(H.historyRecord('nba',event,{header:{competitions:[c,{...c,status:{type:{completed:true,name:'STATUS_FORFEIT'}}}]}},'A',parse,now,Date.parse(game.date)),null);
 assert.equal(H.historyRecord('nba',event,{header:{competitions:[{...c,id:'other'}]}},'A',parse,now,Date.parse(game.date)),null);
 assert.equal(H.historyRecord('nba',event,summary,'A',()=>[mk('same',25,3,6)],now,Date.parse(game.date)),null);
});

test('NBA and NCAA basketball use identical tactical math with separate source identities',()=>{
 const H=require('./matchup-history.js'),T=require('../ai-core/tactical-intelligence.js'),fixture={id:'shared',date:new Date(now+3600000).toISOString()},side={id:'a',opponentId:'b'},player={id:'p',position:'G'};
 for(const sport of ['nba','ncaab']){
  const route=sport==='nba'?'basketball/nba':'basketball/mens-college-basketball',checkpoint=sport==='nba'?2:1;
  const rows=(id,opp)=>Array.from({length:10},(_,i)=>{const event=id+i,margin=[15,0,-15][i%3];return {scope:sport,teamId:id,opponentId:opp+i,gameId:event,date:new Date(now-(i+1)*86400000).toISOString(),observedAt:new Date(now-1000).toISOString(),source:T.BASE+route+'/summary?event='+event,players:[{id:'p',position:'G',stats:{pts:20+i,minutes:30,fga:10+i}}],defenseRates:{'G:pts':{value:id==='a'?20:26,exposure:15}},flow:{policy:'verified-score-flow-v1',checkpoint,awayId:id,homeId:opp+i,firstMargin:margin,checkpointMargin:margin,finalMargin:margin}}});
  const history=new Map([['a',rows('a','x')],['b',rows('b','y')]]),binding={sport,gameId:fixture.id,date:fixture.date,teamId:'a',opponentId:'b',playerId:'p',metric:'pts',position:'G',roleEvidence:{stable:true}};
  const evidence=H.basketballTactical(fixture,side,player,'pts',history,now,[],true,sport),effect=H.basketballAdjustments(evidence,binding,now,0);
  assert.ok(effect?.opponent>0);assert.equal(evidence.policy,sport+'-observed-matchup-v1');
  assert.ok(H.scenarioAdjustments(H.scenarioProfile(sport,fixture,side,player,'pts',history,now,{verified:true}),binding,now)?.mix);
  assert.equal(H.basketballAdjustments(evidence,{...binding,sport:sport==='nba'?'ncaab':'nba'},now,0),null);
  assert.equal(H.basketballTactical(fixture,side,player,'pts',history,now,[],true,sport==='nba'?'ncaab':'nba'),null);
 }
});

test('NBA conditional defensive efficiency against observed similar perimeter shot profiles enters active player projection',()=>{
 const H=require('./matchup-history.js'),T=require('../ai-core/tactical-intelligence.js'),P=require('./matchup-parlays.js'),fixture={...game,awayScore:115,homeScore:110},teams=new Map();
 for(const id of ['A','B']){
  const games=Array.from({length:10},(_,i)=>{
   const other=id+i,D=new Date(now-(i+1)*86400000).toISOString(),gameId=id+'-style-'+i;
   const create=(team,att,points)=>Array.from({length:8},(_,j)=>({id:team+'-'+j,name:team+' '+j,position:'G',stats:{minutes:30,fga:15,fta:4,pts:points,threes:2,threeAtt:att,reb:6,ast:3}}));
   const own=create(id,6,26),opp=create(other,id==='B'&&i<5?6:3,id==='B'&&i<5?16:30),competitors=[{homeAway:'away',team:{id},score:'110'},{homeAway:'home',team:{id:other},score:'108'}];
   const event={id:gameId,date:D,competitions:[{competitors}]},sum={header:{competitions:[{...event.competitions[0],id:gameId,date:D,status:{type:{completed:true,name:'STATUS_FINAL'}}}]}};return H.historyRecord('nba',event,sum,id,(_,x)=>x===id?own:opp,now-1000,Date.parse(fixture.date));
  });teams.set(id,{id,name:id,games});
 }
 const r=select({sport:'nba',fixtures:[fixture],teams,now,matchupOnly:true,injuryChecked:{game1:true}});
 const p=r.pool.find(x=>x.playerId==='A-0'&&x.metric==='pts'&&x.direction==='over'&&x.line===20);assert.ok(p?.basketballTactical?.shotStyle);
 const e=p.basketballTactical,withEffect=P.evaluate(p,'nba',false,now),without=P.evaluate({...p,basketballTactical:{...e,shotStyle:null}},'nba',false,now);assert.ok(withEffect);assert.ok(without);
 assert.ok(withEffect.basketballTactical.used.includes('opponent defense versus similar perimeter shot share'));assert.ok(withEffect.projectedMean<without.projectedMean);
 const bad={...e.shotStyle,matched:{...e.shotStyle.matched,events:['game1',...e.shotStyle.matched.events.slice(1)]}};assert.equal(P.evaluate({...p,basketballTactical:{...e,shotStyle:bad}},'nba',false,now).projectedMean,without.projectedMean);
 assert.equal(select({sport:'ncaab',fixtures:[fixture],teams,now,matchupOnly:true,injuryChecked:{game1:true}}).picks.length,0);
});

test('matchup-only NBA script ladder evaluates wide unders and low overs without touching standard picks',()=>{
 const a=team('A',[mk('Example Starter',25,6,10)]),input={sport:'nba',fixtures:[game],teams:new Map([['A',a],['B',team('B',[])]]),now,matchupOnly:true,injuryChecked:{game1:true}},base=select(input),expanded=select({...input,scriptLadder:true});
 assert.ok(expanded.pool.some(x=>x.metric==='pts'&&x.line===50&&x.direction==='under'&&x.scriptOnly));
 assert.ok(expanded.pool.some(x=>x.metric==='pts'&&x.line===2&&x.direction==='over'&&x.scriptOnly));
 assert.deepEqual(expanded.pool.filter(x=>!x.scriptOnly),base.pool);
 assert.deepEqual(expanded.picks,base.picks);
 assert.equal(select({...input,scriptLadder:true,injuryChecked:{}}).pool.length,0);
});
test('shared team history rejects conflicting athlete IDs and simultaneous fixture aliases before ranking',()=>{
 const {historicalGames}=require('./basketball-picks.js'),a=team('A',[mk('Player',25,6,10)],8);
 a.games.forEach((g,i)=>g.gameId='integrity-'+i);
 const same={...a.games[0],players:[...a.games[0].players,{...a.games[0].players[0],stats:{...a.games[0].players[0].stats}}]};
 const clean={...a,games:[same,...a.games.slice(1)]};
 assert.equal(historicalGames(clean,game,now)[0].players.length,1);
 assert.deepEqual(evaluate(clean).picks,evaluate(a).picks);
 const wrong={...same,players:[...same.players,mk('Player',80,6,10)]};
 assert.equal(evaluate({...a,games:[wrong,...a.games.slice(1)]}).picks.length,0);
 assert.equal(evaluate({...a,games:[...a.games,{...a.games[0],gameId:'alias'}]}).picks.length,0);
});
test('NBA box refuses same athlete ID with contradictory name or opposite-team ownership',()=>{
 const row={athlete:{id:'p',displayName:'Player'},stats:['25','32']},section={labels:['PTS','MIN'],athletes:[row,row]},a={team:{id:'A'},statistics:[section]};
 assert.equal(parseBox({boxscore:{players:[a]}},'A').length,1);
 const bad={...section,athletes:[row,{...row,athlete:{...row.athlete,displayName:'Different'}}]};
 assert.equal(parseBox({boxscore:{players:[{...a,statistics:[bad]}]}},'A').length,0);
 const b={...a,team:{id:'B'}};
 assert.equal(parseBox({boxscore:{players:[a,b]}},'A').length,0);assert.equal(parseBox({boxscore:{players:[a,b]}},'B').length,0);
});

test('returning NBA regular conditions replacement workload on complete comparable rotations',()=>{
 const a=team('A',[],12);
 a.games=a.games.map((g,i)=>{
  const absent=i>=1&&i<=4;
  const players=[player('P',{minutes:absent?36:20,pts:absent?30:12,ast:4,reb:5,threes:1,fga:absent?20:8})];
  if(!absent)players.push(player('RETURN',{minutes:32,pts:24,ast:4,reb:5,threes:2,fga:16}));
  const count=8,remaining=240-players.reduce((n,x)=>n+x.stats.minutes,0);
  for(let j=0;j<count;j++)players.push(player('F'+j,{minutes:remaining/count,pts:10,ast:2,reb:4,threes:1}));
  return {...g,gameId:'rotation'+i,players};
 });
 const input={sport:'nba',fixtures:[game],teams:new Map([['A',a]]),now,matchupOnly:true,injuryChecked:{game1:true}};
 const result=select(input),rows=result.pool.filter(p=>p.playerId==='P');
 assert.ok(rows.length);
 assert.ok(rows.every(p=>p.sample===8&&p.minutes===20&&p.roleEvidence.personnel.returningRotation.returnedIds.includes('RETURN')));
 assert.ok(rows.filter(p=>p.metric==='pts').every(p=>p.mean===12&&p.matchupInputs.values.every(v=>v===12)));
 assert.equal(select({...input,injuries:{game1:[{id:'RETURN',teamId:'A',status:'Questionable'}]}}).pool.filter(p=>p.playerId==='P').length,0);
 const short={...a,games:a.games.slice(0,11)};
 assert.equal(select({...input,teams:new Map([['A',short]])}).pool.filter(p=>p.playerId==='P').length,0);
});
