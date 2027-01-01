const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const inline=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
const pStart=inline.indexOf('function pacificDay('),pEnd=inline.indexOf('async function loadTodayPicks',pStart);
const tStart=inline.indexOf('function topWinnersForDay('),tEnd=inline.indexOf('function sportPage()',tStart);
if(pStart<0||pEnd<0||tStart<0||tEnd<0)throw Error('Missing Pacific day or ranking helpers');
const context={Intl,Date,Number,isCompletedGame:g=>g.completed===true||/final|post|complete/i.test(String(g.status||''))};
vm.createContext(context);
vm.runInContext(inline.slice(pStart,pEnd)+'\n'+inline.slice(tStart,tEnd)+
 '\nthis.day=pacificDay;this.rank=topWinnersForDay;',context);
const t=Date.parse('2026-12-04T18:00:00Z'); // 10 AM PST
test('Pacific calendar is determined in America/Los_Angeles, including UTC next day',()=>{
 assert.equal(context.day('2026-12-05T03:00:00Z'),'20261204');
 assert.equal(context.day('2026-12-05T08:00:00Z'),'20261205');
});
test('Top Winners ranks no more than five not-yet-started games for TODAY only',()=>{
 const ids=Array.from({length:8},(_,i)=>({
  id:'g'+i,date:new Date(t+(i+1)*30*60000).toISOString(),status:'Scheduled'
 }));
 const games=[...ids,{id:'future',date:'2026-12-05T09:00:00Z',status:'Scheduled'},
  {id:'finished',date:'2026-12-04T18:30:00Z',completed:true},
  {id:'past',date:'2026-12-04T17:00:00Z',status:'Scheduled'}];
 const forecasts=Object.fromEntries(games.map((g,i)=>[g.id,{rankScore:i/10}]));
 const result=context.rank(games,forecasts,t);
 assert.equal(result.length,5);
 assert.ok(result.every(g=>g.id.startsWith('g')));
 assert.equal(result[0].id,'g7');
 assert.equal(result[4].id,'g3');
});
test('No games today returns an empty list, never tomorrow',()=>{
 const list=context.rank([{id:'tomorrow',date:'2026-12-05T18:00:00Z',status:'Scheduled'}],
  {tomorrow:{rankScore:.99}},t);
 assert.equal(list.length,0);
 assert.match(inline,/Top Winners/);
 assert.doesNotMatch(inline,/state\.sportTab==='Top 5 Winners'/);
});
test('NBA props are connected while NCAA is stats-only',()=>{
 assert.match(html,/basketball-picks\.js/);
 assert.match(html,/basketball-data\.js/);
 assert.match(inline,/universalLeaguePlayerPicks\('nba',games\)/);
 assert.match(inline,/universalLeaguePlayerPicks\('nfl',games\)/);assert.match(inline,/queueMicrotask\(\(\)=>loadMatchupParlays\(sport,g\)\)/);
 assert.ok(inline.includes(".filter(t=>t!=='Player Picks'||!['ncaa','ncaab'].includes(sp.id))"));
 assert.match(inline,/basketballGamePlayersPanel\(sp,g,x\)/);
});

test('daily NFL rankings honor weekly personnel, score conflict and production gates',()=>{
 context.window={CurrentscyWeeklyPicks:require('../dashboard/weekly-picks.js')};
 const game={id:'n',date:new Date(t+3600000).toISOString()};
 const forecast={rankScore:.82,winner:'Home',modelVersion:'nfl-v4.2.15',nflIntelligence:{eligible:true}};
 const count=patch=>context.rank([game],{n:{...forecast,...patch}},t,'nfl').length;
 assert.equal(count({}),1);
 for(const patch of [{nflIntelligence:{eligible:false}},{nflIntelligence:{eligible:true,personnelRisk:true}},{scoreIntegrity:{conflict:true}},{competitionShadow:true},{marketComparison:{}},{modelVersion:'nfl-v4.7'}])assert.equal(count(patch),0);
});
