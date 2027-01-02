// Isolated read-only player contract catalog: HTML document only, no data bridge or orders.
const API='https://external-api-read.kalshi.com/trade-api/v2/events',ALTERNATE='https://external-api.kalshi.com/trade-api/v2/events';
const SOCCER_SERIES={'soccer:eng.1':{KXEPLGOAL:'Goals',KXEPLAST:'Assists'},'soccer:uefa.champions':{KXUCLGOAL:'Goals',KXUCLAST:'Assists'},'soccer:fifa.world':{KXWCGOAL:'Goals',KXWCAST:'Assists'}};
const SERIES={...SOCCER_SERIES,nfl:{KXNFLPASSYDS:'Passing yards',KXNFLPASSCOMP:'Completions',KXNFLRSHYDS:'Rushing yards',KXNFLRECYDS:'Receiving yards',KXNFLREC:'Receptions',KXNFLTD:'Touchdowns'},nba:{KXNBAPTS:'Points',KXNBAREB:'Rebounds',KXNBAAST:'Assists',KXNBA3PT:'Three-pointers',KXNBAPRA:'Points + rebounds + assists'}};
// Explicit sport-specific scoreboard-to-catalog aliases verified against exact event tickers.
const TEAM_ALIASES={nba:{SA:'SAS',WSH:'WAS',UTAH:'UTA',NY:'NYK',NO:'NOP',GS:'GSW'},nfl:{WSH:'WAS',JAX:'JAC'},'soccer:eng.1':{BHA:'BRI',MAN:'MUN',LIV:'LFC',CHE:'CFC',MNC:'MCI'}};
const catalogTeam=(sport,abbr)=>Object.hasOwn(TEAM_ALIASES[sport]||{},abbr)?TEAM_ALIASES[sport][abbr]:abbr;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src https://a.espncdn.com; frame-ancestors https://currentscy.github.io; sandbox",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store'};
const page=(body,status=200)=>new Response('<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Read-only public player catalog</title><style>body{background:#12151d;color:#eee;font:16px system-ui;margin:0;padding:12px}h2{font-size:18px;color:#e6bd72}p{color:#afb6c4}table{width:100%;border-collapse:collapse}td,th{padding:8px 4px;text-align:left;border-bottom:1px solid #343946}th{font-size:12px;color:#b9c0cb}td:nth-child(2){color:#55dbb1}td:nth-child(3){color:#ff9a9a}details{padding:10px 0;border-bottom:1px solid #343946}summary{font-weight:700;color:#f1c873;cursor:pointer}.ranked-card{border:1px solid #b99552;border-radius:16px;padding:12px 9px;margin:0 0 14px;background:linear-gradient(145deg,#151d26,#10141a)}.ranked-card h2{font-size:21px;color:#fff;margin:0 0 5px}.ranked-card p{font-size:12px;line-height:1.35;margin:5px 0 10px}.ranked-card table{table-layout:fixed;font-size:13px}.ranked-card th{color:#eac16e;font-size:10px;white-space:nowrap}.ranked-card td{vertical-align:middle;padding:10px 3px;color:#fff;overflow-wrap:anywhere}.ranked-card td:nth-child(2),.ranked-card td:nth-child(3){color:#fff}.ranked-card .person{display:flex;align-items:center;gap:6px;min-width:0}.ranked-card .face{display:grid;place-items:center;width:46px;height:46px;flex:0 0 46px;overflow:hidden;border:1px solid #6b614c;background:#353a43;border-radius:50%;font-size:10px;position:relative}.ranked-card .face img{width:100%;height:100%;object-fit:cover;background:#353a43;position:absolute;inset:0}.ranked-card .name{font-size:15px;font-weight:800;line-height:1.2}.ranked-card .threshold{color:#cbd1da;font-size:13px;line-height:1.2;margin-top:4px}.ranked-card .estimate{font-size:13px;font-weight:800;font-variant-numeric:tabular-nums}.ranked-card .status{font-size:9px;color:#d6a95d;display:block;line-height:1.2}.ranked-card .status.met{color:#77d9a1}.ranked-card td:first-child{white-space:nowrap}.ranked-card .validation{overflow-wrap:anywhere;color:#aab3c3;font-size:9px;display:block}.ranked-card .quote{display:inline-block;max-width:100%;box-sizing:border-box;font-size:12px;border:1px solid #a78b52;border-radius:9px;padding:5px 4px;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}.ranked-card .quote.missing{color:#9eabb9;border-color:#4b5260}.ranked-card tr.outcome-hit{background:rgba(27,135,74,.18);box-shadow:inset 3px 0 #54cb86}.ranked-card tr.outcome-miss{background:rgba(175,45,45,.17);box-shadow:inset 3px 0 #ef7777}.ranked-card .outcome{display:inline-block;font-size:11px;font-weight:800;margin-top:5px;line-height:1.2;color:#aab3c3}.ranked-card .outcome-hit .outcome{color:#8aefae}.ranked-card .outcome-miss .outcome{color:#ff9c9c}@media(max-width:350px){.ranked-card{padding:10px 5px}.ranked-card .face{width:37px;height:37px;flex-basis:37px}.ranked-card .estimate{font-size:12px}.ranked-card .name{font-size:13px}.ranked-card .threshold{font-size:12px}.ranked-card .person{gap:4px}.ranked-card th{font-size:9px}}</style>'+body+'</html>',{status,headers});
function dateToken(kick,zone='America/Los_Angeles'){const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'2-digit',month:'short',day:'2-digit'}).formatToParts(new Date(kick));const v=t=>parts.find(x=>x.type===t)?.value||'';return v('year')+v('month').toUpperCase()+v('day')}
function cents(x){if(typeof x!=='number'&&!(typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x)))return null;let v=Number(x);return Number.isFinite(v)&&v>0&&v<1?Math.round(v*1000)/10:null}
export function catalogRows(events,series,token,away,home,now){
 const exact=new RegExp('^'+series+'-'+token+'(?:[0-9]{4})?(?:'+away+home+'|'+home+away+')$'),matched=events.filter(e=>e?.series_ticker===series&&exact.test(e.event_ticker));
 if(matched.length!==1||!Array.isArray(matched[0].markets))return [];
 const e=matched[0],seen=new Set(),out=[];
 for(const m of e.markets){
  const open=Date.parse(m?.open_time),close=Date.parse(m?.close_time),updated=Date.parse(m?.updated_time),label=String(m?.yes_sub_title||m?.subtitle||m?.title||'').trim(),yes=cents(m?.yes_ask_dollars),no=cents(m?.no_ask_dollars);
  if(m?.event_ticker!==e.event_ticker||!m.ticker?.startsWith(e.event_ticker+'-')||seen.has(m.ticker)||!['open','active'].includes(m.status)||m.is_provisional||m.mve_collection_ticker||m.market_type&&m.market_type!=='binary'||!(open<=now&&close>now)||Number.isFinite(updated)&&updated>now||!label)continue;
  seen.add(m.ticker);out.push({label,yes,no});
 }
 return out.sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}));
}
async function seriesEvents(series,ctx,{fetcher,cache,clock,origin}){
 const key=new Request(origin+'/internal-display-cache?series='+series);
 try{const r=cache&&await cache.match(key);if(r){const x=await r.json();if(x.at<=clock()&&clock()-x.at<=120000&&Array.isArray(x.events))return x;}}catch{}
 let events=[],cursor='',seen=new Set(),host=API;
 for(let i=0;i<2;i++){
  const q=new URLSearchParams({series_ticker:series,status:'open',with_nested_markets:'true',limit:'100',...(cursor?{cursor}:{})});
  const fetchPage=base=>fetcher(base+'?'+q,{method:'GET',headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8000)});
  let r;try{r=await fetchPage(host)}catch(e){if(host!==API||i!==0)throw e;host=ALTERNATE;r=await fetchPage(host)}
  if(r.status>=300&&r.status<400){const dest=new URL(r.headers.get('location')||'',host);if(i!==0||dest.origin!==new URL(ALTERNATE).origin||dest.pathname!=='/trade-api/v2/events')throw Error('unexpected redirect');host=ALTERNATE;r=await fetchPage(host)}
  if(!r.ok||Number(r.headers.get('age')||0)>120)throw Error('unavailable');const x=await r.json();if(!Array.isArray(x.events)||x.events.length>100)throw Error('invalid');
  for(const e of x.events){if(e?.series_ticker!==series||!e.event_ticker||seen.has(e.event_ticker))throw Error('identity conflict');seen.add(e.event_ticker);events.push(e);}
  if(!x.cursor){const v={at:clock(),events,partial:false};if(cache&&ctx?.waitUntil)ctx.waitUntil(cache.put(key,Response.json(v,{headers:{'Cache-Control':'public, max-age=120'}})).catch(()=>{}));return v}if(typeof x.cursor!=='string'||x.cursor===cursor)throw Error('invalid cursor');cursor=x.cursor;
 }
 return {at:clock(),events,partial:true};
}

