// Production entrypoint: retains all V3.2 routes, authenticated D1 monitoring,
// and adds read-only, game-scoped NFL personnel verification, including reserve-list evidence.
import {performance} from './performance.mjs';
import baseline from './v3.2-baseline.js';
import {integrateMonitoring} from '../monitor/integrate.js';
import {withNFLWeekPersonnel} from './nfl-week-personnel.js';
import {withAIMatchup} from './ai-matchup.js';
import {withNFLApiSportsDiagnostic} from './nfl-api-sports-diagnostic.mjs';
import {withStrikerShotMap} from './striker-shotmap.js';
import {withNFLMultiProvider} from './nfl-multi-provider.mjs';
import {playerMarketCatalog} from './player-market-catalog.mjs';
import {checkOddsProviders,authorizedFixtureMaps} from './authorized-odds.mjs';
import {outboundFetch,transportFailure,transportSignal} from './provider-transport.mjs';
import {providerCooldown,markProviderCooldown,quotaScope,retryDelay} from './provider-transport.mjs';
const sports=withNFLMultiProvider(withNFLApiSportsDiagnostic(withAIMatchup(withNFLWeekPersonnel(withStrikerShotMap(integrateMonitoring(baseline))))));
export default {
 fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/internal/providers/ufc-history')return ufcHistoryConnection(request,env);
  if(path==='/internal/providers/boxing-rapidapi')return boxingRapidConnection(request,env);
  if(path==='/internal/providers/boxingapi')return boxingApiConnection(request,env);
  if(path==='/internal/providers/fighterapi')return fighterApiConnection(request,env);
  if(path==='/internal/providers/ufcalendar')return ufcalendarConnection(request,env);
  if(path==='/internal/providers/mlb')return mlbConnection(request,env);
  if(path==='/internal/providers/nhl')return nhlConnection(request,env);
  if(path==='/internal/providers/espn')return espnConnection(request,env);
  if(path==='/internal/providers/sportscore')return sportScoreConnection(request,env);
  if(path==='/internal/providers/bigballs')return bigBallsConnection(request,env);
  if(path==='/internal/providers/cito')return citoConnection(request,env);
  if(path==='/internal/providers/statyx')return statyxConnection(request,env);
  if(path==='/internal/providers/api-sports')return apiSportsConnection(request,env);
  if(path==='/internal/providers/sportstats')return sportStatsConnection(request,env);
  if(path==='/internal/providers/api-tennis')return apiTennisConnection(request,env);
  if(path==='/internal/providers/sportsgameodds')return sportsGameOddsConnection(request,env);
  if(path==='/internal/providers/authorized-odds')return checkOddsProviders(request,env);
  if(path==='/internal/providers/highlightly')return highlightlyConnection(request,env);
  if(path==='/internal/providers/balldontlie')return ballDontLieConnection(request,env);
  if(path==='/api/v1/performance/summary')return performance(request,env);
  if(path==='/player-market-catalog')return playerMarketCatalog(request,ctx,{authorizedLoader:(fixtures,sport,opts)=>authorizedFixtureMaps(fixtures,sport,{...opts,apiKey:env.SPORTSGAMEODDS_API_KEY})});
  if(path==='/game-card-quotes')return Response.json({ok:false,status:'market-source-transition'},{status:503,headers:{'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'}});
  if(['/basketball-markets','/nfl-player-markets','/api/kalshi/markets'].includes(path))
   return Response.json({ok:false,status:'disabled'},{status:410,headers:{'Cache-Control':'no-store'}});
  return sports.fetch(request,env,ctx);
 }
};


// Read-only provider connection using the existing encrypted multisport credential.
async function ballDontLieConnection(request,env){
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return Response.json({ok:false,error:'unauthorized'},{status:401});
 if(request.method!=='GET')return Response.json({ok:false,error:'method-not-allowed'},{status:405});
 if(!env.BALLDONTLIE_API_KEY)return Response.json({ok:false,error:'missing-secret'},{status:503});
 const sport=new URL(request.url).searchParams.get('sport')||'nba';
 const paths={nba:'/v1/teams',nfl:'/nfl/v1/teams',mlb:'/mlb/v1/teams',nhl:'/nhl/v1/teams',wnba:'/wnba/v1/teams',epl:'/epl/v1/teams',ncaaf:'/ncaaf/v1/teams',ncaab:'/ncaab/v1/teams'};
 if(!Object.hasOwn(paths,sport))return Response.json({ok:false,error:'unsupported-sport'},{status:400});
 try{
 const upstream=await outboundFetch('https://api.balldontlie.io'+paths[sport],{headers:{Authorization:env.BALLDONTLIE_API_KEY,Accept:'application/json'},signal:transportSignal(10000)});
 if(!upstream.ok)return Response.json({ok:false,provider:'balldontlie',sport,upstreamStatus:upstream.status},{status:502,headers:{'Cache-Control':'no-store'}});
 const data=await upstream.json();
 return Response.json({ok:true,provider:'balldontlie',sport,data},{headers:{'Cache-Control':'no-store'}});
 }catch{return Response.json({ok:false,error:'provider-unavailable'},{status:502});}
}



