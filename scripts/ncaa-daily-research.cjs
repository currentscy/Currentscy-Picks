const fs=require('node:fs'),vm=require('node:vm'),D=require('../ai-core/ncaa-daily.js'),events=require('../ai-core/events.js'),period=require('../period-score.js');
async function main(){
 const now=Date.now(),key=D.day(now),path='research-ledger/ncaa/daily-top.json';
 if(fs.existsSync(path)&&D.current(JSON.parse(fs.readFileSync(path,'utf8')),now)){console.log('Daily board already published',key);return}
 const feeds=await Promise.all([key,D.dateKey(key,1)].map(d=>D.scoreboard(d))),games=[...new Map(feeds.flatMap(j=>j.events).map(e=>[String(e.id),D.normalize(e)])).values()].filter(g=>D.validGame(g)&&D.day(g.date)===key);
 const html=fs.readFileSync('index.html','utf8'),start=html.indexOf('async function buildForecasts('),end=html.indexOf('/* V3.6.27',start);
 if(start<0||end<start)throw Error('Shared forecast function not found');
 const predictionCache={},ctx={window:{CurrentscyNCAADaily:D,CurrentscyEvents:events,CurrentscyPeriodScore:period},adapters:{ncaa:'football/college-football'},predictionCache,ncaaLoadToken:0,fetch,AbortSignal,console,savePregameForecasts(){},reconcileForecastHistory(){},isCompletedGame:g=>g.completed||/final|post|complete/i.test(g.status||'')};
 vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
 if(games.some(g=>D.available(g,now)))await ctx.buildForecasts('ncaa',games,0);
 if(D.day(Date.now())!==key)throw Error('Day rolled over during collection');
 const b=D.build(games,predictionCache.ncaa||{},Date.now());
 if(games.some(g=>D.available(g,Date.now()))&&!b.entries.length)throw Error('No supported picks yet; do not freeze empty board while games remain');
 fs.mkdirSync('research-ledger/ncaa',{recursive:true});fs.writeFileSync(path,JSON.stringify(b)+'\n');console.log(JSON.stringify({day:b.day,scheduled:b.scheduled,qualified:b.qualified,picks:b.entries.map(x=>x.projection.winner)}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
