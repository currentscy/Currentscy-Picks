// Licensed odds sources are exclusively market-observation inputs, never forecasts.
import {outboundFetch,transportSignal} from './provider-transport.mjs';
const SGO='https://api.sportsgameodds.com/v2',ODDS='https://api.the-odds-api.com/v4';
export const SOURCE_REVISION='authorized-market-sources-v1';
const LEAGUES={nfl:'NFL',nba:'NBA',nhl:'NHL',mlb:'MLB',ncaaf:'NCAAF',ncaab:'NCAAB','soccer:eng.1':'EPL','soccer:uefa.champions':'UCL','soccer:usa.1':'MLS'};
const ODDS_SPORT={nfl:'americanfootball_nfl',nba:'basketball_nba',nhl:'icehockey_nhl',mlb:'baseball_mlb',ncaaf:'americanfootball_ncaaf',ncaab:'basketball_ncaab','soccer:eng.1':'soccer_epl','soccer:uefa.champions':'soccer_uefa_champs_league','soccer:usa.1':'soccer_usa_mls'};
const SGO_METRICS={nfl:{passing_yards:'passYds',passing_completions:'passCmp',rushing_yards:'rushYds',receiving_yards:'recYds',receiving_receptions:'receptions'},nba:{points:'pts',rebounds:'reb',assists:'ast',threePointersMade:'threes','points+rebounds+assists':'pra'}};
const ODDS_METRICS={nfl:{player_pass_yds:'passYds',player_pass_completions:'passCmp',player_rush_yds:'rushYds',player_reception_yds:'recYds',player_receptions:'receptions'},nba:{player_points:'pts',player_rebounds:'reb',player_assists:'ast',player_threes:'threes',player_points_rebounds_assists:'pra'}};
const num=x=>typeof x==='number'?x:typeof x==='string'&&/^[+-]?\d+(?:\.\d+)?$/.test(x)?Number(x):NaN;
export function americanProbability(value){const n=num(value);return Number.isFinite(n)&&Math.abs(n)>=100?(n<0?-n/(-n+100):100/(n+100)):null;}
// For integer-valued sports stats, only no-push half-lines exactly represent both 4+ and under 4.
export function exactThreshold(v){const n=num(v);return n>=0.5&&n<=9999.5&&Number.isInteger(n-.5)?n+.5:null;}
const normalized=x=>String(x??'').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const harmlessBook=x=>/^[a-z0-9_-]{1,40}$/i.test(x)&&!/(kalshi|polymarket)/i.test(x);
const teamAlias=(sport,x)=>({nfl:{JAX:'JAC',WSH:'WAS'},nba:{SA:'SAS',WSH:'WAS',UTAH:'UTA',NY:'NYK',NO:'NOP',GS:'GSW'}}[sport]?.[x]||x);
const memberName=p=>typeof p?.name==='string'?p.name:p?.names?.display||p?.name?.display||(p?.firstName&&p?.lastName?`${p.firstName} ${p.lastName}`:null);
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
  if(!metric||!player||(!closing&&['ir','out','inactive','suspended','doubtful','pup','nfi'].includes(String(player.status||'').toLowerCase()))||player.playerID!==o.statEntityID||!ids.has(player.teamID)||!name||!normalized(name).includes(' ')||o.oddID!==key||o.periodID!=='game'||o.betTypeID!=='ou'||!['over','under'].includes(o.sideID)||o.cancelled||(!closing&&(o.started||o.ended)))continue;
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
 const out=new Map();for(const b of event.bookmakers||[]){if(!harmlessBook(b.key))continue;for(const m of b.markets||[]){const metric=ODDS_METRICS[sport][String(m.key).replace(/_alternate$/,'')];if(!metric)continue;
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
// One bounded event pull per league/date window; reuse for all players and both teams.
// Only compact licensed observations remain in the short-lived private cache; never return feeds.
export async function authorizedFixtureMaps(fixtures,sport,{apiKey,ctx,origin,cache=globalThis.caches?.default,fetcher=outboundFetch,clock=Date.now,seriesByMetric}={}){
 const maps=fixtures.map(()=>new Map());for(const m of maps)m.source='SportsGameOdds';
 if(!apiKey||!SGO_METRICS[sport]||!seriesByMetric)return maps;
 const days=new Map();for(const [i,f] of fixtures.entries()){const day=new Date(f.kick).toISOString().slice(0,10);if(!days.has(day))days.set(day,[]);days.get(day).push([i,f]);}
 for(const [day,group] of days){
  const now=clock(),start=Date.parse(day+'T00:00:00Z'),key=new Request(origin+'/__private_sgo_view_cache_v1?league='+encodeURIComponent(sport)+'&day='+day);let payload=null;
  try{const saved=cache&&await cache.match(key);if(saved){const v=await saved.json();if(v.at<=now&&now-v.at<=300000&&Array.isArray(v.events)&&v.events.every(e=>(Date.parse(e.status.startsAt)<=v.at)===(Date.parse(e.status.startsAt)<=now)))payload=v;}}catch{}
  if(!payload){let events=[],cursor=null,limited=false,complete=false;try{for(let page=0;page<2;page++){const r=await fetchSGOEvents(apiKey,sport,{startsAfter:new Date(start-1).toISOString(),startsBefore:new Date(start+86400000).toISOString(),limit:25,cursor,fetcher});if(!r.ok)break;events.push(...r.events);limited||=r.limited;if(!r.cursor){complete=true;break;}if(r.cursor===cursor)break;cursor=r.cursor;}}catch{}
   if(!complete)continue;
   payload={at:now,limited,events:events.map(e=>({eventID:e.eventID,leagueID:e.leagueID,type:e.type,status:{startsAt:e.status?.startsAt,cancelled:e.status?.cancelled},teams:e.teams,rows:normalizeSGOPlayerQuotes(e,sport,{now,closing:Date.parse(e.status?.startsAt)<=now})}))};
   if(cache&&ctx?.waitUntil)ctx.waitUntil(cache.put(key,Response.json(payload,{headers:{'Cache-Control':'public, max-age=300'}})).catch(()=>{}));
  }
  for(const [i,f] of group){const e=matchSGOFixture(payload.events,sport,f);if(!e)continue;const closing=f.kick<=now,matched=e.rows.filter(q=>q.closing===closing&&(!closing&&Date.parse(q.asOf)<f.kick&&now-Date.parse(q.asOf)<=45*60000||closing));
   // Reject identity collisions before matching forecast players by full normalized name.
   const identities=new Map();for(const q of matched){const name=normalized(q.name);if(!identities.has(name))identities.set(name,new Set());identities.get(name).add(q.playerId);}
   for(const q of matched){const series=seriesByMetric[q.metric];if(!series||identities.get(normalized(q.name)).size!==1)continue;const m=maps[i];if(!m.has(series))m.set(series,{rows:[],partial:false});const groupRows=m.get(series).rows,label=q.name+': '+q.line+'+';let r=groupRows.find(x=>x.label===label);if(!r){r={label,yes:null,no:null,yesBook:null,noBook:null,yesAsOf:null,noAsOf:null};groupRows.push(r);}
    const side=q.direction==='over'?'yes':'no',value=Math.round(q.implied*1000)/10;
    // Display a specific observed bookmaker's probability, never fabricate a pair or a contract.
    if(r[side]===null||value<r[side]||value===r[side]&&q.book<r[side+'Book']){r[side]=value;r[side+'Book']=q.book;r[side+'AsOf']=q.asOf;}
    if(closing&&q.actual!==null){const result=q.actual>=q.line?'yes':'no';if(!r.officialResult)r.officialResult={result,at:null};else if(r.officialResult.result!==result)r.officialResult={result:'conflict',at:null};}
   }
  }
 }
 return maps;
}
