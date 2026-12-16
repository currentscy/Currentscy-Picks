/**
 * NFL public Kalshi player-market snapshot, read-only.
 * Only selected date (Pacific) and known NFL series; no orders/account access.
 * This is market data, not our model probabilities.
 */
const KALSHI_API='https://external-api.kalshi.com/trade-api/v2/markets';
const SERIES=['KXNFLPASSYDS','KXNFLPASSCOMP','KXNFLRSHYDS','KXNFLRECYDS','KXNFLREC','KXNFLTD','KXNFLFIRSTTD'];
function pacificDate(){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const part=x=>parts.find(p=>p.type===x)?.value||'';
 return part('year')+part('month')+part('day');
}
function dateToken(day){return day.slice(2,4)+['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][Number(day.slice(4,6))-1]+day.slice(6,8)}
function dateInSevenDays(value){
 if(!/^\d{8}$/.test(value))return false;
 const now=new Date(),base=pacificDate(),day0=Date.UTC(+base.slice(0,4),+base.slice(4,6)-1,+base.slice(6,8));
 const day=Date.UTC(+value.slice(0,4),+value.slice(4,6)-1,+value.slice(6,8));
 return day>=day0&&day<=day0+7*86400000;
}
function json(value,status,origin,age=0){
 return new Response(JSON.stringify(value),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':origin,
  'Access-Control-Allow-Methods':'GET, OPTIONS','Vary':'Origin',
  'Cache-Control':age?'public, max-age=30, s-maxage='+age:'no-store',
  'X-Content-Type-Options':'nosniff'
 }});
}
async function fetchSeries(series,date){
 let cursor='',complete=false;
 const markets=[],seen=new Set();
 const token=dateToken(date);
 // Two 1000-market pages maximum; mark incomplete to avoid pretending we scanned all.
 for(let page=0;page<2;page++){
  const url=new URL(KALSHI_API);
  url.searchParams.set('series_ticker',series);
  url.searchParams.set('status','open');
  url.searchParams.set('limit','1000');
  if(cursor)url.searchParams.set('cursor',cursor);
  const ctl=new AbortController(),deadline=setTimeout(()=>ctl.abort(),8500);
  let body;
  try{
   const r=await fetch(url.toString(),{signal:ctl.signal,headers:{Accept:'application/json'}});
   if(!r.ok)throw Error('Kalshi HTTP '+r.status);
   body=await r.json();
  }finally{clearTimeout(deadline)}
  for(const m of body.markets||[]){
   if(!String(m.ticker||'').startsWith(series+'-'+token)||seen.has(m.ticker))continue;
   seen.add(m.ticker);
   markets.push({
    ticker:String(m.ticker),event_ticker:String(m.event_ticker||''),
    status:String(m.status||''),yes_sub_title:String(m.yes_sub_title||''),
    subtitle:String(m.subtitle||''),title:String(m.title||''),
    yes_ask_dollars:m.yes_ask_dollars,no_ask_dollars:m.no_ask_dollars,
    updated_time:m.updated_time||null
   });
  }
  cursor=String(body.cursor||'');
  if(!cursor){complete=true;break}
 }
 return {markets,complete};
}
export function withNFLMarkets(existing){
 return {...existing,async fetch(req,env,ctx){
  const url=new URL(req.url);
  if(url.pathname!=='/nfl-player-markets')return existing.fetch(req,env,ctx);
  const allowed=env.ALLOWED_ORIGIN||'https://currentscy.github.io';
  if(req.headers.get('Origin')&&req.headers.get('Origin')!==allowed)return json({ok:false,error:'Origin not permitted'},403,allowed);
  if(req.method==='OPTIONS')return json({},200,allowed);
  if(req.method!=='GET')return json({ok:false,error:'Method not allowed'},405,allowed);
  const date=url.searchParams.get('date')||pacificDate();
  if(!dateInSevenDays(date))return json({ok:false,error:'Only the next seven Pacific calendar dates are supported'},400,allowed);
  const cache=typeof caches!=='undefined'?caches.default:null;
  const key=new Request(url.origin+'/nfl-player-markets?date='+date);
  if(cache)try{const old=await cache.match(key);if(old)return old}catch{}
  const settled=await Promise.allSettled(SERIES.map(s=>fetchSeries(s,date)));
  const issues=[],markets=[];
  for(let i=0;i<settled.length;i++){
   const result=settled[i];
   if(result.status==='fulfilled'){
    markets.push(...result.value.markets);
    if(!result.value.complete)issues.push(SERIES[i]+': results truncated');
   }else issues.push(SERIES[i]+': unavailable');
  }
  const ok=settled.some(x=>x.status==='fulfilled');
  const output=json({ok,date,fetchedAt:new Date().toISOString(),source:'Kalshi public market API',
   partial:issues.length>0,issues,markets},ok?200:503,allowed,150);
  if(cache&&ctx?.waitUntil)ctx.waitUntil(cache.put(key,output.clone()).catch(()=>{}));
  return output;
 }};
}