/* A closing snapshot is an observation, never an input to the sports model.
 * Recover the last complete minute ending strictly before kickoff from the
 * exchange's own timestamped quote history. Do not use settlement/live asks.
 * Store only compact, game-specific quote evidence; no raw candles or wagers. */
export function closingRows(event,marketData,candles,series,kick){
 const cutoff=Math.floor((kick-1)/1000),start=cutoff-600;
 if(!Number.isSafeInteger(kick)||!Number.isFinite(candles?.adjusted_end_ts)||event?.series_ticker!==series||!Array.isArray(marketData)||!Array.isArray(candles?.market_tickers)||!Array.isArray(candles.market_candlesticks)||candles.market_tickers.length!==candles.market_candlesticks.length||candles.adjusted_end_ts<cutoff)return [];
 const map=new Map();for(let i=0;i<candles.market_tickers.length;i++){const t=candles.market_tickers[i];if(map.has(t))return [];map.set(t,candles.market_candlesticks[i])}
 const seen=new Set(),rows=[];
 for(const m of marketData){
  const open=Date.parse(m?.open_time),close=Date.parse(m?.close_time),label=String(m?.yes_sub_title||m?.subtitle||m?.title||'').trim();
  if(m?.event_ticker!==event.event_ticker||!m.ticker?.startsWith(event.event_ticker+'-')||seen.has(m.ticker)||m.is_provisional||m.mve_collection_ticker||m.market_type&&m.market_type!=='binary'||!label||!Number.isFinite(open)||!Number.isFinite(close)||open>=kick)continue;
  seen.add(m.ticker);
  const bars=map.get(m.ticker);if(!Array.isArray(bars))continue;
  const bar=bars.filter(b=>Number.isSafeInteger(b?.end_period_ts)&&b.end_period_ts>=start&&b.end_period_ts<=cutoff&&b.end_period_ts*1000>=open&&b.end_period_ts*1000<=close&&(cents(b.yes_ask?.close_dollars)!==null||cents(b.yes_bid?.close_dollars)!==null)).sort((a,b)=>b.end_period_ts-a.end_period_ts)[0];
  if(!bar)continue;
  const yes=cents(bar.yes_ask?.close_dollars),bid=cents(bar.yes_bid?.close_dollars),no=bid===null?null:Math.round((100-bid)*10)/10;
  rows.push({ticker:m.ticker,label,yes,no,asOf:new Date(bar.end_period_ts*1000).toISOString()});
 }
 return rows.sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true}));
}
// Outcome evidence is independent of pregame quotes and model forecasts.
const outcomeSchema='CREATE TABLE IF NOT EXISTS closing_player_results_v1 (fixture_series TEXT PRIMARY KEY, kickoff INTEGER NOT NULL, results_json TEXT NOT NULL)';
function resultEvidence(event,markets,rows,series,kick,now){
 const out=new Map(),seen=new Set();
 if(event?.series_ticker!==series||!Array.isArray(markets))return out;
 const wanted=new Set(rows.map(r=>r.ticker));
 for(const m of markets){
  if(!wanted.has(m?.ticker)||m.event_ticker!==event.event_ticker||!m.ticker.startsWith(event.event_ticker+'-'))continue;
  if(seen.has(m.ticker)){out.delete(m.ticker);continue}seen.add(m.ticker);
  const at=Date.parse(m.settlement_ts);
  if(!['finalized','settled'].includes(m.status)||!['yes','no'].includes(m.result)||!Number.isFinite(at)||at<kick||at>now)continue;
  out.set(m.ticker,{result:m.result,at:new Date(at).toISOString()});
 }
 return out;
}
async function attachClosingResults(rows,series,token,away,home,kick,key,{fetcher,clock,db},event=null,markets=null){
 const now=clock(),wanted=new Set(rows.map(r=>r.ticker)),exact=new RegExp('^'+series+'-'+token+'(?:[0-9]{4})?(?:'+away+home+'|'+home+away+')$'),saved=new Map();
 if(db)try{const record=await db.prepare('SELECT results_json FROM closing_player_results_v1 WHERE fixture_series=? AND kickoff=?').bind(key,kick).first();for(const [ticker,e] of JSON.parse(record?.results_json||'[]'))if(wanted.has(ticker)&&['yes','no'].includes(e?.result)&&Date.parse(e.at)>=kick&&Date.parse(e.at)<=now)saved.set(ticker,e)}catch{}
 if(saved.size<rows.length&&rows.length){
  try{
   if(!event){
    const ids=new Set(rows.map(r=>String(r.ticker||'').split('-').slice(0,2).join('-')));
    if(ids.size===1&&exact.test([...ids][0])){const data=await getHistoricalJSON('/trade-api/v2/events/'+[...ids][0],fetcher);event=data?.event;markets=data?.markets||event?.markets}
   }
   if(event&&exact.test(event.event_ticker)&&event.series_ticker===series){
    const fresh=resultEvidence(event,markets,rows,series,kick,now);
    for(const [ticker,e] of fresh)if(!saved.has(ticker))saved.set(ticker,e);
    if(db&&fresh.size)try{await db.prepare('INSERT INTO closing_player_results_v1 (fixture_series,kickoff,results_json) VALUES (?,?,?) ON CONFLICT(fixture_series) DO UPDATE SET results_json=excluded.results_json').bind(key,kick,JSON.stringify([...saved])).run()}catch{}
   }
  }catch{} // Failed settlement observation never erases quotes or invents results.
 }
 return rows.map(r=>({...r,officialResult:saved.get(r.ticker)||null}));
}
const snapshotSchema='CREATE TABLE IF NOT EXISTS closing_player_quotes_v1 (fixture_series TEXT PRIMARY KEY, kickoff INTEGER NOT NULL, captured_at INTEGER NOT NULL, rows_json TEXT NOT NULL)';
async function getHistoricalJSON(path,fetcher){
 const url=new URL(path,new URL(API).origin);let r=await fetcher(url.href,{method:'GET',headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8000)});
 if(r.status>=300&&r.status<400){const dest=new URL(r.headers.get('location')||'',url);if(dest.origin!==new URL(ALTERNATE).origin||dest.pathname!==url.pathname||dest.search!==url.search)throw Error('unexpected redirect');r=await fetcher(dest.href,{method:'GET',headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8000)})}
 if(r.status===404)return null;if(!r.ok)throw Error('history unavailable');return r.json();
}
async function closingSeries(series,token,away,home,kick,{fetcher,clock,db}){
 const key=[series,token,away,home,kick].join('|');
 if(db)try{const saved=await db.prepare('SELECT rows_json FROM closing_player_quotes_v1 WHERE fixture_series=? AND kickoff=?').bind(key,kick).first();if(saved){const rows=JSON.parse(saved.rows_json);if(Array.isArray(rows)&&rows.every(r=>Date.parse(r.asOf)<kick))return {rows:await attachClosingResults(rows,series,token,away,home,kick,key,{fetcher,clock,db}),partial:false}}}catch{}
 if(clock()-kick>30*86400000)return {rows:[],partial:true};
 // A known exact event ticker is preferred. The sport schedule may use time
 // suffixes; resolve those only via the existing exact date/team matcher.
 const exact=new RegExp('^'+series+'-'+token+'(?:[0-9]{4})?(?:'+away+home+'|'+home+away+')$');
 let ids=[series+'-'+token+away+home,series+'-'+token+home+away],event=null,markets=null;
 for(const id of ids){const x=await getHistoricalJSON('/trade-api/v2/events/'+id,fetcher);if(!x)continue;if(x.event?.event_ticker!==id||x.event?.series_ticker!==series||!Array.isArray(x.markets||x.event.markets))throw Error('invalid event identity');event=x.event;markets=x.markets||event.markets;break}
 if(!event){
  const q=new URLSearchParams({series_ticker:series,with_nested_markets:'true',limit:'100',min_close_ts:String(Math.floor(kick/1000)),max_close_ts:String(Math.floor(kick/1000)+86400)});
  const result=await getHistoricalJSON('/trade-api/v2/events?'+q,fetcher),matches=(result?.events||[]).filter(e=>e.series_ticker===series&&exact.test(e.event_ticker));
  if(matches.length!==1||result.cursor||!Array.isArray(matches[0].markets))return {rows:[],partial:true};
  event=matches[0];markets=event.markets;
 }
 const end=Math.floor((kick-1)/1000),query=new URLSearchParams({start_ts:String(end-600),end_ts:String(end),period_interval:'1'}),data=await getHistoricalJSON('/trade-api/v2/series/'+series+'/events/'+event.event_ticker+'/candlesticks?'+query,fetcher);
 if(!data||!Number.isFinite(data.adjusted_end_ts)||data.adjusted_end_ts<end)return {rows:[],partial:true};
 const rows=closingRows(event,markets,data,series,kick);
 if(db&&rows.length&&clock()-kick<30*86400000)try{await db.prepare('INSERT OR IGNORE INTO closing_player_quotes_v1 (fixture_series,kickoff,captured_at,rows_json) VALUES (?,?,?,?)').bind(key,kick,clock(),JSON.stringify(rows)).run()}catch{}
 return {rows:await attachClosingResults(rows,series,token,away,home,kick,key,{fetcher,clock,db},event,markets),partial:false};
}

