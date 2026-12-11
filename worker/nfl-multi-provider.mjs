import {v47Response} from './football-v47-evidence.mjs';
import {outboundFetch,transportFailure,transportSignal,transportControl} from './provider-transport.mjs';
// Private NFL provider evidence. No raw feeds, credentials, or scoring changes.
import {diagnoseNFL} from './nfl-api-sports-diagnostic.mjs';
const BBS='https://api.bigballsdata.com',ST='https://api.statyx.io';
const integer=v=>typeof v==='number'&&Number.isInteger(v)&&v>=0;
const num=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const teams=new Set('ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LA LAC LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS'.split(' '));
const abbr=x=>({LAR:'LA',WSH:'WAS',JAC:'JAX'}[x]||x);
const eastDay=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
export function compareFinals(rows,events,season,now){
 const candidates=new Map();
 for(const r of rows){
  const a=abbr(r.away_team),h=abbr(r.home_team),day=r.game_date;
  if(Number(r.season)!==season||r.game_type!=='REG'||!teams.has(a)||!teams.has(h)||a===h||typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>eastDay(now)||!integer(r.away_score)||!integer(r.home_score)||typeof r.game_id!=='string')continue;
  const k=[day,a,h].join('|');candidates.set(k,candidates.has(k)?null:r);
 }
 const result={matched:0,conflicts:0,unmatched:0,sourceRows:candidates.size};
 const used=new Set();
 for(const e of events){
  const t=Date.parse(e.date),c=e.competitions?.[0],a=c?.competitors?.find(x=>x.homeAway==='away'),h=c?.competitors?.find(x=>x.homeAway==='home');
  if(!Number.isFinite(t)||t>=now.getTime()||e.season?.year!==season||e.season?.type!==2||c?.status?.type?.completed!==true||!teams.has(abbr(a?.team?.abbreviation))||!teams.has(abbr(h?.team?.abbreviation))||a?.score==null||h?.score==null||!integer(Number(a.score))||!integer(Number(h.score)))continue;
  const k=[eastDay(t),abbr(a.team.abbreviation),abbr(h.team.abbreviation)].join('|');if(used.has(k))continue;used.add(k);
  const r=candidates.get(k);if(!r){result.unmatched++;continue}
  if(r.away_score===Number(a.score)&&r.home_score===Number(h.score))result.matched++;else result.conflicts++;
 }
 return result;
}
async function provider(key,base,paths,fetcher){
 const report={credentialConfigured:!!key,authorization:key?'unverified':'missing-secret',checks:{},requestsAttempted:0};
 const payloads={};if(!key)return {report,payloads};
 for(const [name,path] of Object.entries(paths)){
  if(report.authorization==='authorization-blocked'||report.rateRemaining===0)break;
  report.requestsAttempted++;
  try{
   const r=await fetcher(base+path,{headers:{...(base===BBS?{Authorization:'Bearer '+key}:{'x-api-key':key}),Accept:'application/json'},redirect:'error',signal:transportSignal()});
   const q=num(r.headers.get('ratelimit-remaining')??r.headers.get('x-ratelimit-remaining'));if(q!==null)report.rateRemaining=q;
   const limit=num(r.headers.get('ratelimit-limit')??r.headers.get('x-ratelimit-limit'));if(limit!==null)report.rateLimit=limit;
   const status=r.status;if(!r.ok){const state=status===401?'authorization-blocked':status===403?'scope-or-plan-restricted':status===429?'rate-limited':'upstream-http-error';report.checks[name]={state,httpStatus:status};if(status===401)report.authorization=state;if(status===429)break;continue;}let j;try{j=await r.json()}catch{report.checks[name]={state:'invalid-json',httpStatus:status};continue}
   if(!r.ok||j?.error||j?.errors&&Object.keys(j.errors).length||j?.success===false){
    const state=status===401?'authorization-blocked':status===403?'scope-or-plan-restricted':status===429?'rate-limited':status>=400?'upstream-http-error':'provider-error';
    report.checks[name]={state,httpStatus:status};if(status===401)report.authorization=state;if(status===429)break;continue;
   }
   if(name==='account'&&base===BBS){const a=j?.data;if(!a||Array.isArray(a)||typeof a.plan!=='string'||typeof a.paused!=='boolean'){report.checks[name]={state:'invalid-schema',httpStatus:status};continue;}report.authorization='verified';report.subscription={plan:['free','pro','starter','basic','premium','enterprise','scale','growth'].includes(a.plan.toLowerCase())?a.plan.toLowerCase():'other',active:!a.paused};report.checks[name]={state:'verified',httpStatus:status};if(a.paused)break;continue;}
   if(!Array.isArray(j?.data)){report.checks[name]={state:'invalid-schema',httpStatus:status};continue}
   report.authorization='verified';
   const valid=j.data.filter(x=>x&&typeof x==='object'&&!Array.isArray(x));
   report.checks[name]={state:valid.length?'nonempty-payload':'empty',httpStatus:status,records:valid.length};
   payloads[name]=valid;
  }catch(e){report.checks[name]={state:'network-or-timeout',transport:transportFailure(e)}}
 }
 return {report,payloads};
}
export async function collectNFLProviders(env,{fetcher=outboundFetch,now=new Date(),verifyAccount=false}={}){
 const season=now.getUTCMonth()<6?now.getUTCFullYear()-1:now.getUTCFullYear();
 const [apiSports,big,stat]=await Promise.all([
  diagnoseNFL(env.API_FOOTBALL_KEY,{fetcher,now}),
  provider(env.BIGBALLS_API_KEY,BBS,{...(verifyAccount?{account:'/v1/user/me'}:{}),games:'/v1/nfl/games?season='+season,rosters:'/v1/nfl/rosters?season='+season},fetcher),
  provider(env.STATYX_API_KEY,ST,{schedule:'/v1/nfl/schedule?season='+season+'&season_type=REG&limit=200',depthCharts:'/v1/nfl/depth-charts?limit=200',injuries:'/v1/nfl/injuries?limit=200',routeParticipation:'/v1/nfl/route-participation?season='+season+'&limit=1',weeklyUsage:'/v1/nfl/weekly-usage?season='+season+'&week=1&season_type=REG&limit=1',defenderCoverage:'/v1/nfl/defender-coverage?season='+season+'&limit=1',teamDefense:'/v1/nfl/team-defense?season='+season+'&limit=1',teamDefenseGames:'/v1/nfl/team-defense/games?season='+season+'&limit=1',teamCoverage:'/v1/nfl/team-coverage?season='+season+'&season_type=REG&limit=1',cfbSchedule:'/v1/cfb/schedule?season='+season+'&limit=1'},fetcher)
 ]);
 let finals=null;
 if(big.payloads.games?.length){
  try{
   const start=new Date(now.getTime()-7*86400000),ymd=x=>eastDay(x).replaceAll('-','');
   const r=await fetcher('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates='+ymd(start)+'-'+ymd(now)+'&limit=100',{redirect:'error',signal:transportSignal()});
   const j=await r.json();
   if(r.ok&&Array.isArray(j.events))finals=compareFinals(big.payloads.games,j.events,season,now);
  }catch{}
 }
 return {revision:'nfl-multi-provider-v1',season,checkedAt:now.toISOString(),providers:{apiSports,bigBalls:big.report,statyx:stat.report},crossSource:{bigBallsVsESPN:finals,verifiedIndependentFinals:!!finals&&finals.matched>0&&finals.conflicts===0},modelEffects:'none-until-identity-freshness-and-metric-validation',liveInGameVerified:false};
}
export function withNFLMultiProvider(next){
 return {...next,async fetch(request,env,ctx){
  if(new URL(request.url).pathname==='/internal/football-v47-evidence')return v47Response(request,env);
  if(new URL(request.url).pathname!=='/internal/nfl-multi-provider-diagnostic')return next.fetch(request,env,ctx);
  const reply=(data,status)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  if(request.method!=='POST')return reply({error:'method-not-allowed'},405);
  // Separate read-only token: never require sharing the prediction write credential.
  const token=env.NFL_DIAGNOSTIC_TOKEN,auth=request.headers.get('Authorization')||'';
  const expected='Bearer '+(token||'');let diff=auth.length^expected.length;
  if(auth.length===expected.length)for(let i=0;i<auth.length;i++)diff|=auth.charCodeAt(i)^expected.charCodeAt(i);
  if(!token||diff)return reply({error:'unauthorized'},401);
  const control=env.API_FOOTBALL_KEY||env.BIGBALLS_API_KEY||env.STATYX_API_KEY?await transportControl():{state:'not-configured'};const report=await collectNFLProviders(env,{verifyAccount:true});return reply({...report,transportRevision:'manual-redirect-v3',control},200);
 }};
}
