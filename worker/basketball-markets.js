/**
 * Read-only public Kalshi NBA player-markets snapshot on existing Worker domain.
 * No API keys, transactions, order placement or user account access.
 * Quotes can be missing or delayed; client must verify game, athlete and line.
 */
const SERIES=['KXNBAPTS','KXNBAREB','KXNBAAST','KXNBA3PT','KXNBAPRA'];
const API='https://external-api.kalshi.com/trade-api/v2/markets';
function currentPacificDay(){
 const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',
  year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const x=t=>p.find(a=>a.type===t)?.value||'';
 return x('year')+x('month')+x('day');
}
function dateCode(ymd){return ymd.slice(2,4)+
 ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][Number(ymd.slice(4,6))-1]+ymd.slice(6)}
function send(payload,status,allow,maxAge=0){
 return new Response(JSON.stringify(payload),{status,headers:{
  'Content-Type':'application/json; charset=utf-8',
  'Access-Control-Allow-Origin':allow,
  'Access-Control-Allow-Methods':'GET, OPTIONS',
  'Cache-Control':maxAge?'public, max-age=30, s-maxage='+maxAge:'no-store',
  'Vary':'Origin',
  'X-Content-Type-Options':'nosniff'
 }});
}
async function getSeries(series,token){
 const markets=[],seen=new Set();
 let cursor='',complete=false;
 // One recent day's props normally fit in two 1000-market pages per series.
 // If a series exceeds this cap, report incomplete coverage instead of
 // pretending the catalog is complete.
 for(let page=0;page<2;page++){
  const u=new URL(API);
  u.searchParams.set('series_ticker',series);
  u.searchParams.set('status','open');
  u.searchParams.set('limit','1000');
  if(cursor)u.searchParams.set('cursor',cursor);
  const ctl=new AbortController(),clock=setTimeout(()=>ctl.abort(),9000);
  let data;
  try{
   const r=await fetch(u.toString(),{signal:ctl.signal,headers:{Accept:'application/json'}});
   if(!r.ok)throw Error('Kalshi '+r.status);
   data=await r.json();
  }finally{clearTimeout(clock)}
  for(const m of data?.markets||[]){
   if(typeof m.ticker!=='string'||seen.has(m.ticker))continue;
   seen.add(m.ticker);
   if(!m.ticker.startsWith(series+'-'+token))continue;
   markets.push({
    ticker:m.ticker,event_ticker:String(m.event_ticker||''),
    yes_sub_title:String(m.yes_sub_title||''),
    subtitle:String(m.subtitle||''),
    status:m.status,
    yes_ask_dollars:m.yes_ask_dollars,
    no_ask_dollars:m.no_ask_dollars,
    updated_time:m.updated_time||null,
    strike_type:m.strike_type||''
   });
  }
  cursor=String(data?.cursor||'');
  if(!cursor){complete=true;break}
 }
 return {markets,complete};
}
export function withBasketballMarkets(existingWorker){
 if(!existingWorker||typeof existingWorker.fetch!=='function')throw Error('Missing Worker');
 return {...existingWorker,async fetch(req,env,ctx){
  const url=new URL(req.url);
  if(url.pathname!=='/basketball-markets')return existingWorker.fetch(req,env,ctx);
  const allowed=env.ALLOWED_ORIGIN||'https://currentscy.github.io';
  const origin=req.headers.get('Origin');
  if(origin&&origin!==allowed)return send({ok:false,error:'Origin not permitted'},403,allowed);
  if(req.method==='OPTIONS')return send({},200,allowed);
  if(req.method!=='GET')return send({ok:false,error:'Method not permitted'},405,allowed);
  const today=currentPacificDay();
  const date=url.searchParams.get('date')||today;
  if(!/^\d{8}$/.test(date)||date!==today)return send({ok:false,error:'Only today in Pacific time is supported'},400,allowed);
  const token=dateCode(date);
  const cache=typeof caches!=='undefined'?caches.default:null;
  const key=new Request(url.origin+'/basketball-markets?date='+date);
  if(cache){try{const stored=await cache.match(key);if(stored)return stored}catch{}}
  const results=await Promise.allSettled(SERIES.map(s=>getSeries(s,token)));
  const markets=[],failures=[];
  for(let i=0;i<results.length;i++){
   const x=results[i];
   if(x.status==='fulfilled'){markets.push(...x.value.markets);if(!x.value.complete)failures.push(SERIES[i]+': incomplete')}
   else failures.push(SERIES[i]+': unavailable');
  }
  const answer=send({ok:results.some(x=>x.status==='fulfilled'),
   source:'Kalshi public markets',date,fetchedAt:new Date().toISOString(),
   partial:failures.length>0,issues:failures,markets},
   results.some(x=>x.status==='fulfilled')?200:503,allowed,120);
  if(cache&&ctx?.waitUntil)ctx.waitUntil(cache.put(key,answer.clone()).catch(()=>{}));
  return answer;
 }};
}