const METRIC_SERIES={...Object.fromEntries(Object.entries(SOCCER_SERIES).map(([scope,series])=>[scope,{goals:Object.keys(series)[0],assists:Object.keys(series)[1]}])),nfl:{passYds:'KXNFLPASSYDS',passCmp:'KXNFLPASSCOMP',rushYds:'KXNFLRSHYDS',recYds:'KXNFLRECYDS',receptions:'KXNFLREC'},nba:{pts:'KXNBAPTS',reb:'KXNBAREB',ast:'KXNBAAST',threes:'KXNBA3PT',pra:'KXNBAPRA'}};
const targetsPolicy={conservative:10,moderate:5,aggressive:3};
function parseTargets(raw,sport){
 if(!raw||raw.length>10000)return null;let tiers;try{tiers=JSON.parse(raw)}catch{return null}
 if(!Array.isArray(tiers)||tiers.length!==3||tiers.some((t,i)=>Object.keys(targetsPolicy)[i]!==t?.id||!Array.isArray(t.primary)||!Array.isArray(t.alternatives)||t.primary.length>targetsPolicy[t.id]||t.alternatives.length>3*targetsPolicy[t.id]))return null;
 const valid=x=>Array.isArray(x)&&[4,5].includes(x.length)&&typeof x[0]==='string'&&x[0].length>=3&&x[0].length<=100&&typeof x[1]==='string'&&/^[a-zA-Z]{1,30}$/.test(x[1])&&Number.isSafeInteger(x[2])&&x[2]>0&&x[2]<=10000&&['over','under'].includes(x[3]);
 // Unsupported categories do not prevent displaying unrelated supported contracts.
 if(tiers.some(t=>t.primary.some(x=>!valid(x)||x.length!==4)))return null;
 return tiers.map(t=>({id:t.id,primary:t.primary,alternatives:t.alternatives.filter(x=>valid(x)&&(x.length===4||Array.isArray(x[4])&&x[4].length>0&&x[4].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.primary.length)))}))
}
const words=x=>String(x).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
function threshold(label){const p=[...label.matchAll(/(?:^|[^0-9.])(\d{1,4})\s*\+/g)],o=[...label.matchAll(/\bover\s+(\d{1,4})(?:\.(\d+))?(?![\d.])/gi)];return p.length+o.length===1?p.length?Number(p[0][1]):Math.floor(Number(o[0][1]+(o[0][2]?'.'+o[0][2]:'')))+1:null}
export function catalogAvailability(tiers,sport,bySeries,eligible=()=>true){
 if(!tiers)return [];
 const lookup=x=>catalogMatch(x,sport,bySeries).status;
 return tiers.map(t=>{
  const used=new Set(),key=x=>JSON.stringify(x.slice(0,4)),person=x=>words(x[0]),rows=t.primary.map(x=>({target:x,status:lookup(x),alternative:null}));
  const compatible=(x,others)=>others.filter(y=>person(x)===person(y)).length<2&&others.every(y=>person(x)!==person(y)||x[1]!==y[1]&&!(x[1]==='pra'&&['pts','reb','ast'].includes(y[1])||y[1]==='pra'&&['pts','reb','ast'].includes(x[1])));
  for(const [i,r] of rows.entries()){
   if(r.status!=='not-listed'&&(r.status!=='listed'||eligible(r.target)))continue;
   const others=rows.filter((y,j)=>j!==i&&(y.status==='listed'&&eligible(y.target)||y.alternative)).map(y=>y.alternative||y.target);
   const alt=t.alternatives.find(x=>!used.has(key(x))&&lookup(x)==='listed'&&eligible(x)&&(Array.isArray(x[4])?x[4].includes(i)&&compatible(x,others):!others.some(y=>person(x)===person(y))&&person(x)!==person(r.target)));
   if(alt){r.alternative=alt.slice(0,4);used.add(key(alt))}
  }
  return {id:t.id,rows}
 })
}
// Presentation metadata is one-way from the already published sports board.
 // It can neither influence catalog matching nor return prices to the parent.
