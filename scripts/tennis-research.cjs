/* Scheduled tennis collection using existing ESPN scoreboard and research publisher. */
const fs=require('node:fs'),path=require('node:path'),M=require('../ai-core/tennis.js'),S=require('../ai-core/tennis-sources.js');
const root=path.join(__dirname,'../research-ledger/tennis');fs.mkdirSync(root,{recursive:true});
const read=(file,fallback)=>{try{return JSON.parse(fs.readFileSync(path.join(root,file),'utf8'))}catch(e){if(e.code==='ENOENT')return fallback;throw e}};
const write=(file,value)=>{const p=path.join(root,file),tmp=p+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value)+'\n');fs.renameSync(tmp,p)};
const DAY=86400000,code=t=>new Date(t).toISOString().slice(0,10).replace(/-/g,'');
async function main(){
 const now=Date.now(),asOf=new Date(now).toISOString(),health={},all=[],forecast=read('forecasts.json',[]),outcomes=read('outcomes.json',[]),seen=new Set(forecast.map(f=>f.matchId+'|'+f.version));
 let secondary=[],secondaryError=null;try{const year=new Date(now).getUTCFullYear(),url='https://www.valuebetennis.com/datasets/valuebetennis-matchs-'+year+'.csv',res=await fetch(url,{signal:AbortSignal.timeout(45000)});if(!res.ok)throw Error('HTTP '+res.status);secondary=S.csv(await res.text())}catch(e){secondaryError=String(e.message)}
 for(const tour of ['atp','wta']){
  const sourcePath='tennis/'+tour,base='https://site.api.espn.com/apis/site/v2/sports/'+sourcePath+'/scoreboard?dates=',old=read('history-'+tour+'.json',{rows:[]}),map=new Map(old.rows.map(m=>[m.id,m])),errors=[];
  const lookback=old.rows.length?14:120,ranges=[];
  for(let t=now-lookback*DAY;t<=now+14*DAY;t+=7*DAY)ranges.push(code(t)+'-'+code(Math.min(t+6*DAY,now+14*DAY)));
  let succeeded=0;
  for(const range of ranges){const url=base+range+'&limit=500';try{const res=await fetch(url,{signal:AbortSignal.timeout(18000)});if(!res.ok)throw Error('HTTP '+res.status);const board=await res.json();if(!Array.isArray(board.events))throw Error('Invalid scoreboard');for(const m of M.normalize(board,sourcePath,url)){const previous=map.get(m.id);if(previous?.completed&&!m.completed)continue;map.set(m.id,{...previous,...m,surface:m.surface||previous?.surface||null,tier:m.tier||previous?.tier||null,eventId:m.eventId||previous?.eventId||'',stats:m.stats.map((s,i)=>({...previous?.stats?.[previous?.ids?.indexOf(m.ids[i])],...s}))})}succeeded++}catch(e){errors.push({range,error:String(e.message).slice(0,160)})}}
  const rows=[...map.values()].sort((a,b)=>a.stamp-b.stamp);const enrichment=S.enrich(rows,S.secondaryIndex(secondary,tour),M.surface);let rankingCount=0,rankingError=null;try{const res=await fetch('https://site.api.espn.com/apis/site/v2/sports/tennis/'+tour+'/rankings',{signal:AbortSignal.timeout(18000)});if(!res.ok)throw Error('HTTP '+res.status);const idx=S.rankingIndex(await res.json());rankingCount=[...idx.values()].filter(Boolean).length;if(!rankingCount)rankingError='No dated singles ranking records parsed';for(const m of rows.filter(m=>!m.completed))S.attachRank(m,idx,now)}catch(e){rankingError=String(e.message)}all.push(...rows);
  if(succeeded)write('history-'+tour+'.json',{observedAt:asOf,rows});
  const upcoming=rows.filter(m=>!m.completed&&!m.exceptional&&m.stamp>now&&m.stamp<=now+14*DAY);
  if(succeeded)for(const m of upcoming){const key=m.id+'|'+M.VERSION;if(seen.has(key))continue;const p=M.build(m,rows,now);if(p.winner!==null){forecast.push(p);seen.add(key)}}
  health[tour]={successfulRanges:succeeded,errors,enrichment,rankingCount,rankingError,completed:rows.filter(m=>m.completed).length,upcoming:upcoming.length};
 }
 const settled=new Set(outcomes.map(x=>x.forecastId||x.matchId+'|4.1.5-tennis-1')),byId=new Map(all.map(m=>[m.id,m]));
 for(const f of forecast){const m=byId.get(f.matchId);if(!m?.completed||settled.has(f.forecastId||f.matchId+'|'+f.version)||Date.parse(f.asOf)>=m.stamp||!f.target.ids.every(i=>m.ids.includes(i)))continue;outcomes.push({forecastId:f.forecastId||f.matchId+'|'+f.version,matchId:m.id,observedAt:asOf,source:m.source,actualWinner:m.winner===null?null:m.ids[m.winner],actualSets:m.sets,ids:m.ids,exceptional:m.exceptional,stamp:m.stamp});settled.add(f.forecastId||f.matchId+'|'+f.version)}
 write('forecasts.json',forecast);write('outcomes.json',outcomes);
 const current=forecast.filter(f=>f.version===M.VERSION);const report={...M.evaluate(current,all),backtest:{atp:M.backtest(all.filter(m=>m.id.startsWith('tennis/atp:')),240),wta:M.backtest(all.filter(m=>m.id.startsWith('tennis/wta:')),240)},calibration:M.calibration(current,all)};write('evaluation.json',{observedAt:asOf,...report});write('health.json',{observedAt:asOf,tours:health,secondary:{rows:secondary.length,error:secondaryError,source:S.SOURCE},model:M.VERSION,forecastCount:forecast.length,outcomeCount:outcomes.length});
 console.log(JSON.stringify({health,report}));if(Object.values(health).every(h=>!h.successfulRanges))process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1});