async function apiTennisConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(!env.NFL_DIAGNOSTIC_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.NFL_DIAGNOSTIC_TOKEN)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.API_TENNIS_KEY)return reply({ok:false,error:'missing-secret'},503);
 const q=new URL(request.url).searchParams,from=q.get('date_start'),to=q.get('date_stop'),day=86400000,a=Date.parse(from),b=Date.parse(to),now=Date.now();
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||'')||!Number.isFinite(a)||!Number.isFinite(b)||b<a||b-a>3*day||a<now-120*day||b>now)return reply({ok:false,error:'invalid-date-range'},400);
 const target=new URL('https://api.api-tennis.com/tennis/');
 target.search=new URLSearchParams({method:'get_fixtures',APIkey:env.API_TENNIS_KEY,date_start:from,date_stop:to,timezone:'UTC'});
 try{
  const r=await outboundFetch(target.toString(),{headers:{Accept:'application/json'},signal:transportSignal(18000)});
  if(!r.ok)return reply({ok:false,provider:'api-tennis',upstreamStatus:r.status},[401,402,403,429].includes(r.status)?r.status:502);
  const raw=await r.text();if(raw.length>16e6)return reply({ok:false,error:'oversized-payload'},502);
  const j=JSON.parse(raw);if(Number(j?.success)!==1||!Array.isArray(j.result))return reply({ok:false,error:'invalid-schema'},502);
  const fields=['event_key','event_date','event_time','event_first_player','first_player_key','event_second_player','second_player_key','event_final_result','event_winner','event_status','event_type_type','event_qualification','scores','statistics'];
  const result=j.result.filter(x=>String(x?.event_status).toLowerCase()==='finished'&&String(x.event_type_type).toLowerCase().includes('singles')).map(x=>Object.fromEntries(fields.filter(k=>Object.hasOwn(x,k)).map(k=>[k,x[k]])));
  return reply({ok:true,provider:'api-tennis',data:{success:1,result}});
 }catch(error){return reply({ok:false,error:'provider-unavailable',transport:transportFailure(error)},502);}
}
// Read-only event catalog. Never expose odds, prices, wagers or player market data to the model.
async function sportsGameOddsConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(!env.NFL_DIAGNOSTIC_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.NFL_DIAGNOSTIC_TOKEN)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.SPORTSGAMEODDS_API_KEY)return reply({ok:false,error:'missing-secret'},503);
 const league=new URL(request.url).searchParams.get('league')||'NBA';
 if(!['NBA','NFL','NHL','MLB','NCAAF','NCAAB','WNBA'].includes(league))return reply({ok:false,error:'unsupported-league'},400);
 const target=new URL('https://api.sportsgameodds.com/v2/events');
 target.search=new URLSearchParams({leagueID:league,type:'match',finalized:'true',startsAfter:new Date(Date.now()-86400000).toISOString(),startsBefore:new Date().toISOString(),limit:'15',oddID:'points-home-game-ml-home',includeOpposingOdds:'false',includeAltLines:'false'});
 try{
  const r=await outboundFetch(target.toString(),{headers:{'x-api-key':env.SPORTSGAMEODDS_API_KEY,Accept:'application/json'},signal:transportSignal(10000)});
  if(!r.ok)return reply({ok:false,provider:'sportsgameodds',upstreamStatus:r.status},502);
  const body=await r.json();if(body?.success!==true||!Array.isArray(body.data))return reply({ok:false,error:'invalid-schema'},502);
  const data=body.data.filter(x=>x?.leagueID===league&&x.type==='match'&&x.eventID&&x.teams?.home?.teamID&&x.teams?.away?.teamID&&x.status?.startsAt).map(x=>({id:x.eventID,league,start:x.status.startsAt,home:{id:x.teams.home.teamID,name:x.teams.home.names?.long||null},away:{id:x.teams.away.teamID,name:x.teams.away.names?.long||null},finalized:x.status.finalized===true&&x.status.ended===true&&x.status.cancelled===false,homeScore:x.results?.game?.home?.points,awayScore:x.results?.game?.away?.points}));
  return reply({ok:true,provider:'sportsgameodds',data});
 }catch(error){return reply({ok:false,error:'provider-unavailable',transport:transportFailure(error)},502);}
}