const LABELS={passYds:'passing yards',passCmp:'completions',rushYds:'rushing yards',recYds:'receiving yards',receptions:'receptions',pts:'points',reb:'rebounds',ast:'assists',threes:'made threes',pra:'points + rebounds + assists'};
function parsePresentation(raw,tiers){
 if(!raw||raw.length>3000||!tiers)return null;let v;try{v=JSON.parse(raw)}catch{return null}
 if(!Array.isArray(v)||v.length!==tiers.length||v.some((rows,i)=>!Array.isArray(rows)||![tiers[i].primary.length,tiers[i].primary.length+tiers[i].alternatives.length].includes(rows.length)||rows.some(x=>!Array.isArray(x)||x.length!==3||typeof x[0]!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(x[0])||!Number.isFinite(x[1])||x[1]<0||x[1]>1||![0,1].includes(x[2]))))return null;
 return v;
}
// One-way compact threshold estimates from the sports engine. No prices
// are used in target ordering; listed identity only controls display.
function expandLadder(raw,tiers,presentation,sport,independent=false){
 if(!raw||raw.length>12000||!tiers||!presentation||Object.hasOwn(SOCCER_SERIES,sport))return {tiers,presentation};
 let groups;try{groups=JSON.parse(raw)}catch{return {tiers,presentation}}
 if(!Array.isArray(groups)||groups.length>100)return {tiers,presentation};
 const options=[],seen=new Set();
 for(const g of groups){if(!Array.isArray(g)||g.length!==4||typeof g[0]!=='string'||g[0].length<3||g[0].length>100||typeof g[1]!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(g[1])||!METRIC_SERIES[sport]?.[g[2]]||typeof g[3]!=='string')return {tiers,presentation};
  for(const raw of g[3].split('~')){const a=raw.split('.');if(a.length!==7||a.some(x=>!/^([0-9a-z]+)$/.test(x)))return {tiers,presentation};const n=a.map(x=>parseInt(x,36)),[line,dir,p,valid,...masks]=n;if(line<1||line>10000||![0,1].includes(dir)||p<5000||p>10000||![0,1].includes(valid)||masks.some((m,i)=>m<0||m>=(1<<tiers[i].primary.length)))return {tiers,presentation};const target=[g[0],g[2],line,dir?'under':'over'],key=JSON.stringify(target);if(seen.has(key))return {tiers,presentation};seen.add(key);options.push({target,meta:[g[1],p/10000,valid],masks});if(options.length>700)return {tiers,presentation}}
 }
 const key=x=>JSON.stringify(x.slice(0,4)),expanded=tiers.map((t,i)=>{
  const floor=[.95,.85,.8][i],ceil=[1,.90,.85][i],status=x=>x.meta[1]<floor?2:x.meta[1]>ceil||i===2&&x.meta[1]===ceil?1:0,dist=x=>i===2?Math.abs(x.meta[1]-.8):x.meta[1]>ceil?x.meta[1]-ceil:x.meta[1]<floor?floor-x.meta[1]:0;
  const sorted=options.filter(x=>(independent||x.masks[i])&&!t.primary.some(y=>key(y)===key(x.target))).sort((a,b)=>status(a)-status(b)||dist(a)-dist(b)||b.meta[1]-a.meta[1]);
  return {tier:{...t,alternatives:sorted.map(x=>[...x.target,t.primary.map((_,j)=>j).filter(j=>x.masks[i]&(1<<j))])},meta:[...presentation[i].slice(0,t.primary.length),...sorted.map(x=>x.meta)]};
 });
 return {tiers:expanded.map(x=>x.tier),presentation:expanded.map(x=>x.meta)};
}
function catalogMatch(x,sport,bySeries){
 const s=bySeries.get(METRIC_SERIES[sport]?.[x[1]]),full=words(x[0]);if(!s||!full.includes(' '))return {status:'unverified'};
 const matches=s.rows.filter(r=>{const prefix=String(r.label).match(/^(.+?)(?:\s*:\s*|\s+(?:over\s+\d+(?:\.\d+)?|\d+\s*\+))/i)?.[1];return prefix&&words(prefix)===full&&threshold(r.label)===x[2]});
 return matches.length===1?{status:'listed',row:matches[0],partial:s.partial}:{status:matches.length>1||s.partial?'unverified':'not-listed'};
}
export function catalogQuote(x,sport,bySeries){
 const match=catalogMatch(x,sport,bySeries);if(match.status!=='listed'||match.partial)return null;
 const price=x[3]==='under'?match.row.no:match.row.yes;return Number.isFinite(price)?price:null;
}
function outcomeView(x,sport,bySeries,closing){
 if(!closing)return {rowClass:'',badge:''};
 const match=catalogMatch(x,sport,bySeries),e=match.status==='listed'&&!match.partial?match.row.officialResult:null;
 if(!e||!['yes','no'].includes(e.result))return {rowClass:'',badge:'<span class="outcome">Result pending</span>'};
 const hit=(x[3]==='under'?'no':'yes')===e.result;
 return {rowClass:hit?' class="outcome-hit"':' class="outcome-miss"',badge:'<span class="outcome" title="'+esc(bySeries.source?'Verified final sporting result':'Kalshi finalized '+e.at)+'">'+(hit?'✓ HIT':'✕ MISS')+'</span>'};
}
// Compare the full independently evaluated ladder against the exact open catalog,
// not just the first available replacement for each fixed primary slot.
// The sport-model estimates and compatibility masks remain immutable.
const tierBand=(p,i)=>Number.isFinite(p)&&p>=[.95,.85,.80][i]&&(i===2?p<.85:p<=[.99,.90][i]);
const gapValue=(p,q)=>Math.round((100*p-q)*10);
const metricOverlap=(a,b)=>a===b||a==='pra'&&['pts','reb','ast'].includes(b)||b==='pra'&&['pts','reb','ast'].includes(a);
const comparisonOrder=(a,b)=>b.gap-a.gap||b.meta[2]-a.meta[2]||b.meta[1]-a.meta[1]||JSON.stringify(a.x).localeCompare(JSON.stringify(b.x));
export function compareOpenTier(t,meta,sport,bySeries,permitted=()=>true){
 const i=['conservative','moderate','aggressive'].indexOf(t.id),candidates=[...t.primary,...t.alternatives],key=x=>JSON.stringify(x.slice(0,4));
 const rows=[],seen=new Set();let compared=0;
 for(let j=0;j<candidates.length;j++){
  const x=candidates[j],m=meta[j],p=j<t.primary.length,slots=p?[j]:Array.isArray(x[4])?x[4]:t.primary.map((_,k)=>k);
  if(!m||!permitted(x)||seen.has(key(x)))continue;
  seen.add(key(x));const quote=catalogQuote(x,sport,bySeries);if(quote===null)continue;
  compared++;const gap=gapValue(m[1],quote);if(!tierBand(m[1],i)||gap<=0)continue;
  rows.push({x:x.slice(0,4),meta:m,slots,gap,positive:true});
 }
 const selected=[],samePerson=(a,b)=>a.meta[0]===b.meta[0]||words(a.x[0])===words(b.x[0]);
 const compatible=r=>selected.filter(q=>samePerson(q,r)).length<2&&selected.every(q=>!samePerson(q,r)||!metricOverlap(q.x[1],r.x[1]));
 const fits=xs=>{const assigned=new Map();function place(r,visited){for(const k of r.slots){if(visited.has(k))continue;visited.add(k);const q=assigned.get(k);if(!q||place(q,visited)){assigned.set(k,r);return true}}return false}return xs.every(r=>place(r,new Set()))};
 rows.sort(comparisonOrder);
 for(const allowRepeat of [false,true])for(const r of rows){if(selected.length>=targetsPolicy[t.id])break;if(selected.includes(r)||!allowRepeat&&selected.some(q=>samePerson(q,r)))continue;if(compatible(r)&&fits([...selected,r]))selected.push(r)}
 selected.sort(comparisonOrder);
 return {selected,positives:selected,other:[],compared};
}
// Market tiers classify observed reference percentages, never train or alter the sports model.
export const observedMarketTier=(q,league=false)=>!Number.isFinite(q)||q<=0||q>=100||league&&q>99?-1:q>(league?85:91)?0:q>=(league?70:79)?1:2;
const marketBands=['above 91%','79–91%','below 79%'],leagueMarketBands=['above 85% through 99%','70–85%','below 70%'];
const engineFloors=[.95,.85,.80];
function independentMarketBuckets(candidates,sport,league=false){
 const buckets=[[],[],[]],seen=new Set();
 for(const r of candidates){
  const {x,meta,seriesMap}=r;if(!meta||!seriesMap?.source||!Number.isFinite(meta[1])||meta[1]<0||meta[1]>1)continue;
  const q=catalogQuote(x,sport,seriesMap),i=observedMarketTier(q,league),gap=gapValue(meta[1],q);
  if(i<0)continue;
  const contract=JSON.stringify([r.fixtureIndex??0,String(meta[0]),...x.slice(1,4)]);
  if(seen.has(contract))continue;seen.add(contract);
  buckets[i].push({...r,contract,gap});
 }
 // Each statistical threshold stands alone. Same athlete, alternate thresholds
 // and overlapping metrics are allowed; never combine their probabilities.
 for(const bucket of buckets)bucket.sort((a,b)=>b.meta[1]-a.meta[1]||b.gap-a.gap||b.meta[2]-a.meta[2]||a.contract.localeCompare(b.contract));
 return buckets;
}
export function compareAuthorizedRows(candidates,sport,league=false){
 return independentMarketBuckets(candidates,sport,league).map((available,i)=>available.filter(r=>r.meta[1]>=engineFloors[i]&&r.gap>0).slice(0,[10,5,3][i]));
}
function authorizedCards(candidates,sport,closing=false,league=false){
 const estimates=new Set(),athletes=new Set(),exact=new Set();
 for(const {x,meta,seriesMap,fixtureIndex} of candidates){if(!meta||!Number.isFinite(meta[1])||!seriesMap?.source)continue;const person=JSON.stringify([fixtureIndex??0,meta[0]]),key=JSON.stringify([person,...x.slice(1,4)]);estimates.add(key);athletes.add(person);if(catalogQuote(x,sport,seriesMap)!==null)exact.add(key);}
 const coverage='<p class="coverage">Research coverage: '+athletes.size+' athletes · '+estimates.size+' distinct forecast thresholds · '+exact.size+' exact sides with an observed market quote (before display filters).</p><p>Each row is an independent threshold estimate, ordered by model probability, then estimated market difference. No combined probability.</p>';
 return coverage+independentMarketBuckets(candidates,sport,league).map((available,i)=>{
  const target=[10,5,3][i],title=['Conservative','Moderate','Aggressive'][i],positive=available.filter(r=>r.gap>0),qualified=positive.filter(r=>r.meta[1]>=engineFloors[i]),rows=qualified.slice(0,target),backup=positive.filter(r=>r.meta[1]<engineFloors[i]).slice(0,target);
  return '<section class="ranked-card"><h2>'+title+' · '+target+'</h2><p>'+rows.length+'/'+target+' rows displayed · Market '+(league?leagueMarketBands:marketBands)[i]+' · Independent estimate ≥'+Math.round(engineFloors[i]*100)+'%.</p><p>'+available.length+' exact thresholds in band · '+positive.length+' positive estimate differences · '+qualified.length+' meet both criteria.</p>'+(closing?'<p>Recovered pregame comparison, not a record of previously displayed rows.</p>':'')+(rows.length?tierTable(rows,sport,null,i,closing):'<p>No rows meet all display criteria in this market band. Forecasts remain independent.</p>')+(backup.length?'<details><summary>Other independent estimates · below target ('+backup.length+')</summary><p>These have a positive estimated difference but do not meet the model target. They are not qualified rows.</p>'+tierTable(backup,sport,null,i,closing)+'</details>':'')+'</section>';
 }).join('');
}
function tierTable(rows,sport,bySeries,i,closing=false){const floor=[.95,.85,.8][i];return (rows=>'<table><colgroup><col style="width:6%"><col style="width:48%"><col style="width:23%"><col style="width:23%"></colgroup><thead><tr><th>#</th><th>PLAYER</th><th>ENGINE EST.</th><th>'+((bySeries?.source||rows.some(r=>r.seriesMap?.source))?'MARKET':'KALSHI')+'</th></tr></thead><tbody>'+rows.map(({x,meta,fixture,seriesMap,closed},j)=>{const [id,prob,validated]=meta,price=catalogQuote(x,sport,seriesMap||bySeries),above=!(seriesMap||bySeries)?.source&&(i===1?prob>.90:i===2?prob>=.85:false),met=prob>=floor&&!above,initials=x[0].split(/\s+/).slice(0,2).map(n=>n.charAt(0)).join(''),image=/^\d+$/.test(id)?'<img loading="lazy" decoding="async" src="https://a.espncdn.com/i/headshots/'+sport+'/players/full/'+id+'.png" alt="">':'',number=(100*prob).toFixed(1).replace(/\.0$/,'')+'%',gap=price===null?null:Math.round((prob*100-price)*10)/10,stamp=(closed??closing)?catalogMatch(x,sport,seriesMap||bySeries).row?.asOf:null,thresholdLabel=(x[3]==='under'?'Under '+x[2]:x[2]+'+')+' '+(LABELS[x[1]]||x[1]);
 const map=seriesMap||bySeries,licensed=!!map?.source,matchRow=catalogMatch(x,sport,map).row,side=x[3]==='under'?'no':'yes',book=licensed?matchRow?.[side+'Book']:null,source=licensed?matchRow?.[side+'Source']:null,observed=licensed?matchRow?.[side+'AsOf']:null;const outcome=outcomeView(x,sport,map,closed??closing);return '<tr'+outcome.rowClass+'><td>'+esc(j+1)+'</td><td><div class="person"><span class="face" aria-hidden="true">'+esc(initials)+image+'</span><span><span class="name">'+esc(x[0])+'</span><div class="threshold">'+esc(thresholdLabel)+'</div>'+(fixture?'<div class="validation">'+esc(fixture)+'</div>':'')+outcome.badge+'</span></div></td><td><span class="estimate">'+esc(number)+'</span><span class="status '+(met?'met':'')+'">'+(met?'Estimate target met':above?'Above target':'Below target')+'</span><span class="validation">'+(validated?'Evaluated':'Unvalidated')+'</span></td><td><span class="quote'+(price===null?' missing':'')+'" title="'+(licensed?'Observed sportsbook implied probability':price===null?'Exact listed contract; current ask unavailable':'Read-only public '+(x[3]==='under'?'NO':'YES')+' ask')+'">'+(price===null?'—':esc(price)+(licensed?'%':'¢'))+'</span>'+(book?'<span class="validation">'+esc(book)+(source?'<br>'+esc(source):'')+'</span>':'')+(observed?'<span class="validation">'+esc(new Date(observed).toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'}))+' PT</span>':'')+'<span class="validation" style="color:'+(gap===null?'#aab3c3':gap>0?'#77d9a1':gap<0?'#ef9a95':'#aab3c3')+'">'+(gap===null?'No ask':(gap>0?'+':gap<0?'−':'')+Math.abs(gap).toFixed(1)+' pp')+'</span>'+(stamp?'<span class="validation" title="'+esc(stamp)+'">'+esc(new Date(stamp).toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'}))+' PT</span>':'')+'</td></tr>';
 }).join('')+'</tbody></table>')(rows);}
