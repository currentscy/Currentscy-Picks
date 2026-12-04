const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const M=require('./nfl-matchup-intelligence.js');
const K=require('./nfl-market-compare.js');
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const inline=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
test('production inline site code remains valid and imports both defensive and Kalshi modules',()=>{
 assert.doesNotThrow(()=>new vm.Script(inline));
 assert.match(html,/src="\.\/nfl-matchup-intelligence\.js"/);
 assert.match(html,/src="\.\/nfl-market-compare\.js"/);
 assert.match(html,/function nflQuoteLabel/);
 assert.match(html,/nflTouchdownPanel/);
 assert.match(html,/defensePanel/);
});
const game=(quarters,opponentQuarters)=>({
 quarters,opponentQuarters,scored:quarters.reduce((a,b)=>a+b),allowed:opponentQuarters.reduce((a,b)=>a+b)
});
const own=Array.from({length:5},()=>game([3,7,7,10],[0,7,3,7]));
const opp=Array.from({length:5},()=>game([7,3,7,3],[3,0,7,0]));
const forecast={
 awayScore:27,homeScore:17,
 comparison:{awayScored:30,homeScored:25,awayAllowed:15,homeAllowed:17}
};
test('defense-controlled scenario reduces projection when opposing defense has held opponents lower',()=>{
 const p=M.preview(forecast,own,opp);
 assert.ok(p.defenseAlternative.away<forecast.awayScore);
 assert.ok(p.defenseAlternative.home<forecast.homeScore);
 assert.ok(p.defenseAlternative.warning>0);
});
test('quarter allocations sum to exact projected totals with coherent first half',()=>{
 const p=M.preview(forecast,own,opp);
 assert.equal(p.quarterRows.length,4);
 assert.equal(p.quarterRows.reduce((sum,x)=>sum+x.away,0),27);
 assert.equal(p.quarterRows.reduce((sum,x)=>sum+x.home,0),17);
 assert.equal(p.firstHalf.away,p.quarterRows[0].away+p.quarterRows[1].away);
 assert.equal(p.firstHalf.home,p.quarterRows[0].home+p.quarterRows[1].home);
});
test('withholds quarter forecasts if fewer than three verified game-by-quarter records',()=>{
 const p=M.preview(forecast,own.slice(0,2),opp);
 assert.equal(p.quarterRows,null);
 assert.equal(p.firstHalf,null);
 assert.ok(p.defenseAlternative);
});
test('observed offensive TD hits exclude out player and do not create a first-TD probability',()=>{
 const log=val=>({date:'2026-11-0'+val,entries:[{key:'TD',value:val%2?'1':'0'}]});
 const roster=[{team:'Kansas City Chiefs',athletes:[
  {id:'w1',name:'Receiver One',position:'WR',categories:{receiving:[1,2,3,4,5,6].map(log)}},
  {id:'r1',name:'Running Back',position:'RB',categories:{rushing:[1,2,3,4,5,6].map(log)}}
 ]}];
 const list=M.touchdownWatchlist(roster,[{players:[{name:'Running Back',status:'Out'}]}]);
 assert.equal(list.length,1);
 assert.equal(list[0].name,'Receiver One');
 assert.equal(list[0].hits,3);
 assert.equal(list[0].starts,6);
 assert.equal(list[0].firstTouchdownProbability,undefined);
});
test('Kalshi match needs exact date, game, full player name and equivalent strike',()=>{
 const fixture={date:'2026-12-06T18:00:00Z',awayAbbr:'WAS',homeAbbr:'TEN'};
 const candidate={date:fixture.date,gameId:'abc',name:'John Sample',
  metric:'recYds',threshold:50,hit:8,sample:10};
 const q={ticker:'KXNFLRECYDS-26DEC06WASTEN-WASJSAMPLE50',
  event_ticker:'KXNFLRECYDS-26DEC06WASTEN',
  yes_sub_title:'John Sample: 50+ Receiving Yards',status:'open',
  yes_ask_dollars:'0.7100',no_ask_dollars:'0.3000'};
 assert.equal(K.matchPlayerStat(candidate,fixture,[q]).ask,.71);
 assert.equal(K.matchPlayerStat({...candidate,threshold:55},fixture,[q]),null);
 assert.equal(K.matchPlayerStat({...candidate,name:'John Else'},fixture,[q]),null);
 assert.equal(K.matchPlayerStat(candidate,{...fixture,homeAbbr:'NYG'},[q]),null);
 assert.equal(K.matchPlayerStat(candidate,fixture,[q,q]),null);
 assert.equal(K.matchPlayerStat(candidate,fixture,[{...q,yes_ask_dollars:null}]),null);
});
test('Kalshi anytime TD and first TD are distinct quoted markets, never generated first scorer',()=>{
 const fixture={date:'2026-12-06T18:00:00Z',awayAbbr:'WAS',homeAbbr:'TEN'};
 const player={name:'John Sample'};
 const tds=[
  {ticker:'KXNFLTD-26DEC06WASTEN-JSAMPLE',event_ticker:'KXNFLTD-26DEC06WASTEN',
   yes_sub_title:'John Sample: 1+ Touchdowns',yes_ask_dollars:'0.5900',status:'open'},
  {ticker:'KXNFLFIRSTTD-26DEC06WASTEN-JSAMPLE',event_ticker:'KXNFLFIRSTTD-26DEC06WASTEN',
   yes_sub_title:'John Sample: 1st Touchdown',yes_ask_dollars:'0.1700',status:'open'}
 ];
 assert.equal(K.matchTD(player,fixture,tds,'anytime').ask,.59);
 assert.equal(K.matchTD(player,fixture,tds,'first').ask,.17);
 assert.equal(K.matchTD({name:'John Another'},fixture,tds,'first'),null);
});
test('NCAA basketball/football Player Stats never advertise player props',()=>{
 assert.match(inline,/t==='Player Picks'&&\['ncaa','ncaab'\].includes\(sp.id\)\?'Player Stats'/);
 assert.match(inline,/No player-prop over\/under recommendations are generated for NCAA Football or NCAA Basketball/);
 assert.match(inline,/if\(sp.id==='ncaa'\|\|sp.id==='ncaab'\|\|sp.id==='soccer'\)return ''/);
});