async function highlightlyConnection(request,env){
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.HIGHLIGHTLY_API_KEY)return reply({ok:false,error:'missing-secret'},503);
 const q=new URL(request.url).searchParams,sport=q.get('sport')||'football',resource=q.get('resource')||'teams';
 const sports=['football','american-football','nba','baseball','nhl','cricket','basketball','hockey','rugby','volleyball','handball'];
 if(!sports.includes(sport)||!['teams','matches','standings'].includes(resource))return reply({ok:false,error:'unsupported-request'},400);
 const upstream=new URL('https://sports.highlightly.net/'+sport+'/'+resource);
 for(const [k,v] of q)if(['date','season','league','leagueId','leagueType','name','displayName','offset','limit','countryName','leagueName'].includes(k))upstream.searchParams.set(k,v);
 try{
 const response=await outboundFetch(upstream,{headers:{'x-rapidapi-key':env.HIGHLIGHTLY_API_KEY,Accept:'application/json'},signal:transportSignal(10000)});
 if(!response.ok)return reply({ok:false,provider:'highlightly',sport,upstreamStatus:response.status},502);
 return reply({ok:true,provider:'highlightly',sport,data:await response.json()});
 }catch(error){return reply({ok:false,error:'provider-unavailable',transport:transportFailure(error)},502);}
}


async function sportStatsConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.SPORTSTATS_API_KEY)return reply({ok:false,error:'missing-secret'},503);
 const q=new URL(request.url).searchParams,sport=q.get('sport'),resource=q.get('resource')||'matches';
 if(sport&&!/^[a-z][a-z-]{0,30}$/.test(sport))return reply({ok:false,error:'invalid-sport'},400);
 if(sport&&!['matches','matches/live','leagues'].includes(resource))return reply({ok:false,error:'unsupported-resource'},400);
 const upstream=new URL('https://api.sportstatsapi.com/api/v1/'+(sport?sport+'/'+resource:'sports'));
 for(const [k,v] of q)if(['date','league_id','limit','offset'].includes(k))upstream.searchParams.set(k,v);
 try{
 const response=await outboundFetch(upstream,{headers:{Authorization:'Bearer '+env.SPORTSTATS_API_KEY,Accept:'application/json'},signal:transportSignal(10000)});
 if(!response.ok)return reply({ok:false,provider:'sportstats',upstreamStatus:response.status},502);
 const body=await response.json();
 return reply({ok:body.success!==false,provider:'sportstats',data:body.data});
 }catch(error){return reply({ok:false,error:'provider-unavailable',transport:transportFailure(error)},502);}
}


