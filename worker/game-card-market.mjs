// Public sports winner quotes for game cards only. No keys, accounts, orders,
// forecast writes, or persisted price history. One bounded shared edge cache.
const API='https://external-api-read.kalshi.com/trade-api/v2/events',ALTERNATE='https://external-api.kalshi.com/trade-api/v2/events';
const SERIES=new Set(['KXNFLGAME','KXNBAGAME','KXNCAAMBGAME','KXNCAABGAME','KXNCAAFGAME','KXNHLGAME','KXMLBGAME','KXATPMATCH','KXWTAMATCH','KXATPGAME','KXWTAGAME','KXUFCFIGHT','KXUFCGAME','KXEPLGAME','KXLALIGA','KXLALIGAGAME','KXBUNDESLIGA','KXBUNDESLIGAGAME','KXSERIEA','KXSERIEAGAME','KXLIGUE1','KXLIGUE1GAME','KXUCLGAME','KXUCL','KXUEFAGAME','KXUEL','KXUELGAME','KXMLSGAME','KXLIGAMXGAME']);
const headers={'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'};
const reply=(body,status=200,cache=false)=>Response.json(body,{status,headers:{...headers,'Cache-Control':cache?'public, max-age=45':'no-store'}});
const price=x=>typeof x==='number'||typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x)?Number(x):NaN;
function compact(e,series,at){
 if(e?.series_ticker!==series||typeof e.event_ticker!=='string'||!e.event_ticker.startsWith(series+'-')||typeof e.title!=='string'||!Array.isArray(e.markets)||![2,3].includes(e.markets.length))return null;
 const markets=[];
 for(const m of e.markets){
  const bid=price(m?.yes_bid_dollars),ask=price(m?.yes_ask_dollars),open=Date.parse(m?.open_time),close=Date.parse(m?.close_time),updated=Date.parse(m?.updated_time);
  if(m?.event_ticker!==e.event_ticker||typeof m.ticker!=='string'||!m.ticker.startsWith(e.event_ticker+'-')||!['active','open'].includes(m.status)||m.is_provisional||m.mve_collection_ticker||m.market_type&&m.market_type!=='binary'||!Number.isFinite(open)||!Number.isFinite(close)||open>at||close<=at||Number.isFinite(updated)&&updated>at||!Number.isFinite(bid)||!Number.isFinite(ask)||bid<0||ask<=0||ask>=1||bid>ask||ask-bid>.12||m.yes_ask_size_fp!=null&&!(Number(m.yes_ask_size_fp)>0))return null;
  markets.push({ticker:m.ticker,event_ticker:m.event_ticker,yes_sub_title:m.yes_sub_title||m.subtitle,yes_bid_dollars:bid,yes_ask_dollars:ask,status:m.status,updated_time:m.updated_time,rules_primary:String(m.rules_primary||'').slice(0,3500),rules_secondary:String(m.rules_secondary||'').slice(0,3500)});
 }
 if(new Set(markets.map(m=>m.ticker)).size!==markets.length)return null;
 return {series_ticker:series,event_ticker:e.event_ticker,title:e.title,quoteObservedAt:new Date(at).toISOString(),markets};
}
export async function gameCardQuotes(request,ctx,{fetcher=fetch,cache=globalThis.caches?.default,clock=Date.now}={}){
 const u=new URL(request.url),series=u.searchParams.get('series');
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!SERIES.has(series)||[...u.searchParams.keys()].length!==1)return reply({ok:false,error:'unsupported-series'},400);
 const key=new Request(u.origin+u.pathname+'?series='+series);
 // Cache availability must never be a prerequisite for a public read.
 try{const saved=cache&&await cache.match(key);if(saved){const body=await saved.clone().json(),at=Date.parse(body.observedAt);if(body.ok&&body.series===series&&at<=clock()&&clock()-at<=45000)return saved;}}catch(_){}
 let stage='catalog-fetch';
 try{
  const events=[],seen=new Set(),cursors=new Set();let cursor='',host=API;
  for(let page=0;page<4;page++){
   stage='catalog-fetch';const query=new URLSearchParams({series_ticker:series,status:'open',with_nested_markets:'true',limit:'100',...(cursor?{cursor}:{})});
   const requestCatalog=base=>fetcher(base+'?'+query.toString(),{method:'GET',headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8000)});
   let response;try{response=await requestCatalog(host)}catch(e){if(host!==API||page!==0)throw e;host=ALTERNATE;response=await requestCatalog(host)}
   if(response.status>=300&&response.status<400){const target=new URL(response.headers.get('location')||'',host);if(page!==0||target.origin!==new URL(ALTERNATE).origin||target.pathname!=='/trade-api/v2/events')return reply({ok:false,error:'unexpected-market-redirect',upstreamStatus:response.status},502);host=ALTERNATE;response=await requestCatalog(host)}
   if(!response.ok)return reply({ok:false,error:'upstream-market-unavailable',upstreamStatus:response.status},502);
   stage='catalog-decode';const data=await response.json(),at=clock();
   if(!Array.isArray(data.events)||data.events.length>100||Number(response.headers.get('age')||0)>90)return reply({ok:false,error:'invalid-catalog'},502);
   for(const e of data.events){if(e?.series_ticker!==series||typeof e.event_ticker!=='string'||seen.has(e.event_ticker))return reply({ok:false,error:'catalog-identity-conflict'},502);seen.add(e.event_ticker);const row=compact(e,series,at);if(row)events.push(row);}
   cursor=data.cursor;
   if(!cursor){const result=reply({ok:true,series,observedAt:new Date(clock()).toISOString(),events},200,true);if(cache&&ctx?.waitUntil)try{ctx.waitUntil(cache.put(key,result.clone()).catch(()=>{}))}catch(_){}return result;}
   if(typeof cursor!=='string'||cursors.has(cursor))break;cursors.add(cursor);
  }
  return reply({ok:false,error:'incomplete-catalog'},502);
 }catch(e){const reason=String(e?.name||'Error').slice(0,50),message=String(e?.message||'').replace(/https?:\/\/[^\s]+/g,'[public endpoint]').slice(0,160);console.warn('Public game card quote fetch',stage,reason,message);return reply({ok:false,error:'market-request-failed',stage,reason,detail:message},502);}
}
