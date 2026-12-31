// Isolated read-only player contract catalog: HTML document only, no data bridge or orders.
const API='https://external-api-read.kalshi.com/trade-api/v2/events';
const SERIES={nfl:{KXNFLPASSYDS:'Passing yards',KXNFLPASSCOMP:'Completions',KXNFLRSHYDS:'Rushing yards',KXNFLRECYDS:'Receiving yards',KXNFLREC:'Receptions',KXNFLTD:'Touchdowns'},nba:{KXNBAPTS:'Points',KXNBAREB:'Rebounds',KXNBAAST:'Assists',KXNBA3PT:'Three-pointers',KXNBAPRA:'Points + rebounds + assists'}};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors https://currentscy.github.io; sandbox",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'};
const page=(body,status=200)=>new Response('<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Read-only public player catalog</title><style>body{background:#12151d;color:#eee;font:16px system-ui;margin:0;padding:12px}h2{font-size:18px;color:#e6bd72}p{color:#afb6c4}table{width:100%;border-collapse:collapse}td,th{padding:8px 4px;text-align:left;border-bottom:1px solid #343946}th{font-size:12px;color:#b9c0cb}td:nth-child(2){color:#55dbb1}td:nth-child(3){color:#ff9a9a}details{padding:10px 0;border-bottom:1px solid #343946}summary{font-weight:700;color:#f1c873;cursor:pointer}</style>'+body+'</html>',{status,headers});
function dateToken(kick){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'2-digit',month:'short',day:'2-digit'}).formatToParts(new Date(kick));const v=t=>parts.find(x=>x.type===t)?.value||'';return v('year')+v('month').toUpperCase()+v('day')}
function cents(x){if(typeof x!=='number'&&!(typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x)))return null;let v=Number(x);return Number.isFinite(v)&&v>0&&v<1?Math.round(v*1000)/10:null}
export function catalogRows(events,series,token,away,home,now){
 const exact=new RegExp('^'+series+'-'+token+'(?:[0-9]{4})?(?:'+away+home+'|'+home+away+')$'),matched=events.filter(e=>e?.series_ticker===series&&exact.test(e.event_ticker));
 if(matched.length!==1||!Array.isArray(matched[0].markets))return [];
 const e=matched[0],seen=new Set(),out=[];
 for(const m of e.markets){
  const open=Date.parse(m?.open_time),close=Date.parse(m?.close_time),updated=Date.parse(m?.updated_time),label=String(m?.yes_sub_title||m?.subtitle||m?.title||'').trim(),yes=cents(m?.yes_ask_dollars),no=cents(m?.no_ask_dollars);
  if(m?.event_ticker!==e.event_ticker||!m.ticker?.startsWith(e.event_ticker+'-')||seen.has(m.ticker)||!['open','active'].includes(m.status)||m.is_provisional||m.mve_collection_ticker||m.market_type&&m.market_type!=='binary'||!(open<=now&&close>now)||Number.isFinite(updated)&&updated>now||!label||yes===null&&no===null)continue;
  seen.add(m.ticker);out.push({label,yes,no});
 }
 return out.sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}));
}
async function seriesEvents(series,ctx,{fetcher,cache,clock,origin}){
 const key=new Request(origin+'/internal-display-cache?series='+series);
 try{const r=cache&&await cache.match(key);if(r){const x=await r.json();if(x.at<=clock()&&clock()-x.at<=120000&&Array.isArray(x.events))return x;}}catch{}
 let events=[],cursor='',seen=new Set();
 for(let i=0;i<2;i++){
  const q=new URLSearchParams({series_ticker:series,status:'open',with_nested_markets:'true',limit:'100',...(cursor?{cursor}:{})});
  const r=await fetcher(API+'?'+q,{method:'GET',headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok||Number(r.headers.get('age')||0)>120)throw Error('unavailable');const x=await r.json();if(!Array.isArray(x.events)||x.events.length>100)throw Error('invalid');
  for(const e of x.events){if(e?.series_ticker!==series||!e.event_ticker||seen.has(e.event_ticker))throw Error('identity conflict');seen.add(e.event_ticker);events.push(e);}
  if(!x.cursor){const v={at:clock(),events,partial:false};if(cache&&ctx?.waitUntil)ctx.waitUntil(cache.put(key,Response.json(v,{headers:{'Cache-Control':'public, max-age=120'}})).catch(()=>{}));return v}if(typeof x.cursor!=='string'||x.cursor===cursor)throw Error('invalid cursor');cursor=x.cursor;
 }
 return {at:clock(),events,partial:true};
}
export async function playerMarketCatalog(request,ctx,{fetcher=fetch,cache=globalThis.caches?.default,clock=Date.now}={}){
 const u=new URL(request.url),sport=u.searchParams.get('sport'),away=u.searchParams.get('away'),home=u.searchParams.get('home'),kick=Date.parse(u.searchParams.get('kickoff')),series=SERIES[sport],now=clock();
 if(request.method!=='GET')return page('<p>Read-only catalog.</p>',405);
 if(!Object.hasOwn(SERIES,sport)||!series||!away||!home||!/^[A-Z]{2,4}$/.test(away)||!/^[A-Z]{2,4}$/.test(home)||away===home||!Number.isFinite(kick)||kick>now+8*86400000||[...u.searchParams.keys()].length!==4)return page('<p>Matchup identity unavailable for this catalog.</p>',400);
 if(kick<=now)return page('<p>Pregame player catalog closed. Historical market data is not retained.</p>');
 const token=dateToken(kick),entries=Object.entries(series),results=await Promise.allSettled(entries.map(([s])=>seriesEvents(s,ctx,{fetcher,cache,clock,origin:u.origin})));
 let sections='',count=0,missing=0;for(let i=0;i<entries.length;i++){const [s,label]=entries[i],r=results[i];if(r.status!=='fulfilled'){missing++;continue}if(r.value.partial)missing++;const rows=catalogRows(r.value.events,s,token,away,home,clock());if(!rows.length)continue;count+=rows.length;sections+='<details open><summary>'+esc(label)+' · '+rows.length+'</summary><table><thead><tr><th>Published contract</th><th>YES ask</th><th>NO ask</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.label)+'</td><td>'+(x.yes===null?'—':esc(x.yes)+'¢')+'</td><td>'+(x.no===null?'—':esc(x.no)+'¢')+'</td></tr>').join('')+'</tbody></table></details>'}
 return page('<h2>Kalshi · read-only catalog</h2><p>'+esc(away)+' vs '+esc(home)+' · public asks, not model probabilities. No ranking or recommendation.</p>'+(count?sections:'<p>No exact open player contracts found in the supported series.</p>')+(missing?'<p>Some series unavailable or incomplete; coverage is not guaranteed.</p>':'')+'<p>Checked '+esc(new Date(clock()).toISOString())+' · quotes may change.</p>');
}
