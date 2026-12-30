/* Refresh research evidence independently of official daily publication.
 * One rolling compact cache, no raw data, no Cloudflare calls, no pick writes.
 */
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),E=require('../dashboard/nfl-winner-evidence.js');
const file=path.join(__dirname,'../research-ledger/matchup-decisions/nfl-tactical-current.json');
const BASE='https://site.api.espn.com/apis/site/v2/sports/football/nfl/',ts=Date.parse;
const get=async u=>{const r=await fetch(BASE+u,{signal:AbortSignal.timeout(18000),headers:{Accept:'application/json'}});if(!r.ok)throw Error('ESPN '+r.status);return r.json()};
function load(){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return {games:{}}}}
function valid(g,e,now=Date.now()){
 const at=ts(e?.observedAt);
 return E.valid(g,e,now)&&Number.isFinite(at)&&now-at<72*3600000&&e?.playerTactics?.away&&e?.playerTactics?.home;
}
// Licensed concepts require a successful current collection for this exact fixture.
// Public evidence may retain its independent 72-hour fallback window.
function authorizedRouteReady(cache,g,e,now=Date.now()){
 const at=ts(cache?.generatedAt);
 return cache?.routeConfigured===true&&cache?.sources?.['Authorized full-route charting']?.state==='provided'&&Number(cache.sources['Authorized full-route charting'].validatedPlays)>0&&Number.isFinite(at)&&at<=now&&now-at<6*3600000&&ts(e?.observedAt)===at&&!!valid(g,e,now);
}
// A non-ranked fixture can still have a bounded score-context baseline.
 // Input histories are independently verified final ESPN games, never market prices.
