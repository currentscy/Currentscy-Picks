const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function extract(start,end){const a=html.indexOf(start),b=html.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return html.slice(a,b)}
const adjustment=extract('  const collegeOpponentHistory=','  const restDays=');
function old(records,id,g,leagueAvg,arr){if(leagueAvg===null)return 0;const avg=(a,k)=>a.reduce((s,x)=>s+x[k],0)/a.length;const vals=arr.map(x=>(records.get(x.opponentId)||[]).filter(y=>new Date(y.date)<new Date(id==='nfl'?x.date:g.date)).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,5)).filter(x=>x.length>=3).map(x=>avg(x,'allowed'));return vals.length>=2?Math.max(-2,Math.min(2,-0.15*(vals.reduce((n,v)=>n+v,0)/vals.length-leagueAvg))):0}
test('both NCAA sports reuse opponent histories with exact old-model parity, invalid dates and repeated opponents',()=>{
 const get=new Function('records','id','g','leagueAvg','avg',adjustment+';return opponentAdjustment');const avg=(a,k)=>a.reduce((s,x)=>s+x[k],0)/a.length;const g={date:'2026-12-09T22:00:00Z'};
 for(const sport of ['ncaa','ncaab','nfl','nba','nhl','mlb','soccer'])for(let seed=0;seed<30;seed++){
  const raw=new Map(Array.from({length:4},(_,k)=>['o'+k,Array.from({length:9},(_,j)=>({date:j===8?'invalid':new Date(Date.parse(g.date)+(j-6)*86400000).toISOString(),allowed:(seed*11+k*9+j*13)%70})).reverse()]));raw.set('short',raw.get('o1').slice(-2));
  const away=['o1','o2','short','o1','absent'].map((opponentId,i)=>({opponentId,date:new Date(Date.parse(g.date)-(i+1)*86400000).toISOString()})),home=[...away].reverse();let reads=0;const records={get(k){reads++;return raw.get(k)}};
  const f=get(records,sport,g,25,avg);assert.equal(f(away),old(raw,sport,g,25,away));assert.equal(f(home),old(raw,sport,g,25,home));assert.equal(reads,['ncaa','ncaab'].includes(sport)?4:10);
  assert.equal(get(records,sport,g,null,avg)(away),0);
 }
});
test('shared NCAA player loader requests each successful head-to-head summary once and keeps raw statistics for both teams',async()=>{
 const source=extract('const playerLogsCache={}','const footballSort=');const date='2026-11-25T22:00:00Z',g={id:'fixture',date:'2026-12-09T22:00:00Z',competitors:[{homeAway:'away',team:{id:'a',displayName:'A'}},{homeAway:'home',team:{id:'b',displayName:'B'}}]};const event={id:'old',date,status:{type:{completed:true}},competitions:[{competitors:g.competitors}]};const summary={boxscore:{players:g.competitors.map(c=>({team:c.team,statistics:[{name:'stats',keys:['YDS'],athletes:[{athlete:{id:'p'+c.team.id,displayName:'Player '+c.team.id},stats:['21']}]}]}))}};
 for(const sport of ['ncaa','ncaab','nfl','nba'])for(const fail of [false,true]){const calls=[],adapters={ncaa:'football/college-football',ncaab:'basketball/mens-college-basketball',nfl:'football/nfl',nba:'basketball/nba'};let attempts=0;const read=async url=>{calls.push(url);if(url.includes('summary?')){if(fail&&attempts++===0)throw Error('test network error');return summary}return {events:[event]}};
 const api=new Function('adapters','scheduleCache','state','window','evidenceJSON','evidenceUrl','gameTeams','render',source+';return {loadPlayerLogs,playerLogsCache}')(adapters,{[sport]:[g]},{sport,page:'none'},{},read,(s,p)=>adapters[s]+'/'+p,g=>g.competitors,()=>{});
 await api.loadPlayerLogs(sport,g.id);const result=api.playerLogsCache[sport+':'+g.id];assert.equal(result.status,'ready');assert.equal(calls.filter(x=>x.includes('summary?')).length,!fail&&['ncaa','ncaab'].includes(sport)?1:2);assert.equal(result.teams.filter(t=>t.loadedSamples===1).length,fail?1:2);if(!fail)assert.deepEqual(result.teams.map(t=>t.athletes[0].categories.stats[0].entries[0].value),['21','21']);assert.ok(calls.every(x=>x.startsWith(adapters[sport]+'/')));
 }
});