async function apiSportsConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.API_FOOTBALL_KEY)return reply({ok:false,error:'missing-secret'},503);
 const q=new URL(request.url).searchParams;
 const sport=q.get('sport')||'football',resource=q.get('resource')||'status';
 const hosts={football:'v3.football',afl:'v1.afl',baseball:'v1.baseball',basketball:'v1.basketball',f1:'v1.formula-1',handball:'v1.handball',hockey:'v1.hockey',mma:'v1.mma',nba:'v2.nba',nfl:'v1.american-football',rugby:'v1.rugby',volleyball:'v1.volleyball'};
 const common=['status','leagues','teams','games','standings','players','seasons','countries','injuries','games/statistics','games/statistics/teams','games/statistics/players','games/events','games/h2h','teams/statistics','players/statistics'];
 const allowed=sport==='football'?['status','fixtures','fixtures/statistics','fixtures/events','fixtures/lineups','fixtures/players','fixtures/headtohead','leagues','teams','teams/statistics','players','players/squads','standings','injuries','countries']:sport==='f1'?['status','races','drivers','teams','competitions','circuits','rankings/drivers','rankings/teams','rankings/races']:sport==='mma'?['status','fights','fighters','categories']:common;
 if(!Object.hasOwn(hosts,sport)||!allowed.includes(resource))return reply({ok:false,error:'unsupported-request'},400);
 const upstream=new URL('https://'+hosts[sport]+'.api-sports.io/'+resource);
 for(const [k,v] of q)if(!['sport','resource'].includes(k)&&/^[a-zA-Z][a-zA-Z0-9_-]{0,40}$/.test(k)&&v.length<=200)upstream.searchParams.append(k,v);
 const origin=new URL(request.url).origin,headers={'x-apisports-key':env.API_FOOTBALL_KEY},budget=quotaScope(upstream,headers);
 const entitlement=JSON.stringify([budget,resource,upstream.searchParams.get('league'),upstream.searchParams.get('season')]);
 try{
 const limited=await providerCooldown(origin,budget),restricted=await providerCooldown(origin,entitlement);
 if(limited||restricted){const x=limited||restricted;return reply({ok:false,provider:'api-sports',sport,error:'provider-rejected-request',category:x.category,cooldownUntil:new Date(x.until).toISOString()},x.category==='quota'?429:502);}
 const response=await outboundFetch(upstream,{headers,signal:transportSignal(10000)});
 const quota={dailyRemaining:response.headers.get('x-ratelimit-requests-remaining'),minuteRemaining:response.headers.get('x-ratelimit-remaining')};
 if(response.status===429||quota.dailyRemaining==='0'||quota.minuteRemaining==='0')await markProviderCooldown(origin,budget,'quota',retryDelay(response.headers,Date.now(),quota.dailyRemaining==='0'?3600:60));
 if(!response.ok)return reply({ok:false,provider:'api-sports',sport,upstreamStatus:response.status,quota},response.status===429?429:502);
 const body=await response.json();
 if(body.errors&&Object.keys(body.errors).length){const names=Object.keys(body.errors).join(' ').toLowerCase();const category=/plan|subscription|season_access/.test(names)?'plan':/request|limit|quota/.test(names)?'quota':/key|token|auth|access/.test(names)?'authentication':/league|season|date|timezone|parameter/.test(names)?'invalid-parameters':'other';if(category==='plan')await markProviderCooldown(origin,entitlement,'plan',43200);if(category==='quota')await markProviderCooldown(origin,budget,'quota',retryDelay(response.headers,Date.now(),3600));return reply({ok:false,provider:'api-sports',sport,error:'provider-rejected-request',category,quota},category==='quota'?429:502);}
 if(!Object.hasOwn(body,'response'))return reply({ok:false,error:'invalid-provider-response'},502);
 const data=resource==='status'?{subscription:body.response?.subscription,requests:body.response?.requests}:body.response;
 return reply({ok:true,provider:'api-sports',sport,quota,data});
 }catch(error){return reply({ok:false,error:'provider-unavailable',transport:transportFailure(error)},502);}
}


async function statyxConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.STATYX_API_KEY)return reply({ok:false,error:'missing-secret'},503);
 const q=new URL(request.url).searchParams,sport=q.get('sport')||'nfl',resource=q.get('resource')||(sport==='football'?'fixtures':'schedule');
 if(!['nfl','cfb','nba','mlb','football','wnba','nhl'].includes(sport)||! /^[a-z0-9_-]+(?:\/[a-z0-9_-]+){0,4}$/i.test(resource)||resource.length>160)return reply({ok:false,error:'unsupported-request'},400);
 const upstream=new URL('https://api.statyx.io/v1/'+sport+'/'+resource);
 for(const [k,v] of q)if(!['sport','resource'].includes(k)&&/^[a-zA-Z][a-zA-Z0-9_-]{0,40}$/.test(k)&&v.length<=200)upstream.searchParams.append(k,v);
 try{
 const response=await outboundFetch(upstream,{headers:{'x-api-key':env.STATYX_API_KEY,Accept:'application/json'},signal:transportSignal(10000)});
 const quota={remaining:response.headers.get('Quota-Remaining'),dataRemaining:response.headers.get('Quota-Data-Remaining'),rateRemaining:response.headers.get('RateLimit-Remaining')};
 if(!response.ok)return reply({ok:false,provider:'statyx',sport,upstreamStatus:response.status,quota},502);
 const body=await response.json();
 if(!Object.hasOwn(body,'data'))return reply({ok:false,error:'invalid-provider-response',quota},502);
 return reply({ok:true,provider:'statyx',sport,quota,data:body.data,meta:body.meta});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}


