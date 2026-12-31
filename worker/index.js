// Production entrypoint: retains all V3.2 routes, authenticated D1 monitoring,
// and adds read-only, game-scoped NFL personnel verification.
import {performance} from './performance.mjs';
import baseline from './v3.2-baseline.js';
import {integrateMonitoring} from '../monitor/integrate.js';
import {withNFLWeekPersonnel} from './nfl-week-personnel.js';
import {withAIMatchup} from './ai-matchup.js';
import {withNFLApiSportsDiagnostic} from './nfl-api-sports-diagnostic.mjs';
import {withStrikerShotMap} from './striker-shotmap.js';
import {withNFLMultiProvider} from './nfl-multi-provider.mjs';
const sports=withNFLMultiProvider(withNFLApiSportsDiagnostic(withAIMatchup(withNFLWeekPersonnel(withStrikerShotMap(integrateMonitoring(baseline))))));
export default {
 fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path==='/internal/providers/sportstats')return sportStatsConnection(request,env);
  if(path==='/internal/providers/highlightly')return highlightlyConnection(request,env);
  if(path==='/internal/providers/balldontlie')return ballDontLieConnection(request,env);
  if(path==='/api/v1/performance/summary')return performance(request,env);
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
 const upstream=await fetch('https://api.balldontlie.io'+paths[sport],{headers:{Authorization:env.BALLDONTLIE_API_KEY,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!upstream.ok)return Response.json({ok:false,provider:'balldontlie',sport,upstreamStatus:upstream.status},{status:502,headers:{'Cache-Control':'no-store'}});
 const data=await upstream.json();
 return Response.json({ok:true,provider:'balldontlie',sport,data},{headers:{'Cache-Control':'no-store'}});
 }catch{return Response.json({ok:false,error:'provider-unavailable'},{status:502});}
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
 for(const [k,v] of q)if(['date','season','league','leagueId','leagueType','name','displayName','offset','limit'].includes(k))upstream.searchParams.set(k,v);
 try{
 const response=await fetch(upstream,{headers:{'x-rapidapi-key':env.HIGHLIGHTLY_API_KEY,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)return reply({ok:false,provider:'highlightly',sport,upstreamStatus:response.status},502);
 return reply({ok:true,provider:'highlightly',sport,data:await response.json()});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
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
 const response=await fetch(upstream,{headers:{Authorization:'Bearer '+env.SPORTSTATS_API_KEY,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)return reply({ok:false,provider:'sportstats',upstreamStatus:response.status},502);
 const body=await response.json();
 return reply({ok:body.success!==false,provider:'sportstats',data:body.data});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}
