// Regression tests for V3.7.4 NFL history loading and inline-site syntax.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const playerPicks = require('../dashboard/nfl-player-picks.js');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const scriptStart = html.lastIndexOf('<script>');
const scriptEnd = html.lastIndexOf('</script>');
if (scriptStart < 0 || scriptEnd <= scriptStart) throw Error('Missing main inline script');
const mainScript = html.slice(scriptStart + 8, scriptEnd);
const start = mainScript.indexOf('const nflPlayerDataCache=');
const end = mainScript.indexOf('function nflWeeklySlate', start);
if (start < 0 || end < 0) throw Error('Missing NFL loading module');
const source = mainScript.slice(start, end);

function scenario(requester) {
  const calls = [];
  const sandbox = {
    window: {NFLPlayerPicks: playerPicks,CurrentscyMatchupHistory:require('../dashboard/matchup-history.js')},
    Date, Promise, Number, Math, String, Map, Set, Array, Object,
    AbortController, setTimeout, clearTimeout,
    fetch: async (url) => {
      calls.push(String(url));
      const data = await requester(String(url));
      if (data === null) return {ok:false,status:503,json:async()=>({})};
      return {ok:true,status:200,json:async()=>data};
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(source + '\nthis.runHistory=nflPlayerTeamHistory;\nthis.runJSON=nflPlayerJSON;\nthis.requests=nflPlayerQueue;',sandbox);
  return {sandbox,calls};
}
function eventsFor(id, count=8) {
  return Array.from({length:count},(_,i)=>({
    id:'game-'+id+'-'+i,
    date:'2026-09-'+String(i+1).padStart(2,'0')+'T20:00:00Z',
    status:{type:{completed:true}},
    competitions:[{competitors:[{homeAway:'away',team:{id}},{homeAway:'home',team:{id:'44'}}]}]
  }));
}

test('main inline script remains syntactically valid',()=>{
  assert.doesNotThrow(()=>new vm.Script(mainScript));
});
test('NFL history checks schedule and finished game reports before optional metadata',async()=>{
  const {sandbox,calls}=scenario(url=>{
    if(url.includes('/schedule?'))return {events:eventsFor('33')};
    if(url.includes('/summary?')){const id=new URL(url).searchParams.get('event'),ev=eventsFor('33').find(x=>x.id===id);
    return {header:{competitions:[{id,date:ev.date,status:{type:{completed:true}},competitors:ev.competitions[0].competitors}]},boxscore:{players:[{team:{id:'33'},statistics:[
      {name:'passing',labels:['C/ATT','YDS'],athletes:[{athlete:{id:'q1',displayName:'Quarterback',position:{abbreviation:'QB'}},stats:['21/30','245']}]}
    ]},{team:{id:'44'},statistics:[{name:'passing',labels:['C/ATT','YDS'],athletes:[{athlete:{id:'q2',displayName:'Opponent QB',position:{abbreviation:'QB'}},stats:['19/29','220']}]}]}]}};}
    if(url.includes('/roster'))return {athletes:[{items:[{id:'q1',position:{abbreviation:'QB'}}]}]};
    if(url.includes('/depthcharts'))return {positions:[]};
    throw Error('Unexpected upstream call '+url);
  });
  const progress=[];
  const result=await sandbox.runHistory({id:'33',name:'Baltimore'},'2026-12-06T20:00:00Z',
    (type,n)=>progress.push([type,n]));
  assert.equal(result.games.length,8);
  assert.equal(progress.filter(p=>p[0]==='schedule').length,1);
  assert.equal(progress.filter(p=>p[0]==='summary').length,8);
  assert.equal(progress.find(p=>p[0]==='planned')[1],8);
  assert.equal(result.games[0].players[0].stats.passYds,245);
  assert.equal(result.games[0].allowed['QB:passYds'],220);
  assert.match(calls[0],/schedule\?season=2026$/);
  assert.ok(calls.some(u=>u.includes('/depthcharts')));
  assert.ok(calls.some(u=>u.includes('/roster')));
});
test('a failed schedule stops early without 2026 stats being invented',async()=>{
  const {sandbox,calls}=scenario(()=>null);
  const progress=[];
  const result=await sandbox.runHistory({id:'77',name:'Missing'},'2026-12-06T20:00:00Z',
    type=>progress.push(type));
  assert.equal(result.games.length,0);
  assert.match(result.error,/ESPN 503/);
  assert.deepEqual(progress,['schedule']);
  assert.equal(calls.length,1,'no roster or depth requests after schedule failure');
});
test('loading display has separate schedule and game-summary progress and a deadline',()=>{
  assert.match(mainScript,/b\.schedules\+' of '\+b\.total\+' team schedules checked/);
  assert.match(mainScript,/b\.reports\+' of '/);
  assert.match(mainScript,/within 90 seconds/);
  assert.match(mainScript,/nflPlayerQueue\.sort\(\(a,b\)=>b\.priority-a\.priority\)/);
});


test('NFL Player Picks displays Week 13 from schedule metadata',()=>{
  const start=mainScript.indexOf('function nflWeeklySlate()');
  const end=mainScript.indexOf('async function loadNFLPlayerBoard',start);
  assert.ok(start>=0&&end>start);
  class FixedDate extends Date {
    static now(){return Date.parse('2026-12-04T18:00:00Z')}
  }
  const ctx={
    Date:FixedDate,
    scheduleCache:{nfl:[{id:'A',date:'2026-12-07T01:15:00Z',week:13}]},
    isCompletedGame:()=>false
  };
  vm.createContext(ctx);
  vm.runInContext(mainScript.slice(start,end)+'\nthis.title=nflPlayerPageTitle;this.label=nflPlayerWeekLabel;',ctx);
  assert.equal(ctx.title(),'NFL Week 13 Player Picks');
  assert.equal(ctx.label(),'Week 13');
  // Fallback only for the confirmed 2026 season; no guessed values for other seasons.
  ctx.scheduleCache.nfl=[{id:'B',date:'2026-12-07T01:15:00Z',week:null}];
  assert.equal(ctx.label(),'Week 13');
  ctx.scheduleCache.nfl=[{id:'C',date:'2026-12-14T01:15:00Z',week:14}];
  assert.equal(ctx.title(),'NFL Week 14 Player Picks');
  assert.match(mainScript,/nflPlayerPageTitle\(\)/);
  assert.match(mainScript,/evidence-ranked player targets · '\+esc\(nflPlayerWeekLabel\(\)\)/);
});

test('official injury reference is available even when the NFL feed fails, without replacing player evidence',()=>{
  const start=mainScript.indexOf('function nflOfficialInjuryReference('),end=mainScript.indexOf(" if(state.tab==='Players')return playerLogPanel",start);
  assert.ok(start>=0&&end>start);
  const ctx={state:{tab:'Injuries'},gameEvidenceCache:{},esc:v=>String(v??'')};
  vm.createContext(ctx);vm.runInContext(mainScript.slice(start,end)+'\n}',ctx);
  const g={id:'g'};
  assert.match(ctx.gameEvidencePanel({id:'nfl'},g),/https:\/\/www\.nfl\.com\/injuries\//);
  ctx.gameEvidenceCache['nfl:g']={status:'error',message:'Provider unavailable'};
  assert.match(ctx.gameEvidencePanel({id:'nfl'},g),/Provider unavailable.*Official NFL injury reports/);
  ctx.gameEvidenceCache['nfl:g']={status:'ready',injuries:[{team:'Team A',players:[{name:'Player A',status:'Out'}]}]};
  assert.match(ctx.gameEvidencePanel({id:'nfl'},g),/Player A.*Out.*Official NFL injury reports/);
  assert.doesNotMatch(ctx.gameEvidencePanel({id:'nba'},g),/nfl\.com/);
  assert.equal(ctx.nflOfficialInjuryReference({id:'nfl'},'Prediction'),'');
});