async function citoConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.CITO_API_KEY)return reply({ok:false,error:'missing-secret'},503);
 const q=new URL(request.url).searchParams,resource=q.get('resource')||'health';
 const groups=['cs2','valorant','lol','dota2','cod','tennis','golf','ufc','mma','raf','bkfc','bellator','pfl','oktagon','fnc','brave-cf','one','cage-warriors','lfa','ksw','rizin'];
 if(resource!=='health'&&(!groups.includes(resource.split('/')[0])||! /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+){1,5}$/.test(resource)||resource.length>200))return reply({ok:false,error:'unsupported-request'},400);
 const upstream=new URL('https://api.citoapi.com/api/v1/'+resource);
 for(const [k,v] of q)if(k!=='resource'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,40}$/.test(k)&&v.length<=200)upstream.searchParams.append(k,v);
 try{
 const response=await outboundFetch(upstream,{headers:{'x-api-key':env.CITO_API_KEY,Accept:'application/json'},signal:transportSignal(10000)});
 const quota={remaining:response.headers.get('x-ratelimit-remaining'),limit:response.headers.get('x-ratelimit-limit'),reset:response.headers.get('x-ratelimit-reset')};
 if(!response.ok)return reply({ok:false,provider:'cito',upstreamStatus:response.status,quota},502);
 const body=await response.json();
 if(body.success!==true||!Object.hasOwn(body,'data'))return reply({ok:false,error:'invalid-provider-response',quota},502);
 return reply({ok:true,provider:'cito',quota,data:body.data,meta:body.meta});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}


async function bigBallsConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.BIGBALLS_API_KEY)return reply({ok:false,error:'missing-secret'},503);
 const q=new URL(request.url).searchParams,resource=q.get('resource')||'coverage';
 const roots=['sports','coverage','matches','players','teams','leagues','standings','injuries','scores','games','stored','nfl','nba','nhl','mlb','mls','wc2026','odds'];
 if(resource!=='user/me'&&(!roots.includes(resource.split('/')[0])||! /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+){0,5}$/.test(resource)||resource.length>200))return reply({ok:false,error:'unsupported-request'},400);
 const upstream=new URL('https://api.bigballsdata.com/v1/'+resource);
 for(const [k,v] of q)if(k!=='resource'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,40}$/.test(k)&&v.length<=200)upstream.searchParams.append(k,v);
 try{
 const response=await outboundFetch(upstream,{headers:{Authorization:'Bearer '+env.BIGBALLS_API_KEY,Accept:'application/json'},signal:transportSignal(10000)});
 if(!response.ok)return reply({ok:false,provider:'bigballs',upstreamStatus:response.status},502);
 const body=await response.json();
 if(resource==='user/me')return reply({ok:true,provider:'bigballs',authenticated:true});
 if(!Object.hasOwn(body,'data'))return reply({ok:false,error:'invalid-provider-response'},502);
 return reply({ok:true,provider:'bigballs',version:response.headers.get('Bbs-Version'),data:body.data,meta:body.meta});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}


async function sportScoreConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 const q=new URL(request.url).searchParams,sport=q.get('sport')||'football',resource=q.get('resource')||'matches';
 if(!['football','basketball','cricket','tennis'].includes(sport)||!['matches','match','team','standings','topscorers','player','leaders','team-leaders','bracket','tracker','fixtures'].includes(resource))return reply({ok:false,error:'unsupported-request'},400);
 const upstream=new URL('https://sportscore.com/api/'+(resource==='fixtures'?'v1/':'widget/')+resource+'/');
 if(resource==='fixtures'){const date=q.get('date'),competition=q.get('competition');if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!Number.isFinite(Date.parse(date))||Math.abs(Date.now()-Date.parse(date))>4*86400000||!/^[a-z0-9-]{1,100}$/.test(competition||''))return reply({ok:false,error:'invalid-fixture-filter'},400);upstream.searchParams.set('date',date);upstream.searchParams.set('competition',competition);}
 upstream.searchParams.set('sport',sport);upstream.searchParams.set('src','currentscy-picks');
 for(const k of ['slug','id','stat']){const v=q.get(k);if(v&&v.length<=200)upstream.searchParams.set(k,v);}
 if(q.has('limit')){const n=Number(q.get('limit'));if(!Number.isInteger(n)||n<1||n>50)return reply({ok:false,error:'invalid-limit'},400);upstream.searchParams.set('limit',String(n));}
 try{
 const response=await outboundFetch(upstream,{headers:{Accept:'application/json','User-Agent':'CurrentscyPicks/6.9'},signal:transportSignal(10000)});
 if(!response.ok)return reply({ok:false,provider:'sportscore',upstreamStatus:response.status},502);
 return reply({ok:true,provider:'sportscore',sport,attribution:{text:'Powered by SportScore',url:'https://sportscore.com/'},data:await response.json()});
 }catch(error){return reply({ok:false,error:'provider-unavailable',transport:transportFailure(error)},502);}
}