function gameScriptContext(fixture){
 const means={};
 for(const side of ['away','home']){
  const team=fixture?.[side],rows=fixture?.history?.[side];if(!team||!Array.isArray(rows))return null;
  const by=new Map();for(const g of rows){if(!g?.id||!Number.isFinite(g.awayScore)||g.awayScore<0||!Number.isFinite(g.homeScore)||g.homeScore<0||(g.away===team)===(g.home===team))continue;if(by.has(String(g.id)))by.set(String(g.id),null);else by.set(String(g.id),{scored:g.away===team?g.awayScore:g.homeScore,allowed:g.away===team?g.homeScore:g.awayScore,id:String(g.id)})}
  const v=[...by.values()].filter(Boolean);if(v.length<3)return null;
  means[side]={scored:v.reduce((n,g)=>n+g.scored,0)/v.length,allowed:v.reduce((n,g)=>n+g.allowed,0)/v.length,sample:v.length,gameIds:v.map(g=>g.id)};
 }
 const a=means.away,h=means.home;return {method:'verified-recent-team-score-context-v1',contextOnly:true,awayScore:(a.scored+h.allowed)/2,homeScore:(h.scored+a.allowed)/2,comparison:means,source:'Verified final ESPN team scores; context only, not an official winner forecast or calibrated score'};
}
const ymd=t=>new Date(t).toISOString().slice(0,10).replaceAll('-','');
function convert(e){return {id:String(e.id),date:e.date,competitors:e.competitions?.[0]?.competitors||[],state:e.status?.type?.state,completed:e.status?.type?.completed}}
// Private Worker returns only compact diagnostic metadata, never provider datasets.
async function providerReadiness(season,now=Date.now(),fetcher=fetch){
 const token=process.env.NFL_DIAGNOSTIC_TOKEN;
 if(!token)return {state:'not-configured',modelEffects:'none'};
 try{
  const r=await fetcher('https://currentscy-picks-api.johnnybawmie.workers.dev/internal/nfl-multi-provider-diagnostic',{method:'POST',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(65000)});
  if(!r.ok)return {state:r.status===401?'diagnostic-authentication-blocked':'unavailable',httpStatus:r.status,modelEffects:'none'};
  const j=await r.json(),at=ts(j.checkedAt);
  if(j.revision!=='nfl-multi-provider-v1'||j.season!==season||!Number.isFinite(at)||at<now-600000||at>Date.now()+10000)return {state:'unverified-response',modelEffects:'none'};
  const states=['verified','unverified','missing-secret','authorization-blocked','scope-or-plan-restricted','rate-limited','provider-error','network-or-timeout','invalid-json','invalid-schema','invalid-status-schema','plan-restricted','upstream-http-error','empty','payload-received','nonempty-payload','quota-exhausted','season-not-confirmed','no-matching-games'];
  const safe=x=>states.includes(x)?x:'unverified';
  const names={apiSports:['status','league','games','events','teamStatistics','playerStatistics'],bigBalls:['games','rosters','identity','plays','weeklyStats'],statyx:['schedule','depthCharts','injuries','routeParticipation','weeklyUsage','defenderCoverage','teamDefense','teamDefenseGames','teamCoverage','cfbSchedule']};
  const providers=Object.fromEntries(Object.entries(names).map(([n,keys])=>{const p=j.providers?.[n]||{};return [n,{authorization:safe(p.authorization),checks:Object.fromEntries(keys.filter(k=>p.checks?.[k]).map(k=>[k,{state:safe(p.checks[k].state),httpStatus:Number.isInteger(p.checks[k].httpStatus)?p.checks[k].httpStatus:null,records:Number.isInteger(p.checks[k].records)&&p.checks[k].records>=0?p.checks[k].records:null}]))}];}));
  const counts=j.crossSource?.bigBallsVsESPN;
  const crossCheck=counts&&['matched','conflicts','unmatched'].every(k=>Number.isInteger(counts[k])&&counts[k]>=0&&counts[k]<1000)?{matched:counts.matched,conflicts:counts.conflicts,unmatched:counts.unmatched}:null;
  return {state:'diagnostic-received',checkedAt:new Date(at).toISOString(),providers,crossCheck,modelEffects:'none'};
 }catch{return {state:'unavailable',modelEffects:'none'}}
}
// Prefer the five most recent verified finals. Recover older fixtures only
// when a recent summary is missing; never duplicate an event or use a future result.
async function recoverHistory(rows,verify,limit=5,maxCandidates=8){
 const seen=new Set(),ordered=[];
 for(const row of rows||[]){if(!row?.id||seen.has(String(row.id)))continue;seen.add(String(row.id));ordered.push(row);if(ordered.length>=maxCandidates)break}
 const checked=async batch=>Promise.all(batch.map(async row=>{try{return await verify(row)}catch{return null}}));
 const first=await checked(ordered.slice(0,limit)),verified=first.filter(Boolean);let attempted=first.length;
 for(let i=limit;i<ordered.length&&verified.length<limit;i++){const next=await checked([ordered[i]]);attempted++;if(next[0])verified.push(next[0])}
 return {rows:verified,attempted,recovered:verified.length-first.filter(Boolean).length,missing:Math.max(0,limit-verified.length)};
}
const RESEARCH_REVISION='football-charting-v8-matchup-evidence';
const NFL_IDS=new Set([...Array.from({length:30},(_,i)=>String(i+1)),'33','34']);
// Prefer the normal eight-day window. Extend only for uncovered teams, never fabricate a fixture or reuse a completed game.
function coveragePlan(games,now){
 const seen=new Set(),primary=[],extra=[],covered=new Set();
 const candidates=(games||[]).filter(g=>{const s=E.sides(g),k=ts(g.date);return s&&NFL_IDS.has(String(s.away.id))&&NFL_IDS.has(String(s.home.id))&&String(s.away.id)!==String(s.home.id)&&g.state==='pre'&&g.completed!==true&&Number.isFinite(k)&&k>now&&k<now+14*86400000}).sort((a,b)=>ts(a.date)-ts(b.date)||String(a.id).localeCompare(String(b.id)));
 for(const g of candidates){if(seen.has(g.id))continue;seen.add(g.id);const s=E.sides(g),ids=[String(s.away.id),String(s.home.id)];if(ts(g.date)<now+8*86400000){primary.push(g);ids.forEach(id=>covered.add(id));}else extra.push(g)}
 for(const g of extra){const s=E.sides(g),ids=[String(s.away.id),String(s.home.id)];if(ids.some(id=>!covered.has(id))){primary.push(g);ids.forEach(id=>covered.add(id))}}
 return {games:primary,scheduledTeams:[...covered],missingTeamIds:[...NFL_IDS].filter(id=>!covered.has(id)),extendedFixtures:primary.filter(g=>ts(g.date)>=now+8*86400000).length};
}
function reusable(cache,routeConfigured,now=Date.now()){
 const age=now-ts(cache?.generatedAt);
 return cache?.researchRevision===RESEARCH_REVISION&&cache.routeConfigured===routeConfigured&&Number.isFinite(age)&&age>=0&&age<6*3600000&&Object.values(cache.games||{}).some(e=>ts(e.kickoff)>now);
}
function schemeReadiness(games){
 const counts={teamSides:0,currentCharted:0,historicalLineage:0,insufficient:0,notReported:0,documentedPriorUnit:0};
 for(const g of Object.values(games||{}))for(const side of ['away','home']){
  const x=g?.playerTactics?.[side];if(!x)continue;counts.teamSides++;const r=x.coverageSchemeReadiness;
  if(!r){counts.notReported++;continue;}
  if(r.state==='current_charted')counts.currentCharted++;else if(r.state==='historical_lineage')counts.historicalLineage++;else counts.insufficient++;
  if(r.documentedPriorCoordinatorUnit===true)counts.documentedPriorUnit++;
 }
 return counts;
}
// Coverage is diagnostic, not an additional scoring factor.
function skillParticipationReadiness(games){
 const counts={teamSides:0,coveredSides:0,profiles:0,measuredDropbackProfiles:0,measuredRunProfiles:0};
 for(const g of Object.values(games||{}))for(const side of ['away','home']){
  const t=g?.playerTactics?.[side];if(!t)continue;counts.teamSides++;
  const rows=Object.values(t.skillParticipation||{}).filter(q=>q?.source==='PFR snap counts via nflverse'&&q.games===5&&q.totalSnaps>=30);
  if(rows.length)counts.coveredSides++;counts.profiles+=rows.length;
  counts.measuredDropbackProfiles+=rows.filter(q=>q.dropbackPresence?.source==='nflverse participation').length;
  counts.measuredRunProfiles+=rows.filter(q=>q.designedRunPresence?.source==='nflverse participation').length;
 }
 return counts;
}
// Player-side context counts are not unique league-wide players or route counts.
function routeRecoverySummary(games){
 const counts={teamSides:0,coveredSides:0,playerContexts:0,eligible:0,direct:0,fine:0,coarse:0,unsupported:0,scoringProfiles:0};
 for(const g of Object.values(games||{}))for(const side of ['away','home']){
  const t=g?.playerTactics?.[side];if(!t)continue;counts.teamSides++;
  const rows=Object.values(t.routeRecoveryReadiness||{}).filter(q=>q&&['eligible','direct','fine','coarse','unsupported'].every(k=>Number.isInteger(q[k])&&q[k]>=0)&&q.eligible>0&&q.eligible===q.direct+q.fine+q.coarse+q.unsupported);
  if(rows.length)counts.coveredSides++;counts.playerContexts+=rows.length;
  for(const q of rows)for(const k of ['eligible','direct','fine','coarse','unsupported'])counts[k]+=q[k];
  counts.scoringProfiles+=Object.keys(t.hybridRouteFamilies||{}).length;
 }
 return counts;
}
// Count qualified scoring evidence separately from raw source availability.
function matchupEvidenceReadiness(games){
 const keys=['qbMatchupSignals','pocketMatchupSignals','coverageSchemeSignals','targetAreaSignals','runMatchupSignals','situationalMatchupSignals','offensiveScheme','authorizedRouteConcepts'];
 const counts={teamSides:0,qualifiedSides:Object.fromEntries(keys.map(k=>[k,0])),profiles:Object.fromEntries(keys.map(k=>[k,0]))};
 for(const g of Object.values(games||{}))for(const side of ['away','home']){
  const t=g?.playerTactics?.[side];if(!t)continue;counts.teamSides++;
  for(const k of keys){const v=t[k];if(!v||typeof v!=='object'||Array.isArray(v))continue;const n=Object.keys(v).length;if(n)counts.qualifiedSides[k]++;counts.profiles[k]+=n;}
 }
 return counts;
}
async function main(){
 const now=Date.now(),old=load();
 const routeConfigured=!!(process.env.NFL_FULL_ROUTE_EXPORT||process.env.NFL_FULL_ROUTE_URL&&process.env.NFL_FULL_ROUTE_TOKEN);
 if(reusable(old,routeConfigured,now)){console.log('NFL research refresh: current cache within six hours');return}
 const season=new Date(now).getUTCFullYear()-(new Date(now).getUTCMonth()<6?1:0);
 const upcoming=new Map();
 const days=Array.from({length:9},(_,i)=>ymd(now+i*86400000));
 for(let i=0;i<days.length;i+=3)await Promise.all(days.slice(i,i+3).map(async day=>{const b=await get('scoreboard?dates='+day+'&limit=100');for(const e of b.events||[])upcoming.set(String(e.id),e)}));
 let plan=coveragePlan([...upcoming.values()].map(convert),now);
 if(plan.missingTeamIds.length){
  const extended=Array.from({length:6},(_,i)=>ymd(now+(i+9)*86400000));
  for(let i=0;i<extended.length;i+=3)await Promise.all(extended.slice(i,i+3).map(async day=>{try{const b=await get('scoreboard?dates='+day+'&limit=100');for(const e of b.events||[])upcoming.set(String(e.id),e)}catch(e){console.warn('NFL extended schedule unavailable',day)}}));
  plan=coveragePlan([...upcoming.values()].map(convert),now);
 }
 const games=plan.games;
 if(!games.length){console.log('NFL research refresh: no upcoming fixtures');return}
 const past=new Map(),weeks=Array.from({length:18},(_,i)=>i+1),errors=[];
 for(let i=0;i<weeks.length;i+=4)await Promise.all(weeks.slice(i,i+4).map(async week=>{try{const b=await get('scoreboard?dates='+season+'&seasontype=2&week='+week+'&limit=100');for(const e of b.events||[])past.set(String(e.id),e)}catch(e){errors.push({week,error:String(e.message)})}}));
 const history=[...past.values()].map(convert).filter(g=>E.sides(g)&&g.completed===true&&ts(g.date)<now);
 if(errors.length)console.warn('Some NFL history weeks unavailable',JSON.stringify(errors));
 if(!history.length)throw Error('No completed NFL scoreboard games');
 const cache=new Map();
 async function summary(g){if(!cache.has(g.id))cache.set(g.id,get('summary?event='+encodeURIComponent(g.id)).catch(()=>null));return cache.get(g.id)}
 const fixtures=[],meta={},historyRecovery={attempted:0,recovered:0,missing:0};
 for(let i=0;i<games.length;i+=3)await Promise.all(games.slice(i,i+3).map(async g=>{
  const j=await summary(g),c=j?.header?.competitions?.[0],s=E.sides(g);
  if(!E.identity(g,j)||c.status?.type?.state!=='pre'||c.status?.type?.completed===true)return;
  const historyBy={};
  for(const side of ['away','home']){
   const rows=history.filter(x=>x.competitors.some(y=>String(y.team?.id)===String(s[side].id))).sort((a,b)=>ts(b.date)-ts(a.date));
   const verified=await recoverHistory(rows,async x=>{
    const h=await summary(x);if(!E.historical(x,h,s[side].id,Date.now(),ts(g.date)))return null;
    const a=h.header.competitions[0].competitors.find(z=>z.homeAway==='away'),b=h.header.competitions[0].competitors.find(z=>z.homeAway==='home');
    const as=E.sides(x);if(a?.score==null||b?.score==null||!Number.isFinite(Number(a.score))||!Number.isFinite(Number(b.score)))return null;
    return {id:x.id,day:new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x.date)),away:as.away.abbreviation,home:as.home.abbreviation,awayScore:Number(a.score),homeScore:Number(b.score)}
   });historyBy[side]=verified.rows;for(const key of Object.keys(historyRecovery))historyRecovery[key]+=verified[key];
  }
  if(historyBy.away.length<3||historyBy.home.length<3)return;
  fixtures.push({id:g.id,kickoff:g.date,away:s.away.abbreviation,home:s.home.abbreviation,history:historyBy});
  meta[g.id]={gameId:g.id,kickoff:g.date,awayId:String(s.away.id),homeId:String(s.home.id),scoreContext:gameScriptContext(fixtures.at(-1))};
 }));
 if(!fixtures.length)throw Error('No score-verified pregame tactical fixtures');
 const result=JSON.parse(execFileSync('python3',[path.join(__dirname,'nfl-tactical-data.py')],{input:JSON.stringify({season,fixtures}),encoding:'utf8',timeout:360000,maxBuffer:24*1024*1024}));
 const collected=ts(result.observedAt),end=Date.now(),out={};
 if(!Number.isFinite(collected)||collected>end)throw Error('Invalid collector observation time');
 let profiles=0,fixtureCount=0,defensiveProfiles=0,situationalTeams=0,situationalProfiles=0,coachingTeams=0,offensiveParticipationProfiles=0,historicalTeProfiles=0,lineProfiles=0,offensiveSchemeProfiles=0,routeFamilyProfiles=0,fullRouteProfiles=0;
 for(const g of games){
  const t=result.playerTactics?.[g.id],m=meta[g.id];
  if(m&&collected<ts(g.date)&&t?.away?.games>=3&&t?.home?.games>=3&&t.away.team===E.sides(g).away.abbreviation.replace(/^LAR$/,'LA').replace(/^WSH$/,'WAS').replace(/^JAC$/,'JAX')&&t.home.team===E.sides(g).home.abbreviation.replace(/^LAR$/,'LA').replace(/^WSH$/,'WAS').replace(/^JAC$/,'JAX')){
   out[g.id]={...m,observedAt:result.observedAt,playerTactics:t};fixtureCount++;
   for(const side of ['away','home']){profiles+=Object.keys(t[side].receivingTracking||{}).length;offensiveParticipationProfiles+=Object.keys(t[side].offensiveParticipation||{}).length;historicalTeProfiles+=Object.keys(t[side].historicalTeParticipation||{}).length;if(t[side].offensiveLine?.games?.length>=3)lineProfiles++;offensiveSchemeProfiles+=Object.keys(t[side].offensiveScheme||{}).length;routeFamilyProfiles+=Object.keys(t[side].hybridRouteFamilies||{}).length;fullRouteProfiles+=Object.keys(t[side].authorizedRouteConcepts||{}).length;defensiveProfiles+=Object.keys(t[side].defensiveWorkload||{}).length;if(t[side].situationalDefense?.thirdDown&&t[side].situationalDefense?.redZone)situationalTeams++;situationalProfiles+=Object.keys(t[side].situationalMatchupSignals||{}).length;if(t[side].coachingAdjustments?.games>=3&&t[side].coachingAdjustments?.halftime?.epa)coachingTeams++;}
  }else if(valid(g,old.games?.[g.id],end))out[g.id]=old.games[g.id];
 }
 if(!fixtureCount||!profiles||!defensiveProfiles||!situationalTeams||!situationalProfiles)throw Error('Missing newly collected receiving, workload or situational evidence; existing cache preserved');
 if(!coachingTeams)console.warn('Phase 8 coaching evidence unavailable; no coaching effects emitted');
 const multiProviderReadiness=await providerReadiness(season);
 const report={multiProviderReadiness,historyRecovery,schemaVersion:1,researchRevision:RESEARCH_REVISION,schemeReadiness:schemeReadiness(out),skillParticipationReadiness:skillParticipationReadiness(out),routeRecoverySummary:routeRecoverySummary(out),matchupEvidenceReadiness:matchupEvidenceReadiness(out),scheduleCoverage:{scheduledTeams:plan.scheduledTeams.length,missingTeamIds:plan.missingTeamIds,extendedFixtures:plan.extendedFixtures,verifiedTeams:new Set(Object.values(out).flatMap(g=>[g.awayId,g.homeId])).size},routeConfigured,generatedAt:result.observedAt,season,scope:'Rolling research-only tactical evidence; no official scoring changes',sources:result.sources,license:result.license,games:out};
 fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(report)+'\n');fs.renameSync(tmp,file);
 console.log(JSON.stringify({researchTacticalFixtures:fixtureCount,receivingProfiles:profiles,defensiveProfiles,situationalTeams,situationalProfiles,coachingTeams,offensiveParticipationProfiles,historicalTeProfiles,lineProfiles,offensiveSchemeProfiles,routeFamilyProfiles,fullRouteProfiles,cachedFixtures:Object.keys(out).length,observedAt:result.observedAt}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={RESEARCH_REVISION,coveragePlan,reusable,schemeReadiness,valid,load,authorizedRouteReady,gameScriptContext,providerReadiness,recoverHistory,skillParticipationReadiness,routeRecoverySummary,matchupEvidenceReadiness};