function presentedTiers(tiers,presentation,sport,bySeries,closing=false,excluded=new Set()){
 const permitted=x=>!excluded.has(words(x[0]));
 if(bySeries.source)return authorizedCards(tiers.flatMap((t,i)=>[...t.primary,...t.alternatives].flatMap((x,j)=>permitted(x)?[{x:x.slice(0,4),meta:presentation[i][j],seriesMap:bySeries,closed:closing}]:[])),sport,closing);
 const eligible=x=>permitted(x)&&(!closing||catalogQuote(x,sport,bySeries)!==null);
 const availability=catalogAvailability(tiers,sport,bySeries,eligible);
 return tiers.map((t,i)=>{
 const candidates=[...t.primary,...t.alternatives],key=x=>JSON.stringify(x.slice(0,4)),metadata=x=>presentation[i][candidates.findIndex(y=>key(x)===key(y))],positive=x=>{const m=metadata(x),q=catalogQuote(x,sport,bySeries);return permitted(x)&&!!m&&q!==null&&Math.round((100*m[1]-q)*10)>0},rank=xs=>xs.filter(x=>x&&eligible(x)).map(x=>({x,meta:metadata(x)})).filter(r=>r.meta).sort((a,b)=>b.meta[1]-a.meta[1]),selected=rank(availability[i].rows.map(r=>r.alternative||(r.status==='listed'?r.target:null))),prefer=catalogAvailability([t],sport,bySeries,positive)[0],positives=rank(prefer.rows.map(r=>r.alternative||(r.status==='listed'&&positive(r.target)?r.target:null))),other=selected.filter(r=>!positive(r.x)),target=targetsPolicy[t.id],floor=[.95,.85,.8][i],band=['95–99%','85–90%','around 80%'][i],title=t.id.charAt(0).toUpperCase()+t.id.slice(1);
 const table=rows=>tierTable(rows,sport,bySeries,i,closing);
 if(closing){const priced=selected.filter(r=>catalogQuote(r.x,sport,bySeries)!==null);return '<section class="ranked-card"><h2>'+esc(title)+' · '+target+'</h2><p>Archived model estimates · '+priced.length+'/'+target+(bySeries.source?' exact pregame market observations':' exact pregame contracts')+' with historical quote evidence. Recovered comparison, not a record of previously displayed selections.</p>'+(priced.length?table(priced):'<p>No exact pregame catalog quote recovered for this tier.</p>')+'</section>';}
 const open=compareOpenTier(t,presentation[i],sport,bySeries,permitted);
 const rows=open.selected;
 return '<section class="ranked-card"><h2>'+esc(title)+' · '+target+'</h2><p>'+rows.length+'/'+target+(bySeries.source?' exact market observations matched':' exact catalog contracts priced')+' · Target '+band+' individually.</p>'+(rows.length?table(rows):'<p>No exact positive estimate comparison within this tier. Forecasts remain independent.</p>')+'</section>';
 }).join('');
}
// Soccer estimates are precomputed from sports history. No quote enters that calculation.
function soccerPresentation(raw,sport,bySeries,closing=false){
 if(!raw||raw.length>5000||!Object.hasOwn(SOCCER_SERIES,sport))return '';
 let rows;try{rows=JSON.parse(raw)}catch{return ''}
 if(!Array.isArray(rows)||rows.length>22||rows.some(x=>!Array.isArray(x)||x.length!==6||typeof x[0]!=='string'||x[0].length<3||x[0].length>100||!['goals','assists'].includes(x[1])||typeof x[2]!=='string'||!/^\d+$/.test(x[2])||!Number.isFinite(x[3])||x[3]<=1||!Number.isSafeInteger(x[4])||!Number.isSafeInteger(x[5])||x[5]<8||x[4]<0||x[4]>x[5]))return '';
 const selected=bySeries.source?rows:rows.filter(x=>catalogMatch([x[0],x[1],1,'over'],sport,bySeries).status==='listed');
 return '<section class="ranked-card"><h2>Moderate · '+selected.length+(bySeries.source?' independently supported players':' confirmed players')+'</h2><p>'+(bySeries.source?'Independent 1+ goal or assist forecasts; a price is shown only when the exact offered side is verified.':'Only exact catalog-listed 1+ goals or assists; historical form and projected output are sports-only.')+ '</p><table><colgroup><col style="width:6%"><col style="width:57%"><col style="width:22%"><col style="width:15%"></colgroup><thead><tr><th>#</th><th>PLAYER</th><th>OBSERVED</th><th>'+(bySeries.source?'MARKET':'KALSHI')+'</th></tr></thead><tbody>'+selected.map((x,i)=>{const target=[x[0],x[1],1,'over'],price=catalogQuote(target,sport,bySeries),outcome=outcomeView(target,sport,bySeries,closing);return '<tr'+outcome.rowClass+'><td>'+esc(i+1)+'</td><td><div class="person"><span class="face" aria-hidden="true"><img loading="lazy" decoding="async" src="https://a.espncdn.com/i/headshots/soccer/players/full/'+esc(x[2])+'.png" alt=""></span><span><span class="name">'+esc(x[0])+'</span><div class="threshold">1+ '+esc(x[1])+' · expected '+esc(x[3].toFixed(2))+'</div>'+outcome.badge+'</span></div></td><td><span class="estimate">'+esc(x[4])+'/'+esc(x[5])+'</span><span class="validation">Recorded games</span></td><td><span class="quote'+(price===null?' missing':'')+'">'+(price===null?'—':esc(price)+(bySeries.source?'%':'¢'))+'</span></td></tr>'}).join('')+'</tbody></table>'+(!selected.length?'<p>No independently supported exact catalog player contracts found.</p>':'')+'</section>';
}
function targetLabel(x){return x[0]+' · '+(x[3]==='under'?'Under '+x[2]:x[2]+'+')+' '+x[1]}
function availabilityHTML(tiers,sport,bySeries){const a=catalogAvailability(tiers,sport,bySeries);if(!a.length)return '';return '<h2>Final pregame catalog availability</h2><p>Model forecasts remain unchanged. Listed reserves were independently ranked before this catalog check. Availability only; prices never determine the result.</p>'+a.map(t=>'<details open><summary>'+esc(t.id.charAt(0).toUpperCase()+t.id.slice(1))+'</summary>'+(t.rows.length?t.rows.map(r=>'<p><b>'+esc(targetLabel(r.target))+'</b> · '+esc(r.status==='listed'?'exact contract listed':r.status==='not-listed'?'no exact contract found':'coverage unverified')+(r.alternative?'<br>Catalog-listed independent alternative: <b>'+esc(targetLabel(r.alternative))+'</b>':'')+'</p>').join(''):'<p>No independent forecast targets to check.</p>')+'</details>').join('')}
// Read the existing sports-only archive by exact immutable checkpoint.
// No new forecast storage, no input from the catalog, and no user-supplied host.
async function leagueForecastRows(ref,f,index,sport,fetcher,now,authorized=false){
 if(!Array.isArray(ref)||ref.length!==7)return null;
 const [game,id,at,kind,awayId,homeId,excluded]=ref;
 if(typeof game!=='string'||!/^\d{1,16}$/.test(game)||typeof id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(id)||typeof at!=='string'||!Number.isFinite(Date.parse(at))||Date.parse(at)>now||Date.parse(at)>=f.kick||!['predictions','research-predictions'].includes(kind)||typeof awayId!=='string'||typeof homeId!=='string'||!/^\d+$/.test(awayId)||!/^\d+$/.test(homeId)||awayId===homeId||!Array.isArray(excluded)||excluded.length>100||excluded.some(x=>typeof x!=='string'||x.length>100))return null;
 try{
  const url='https://raw.githubusercontent.com/currentscy/Currentscy-Picks/main/research-ledger/matchup-decisions/'+kind+'/'+sport+'/'+game+'.json';
  const res=await fetcher(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});
  if(!res.ok||Number(res.headers.get('content-length')||0)>12000000)return null;
  const records=await res.json();if(!Array.isArray(records))return null;
  const board=records.find(x=>x?.id===id&&x.sport===sport&&String(x.gameId)===game&&Date.parse(x.kickoff)===f.kick&&Date.parse(x.capturedAt)===Date.parse(at)&&String(x.awayId)===awayId&&String(x.homeId)===homeId);
  const B=board?.scriptTiers;if(!B||String(B.gameId)!==game||Date.parse(B.kickoff)!==f.kick||!Array.isArray(B.tiers)||B.tiers.length!==3)return null;
  const result=[[],[],[]],blocked=new Set(excluded.map(words));
  const put=(j,name,player,metric,line,dir,p,valid)=>{
   if(typeof name!=='string'||name.length<3||name.length>100||blocked.has(words(name))||!/^\d+$/.test(String(player))||!Object.hasOwn(METRIC_SERIES[sport],metric)||!Number.isSafeInteger(line)||line<1||line>10000||!['over','under'].includes(dir)||(authorized?(!Number.isFinite(p)||p<.5||p>1):!tierBand(p,j)))return;
   result[j].push([index,name,metric,line,dir,String(player),p,valid]);
  };
  for(let j=0;j<3;j++)for(const x of [...(B.tiers[j].legs||[]),...(B.tiers[j].reserves||[])])if([awayId,homeId].includes(String(x.teamId)))put(j,x.name,x.playerId,x.metric,x.line,x.direction,x.modelProbability,x.validationStatus==='prospectively evaluated model'?1:0);
  for(const g of B.displayLadder||[]){if(!Array.isArray(g)||g.length!==4||typeof g[3]!=='string')continue;for(const item of g[3].split('~')){const n=item.split('.').map(q=>parseInt(q,36));if(n.length!==7||!n.every(Number.isSafeInteger)||![0,1].includes(n[1])||![0,1].includes(n[3]))continue;for(let j=0;j<3;j++)if(authorized||n[4+j]>0)put(j,g[0],g[1],g[2],n[0],n[1]?'under':'over',n[2]/10000,n[3])}}
  return result;
 }catch{return null}
}
async function leagueCatalog(u,sport,ctx,{fetcher,cache,clock,db,authorizedLoader}){
 const now=clock(),raw=u.searchParams.get('slate');let slate;try{if(!raw||raw.length>16000)throw Error('size');if(raw.startsWith('z.')){if(!/^z\.[A-Za-z0-9_-]+$/.test(raw))throw Error('encoding');const bytes=Uint8Array.from(atob(raw.slice(2).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)),reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();let parts=[],size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>200000){await reader.cancel();throw Error('size')}parts.push(value)}slate=JSON.parse(await new Blob(parts).text())}else slate=JSON.parse(raw)}catch{return page('<p>Invalid league forecast.</p>',400)}
 if(!['nfl','nba'].includes(sport)||raw.length>16000||[...u.searchParams.keys()].sort().join(',')!=='slate,sport'||!Array.isArray(slate?.fixtures)||slate.fixtures.length<1||slate.fixtures.length>16||!Array.isArray(slate.tiers)||slate.tiers.length!==3)return page('<p>Invalid league forecast.</p>',400);
 const fixtures=slate.fixtures.map(f=>Array.isArray(f)&&f.length===3&&typeof f[0]==='string'&&typeof f[1]==='string'&&/^[A-Z]{2,4}$/.test(f[0])&&/^[A-Z]{2,4}$/.test(f[1])&&f[0]!==f[1]&&typeof f[2]==='string'&&Number.isFinite(Date.parse(f[2]))&&Date.parse(f[2])<=now+8*86400000&&Date.parse(f[2])>=now-2*86400000?{away:catalogTeam(sport,f[0]),home:catalogTeam(sport,f[1]),kick:Date.parse(f[2]),map:new Map()}:null);
 if(fixtures.some(f=>!f||f.away===f.home)||new Set(fixtures.map(f=>[f.away,f.home,f.kick].join(':'))).size!==fixtures.length||slate.tiers.some((xs,i)=>!Array.isArray(xs)||xs.length>[32,24,16][i]||xs.some(x=>!Array.isArray(x)||x.length!==8||!Number.isSafeInteger(x[0])||!fixtures[x[0]]||typeof x[1]!=='string'||x[1].length<3||x[1].length>100||!Object.hasOwn(METRIC_SERIES[sport],x[2])||!Number.isSafeInteger(x[3])||x[3]<1||x[3]>10000||!['over','under'].includes(x[4])||typeof x[5]!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(x[5])||!Number.isFinite(x[6])||x[6]<0||x[6]>1||![0,1].includes(x[7]))))return page('<p>Invalid league forecast.</p>',400);
 if(slate.groups!==undefined){
  if(!Array.isArray(slate.groups)||slate.groups.length!==fixtures.length)return page('<p>Invalid forecast ladder.</p>',400);
  for(const [i,groups] of slate.groups.entries()){
   if(!Array.isArray(groups)||groups.length>100)return page('<p>Invalid forecast ladder.</p>',400);
   let count=0;for(const g of groups){
    if(!Array.isArray(g)||g.length!==4||typeof g[0]!=='string'||g[0].length<3||g[0].length>100||typeof g[1]!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(g[1])||!Object.hasOwn(METRIC_SERIES[sport],g[2])||typeof g[3]!=='string')return page('<p>Invalid forecast ladder.</p>',400);
    for(const item of g[3].split('~')){const n=item.split('.');if(++count>700||n.length!==7||n.some(q=>!/^([0-9a-z]+)$/.test(q)))return page('<p>Invalid forecast ladder.</p>',400);const [line,dir,p,valid,...masks]=n.map(q=>parseInt(q,36));if(!Number.isSafeInteger(line)||line<1||line>10000||![0,1].includes(dir)||p<5000||p>10000||![0,1].includes(valid)||masks.some((m,j)=>m<0||m>=(1<<[10,5,3][j])))return page('<p>Invalid forecast ladder.</p>',400);
     for(let j=0;j<3;j++)if(authorizedLoader||masks[j])slate.tiers[j].push([i,g[0],g[2],line,dir?'under':'over',g[1],p/10000,valid]);
    }
   }
  }
 }
 let missingRefs=0;
 if(slate.refs!==undefined){
  if(!Array.isArray(slate.refs)||slate.refs.length!==fixtures.length||slate.tiers.some(x=>x.length)||slate.groups!==undefined)return page('<p>Invalid league forecast references.</p>',400);
  for(let k=0;k<fixtures.length;k+=3){
   const batch=await Promise.all(fixtures.slice(k,k+3).map((f,n)=>leagueForecastRows(slate.refs[k+n],f,k+n,sport,fetcher,now,!!authorizedLoader)));
   for(const sets of batch){if(!sets){missingRefs++;continue}for(let j=0;j<3;j++)slate.tiers[j].push(...sets[j])}
  }
 }
 if(authorizedLoader&&slate.tiers.some(xs=>xs.length)){for(const [i,f] of fixtures.entries())f.marketTargets=slate.tiers.map(xs=>xs.filter(x=>x[0]===i).map(x=>x.slice(1,5)));const maps=await authorizedLoader(fixtures,sport,{ctx,origin:u.origin,cache,clock,seriesByMetric:METRIC_SERIES[sport]});for(let i=0;i<fixtures.length;i++)fixtures[i].map=maps[i];}
 else if(!authorizedLoader){
 const series=[...new Set(slate.tiers.flat().map(x=>METRIC_SERIES[sport][x[2]]))];
 const open=fixtures.some(f=>f.kick>now),results=new Map();
 if(open)await Promise.all(series.map(async s=>{try{results.set(s,await seriesEvents(s,ctx,{fetcher,cache,clock,origin:u.origin}))}catch{}}));
 if(fixtures.some(f=>f.kick<=now)&&db)try{await db.prepare(snapshotSchema).run();await db.prepare(outcomeSchema).run()}catch{}
 const closedJobs=[];
 for(const [i,f] of fixtures.entries()){
  const needed=new Set(slate.tiers.flat().filter(x=>x[0]===i).map(x=>METRIC_SERIES[sport][x[2]])),token=dateToken(f.kick);
  for(const s of needed){if(f.kick>now){const r=results.get(s);if(r)f.map.set(s,{rows:catalogRows(r.events,s,token,f.away,f.home,clock()),partial:r.partial})}
  else closedJobs.push(async()=>{try{const r=await closingSeries(s,token,f.away,f.home,f.kick,{fetcher,clock,db});f.map.set(s,{rows:r.rows,partial:r.partial})}catch{}})}
 }
 for(let i=0;i<closedJobs.length;i+=6)await Promise.all(closedJobs.slice(i,i+6).map(job=>job()));
 }
 if(authorizedLoader){
 const candidates=slate.tiers.flat().map(r=>{const f=fixtures[r[0]];return {x:r.slice(1,5),meta:r.slice(5),fixture:f.away+' @ '+f.home,fixtureIndex:r[0],seriesMap:f.map,closed:f.kick<=now}});
 return page((missingRefs?'<p>'+missingRefs+' matchup forecast archive(s) unavailable; this is a partial league comparison.</p>':'')+authorizedCards(candidates,sport,false,true)+'<p>Engine estimates are independent and unvalidated unless marked evaluated. Differences are estimates minus observed market-implied probability, before fees; they are not established true probabilities. No prices are invented.</p>');
 }
 const usedContracts=new Set();
 const cards=slate.tiers.map((xs,i)=>{const target=[10,5,3][i],title=['Conservative','Moderate','Aggressive'][i],band=['95–99%','85–90%','around 80%'][i],seen=new Set(),rows=[],available=[];
 for(const r of xs){const f=fixtures[r[0]],x=r.slice(1,5),meta=r.slice(5),q=catalogQuote(x,sport,f.map),contract=[r[0],meta[0],x[1],x[2],x[3]].join(':');if(q===null||!tierBand(meta[1],i)||gapValue(meta[1],q)<=0||seen.has(contract)||usedContracts.has(contract))continue;
 seen.add(contract);available.push({x,meta,contract,gap:gapValue(meta[1],q),fixture:f.away+' @ '+f.home,fixtureIndex:r[0],seriesMap:f.map,closed:f.kick<=now});
 }
 available.sort(comparisonOrder);
 const samePerson=(a,b)=>a.meta[0]===b.meta[0]||words(a.x[0])===words(b.x[0]);
 for(const allowRepeat of [false,true])for(const r of available){if(rows.length>=target)break;if(usedContracts.has(r.contract)||!allowRepeat&&rows.some(z=>samePerson(z,r))||rows.filter(z=>samePerson(z,r)).length>=2||rows.some(z=>samePerson(z,r)&&metricOverlap(z.x[1],r.x[1])))continue;usedContracts.add(r.contract);rows.push(r)}
 rows.sort(comparisonOrder);
 return '<section class="ranked-card"><h2>'+title+' · '+target+'</h2><p>'+rows.length+'/'+target+(authorizedLoader?' exact market observations matched':' exact catalog contracts priced')+' · positive estimate comparisons only · Target '+band+' individually.</p>'+(rows.length?tierTable(rows,sport,null,i):'<p>No exact positive estimate comparison within this tier.</p>')+'</section>';
 }).join('');
 return page((missingRefs?'<p>'+missingRefs+' matchup forecast archive(s) unavailable; this is a partial league comparison.</p>':'')+cards+'<p>Engine estimates are independent and unvalidated unless marked evaluated. Differences are estimate minus observed market-implied probability, before fees; they are not established true probabilities. No prices are invented.</p>');
}