async function espnConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 const q=new URL(request.url).searchParams,sport=q.get('sport')||'football',league=q.get('league')||'nfl',resource=q.get('resource')||'scoreboard';
 if(!['football','basketball','baseball','hockey','soccer','tennis','mma','golf','racing','cricket','rugby','volleyball','lacrosse','australian-football','field-hockey','water-polo','rugby-league'].includes(sport)||! /^[a-z0-9][a-z0-9.-]{0,60}$/.test(league)||!['scoreboard','summary','teams','standings'].includes(resource))return reply({ok:false,error:'unsupported-request'},400);
 const upstream=new URL('https://'+(resource==='standings'?'site.web.api.espn.com/apis/v2/sports/':'site.api.espn.com/apis/site/v2/sports/')+sport+'/'+league+'/'+resource);
 for(const k of ['dates','event','week','seasontype','season','groups','group','level','limit','page']){const v=q.get(k);if(v&&/^[0-9-]{1,24}$/.test(v))upstream.searchParams.set(k,v);}
 if(resource==='summary'&&!upstream.searchParams.has('event'))return reply({ok:false,error:'event-required'},400);
 try{
 const {cachedProviderJSON}=await import('./provider-transport.mjs');
 const result=await cachedProviderJSON(upstream.toString(),{origin:new URL(request.url).origin,headers:{Accept:'application/json'},ttl:resource==='scoreboard'?120:900,validate:j=>!!j&&typeof j==='object'&&!Array.isArray(j)&&!j.error&&!j.errors&&(resource!=='scoreboard'||Array.isArray(j.events))});
 return reply({ok:true,provider:'espn',sport,league,resource,data:result.data,observedAt:result.observedAt,cacheState:result.cacheState});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}


async function nhlConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 const q=new URL(request.url).searchParams,resource=q.get('resource')||'schedule/now';
 const allowed=/^(?:(?:schedule|score|standings)\/(?:now|\d{4}-\d{2}-\d{2})|standings-season|gamecenter\/\d{10}\/(?:boxscore|landing|play-by-play)|club-schedule-season\/[A-Z]{3}\/(?:now|\d{8})|roster\/[A-Z]{3}\/(?:current|\d{8})|club-stats\/[A-Z]{3}\/(?:now|\d{8}\/[123])|player\/\d{7}\/(?:landing|game-log\/\d{8}\/[123]))$/;
 if(!allowed.test(resource))return reply({ok:false,error:'unsupported-request'},400);
 try{
 const {cachedProviderJSON}=await import('./provider-transport.mjs');
 const result=await cachedProviderJSON('https://api-web.nhle.com/v1/'+resource,{origin:new URL(request.url).origin,headers:{Accept:'application/json'},ttl:/^(score|gamecenter)/.test(resource)?120:900,validate:j=>!!j&&typeof j==='object'&&!Array.isArray(j)&&!j.error&&!j.errors});
 return reply({ok:true,provider:'nhl',resource,data:result.data,observedAt:result.observedAt,cacheState:result.cacheState});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}


async function mlbConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 const q=new URL(request.url).searchParams,resource=q.get('resource')||'schedule';
 if(!/^(?:schedule|sports|teams|standings|stats|seasons|seasons\/all|people\/\d+(?:\/stats)?|teams\/\d+(?:\/roster|\/stats)?|game\/\d+\/(?:boxscore|linescore|playByPlay|feed\/live))$/.test(resource))return reply({ok:false,error:'unsupported-request'},400);
 const upstream=new URL('https://statsapi.mlb.com/api/'+(resource.endsWith('/feed/live')?'v1.1':'v1')+'/'+resource);
 for(const k of ['sportId','date','startDate','endDate','season','teamId','leagueId','gamePk','gameType','stats','group','rosterType','fields','limit','offset']){const v=q.get(k);if(v&&v.length<=500)upstream.searchParams.set(k,v);}
 if(['schedule','teams','seasons','seasons/all'].includes(resource)&&!upstream.searchParams.has('sportId'))upstream.searchParams.set('sportId','1');
 try{
 const {cachedProviderJSON}=await import('./provider-transport.mjs');
 const result=await cachedProviderJSON(upstream.toString(),{origin:new URL(request.url).origin,headers:{Accept:'application/json'},ttl:resource.startsWith('game/')||resource==='schedule'?120:900,validate:j=>!!j&&typeof j==='object'&&!Array.isArray(j)&&!j.error&&!j.errors&&!j.message});
 return reply({ok:true,provider:'mlb',resource,data:result.data,observedAt:result.observedAt,cacheState:result.cacheState});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}


