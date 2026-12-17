/* Compact public winner quotes for browsers where the exchange rejects cross-origin reads.
 * One rolling observation file. Never used to reconstruct a historical wager or price a combo. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const U=require('../upset-picks.js'),S=require('../soccer-evidence.js'),R=require('../soccer-competition-registry.js');
const root=path.resolve(__dirname,'../research-ledger'),file=path.join(root,'winner-markets.json');
const read=p=>{try{return JSON.parse(fs.readFileSync(p,'utf8'))}catch{return null}};
function seriesList(registry,now){
 const list=new Set(['KXNFLGAME',...Object.values(U.SERIES).flat()]);
 if(R.validSnapshot(registry,now)){
  S.applyRegistry(registry);
  for(const c of registry.competitions){
   if(!c.games.some(e=>R.visibleFixture(e,now)))continue;
   for(const s of S.SERIES[c.id]||[])list.add(s);
  }
 }
 return [...list].filter(s=>/^KX[A-Z0-9]{2,45}$/.test(s)).sort();
}
function compact(e,series,at){
 if(e.series_ticker!==series||!Array.isArray(e.markets)||![2,3].includes(e.markets.length)||typeof e.title!=='string'||!e.title.trim())return null;
 const markets=[];
 for(const m of e.markets){
  if(!m||m.event_ticker!==e.event_ticker||!m.ticker?.startsWith(e.event_ticker+'-')||
    !['active','open'].includes(m.status)||m.is_provisional||m.mve_collection_ticker||
    m.market_type&&m.market_type!=='binary'||Date.parse(m.updated_time)>at||
    Date.parse(m.close_time)<=at||Date.parse(m.open_time)>at)return null;
  if(e.markets.length===3&&!S.regulationRules(m))return null;
  const raw=[m.yes_bid_dollars,m.yes_ask_dollars];
  if(!raw.every(x=>(typeof x==='number'||typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x))&&Number.isFinite(+x)))return null;
  const [bid,ask]=raw.map(Number);
  if(bid<0||ask>=1||ask<=0||bid>ask||m.yes_ask_size_fp!=null&&!(Number(m.yes_ask_size_fp)>0))return null;
  markets.push({ticker:m.ticker,yes_sub_title:m.yes_sub_title||m.subtitle,yes_bid_dollars:bid,yes_ask_dollars:ask});
 }
 return {event_ticker:e.event_ticker,title:e.title,quoteObservedAt:new Date(at).toISOString(),markets};
}
async function collectSeries(series,fetcher=fetch,clock=Date.now){
 const events=[],seen=new Set(),cursors=new Set();let cursor='';
 for(let i=0;i<4;i++){
  const u=new URL('https://external-api.kalshi.com/trade-api/v2/events');
  u.search=new URLSearchParams({series_ticker:series,status:'open',with_nested_markets:'true',limit:'200',...(cursor?{cursor}:{})});
  const response=await fetcher(u,{signal:AbortSignal.timeout(10000),cache:'no-store'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const body=await response.json(),at=clock();
  if(!Array.isArray(body?.events)||Number(response.headers?.get('age')||0)>90)throw Error('Invalid or cached catalog');
  for(const e of body.events){
   if(e?.series_ticker!==series||!e.event_ticker?.startsWith(series+'-')||seen.has(e.event_ticker))throw Error('Series or identity conflict');
   seen.add(e.event_ticker);
   const row=compact(e,series,at);if(row)events.push(row);
  }
  cursor=body.cursor;
  if(!cursor)return {observedAt:new Date(at).toISOString(),events};
  if(typeof cursor!=='string'||cursors.has(cursor))break;
  cursors.add(cursor);
 }
 throw Error('Incomplete series');
}
// A new schedule can expose series absent from the preceding feedback run.
// Reuse a complete recent observation without changing its collection time.
function needsRefresh(snapshot,registry,now){
 const at=Date.parse(snapshot?.generatedAt);
 if(!Number.isFinite(at)||at>now||now-at>=15*60000||!Array.isArray(snapshot.failed)||snapshot.failed.length)return true;
 const ids=seriesList(registry,now);
 return !require('../market-favorite.js').snapshotCatalogs(snapshot,ids,now);
}
async function refreshSchedule(registry){
 if(needsRefresh(read(file),registry,Date.now()))await run();
}
async function run(){
 const now=Date.now(),list=seriesList(read(path.join(root,'soccer-registry/latest.json')),now);
 const series={},failed=[];
 // Pace requests across sports. Retry throttled series once after the initial pass.
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),retry=[];
 for(const s of list){
  await wait(475);
  try{series[s]=await collectSeries(s)}catch(e){
   if(e.message==='HTTP 429'){retry.push(s);continue}
   failed.push(s);console.warn(s,e.message)
  }
 }
 if(retry.length)await wait(5000);
 for(const s of retry){
  await wait(1100);
  try{series[s]=await collectSeries(s)}catch(e){failed.push(s);console.warn(s,e.message)}
 }
 const ordered=Object.fromEntries(list.filter(s=>series[s]).map(s=>[s,series[s]]));
 console.log(JSON.stringify({series:list.length,failed,events:Object.values(series).reduce((n,c)=>n+c.events.length,0)}));
 if(!Object.keys(series).length)throw Error('No complete Kalshi series available');
 fs.writeFileSync(file,JSON.stringify({schemaVersion:1,generatedAt:new Date().toISOString(),failed:failed.sort(),series:ordered})+'\n');
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={needsRefresh,refreshSchedule,seriesList,collectSeries,compact,run};
