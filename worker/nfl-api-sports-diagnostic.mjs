import {outboundFetch,transportFailure,transportSignal} from './provider-transport.mjs';
// Read-only API-Sports NFL credential diagnostic. Never return upstream raw bodies.
const BASE='https://v1.american-football.api-sports.io';
const num=x=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x))&&Number(x)>=0?Number(x):null;
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const errorPresent=x=>typeof x==='string'?!!x.trim():!!x&&typeof x==='object'&&Object.keys(x).length>0;
function errorCode(status,errors){
 const s=JSON.stringify(errors??'').toLowerCase();
 if(status===401||status===403||/api.?key|authenticat|unauthoriz|forbidden/.test(s))return 'authorization-blocked';
 if(status===429||/rate.?limit|quota|request.?limit|too many request/.test(s))return 'rate-limited';
 if(/plan|subscription|access.*season/.test(s))return 'plan-restricted';
 return status>=400?'upstream-http-error':'provider-error';
}
function quota(headers){return {dailyLimit:num(headers.get('x-ratelimit-requests-limit')),dailyRemaining:num(headers.get('x-ratelimit-requests-remaining')),minuteRemaining:num(headers.get('x-ratelimit-remaining'))}}
function flags(c){const g=c?.games, s=g?.statistics??g?.statisitcs;return {gameEvents:g?.events===true,teamGameStats:s?.teams===true,playerGameStats:s?.players===true,seasonPlayerStats:c?.statistics?.season?.players===true,injuries:c?.injuries===true,standings:c?.standings===true}}
export async function diagnoseNFL(key,{fetcher=outboundFetch,now=new Date()}={}){
 const year=now.getUTCMonth()<3?now.getUTCFullYear()-1:now.getUTCFullYear();
 const result={revision:'nfl-api-sports-diagnostic-v1',checkedAt:now.toISOString(),season:year,credentialConfigured:!!key,authorization:'unverified',subscription:null,quota:null,coverage:null,checks:{},sampleGameId:null,currentSeasonDataVerified:false,liveInGameVerified:false,chargedRequestsAttempted:0};
 if(!key){result.authorization='missing-secret';return result}
 let left=null,minute=null;
 async function get(name,path,params={},charged=true){
  if(charged&&(left===0||minute===0)){result.checks[name]={state:'quota-exhausted'};return null}
  if(charged){result.chargedRequestsAttempted++;if(left!==null)left--;if(minute!==null)minute--}
  const u=new URL(BASE+path);for(const [k,v] of Object.entries(params))u.searchParams.set(k,String(v));
  try{
   const r=await fetcher(u.toString(),{method:'GET',headers:{'x-apisports-key':key},redirect:'error',signal:transportSignal()});
   const q=quota(r.headers);if(q.dailyRemaining!==null)left=q.dailyRemaining;if(q.minuteRemaining!==null)minute=q.minuteRemaining;
   result.quota={dailyLimit:q.dailyLimit??result.quota?.dailyLimit??null,dailyRemaining:left,minuteRemaining:minute};
   let j;try{j=await r.json()}catch{result.checks[name]={state:'invalid-json',httpStatus:r.status};return null}
   if(!r.ok||errorPresent(j?.errors)){const code=errorCode(r.status,j?.errors);result.checks[name]={state:code,httpStatus:r.status};if(code==='rate-limited'){left=0}return null}
   if(!object(j)||!Object.hasOwn(j,'errors')||!(Array.isArray(j.response)||object(j.response))){result.checks[name]={state:'invalid-schema',httpStatus:r.status};return null}
   result.checks[name]={state:Array.isArray(j.response)&&!j.response.length?'empty':'payload-received',httpStatus:r.status,records:Array.isArray(j.response)?j.response.length:null};
   return j.response;
  }catch(e){result.checks[name]={state:'network-or-timeout',transport:transportFailure(e)};return null}
 }
 const status=await get('status','/status',{},false);
 if(!object(status)||!object(status.subscription)||!object(status.requests)){
  if(status)result.checks.status.state='invalid-status-schema';
  result.authorization=result.checks.status.state;return result;
 }
 result.authorization='verified';result.checks.status.state='verified';
 const plan=String(status.subscription.plan??'').toUpperCase();
 result.subscription={plan:['FREE','PRO','ULTRA','MEGA','CUSTOM'].includes(plan)?plan:'other',active:typeof status.subscription.active==='boolean'?status.subscription.active:null};
 const limit=num(status.requests.limit_day),used=num(status.requests.current);
 if(limit!==null&&used!==null)left=Math.max(0,limit-used);
 result.quota={dailyLimit:limit??result.quota.dailyLimit,dailyRemaining:left,minuteRemaining:minute};
 if(result.subscription.active===false)return result;
 const league=await get('league','/leagues',{id:1,season:year});
 const season=Array.isArray(league)?league.find(x=>Number(x.league?.id)===1)?.seasons?.find(x=>Number(x.year)===year):null;
 if(!season){if(league)result.checks.league.state='season-not-confirmed';return result}
 result.checks.league.state='verified';result.coverage=flags(season.coverage);
 const games=await get('games','/games',{league:1,season:year});
 if(!Array.isArray(games))return result;
 const matching=games.filter(x=>Number(x.league?.id)===1&&Number(x.league?.season)===year&&Number.isInteger(x.game?.id)&&x.game.id>0);
 if(!matching.length){result.checks.games.state='no-matching-games';return result}
 result.checks.games.state='verified';result.checks.games.matchingGames=matching.length;result.currentSeasonDataVerified=true;
 const completed=matching.filter(x=>['FT','AOT','OT'].includes(x.game?.status?.short)&&Number.isFinite(x.game?.date?.timestamp)&&x.game.date.timestamp*1000<=now.getTime()).sort((a,b)=>b.game.date.timestamp-a.game.date.timestamp);
 if(!completed.length)return result;
 result.sampleGameId=completed[0].game.id;
 for(const [name,path] of [['events','/games/events'],['teamStatistics','/games/statistics/teams'],['playerStatistics','/games/statistics/players']]){
  const rows=await get(name,path,{id:result.sampleGameId});
  if(Array.isArray(rows)&&rows.length){result.checks[name].state='nonempty-payload';}
 }
 return result;
}
function same(a,b){if(!a||!b||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0}
const reply=(body,status)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function withNFLApiSportsDiagnostic(next){
 return {...next,async fetch(request,env,ctx){
  if(new URL(request.url).pathname!=='/internal/nfl-api-sports-diagnostic')return next.fetch(request,env,ctx);
  if(request.method!=='POST')return reply({error:'method-not-allowed'},405);
  const token=env.NFL_DIAGNOSTIC_TOKEN||env.PREDICTIONS_WRITE_TOKEN;
  if(!token||!same(request.headers.get('Authorization')||'', 'Bearer '+token))return reply({error:'unauthorized'},401);
  return reply(await diagnoseNFL(env.API_FOOTBALL_KEY),200);
 }};
}