async function ufcalendarConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.UFCALENDAR_API_KEY)return reply({ok:false,error:'missing-secret'},503);
 const q=new URL(request.url).searchParams,resource=q.get('resource')||'events';
 if(!/^(?:plans|orgs(?:\/[a-z0-9-]+(?:\/divisions\/[a-z0-9-]+)?)?|events(?:\/[a-z0-9-]+(?:\/live)?)?|fighters(?:\/[a-z0-9-]+(?:\/history)?)?|fights\/\d+(?:\/scorecards|\/stats)?|rankings(?:\/[a-z0-9-]+)?)$/.test(resource))return reply({ok:false,error:'unsupported-request'},400);
 const upstream=new URL('https://api.ufcalendar.com/v1/'+resource);
 for(const k of ['org','status','date','division','cursor','limit','search','from','to']){const v=q.get(k);if(v&&v.length<=200)upstream.searchParams.set(k,v);}
 try{
 const response=await outboundFetch(upstream,{headers:{Authorization:'Bearer '+env.UFCALENDAR_API_KEY,Accept:'application/json'},signal:transportSignal(15000)});
 const quota={remaining:response.headers.get('X-RateLimit-Remaining'),limit:response.headers.get('X-RateLimit-Limit'),reset:response.headers.get('X-RateLimit-Reset')};
 if(!response.ok)return reply({ok:false,provider:'ufcalendar',upstreamStatus:response.status,quota},response.status===429?429:502);
 const body=await response.json();
 if(!Object.hasOwn(body,'data'))return reply({ok:false,error:'invalid-provider-response',quota},502);
 return reply({ok:true,provider:'ufcalendar',quota,data:body.data,meta:body.meta});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}


async function fighterApiConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='POST')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.FIGHTERAPI_KEY)return reply({ok:false,error:'missing-secret'},503);
 let input;try{const raw=await request.text();if(raw.length>8192)return reply({ok:false,error:'request-too-large'},413);input=JSON.parse(raw);}catch{return reply({ok:false,error:'invalid-json'},400);}
 const tools=new Set(['list_events','get_event','get_schedule','get_fight','search_fighters','get_fighter','get_fighter_fights','get_leaders','get_ratings','get_odds','get_line_movement','get_data_status']);
 if(!tools.has(input?.tool)||!input.params||typeof input.params!=='object'||Array.isArray(input.params))return reply({ok:false,error:'unsupported-request'},400);
 if(input.params.league&&!['mma','pfl','bellator'].includes(input.params.league))return reply({ok:false,error:'unsupported-league'},400);
 try{
 const upstream=await outboundFetch('https://mcp.fighterapi.com/v1/'+input.tool,{method:'POST',headers:{'x-api-key':env.FIGHTERAPI_KEY,'content-type':'application/json',accept:'application/json'},body:JSON.stringify(input.params),signal:transportSignal(20000)});
 const credits={used:upstream.headers.get('x-credits-used'),remaining:upstream.headers.get('x-credits-remaining')};
 if(!upstream.ok)return reply({ok:false,provider:'fighterapi',upstreamStatus:upstream.status,credits},upstream.status===429?429:502);
 const body=await upstream.json();
 if(!Object.hasOwn(body,'data'))return reply({ok:false,error:'invalid-provider-response',credits},502);
 return reply({ok:true,provider:'fighterapi',credits,data:body.data});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}