export async function playerMarketCatalog(request,ctx,{fetcher=fetch,cache=globalThis.caches?.default,clock=Date.now,db=null,authorizedLoader=null}={}){
 const u=new URL(request.url),sport=u.searchParams.get('sport'),away=catalogTeam(sport,u.searchParams.get('away')),home=catalogTeam(sport,u.searchParams.get('home')),kick=Date.parse(u.searchParams.get('kickoff')),series=SERIES[sport],now=clock();
 if(request.method!=='GET')return page('<p>Read-only catalog.</p>',405);
 if(u.searchParams.has('slate'))return leagueCatalog(u,sport,ctx,{fetcher,cache,clock,db,authorizedLoader});
 if(!Object.hasOwn(SERIES,sport)||!series||!away||!home||!/^[A-Z]{2,4}$/.test(away)||!/^[A-Z]{2,4}$/.test(home)||away===home||!Number.isFinite(kick)||kick>now+8*86400000||[...u.searchParams.keys()].some(k=>!['sport','away','home','kickoff','targets','presentation','soccerPresentation','ladder','excluded'].includes(k))||[...u.searchParams.keys()].length!==new Set(u.searchParams.keys()).size)return page('<p>Matchup identity unavailable for this catalog.</p>',400);
 const closing=kick<=now;
 if(authorizedLoader){
  const baseTargets=parseTargets(u.searchParams.get('targets'),sport),basePresentation=parsePresentation(u.searchParams.get('presentation'),baseTargets),{tiers:targets,presentation}=expandLadder(u.searchParams.get('ladder'),baseTargets,basePresentation,sport,true);
  const soccerRaw=u.searchParams.get('soccerPresentation');const bySeries=(soccerRaw||presentation&&targets.some(t=>t.primary.length||t.alternatives.length))&&kick>=now-2*86400000?(await authorizedLoader([{away,home,kick,marketTargets:targets?.map(t=>[...t.primary,...t.alternatives])}],sport,{ctx,origin:u.origin,cache,clock,seriesByMetric:METRIC_SERIES[sport]}))[0]:new Map();bySeries.source='Authorized market';
  let excluded=new Set();try{const names=JSON.parse(u.searchParams.get('excluded')||'[]');if(Array.isArray(names)&&names.length<=100&&names.every(n=>typeof n==='string'&&n.length<=100))excluded=new Set(names.map(words))}catch{}
  const ranked=soccerRaw?soccerPresentation(soccerRaw,sport,bySeries,closing):presentation?presentedTiers(targets,presentation,sport,bySeries,closing,excluded):'';
  return page((closing?'<h2>Pregame player catalog closed · licensed closing observations</h2>':'')+ranked+'<p>SportsGameOdds / The Odds API · market-implied percentages for exact offered thresholds. Bookmaker and observed timestamp shown when available. Estimates originate independently; no wager placement or combined probability. '+(closing?'Provider-reported closing line, not a current price.':'Prices may change.')+'</p>'+(!ranked?'<p>Independent forecast targets or exact authorized market observations not available.</p>':''));
 }
 if(closing&&db)try{await db.prepare(snapshotSchema).run();await db.prepare(outcomeSchema).run()}catch{}
 const token=dateToken(kick,Object.hasOwn(SOCCER_SERIES,sport)?'UTC':'America/Los_Angeles'),entries=Object.entries(series),results=await Promise.allSettled(entries.map(([s])=>closing?closingSeries(s,token,away,home,kick,{fetcher,clock,db}):seriesEvents(s,ctx,{fetcher,cache,clock,origin:u.origin})));
 let sections='',count=0,missing=0;const bySeries=new Map();for(let i=0;i<entries.length;i++){const [s,label]=entries[i],r=results[i];if(r.status!=='fulfilled'){missing++;continue}if(r.value.partial)missing++;const rows=closing?r.value.rows:catalogRows(r.value.events,s,token,away,home,clock());bySeries.set(s,{rows,partial:r.value.partial});if(!rows.length)continue;count+=rows.length;sections+='<details open><summary>'+esc(label)+' · '+rows.length+'</summary><table><thead><tr><th>Published contract</th><th>YES ask</th><th>NO ask</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.label)+(closing&&x.asOf?'<br><small>'+esc(x.asOf)+'</small>':'')+'</td><td>'+(x.yes===null?'—':esc(x.yes)+'¢')+'</td><td>'+(x.no===null?'—':esc(x.no)+'¢')+'</td></tr>').join('')+'</tbody></table></details>'}
 let excluded=new Set();try{const names=JSON.parse(u.searchParams.get('excluded')||'[]');if(Array.isArray(names)&&names.length<=100&&names.every(n=>typeof n==='string'&&n.length<=100))excluded=new Set(names.map(words))}catch{}
 const baseTargets=parseTargets(u.searchParams.get('targets'),sport),basePresentation=parsePresentation(u.searchParams.get('presentation'),baseTargets),{tiers:targets,presentation}=expandLadder(u.searchParams.get('ladder'),baseTargets,basePresentation,sport),ranked=Object.hasOwn(SOCCER_SERIES,sport)?soccerPresentation(u.searchParams.get('soccerPresentation'),sport,bySeries,closing):presentation?presentedTiers(targets,presentation,sport,bySeries,closing,excluded):'',availability=!ranked&&!closing&&kick-now<=2*3600000?availabilityHTML(targets,sport,bySeries):'';
 if(closing)return page('<h2>Pregame player catalog closed · closing snapshot</h2><p>Last available complete one-minute quote strictly before scheduled start '+esc(new Date(kick).toISOString())+'. YES ask and NO ask (100¢ minus historical YES bid); not a settlement or current live price. Green HIT / red MISS uses the exact finalized Kalshi contract result; pending results stay neutral.</p>'+ranked+(ranked?'<details><summary>Full historical read-only catalog</summary>':'')+(count?sections:'<p>No verified pregame quotes could be recovered.</p>')+(missing?'<p>Some historical series unavailable or incomplete.</p>':'')+(ranked?'</details>':''));
 return page(ranked+(ranked?'<p>Kalshi column: exact public ask for a confirmed listed threshold; — means ask unavailable. No market input to the engine.</p><details><summary>Full read-only catalog and availability</summary>':'')+availability+'<h2>Kalshi · read-only catalog</h2><p>'+esc(away)+' vs '+esc(home)+' · public asks, not model probabilities. No ranking or recommendation.</p>'+(count?sections:'<p>No exact open player contracts found in the supported series.</p>')+(missing?'<p>Some series unavailable or incomplete; coverage is not guaranteed.</p>':'')+'<p>Checked '+esc(new Date(clock()).toISOString())+' · quotes may change.</p>'+(ranked?'</details>':''));
}
