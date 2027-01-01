// Licensed odds sources are exclusively market-observation inputs, never forecasts.
import {outboundFetch,transportSignal} from './provider-transport.mjs';
const SGO='https://api.sportsgameodds.com/v2',ODDS='https://api.the-odds-api.com/v4';
export const SOURCE_REVISION='authorized-market-sources-v3';
const LEAGUES={nfl:'NFL',nba:'NBA',nhl:'NHL',mlb:'MLB',ncaaf:'NCAAF',ncaab:'NCAAB','soccer:eng.1':'EPL','soccer:uefa.champions':'UCL','soccer:usa.1':'MLS'};
const ODDS_SPORT={nfl:'americanfootball_nfl',nba:'basketball_nba',nhl:'icehockey_nhl',mlb:'baseball_mlb',ncaaf:'americanfootball_ncaaf',ncaab:'basketball_ncaab','soccer:eng.1':'soccer_epl','soccer:uefa.champions':'soccer_uefa_champs_league','soccer:usa.1':'soccer_usa_mls'};
const SGO_METRICS={'soccer:eng.1':{points:'goals',assists:'assists'},'soccer:uefa.champions':{points:'goals',assists:'assists'},nfl:{passing_yards:'passYds',passing_completions:'passCmp',rushing_yards:'rushYds',receiving_yards:'recYds',receiving_receptions:'receptions'},nba:{points:'pts',rebounds:'reb',assists:'ast',threePointersMade:'threes','points+rebounds+assists':'pra'}};
const ODDS_METRICS={nfl:{player_pass_yds:'passYds',player_pass_completions:'passCmp',player_rush_yds:'rushYds',player_reception_yds:'recYds',player_receptions:'receptions'},nba:{player_points:'pts',player_rebounds:'reb',player_assists:'ast',player_threes:'threes',player_points_rebounds_assists:'pra'}};
const num=x=>typeof x==='number'?x:typeof x==='string'&&/^[+-]?\d+(?:\.\d+)?$/.test(x)?Number(x):NaN;
export function americanProbability(value){const n=num(value);return Number.isFinite(n)&&Math.abs(n)>=100?(n<0?-n/(-n+100):100/(n+100)):null;}
// For integer-valued sports stats, only no-push half-lines exactly represent both 4+ and under 4.
export function exactThreshold(v){const n=num(v);return n>=0.5&&n<=9999.5&&Number.isInteger(n-.5)?n+.5:null;}
const normalized=x=>String(x??'').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const harmlessBook=x=>/^[a-z0-9_-]{1,40}$/i.test(x)&&!/(kalshi|polymarket)/i.test(x);
const teamAlias=(sport,x)=>({nfl:{JAX:'JAC',WSH:'WAS'},nba:{SA:'SAS',WSH:'WAS',UTAH:'UTA',NY:'NYK',NO:'NOP',GS:'GSW'},'soccer:eng.1':{BHA:'BRI',MAN:'MUN',LIV:'LFC',CHE:'CFC',MNC:'MCI'}}[sport]?.[x]||x);
const unavailable=p=>['ir','out','inactive','suspended','doubtful','pup','nfi','injured reserve'].includes(String(p?.status||'').toLowerCase());
const memberName=p=>typeof p?.name==='string'?p.name:p?.names?.display||p?.name?.display||(p?.firstName&&p?.lastName?`${p.firstName} ${p.lastName}`:null);
function blockedPlayerNames(e){
 const blocked=new Set(),ids=new Map();
 for(const p of Object.values(e.players||{})){const name=normalized(memberName(p));if(!name)continue;if(unavailable(p))blocked.add(name);if(!ids.has(name))ids.set(name,new Set());ids.get(name).add(p.playerID);}
 for(const [name,values] of ids)if(values.size>1)blocked.add(name);
 return [...blocked];
}
export function matchSGOFixture(events,sport,{away,home,kick}){
 const candidates=(Array.isArray(events)?events:[]).filter(e=>e?.leagueID===LEAGUES[sport]&&e.type==='match'&&!e.status?.cancelled&&Date.parse(e.status?.startsAt)===kick&&teamAlias(sport,e.teams?.away?.names?.short)===teamAlias(sport,away)&&teamAlias(sport,e.teams?.home?.names?.short)===teamAlias(sport,home)&&e.teams?.away?.teamID&&e.teams?.home?.teamID&&e.teams.away.teamID!==e.teams.home.teamID);
 return candidates.length===1?candidates[0]:null;
}
export function normalizeSGOPlayerQuotes(event,sport,{now=Date.now(),closing=false}={}){
 if(!event||event.leagueID!==LEAGUES[sport]||event.status?.cancelled||!event.eventID||!SGO_METRICS[sport])return [];
 const kick=Date.parse(event.status?.startsAt);if(!Number.isFinite(kick)||(!closing&&(now>=kick||event.status?.started||event.status?.ended))||(closing&&now<kick))return [];
 const ids=new Set([event.teams?.away?.teamID,event.teams?.home?.teamID].filter(Boolean)),out=new Map();
 for(const [key,o] of Object.entries(event.odds||{})){
  const metric=SGO_METRICS[sport][o?.statID],player=event.players?.[o?.statEntityID],name=memberName(player);
  if(!Object.hasOwn(SGO_METRICS[sport],o?.statID)||!metric||!player||(!closing&&unavailable(player))||player.playerID!==o.statEntityID||!ids.has(player.teamID)||!name||!normalized(name).includes(' ')||o.oddID!==key||o.periodID!=='game'||o.betTypeID!=='ou'||!['over','under'].includes(o.sideID)||o.cancelled||(!closing&&(o.started||o.ended)))continue;
  for(const [book,b] of Object.entries(o.byBookmaker||{})){
   if(!harmlessBook(book))continue;const lines=closing?[b]:[b,...(Array.isArray(b.altLines)?b.altLines:[])];
   for(const l of lines){if(!l||(!closing&&(l.available??b.available)!==true))continue;
    const line=exactThreshold(closing?l.closeOverUnder:l.overUnder),implied=americanProbability(closing?l.closeOdds:l.odds),at=Date.parse(l.lastUpdatedAt??b.lastUpdatedAt);
    if(line===null||implied===null||!closing&&(!Number.isFinite(at)||at>now||at>=kick||now-at>45*60000))continue;
    const row={source:'SportsGameOdds',book,eventId:event.eventID,playerId:player.playerID,teamId:player.teamID,name,metric,line,direction:o.sideID,implied,asOf:closing?null:new Date(at).toISOString(),closing,actual:event.status?.finalized===true&&Number.isFinite(num(o.score))&&(num(o.score)!==0||event.results?.game?.[player.playerID]?.played===1)?num(o.score):null};
    const id=[row.playerId,row.metric,row.line,row.direction,book].join('|'),prior=out.get(id);if(!out.has(id))out.set(id,row);else if(prior?.implied!==row.implied)out.set(id,null);
   }
  }
 }
 return [...out.values()].filter(Boolean);
}
export function normalizeOddsApiPlayerQuotes(event,sport,{now=Date.now()}={}){
 const kick=Date.parse(event?.commence_time);if(!event?.id||event.sport_key!==ODDS_SPORT[sport]||!Number.isFinite(kick)||now>=kick||!ODDS_METRICS[sport])return [];
 const out=new Map();for(const b of event.bookmakers||[]){if(!harmlessBook(b.key))continue;for(const m of b.markets||[]){const metric=ODDS_METRICS[sport][String(m.key).replace(/_alternate$/,'')];if(!Object.hasOwn(ODDS_METRICS[sport],String(m.key).replace(/_alternate$/,''))||!metric)continue;
 const at=Date.parse(m.last_update||b.last_update);if(!Number.isFinite(at)||at>now||at>=kick||now-at>45*60000)continue;
 for(const o of m.outcomes||[]){const line=exactThreshold(o.point),implied=americanProbability(o.price),direction=String(o.name).toLowerCase();if(line===null||implied===null||!['over','under'].includes(direction)||!normalized(o.description).includes(' '))continue;
 const row={source:'The Odds API',book:b.key,eventId:event.id,name:o.description,metric,line,direction,implied,asOf:new Date(at).toISOString(),closing:false,actual:null};const key=[normalized(row.name),metric,line,direction,b.key].join('|');if(!out.has(key))out.set(key,row);else if(out.get(key)?.implied!==implied)out.set(key,null);
 }}}
 return [...out.values()].filter(Boolean);
}
export async function fetchSGOEvents(apiKey,sport,{startsAfter,startsBefore,limit=25,cursor,fetcher=outboundFetch}={}){
 if(!apiKey||!LEAGUES[sport])throw Error('unsupported or not configured');const url=new URL(SGO+'/events');url.search=new URLSearchParams({leagueID:LEAGUES[sport],type:'match',startsAfter,startsBefore,limit:String(limit),includeOpposingOdds:'true',includeAltLines:'true',includeOpenCloseOdds:'true',expandResults:'true',...(cursor?{cursor}:{})});
 const r=await fetcher(url.href,{headers:{'x-api-key':apiKey,Accept:'application/json'},signal:transportSignal(12000),redirect:'error'});if(!r.ok)return {ok:false,status:r.status,events:[]};const body=await r.json();if(body?.success!==true||!Array.isArray(body.data))return {ok:false,status:502,events:[]};return {ok:true,events:body.data.filter(e=>e.leagueID===LEAGUES[sport]),cursor:typeof body.nextCursor==='string'?body.nextCursor:null,limited:!!body.notice};
}
export async function checkOddsProviders(request,env,{fetcher=outboundFetch,clock=Date.now}={}){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(!env.NFL_DIAGNOSTIC_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.NFL_DIAGNOSTIC_TOKEN)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 const u=new URL(request.url),sport=u.searchParams.get('sport')||'nba',provider=u.searchParams.get('provider')||'sportsgameodds',now=clock();if(!LEAGUES[sport]||!['sportsgameodds','odds-api'].includes(provider))return reply({ok:false,error:'unsupported'},400);
 try{
  if(provider==='sportsgameodds'){
   if(!env.SPORTSGAMEODDS_API_KEY)return reply({ok:false,error:'missing-secret'},503);
   const r=await fetchSGOEvents(env.SPORTSGAMEODDS_API_KEY,sport,{startsAfter:new Date(now).toISOString(),startsBefore:new Date(now+3*86400000).toISOString(),limit:1,fetcher});if(!r.ok)return reply({ok:false,provider,upstreamStatus:r.status},502);
   const e=r.events[0],quotes=normalizeSGOPlayerQuotes(e,sport,{now});return reply({ok:true,revision:SOURCE_REVISION,provider,sport,events:r.events.length,playerSides:quotes.length,players:new Set(quotes.map(x=>x.playerId)).size,metrics:[...new Set(quotes.map(x=>x.metric))].sort(),marketTypes:[...new Set(Object.values(e?.odds||{}).map(x=>x.betTypeID).filter(x=>['ml','sp','ou','ml3way'].includes(x)))].sort(),limited:r.limited});
  }
  if(!env.ODDS_API_KEY)return reply({ok:false,error:'missing-secret'},503);
  // Sports discovery costs zero usage credits, and returns no prices.
  const url=new URL(ODDS+'/sports');url.searchParams.set('apiKey',env.ODDS_API_KEY);const r=await fetcher(url.href,{headers:{Accept:'application/json'},signal:transportSignal(10000),redirect:'error'});if(!r.ok)return reply({ok:false,provider,upstreamStatus:r.status},502);const data=await r.json();if(!Array.isArray(data))return reply({ok:false,error:'invalid-schema'},502);
  return reply({ok:true,revision:SOURCE_REVISION,provider,activeSports:data.filter(x=>x.active===true).length,sportAvailable:data.some(x=>x.key===ODDS_SPORT[sport]&&x.active===true)});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}
// Market observations use a distinct cache and never enter forecasting code.
const inFlight=new Map();
function gameObservation(e,sport,now){
 const kick=Date.parse(e.status?.startsAt);
 if(e.status?.cancelled||e.status?.ended||e.status?.started||!Number.isFinite(kick)||kick<=now)return null;
 const wanted=sport.startsWith('soccer:')?['away','home','draw']:['away','home'],books=new Map();
 for(const [id,o] of Object.entries(e.odds||{})){
  if(o?.oddID!==id||o.periodID!=='game'||o.statID!=='points'||!['ml','ml3way'].includes(o.betTypeID)||!wanted.includes(o.sideID)||o.started||o.ended)continue;
  if(o.statEntityID!==o.sideID&&o.statEntityID!=='all')continue;
  for(const [book,b] of Object.entries(o.byBookmaker||{})){
   const v=americanProbability(b.odds),t=Date.parse(b.lastUpdatedAt);
   if(!harmlessBook(book)||b.available!==true||v===null||!Number.isFinite(t)||t>now||t>=kick||now-t>45*60000)continue;
   if(!books.has(book))books.set(book,{});const row=books.get(book);
   if(row[o.sideID]&&row[o.sideID].v!==v)row[o.sideID]={conflict:true};else if(!row[o.sideID])row[o.sideID]={v,t};
  }
 }
 const valid=[...books].filter(([,r])=>wanted.every(k=>Number.isFinite(r[k]?.v))&&Object.values(r).reduce((a,b)=>a+b.v,0)>=.95&&Object.values(r).reduce((a,b)=>a+b.v,0)<=1.4);
 const selected=valid.sort((a,b)=>Math.min(...Object.values(b[1]).map(x=>x.t))-Math.min(...Object.values(a[1]).map(x=>x.t))||a[0].localeCompare(b[0]))[0];
 if(!selected)return null;const [book,r]=selected,values=Object.fromEntries(wanted.map(k=>[k,r[k].v])),sum=Object.values(values).reduce((a,b)=>a+b,0);
 const quote=(type,entity,side,key)=>{
  const o=Object.values(e.odds||{}).filter(x=>x.statID==='points'&&x.periodID==='game'&&x.betTypeID===type&&x.statEntityID===entity&&x.sideID===side&&!x.started&&!x.ended);
  if(o.length!==1)return null;const b=o[0].byBookmaker?.[book],t=Date.parse(b?.lastUpdatedAt),line=num(b?.[key]),implied=americanProbability(b?.odds);
  return b?.available===true&&Number.isFinite(line)&&implied!==null&&t<=now&&t<kick&&now-t<=45*60000?{line,implied}:null;
 };
 const homeSpread=quote('sp','home','home','spread'),awaySpread=quote('sp','away','away','spread'),over=quote('ou','all','over','overUnder'),under=quote('ou','all','under','overUnder');
 const spread=homeSpread&&awaySpread&&homeSpread.line===-awaySpread.line?{home:homeSpread.line,away:awaySpread.line}:null,total=over&&under&&over.line===under.line?over.line:null;
 return {source:'SportsGameOdds',book,spread,total,observedAt:new Date(Math.min(...wanted.map(k=>r[k].t))).toISOString(),values:Object.fromEntries(wanted.map(k=>[k,values[k]/sum]))};
}
async function loadDay(day,sport,{apiKey,ctx,origin,cache,fetcher,now}){
 if(!apiKey||!LEAGUES[sport])return null;const start=Date.parse(day+'T00:00:00Z'),id=sport+'|'+day,key=new Request(origin+'/__private_sgo_view_cache_v3?league='+encodeURIComponent(sport)+'&day='+day);
 try{const saved=cache&&await cache.match(key);if(saved){const v=await saved.json();if(v.at<=now&&now-v.at<=600000&&Array.isArray(v.events)&&v.events.every(e=>(Date.parse(e.status.startsAt)<=v.at)===(Date.parse(e.status.startsAt)<=now)))return v;}}catch{}
 if(inFlight.has(id))return inFlight.get(id);
 const pending=(async()=>{let events=[],cursor=null,limited=false,complete=false;
  try{for(let page=0;page<2;page++){const r=await fetchSGOEvents(apiKey,sport,{startsAfter:new Date(start-1).toISOString(),startsBefore:new Date(start+86400000).toISOString(),limit:25,cursor,fetcher});if(!r.ok)break;events.push(...r.events);limited||=r.limited;if(!r.cursor){complete=true;break;}if(r.cursor===cursor)break;cursor=r.cursor;}}catch{}
  if(!complete)return null;
  const payload={at:now,limited,events:events.map(e=>({eventID:e.eventID,leagueID:e.leagueID,type:e.type,status:{startsAt:e.status?.startsAt,cancelled:e.status?.cancelled},teams:{away:{teamID:e.teams?.away?.teamID,names:e.teams?.away?.names},home:{teamID:e.teams?.home?.teamID,names:e.teams?.home?.names}},blockedNames:blockedPlayerNames(e),rows:normalizeSGOPlayerQuotes(e,sport,{now,closing:Date.parse(e.status?.startsAt)<=now}),card:gameObservation(e,sport,now)}))};
  if(cache)try{await cache.put(key,Response.json(payload,{headers:{'Cache-Control':'public, max-age=600'}}))}catch{}
  return payload;
 })();inFlight.set(id,pending);try{return await pending}finally{inFlight.delete(id)}
}
// The secondary provider is a bounded fallback: globally reserve at most one
// 5-market request per league per UTC day (<=310 credits in a 31-day month).
// A failed request still consumes the reservation; no retry loops or paid upgrades.
async function reserveFallback(db,sport,now){
 if(!db||!ODDS_METRICS[sport])return false;
 const day=new Date(now).toISOString().slice(0,10);
 try{
  await db.prepare('CREATE TABLE IF NOT EXISTS authorized_odds_budget(day TEXT NOT NULL,sport TEXT NOT NULL,PRIMARY KEY(day,sport))').run();
  const r=await db.prepare('INSERT OR IGNORE INTO authorized_odds_budget(day,sport) VALUES (?,?)').bind(day,sport).run();
  await db.prepare('DELETE FROM authorized_odds_budget WHERE day < ?').bind(new Date(now-35*86400000).toISOString().slice(0,10)).run();
  return r.meta?.changes===1;
 }catch{return false}
}
const NFL_NAMES={ARI:'Arizona Cardinals',ATL:'Atlanta Falcons',BAL:'Baltimore Ravens',BUF:'Buffalo Bills',CAR:'Carolina Panthers',CHI:'Chicago Bears',CIN:'Cincinnati Bengals',CLE:'Cleveland Browns',DAL:'Dallas Cowboys',DEN:'Denver Broncos',DET:'Detroit Lions',GB:'Green Bay Packers',HOU:'Houston Texans',IND:'Indianapolis Colts',JAC:'Jacksonville Jaguars',KC:'Kansas City Chiefs',LV:'Las Vegas Raiders',LAC:'Los Angeles Chargers',LAR:'Los Angeles Rams',MIA:'Miami Dolphins',MIN:'Minnesota Vikings',NE:'New England Patriots',NO:'New Orleans Saints',NYG:'New York Giants',NYJ:'New York Jets',PHI:'Philadelphia Eagles',PIT:'Pittsburgh Steelers',SEA:'Seattle Seahawks',SF:'San Francisco 49ers',TB:'Tampa Bay Buccaneers',TEN:'Tennessee Titans',WAS:'Washington Commanders'};
const NBA_NAMES={ATL:'Atlanta Hawks',BOS:'Boston Celtics',BKN:'Brooklyn Nets',CHA:'Charlotte Hornets',CHI:'Chicago Bulls',CLE:'Cleveland Cavaliers',DAL:'Dallas Mavericks',DEN:'Denver Nuggets',DET:'Detroit Pistons',GSW:'Golden State Warriors',HOU:'Houston Rockets',IND:'Indiana Pacers',LAC:'Los Angeles Clippers',LAL:'Los Angeles Lakers',MEM:'Memphis Grizzlies',MIA:'Miami Heat',MIL:'Milwaukee Bucks',MIN:'Minnesota Timberwolves',NOP:'New Orleans Pelicans',NYK:'New York Knicks',OKC:'Oklahoma City Thunder',ORL:'Orlando Magic',PHI:'Philadelphia 76ers',PHX:'Phoenix Suns',POR:'Portland Trail Blazers',SAC:'Sacramento Kings',SAS:'San Antonio Spurs',TOR:'Toronto Raptors',UTA:'Utah Jazz',WAS:'Washington Wizards'};
export function matchOddsFixture(events,sport,f){
 const names=sport==='nfl'?NFL_NAMES:sport==='nba'?NBA_NAMES:null;
 const away=names?.[teamAlias(sport,f.away)],home=names?.[teamAlias(sport,f.home)];
 if(!away||!home)return null;
 const matches=(Array.isArray(events)?events:[]).filter(e=>e.sport_key===ODDS_SPORT[sport]&&Date.parse(e.commence_time)===f.kick&&normalized(e.away_team)===normalized(away)&&normalized(e.home_team)===normalized(home)&&/^[a-zA-Z0-9_-]{1,80}$/.test(e.id||''));
 return matches.length===1?matches[0]:null;
}
async function fallbackRows(f,sport,{oddsKey,db,cache,origin,fetcher,now}){
 if(!oddsKey||!ODDS_METRICS[sport]||f.kick<=now||f.kick>now+3*86400000)return [];
 const key=new Request(origin+'/__private_odds_fallback_v1?sport='+sport+'&away='+f.away+'&home='+f.home+'&kick='+f.kick);
 try{const saved=cache&&await cache.match(key);if(saved){const j=await saved.json();if(j.at<=now&&now-j.at<45*60000&&Array.isArray(j.rows))return j.rows.filter(q=>Number.isFinite(Date.parse(q.asOf))&&Date.parse(q.asOf)<=now&&Date.parse(q.asOf)<f.kick&&now-Date.parse(q.asOf)<=45*60000);}}catch{}
 if(!await reserveFallback(db,sport,now))return [];
 try{
  const base=ODDS+'/sports/'+ODDS_SPORT[sport],listing=new URL(base+'/events');listing.searchParams.set('apiKey',oddsKey);
  const rr=await fetcher(listing.href,{headers:{Accept:'application/json'},signal:transportSignal(10000),redirect:'error'});if(!rr.ok)return [];
  const remaining=Number(rr.headers.get('x-requests-remaining'));if(!rr.headers.has('x-requests-remaining')||!Number.isFinite(remaining)||remaining<10)return [];
  const e=matchOddsFixture(await rr.json(),sport,f);if(!e)return [];
  const url=new URL(base+'/events/'+e.id+'/odds'),markets=Object.keys(ODDS_METRICS[sport]).slice(0,5);
  url.search=new URLSearchParams({apiKey:oddsKey,regions:'us',markets:markets.join(','),oddsFormat:'american'});
  const r=await fetcher(url.href,{headers:{Accept:'application/json'},signal:transportSignal(10000),redirect:'error'});if(!r.ok)return [];
  const body=await r.json();if(!matchOddsFixture([body],sport,f)||body.id!==e.id)return [];
  const rows=normalizeOddsApiPlayerQuotes(body,sport,{now});
  if(cache)try{await cache.put(key,Response.json({at:now,rows},{headers:{'Cache-Control':'public, max-age=2700'}}))}catch{}
  return rows;
 }catch{return []}
}
// Secondary source fills only missing exact forecast observations. This is
// a coverage test, not a price/probability or selection-ranking test.
const sideKey=(name,metric,line,direction)=>JSON.stringify([normalized(name),metric,line,direction]);
function missingTargets(rows,tiers,sport,blocked){
 if(!Array.isArray(tiers))return null;
 const present=new Set(rows.map(q=>sideKey(q.name,q.metric,q.line,q.direction))),needed=new Set(),metrics=new Set(Object.values(ODDS_METRICS[sport]||{}));
 for(const [i,tier] of tiers.entries()){
  const xs=tier.filter(x=>metrics.has(x[1])&&!blocked.has(normalized(x[0])));
  const group=x=>JSON.stringify([normalized(x[0]),x[1]]);
  const listed=new Set(xs.filter(x=>present.has(sideKey(...x.slice(0,4)))).map(group));
  const goal=Math.min([10,5,3][i]||0,new Set(xs.map(group)).size);
  if(listed.size>=goal)continue;
  for(const x of xs){const key=sideKey(...x.slice(0,4));if(!present.has(key))needed.add(key);}
 }
 return needed;
}
function mergeFallbackRows(primary,secondary,needed,blocked){
 const names=new Map();
 for(const q of primary){const name=normalized(q.name);if(!names.has(name))names.set(name,new Map());names.get(name).set(q.playerId,q.name);}
 const known=new Set(primary.map(q=>sideKey(q.name,q.metric,q.line,q.direction)));
 return [...primary,...secondary.flatMap(q=>{
  const name=normalized(q.name),ids=names.get(name),key=sideKey(q.name,q.metric,q.line,q.direction);
  if(blocked.has(name)||known.has(key)||needed&&!needed.has(key)||ids?.size>1)return [];
  if(ids?.size===1){const [playerId,canonicalName]=ids.entries().next().value;return [{...q,playerId,name:canonicalName}];}
  return [q];
 })];
}
export async function authorizedFixtureMaps(fixtures,sport,{apiKey,oddsKey,db,ctx,origin,cache=globalThis.caches?.default,fetcher=outboundFetch,clock=Date.now,seriesByMetric}={}){
 const maps=fixtures.map(()=>new Map());for(const m of maps)m.source='Authorized market';
 if(!seriesByMetric||!SGO_METRICS[sport])return maps;
 const days=new Map();for(const [i,f] of fixtures.entries()){const day=new Date(f.kick).toISOString().slice(0,10);if(!days.has(day))days.set(day,[]);days.get(day).push([i,f]);}
 for(const [day,group] of days){
  const now=clock(),payload=await loadDay(day,sport,{apiKey,ctx,origin,cache,fetcher,now});
  for(const [i,f] of group){const e=matchSGOFixture(payload?.events,sport,f),closing=f.kick<=now;
   let matched=(e?.rows||[]).filter(q=>q.closing===closing&&(!closing&&Date.parse(q.asOf)<f.kick&&now-Date.parse(q.asOf)<=45*60000||closing));
   const blocked=new Set(e?.blockedNames||[]);matched=matched.filter(q=>!blocked.has(normalized(q.name)));const needed=missingTargets(matched,f.marketTargets,sport,blocked);
   if(!closing&&(needed?needed.size>0:!matched.length))matched=mergeFallbackRows(matched,await fallbackRows(f,sport,{oddsKey,db,cache,origin,fetcher,now}),needed,blocked);
   const identities=new Map();for(const q of matched){const name=normalized(q.name);if(!identities.has(name))identities.set(name,new Set());identities.get(name).add(q.playerId||name);}
   for(const q of matched){const series=seriesByMetric[q.metric];if(!series||identities.get(normalized(q.name)).size!==1)continue;const m=maps[i];if(!m.has(series))m.set(series,{rows:[],partial:false});const groupRows=m.get(series).rows,label=q.name+': '+q.line+'+';let r=groupRows.find(x=>x.label===label);if(!r){r={label,yes:null,no:null,yesBook:null,noBook:null,yesAsOf:null,noAsOf:null};groupRows.push(r);}
    const side=q.direction==='over'?'yes':'no',value=Math.round(q.implied*1000)/10;
    if(r[side]===null||value<r[side]||value===r[side]&&q.book<r[side+'Book']){r[side]=value;r[side+'Book']=q.book;r[side+'AsOf']=q.asOf;r[side+'Source']=q.source;}
    if(closing&&q.actual!==null){const result=q.actual>=q.line?'yes':'no';if(!r.officialResult)r.officialResult={result,at:null};else if(r.officialResult.result!==result)r.officialResult={result:'conflict',at:null};}
   }
  }
 }
 return maps;
}
// Single verified fixture observation, never a public bulk raw odds feed.
export async function authorizedGameCard(request,ctx,{apiKey,cache=globalThis.caches?.default,fetcher=outboundFetch,clock=Date.now}={}){
 const u=new URL(request.url),sport=u.searchParams.get('sport'),away=u.searchParams.get('away'),home=u.searchParams.get('home'),kick=Date.parse(u.searchParams.get('kickoff')),now=clock();
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Access-Control-Allow-Origin':'https://currentscy.github.io','Cache-Control':'no-store'}});
 if(request.method!=='GET'||!Object.hasOwn(LEAGUES,sport)||!/^[A-Z]{2,4}$/.test(away||'')||!/^[A-Z]{2,4}$/.test(home||'')||away===home||!Number.isFinite(kick)||kick<=now||kick>now+8*86400000||[...u.searchParams.keys()].sort().join(',')!=='away,home,kickoff,sport')return reply({ok:false,error:'unsupported-fixture'},400);
 const payload=await loadDay(new Date(kick).toISOString().slice(0,10),sport,{apiKey,ctx,origin:u.origin,cache,fetcher,now}),event=matchSGOFixture(payload?.events,sport,{away,home,kick});
 const card=event?.card;return reply({ok:true,revision:SOURCE_REVISION,sport,away,home,kickoff:new Date(kick).toISOString(),observation:card&&now-Date.parse(card.observedAt)<=45*60000?card:null});
}