async function boxingApiConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.BOXING_API_KEY)return reply({ok:false,error:'missing-secret'},503);
 const q=new URL(request.url).searchParams,resource=q.get('resource')||'fights/upcoming';
 if(!/^(?:usage|coverage|rankings|results\/(?:today|yesterday)|fights\/upcoming|fights\/fx_[a-z0-9]+|bouts(?:\/bt_[a-z0-9]+(?:\/cards)?)?|fighters(?:\/fi_[a-z0-9]+(?:\/vs\/fi_[a-z0-9]+(?:\/common)?)?)?|events(?:\/ev_[a-z0-9]+\/bouts)?|stats\/(?:favourites|methods|rounds|kinds|countries|unbeaten|streaks|finishers|busiest|rematches|careers|debuts|titles|judges\/agreement|judges\/margins|ages|heights|champions|venues|women|movers|activity|quality))$/.test(resource))return reply({ok:false,error:'unsupported-request'},400);
 const upstream=new URL('https://api.boxingapi.net/v1/'+resource);
 for(const [k,v] of q)if(k!=='resource'&&!/key|token|authorization/i.test(k)&&/^[a-zA-Z][a-zA-Z0-9_-]{0,40}$/.test(k)&&v.length<=1000)upstream.searchParams.append(k,v);
 try{
 const response=await outboundFetch(upstream,{headers:{'X-API-Key':env.BOXING_API_KEY,Accept:'application/json'},signal:transportSignal(15000)});
 if(!response.ok)return reply({ok:false,provider:'boxingapi',upstreamStatus:response.status},response.status===429?429:502);
 const body=await response.json();
 if(!Object.hasOwn(body,'data'))return reply({ok:false,error:'invalid-provider-response'},502);
 return reply({ok:true,provider:'boxingapi',data:body.data,meta:body.meta});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}


async function boxingRapidConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.BOXING_RAPIDAPI_KEY)return reply({ok:false,error:'missing-secret'},503);
 const q=new URL(request.url).searchParams,resource=q.get('resource')||'fights';
 if(!/^(?:fights|events|fighters|divisions|titles|organizations)(?:\/[a-zA-Z0-9_-]{1,80})?$/.test(resource)&&resource!=='rankings')return reply({ok:false,error:'unsupported-request'},400);
 const host='boxing-data-api.p.rapidapi.com';
 const upstream=new URL('https://'+host+'/'+(resource==='rankings'?'v1':'v2')+'/'+resource+(resource.includes('/')?'':'/'));
 for(const k of ['date','date_from','date_to','data_from','data_to','date_sort','days','page_size','page_num','status','fighter_id','event_id','division_id','organization_id','name','search']){const v=q.get(k);if(v&&v.length<=200)upstream.searchParams.set(k,v);}
 try{
 const response=await outboundFetch(upstream,{headers:{'X-RapidAPI-Key':env.BOXING_RAPIDAPI_KEY,'X-RapidAPI-Host':host,Accept:'application/json'},signal:transportSignal(15000)});
 const quota={remaining:response.headers.get('x-ratelimit-requests-remaining'),limit:response.headers.get('x-ratelimit-requests-limit')};
 if(!response.ok)return reply({ok:false,provider:'boxing-rapidapi',upstreamStatus:response.status,quota},response.status===429?429:502);
 const body=await response.json();
 if(!Object.hasOwn(body,'data')||(body.error&&Object.keys(body.error).length))return reply({ok:false,error:'invalid-provider-response',quota},502);
 return reply({ok:true,provider:'boxing-rapidapi',quota,data:body.data,pagination:body.pagination});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}


async function ufcHistoryConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(!env.NFL_DIAGNOSTIC_TOKEN||request.headers.get('Authorization')!=='Bearer '+env.NFL_DIAGNOSTIC_TOKEN)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='GET')return reply({ok:false,error:'method-not-allowed'},405);
 const files={fights:'ufc_all_fights_wide.csv',rounds:'ufc_judge_rounds.csv',crosswalk:'id_crosswalk_all.csv',judges:'judge_names.csv',jurisdictions:'jurisdiction_lookup.csv'};
 const resource=new URL(request.url).searchParams.get('resource')||'fights';
 if(!Object.hasOwn(files,resource))return reply({ok:false,error:'unsupported-resource'},400);
 try{
 const upstream=await fetch('https://zenodo.org/records/23458636/files/'+files[resource]+'?download=1',{signal:AbortSignal.timeout(30000),redirect:'follow'});
 if(!upstream.ok||!upstream.body)return reply({ok:false,error:'dataset-unavailable',upstreamStatus:upstream.status},502);
 return new Response(upstream.body,{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'no-store','X-Data-License':'CC-BY-4.0','X-Data-Attribution':'Noah Bair, UFC Data v0.1.1; UFCStats, MMA Decisions, BestFightOdds, UFC rankings archive, UFCalendar','Link':'<https://doi.org/10.5281/zenodo.23458636>; rel="cite-as", <https://creativecommons.org/licenses/by/4.0/>; rel="license"'}});
 }catch(error){return reply({ok:false,error:'dataset-unavailable',failureType:error?.name||'Error'},502);}
}
