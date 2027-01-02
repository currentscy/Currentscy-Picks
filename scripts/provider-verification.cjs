/* V4.5.2: read-only live verification and compact final-result cross-check evidence. */
'use strict';
const path=require('node:path'),A=require('./pick-audit.cjs'),R=require('./stabilize-learning.cjs');
const VERSION='provider-verification-v452',BASE='https://site.api.espn.com/apis/site/v2/sports/',WORKER='https://currentscy-picks-api.johnnybawmie.workers.dev',ORIGIN='https://currentscy.github.io',ROOT=path.join(__dirname,'../research-ledger'),DAY=86400000,ts=Date.parse,finite=Number.isFinite;
const read=(file,d)=>A.read(path.join(ROOT,file),d),arr=x=>Array.isArray(x)?x:[],id=x=>String(x??'').trim(),validId=x=>/^[A-Za-z0-9:_-]{1,100}$/.test(id(x));
const individual=s=>s==='ufc'||s.startsWith('tennis-');
function day(now){const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('')}
function freshness(value,now,ttl){const t=ts(value);return !finite(t)?'unknown':t>now+60000?'future':now-t>ttl?'stale':'fresh'}
function fixture(c,e,sport,verifiedSingles=false){const cs=c?.competitors;if(!Array.isArray(cs)||cs.length!==2)return null;const ids=cs.map(x=>id(x.team?.id||x.athlete?.id||x.id));const start=ts(c.date||c.startDate||e.date),eventId=id(e.id),gameId=id(individual(sport)?c.id:e.id);
 if(!validId(eventId)||!validId(gameId)||!ids.every(validId)||ids[0]===ids[1]||!finite(start))return null;
 if(!individual(sport)&&(!cs.some(x=>x.homeAway==='away')||!cs.some(x=>x.homeAway==='home')))return null;
 const type=c.status?.type||(!individual(sport)?e.status?.type:null);if(!type||typeof type.completed!=='boolean'||/cancel|abandon|postpon|suspend|walkover|retir|no.contest|withdraw/i.test([type.name,type.description].join(' ')))return null;
 if(sport.startsWith('tennis-')){const accepted=sport==='tennis-atp'?['male','m','men']:['female','f','women'];if(!cs.every(x=>{
  const gender=String(x.athlete?.gender?.name||x.athlete?.gender||'').toLowerCase();
  return gender?accepted.includes(gender):verifiedSingles&&x.type==='athlete'&&!!x.athlete?.displayName;
 }))return null}
 const score=x=>typeof x?.score==='number'&&Number.isSafeInteger(x.score)&&x.score>=0?x.score:typeof x?.score==='string'&&/^\d{1,3}$/.test(x.score)?Number(x.score):null;
 const nativeFinalScores=['nhl','mlb'].includes(sport)&&type.completed?{away:score(cs.find(x=>x.homeAway==='away')),home:score(cs.find(x=>x.homeAway==='home'))}:null;
 const settlementScores=(sport==='nba'||sport.startsWith('soccer-'))&&type.completed?{away:score(cs.find(x=>x.homeAway==='away')),home:score(cs.find(x=>x.homeAway==='home'))}:null;
 return {eventId,gameId,start,ids:ids.slice().sort(),participants:cs.map((x,i)=>({id:ids[i],side:x.homeAway||null,name:x.team?.displayName||x.athlete?.displayName||''})),completed:type.completed,state:type.state||null,...(nativeFinalScores?{nativeFinalScores}:{}),...(settlementScores?{settlementScores}:{})}}
function schedule(data,sport,from,to){if(!Array.isArray(data?.events))return {state:'invalid-schema',count:null,fixtures:[]};const seen=new Map(),conflicts=new Set();for(const e of data.events){const tennis=sport.startsWith('tennis-'),tour=sport.slice(7);
 const slugs=arr(data.leagues).map(l=>l.slug).filter(Boolean);
 const groups=arr(e.groupings),singles=new Set();
 if(tennis){
  if(slugs.length&&slugs.some(slug=>slug!==tour))continue;
  // ESPN singles rows can omit gender. Require both the tour and exact singles grouping.
  const expected=tour==='atp'?'mens-singles':'womens-singles';
  for(const g of groups)if(g.grouping?.slug===expected)for(const c of arr(g.competitions))singles.add(c);
 }
 const comps=tennis&&groups.length?[...singles]:individual(sport)?[...arr(e.competitions),...groups.flatMap(g=>arr(g.competitions))]:[e.competitions?.[0]];
 for(const c of comps){const x=fixture(c,e,sport,slugs.length>0&&singles.has(c));if(!x||x.start<from||x.start>=to)continue;const prev=seen.get(x.gameId);if(prev&&(prev.start!==x.start||prev.ids.join('|')!==x.ids.join('|')))conflicts.add(x.gameId);else seen.set(x.gameId,x)}}const fixtures=[...seen.values()].filter(x=>!conflicts.has(x.gameId));return {state:conflicts.size?'conflict':fixtures.length?'verified-payload':data.events.length?'unverified-payload':'empty-schedule',count:fixtures.length,rawEvents:data.events.length,conflicts:conflicts.size,fixtures}}
function sameFixture(g,data,sport){const c=data?.header?.competitions?.find(x=>id(x.id||data.header.id)===g.gameId);if(!c)return false;const v=fixture(c,{id:g.eventId,date:c.date},sport);return !!v&&v.gameId===g.gameId&&v.start===g.start&&v.ids.join('|')===g.ids.join('|')&&(individual(sport)||g.participants.every(p=>v.participants.some(x=>x.id===p.id&&x.side===p.side)))&&(!g.completed||v.completed)}
function classifyHttp(status){return status===401||status===403?'authorization-blocked':status===429?'rate-limited':status===404?'route-unavailable':status>=500?'upstream-unavailable':'http-error'}
// One bounded JSON request policy for the existing scheduled collectors.
// Do not write raw provider responses or credentials to the ledger.
function quotaNumber(headers,keys){for(const k of keys){const v=headers?.get?.(k);if(v!=null&&/^\d+$/.test(v)&&Number.isSafeInteger(Number(v)))return Number(v)}return null}
function quotaInfo(headers,now=Date.now()){
 const raw=headers?.get?.('retry-after'),delay=raw==null?null:/^\d+$/.test(raw)?Number(raw):Math.ceil((Date.parse(raw)-now)/1000);
 return {remaining:quotaNumber(headers,['x-ratelimit-requests-remaining','x-cito-credits-remaining','ratelimit-remaining','x-ratelimit-remaining','x-ratelimit-requests-left']),limit:quotaNumber(headers,['x-ratelimit-requests-limit','ratelimit-limit','x-ratelimit-limit']),retryAfterSeconds:Number.isFinite(delay)&&delay>=0?Math.min(delay,86400):null};
}
async function request(url,fetcher=fetch,options={},clock=Date.now){
 const start=clock(),{timeoutMs=18000,safeProviderError=false,...init}=options;
 try{
  const res=await fetcher(url,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeoutMs),headers:{Accept:'application/json',Origin:ORIGIN,...init.headers}});
  const observedAt=new Date(clock()).toISOString(),meta={httpStatus:res.status,observedAt,latencyMs:Math.max(0,clock()-start),responseAgeSeconds:quotaNumber(res.headers,['age']),cors:res.headers?.get?.('access-control-allow-origin')||null,quota:quotaInfo(res.headers,clock())};
  if(!res.ok){let diagnostic=null;if(safeProviderError)try{const j=await res.json();diagnostic={upstreamStatus:Number.isInteger(j.upstreamStatus)?j.upstreamStatus:null,error:['unauthorized','missing-secret','provider-unavailable','provider-rejected-request','invalid-provider-response','unsupported-request'].includes(j.error)?j.error:null,category:['plan','quota','authentication','invalid-parameters','other'].includes(j.category)?j.category:null,transport:typeof j.transport==='string'&&/^[a-z-]{1,60}$/.test(j.transport)?j.transport:null};}catch{}return {meta:{...meta,state:classifyHttp(res.status),...(diagnostic?{diagnostic}:{})},data:null};}
  let data;try{data=await res.json()}catch{return {meta:{...meta,state:'invalid-json'},data:null}}
  return {meta:{...meta,state:'reachable'},data}
 }catch(e){return {meta:{httpStatus:null,observedAt:new Date(clock()).toISOString(),latencyMs:Math.max(0,clock()-start),state:e.name==='TimeoutError'||e.name==='AbortError'?'timeout':'network-error'},data:null}}
}
// Session-local to a single job, not shared across tenants or retained across runs.
// Exact URL and normalized headers distinguish credentials, routes and repeated
// parameters; a 403 on one entitlement must not disable a different product.
function createRequestManager({fetcher=fetch,clock=Date.now,maxRequests=500,maxEntries=256}={}){
 const entries=new Map(),cooldowns=new Map(),metrics={logical:0,network:0,reused:0,suppressed:0,reachable:0,failed:0,byHost:{}};
 const get=async(url,options={})=>{
  metrics.logical++;
  const u=new URL(url),host=u.hostname,headers=[...new Headers(options.headers||{}).entries()];
  const key=JSON.stringify([u.href,headers]),scope=JSON.stringify([host,host.endsWith('.workers.dev')?(u.searchParams.get('endpoint')||u.pathname):null,headers]);
  if(entries.has(key)){metrics.reused++;return entries.get(key)}
  const block=cooldowns.get(scope);
  if(block&&block.until>clock()||metrics.network>=maxRequests){
   metrics.suppressed++;return {meta:{state:block&&block.until>clock()?block.state:'request-budget-exhausted',httpStatus:null,observedAt:new Date(clock()).toISOString(),requestSuppressed:true},data:null};
  }
  metrics.network++;const tally=metrics.byHost[host]??={requests:0,reachable:0,failed:0,quotaRemaining:null};
  tally.requests++;
  const pending=(async()=>{
   const r=await request(u.href,fetcher,{...options,headers:Object.fromEntries(headers)},clock),q=r.meta.quota;
   if(q?.remaining!=null)tally.quotaRemaining=q.remaining;
   if(r.meta.state==='reachable'){metrics.reachable++;tally.reachable++}else{metrics.failed++;tally.failed++}
   // Only rate limits are cross-route. Unauthorized scope/plan errors remain
   // per-request; never treat an unavailable credential as a valid payload.
   if(r.meta.state==='rate-limited'||q?.remaining===0)cooldowns.set(scope,{state:'rate-limited',until:clock()+Math.max(60,q?.retryAfterSeconds??60)*1000});
   return r;
  })();
  entries.set(key,pending);
  try{return await pending}finally{while(entries.size>maxEntries)entries.delete(entries.keys().next().value)}
 };
 return {get,metrics};
}
function probeResult(r,validation,now,ttl=15*60000){const state=r.meta.state!=='reachable'?r.meta.state:validation.state;const stamp=validation.sourceTimestamp||null;const age=r.meta.responseAgeSeconds;const timestampState=stamp?freshness(stamp,now,ttl):'unknown';const stale=timestampState==='stale'||timestampState==='future'||finite(age)&&age*1000>ttl;return {...r.meta,...validation,state:stale&&['verified-payload','partial-payload','empty-schedule','reachable'].includes(state)?'stale-payload':state,sourceTimestamp:stamp,sourceFreshness:timestampState,timestampKind:validation.timestampKind||'not-supplied',providerDataTimestampVerified:validation.timestampKind==='provider-data'&&timestampState==='fresh',responseCacheAgeKnown:finite(age),browserCorsVerified:r.meta.cors===ORIGIN||r.meta.cors==='*'}}
function inspectHealth(j,kind){
 if(!j||typeof j!=='object'||j.ok!==true)return {state:'unverified-payload'};
 if(kind==='worker')return {state:'verified-payload',revision:j.version||null,bindings:{cfbd:j.cfbdConfigured===true,apiFootball:j.apiFootballConfigured===true,striker:j.strikerConfigured===true,database:j.databaseConfigured===true},ufcStatsHistoryConnected:j.ufcStatsHistoryConnected===true};
 if(kind==='ai')return {state:j.configured===true?'verified-payload':'not-configured',revision:j.revision||null,bindings:{groq:j.providers?.groq===true,gemini:j.providers?.gemini===true,workersAI:j.providers?.workersAI===true},inferenceVerified:false};
 if(kind==='ufc')return {state:j.verified===true?'verified-payload':'partial-payload',independentHistoryVerified:j.verified===true};
 return {state:'reachable',configurationOnly:true}
}
function verifiedHistorical(sport,archive,now){return arr(archive).filter(x=>R.valid(x,now)&&x.sport===sport).sort((a,b)=>b.start-a.start)[0]||null}
function archivedStatus(j,rows,now,ttl=48*3600000){const n=arr(rows).length,stamp=j?.observedAt||j?.collectedAt||j?.generatedAt||null;return {state:n?freshness(stamp,now,ttl)==='fresh'?'archive-available':'archive-stale-or-unverified':'archive-unavailable',records:n,sourceTimestamp:stamp,sourceFreshness:freshness(stamp,now,ttl),independentLiveProbe:false}}
function boardUrl(route,date,sport){return BASE+route+'/scoreboard?dates='+date+'&limit=500'+(sport==='ncaa'?'&groups=80':sport==='ncaab'?'&groups=50':'')}
// ESPN can index a late-evening Pacific fixture under the preceding UTC date.
function historicalDates(old){const out=[day(old.start),R.code(old.start)];try{const d=new URL(old.source).searchParams.get('dates');if(/^\d{8}$/.test(d||''))out.unshift(d)}catch{}return [...new Set(out)]}
function matchHistorical(old,fixtures){return fixtures.find(x=>x.gameId===old.id.split(':').at(-1)&&x.ids.join('|')===old.ids.slice().sort().join('|')&&x.start===old.start&&x.completed)}
function arrayStatus(rows,check){if(!Array.isArray(rows))return {state:'invalid-schema',records:null};const n=rows.filter(check).length;return {state:n?'verified-payload':rows.length?'unverified-payload':'empty-payload',records:n}}
// CFBD football season spans the calendar-year boundary. Keep the diagnostic
// aligned with scripts/ncaa-cfbd.py (UTC July rollover), not the scoreboard date.
function cfbdProbeSpec(now){
 const d=new Date(now),season=d.getUTCFullYear()-(d.getUTCMonth()<6?1:0);
 return {season,url:WORKER+'/cfbd?type=games&year='+season+'&team=Alabama',
  inspect:j=>j?.ok===true&&j.source==='CFBD'&&Number(j.year)===season&&j.type==='games'
   ?{...arrayStatus(j.items,x=>validId(x.id)&&typeof x.homeTeam==='string'&&typeof x.awayTeam==='string'),season,sourceTimestamp:j.verifiedAt,timestampKind:'gateway-retrieval'}
   :{state:'unverified-payload',season}};
}

function workerUrl(endpoint,params={}){const u=new URL(WORKER+'/');u.searchParams.set('endpoint',endpoint);for(const [k,v] of Object.entries(params))u.searchParams.set(k,String(v));return u.toString()}
// Historical availability verification is diagnostic only. Reuse it for at
// most 24h when the archive still names precisely the same completed fixture.
// Keep the original timestamp and never turn it into fresh model evidence.
function reusableHistorical(previous,sport,old,now){
 if(previous?.version!==VERSION||!old)return null;
 const h=previous.scopes?.[sport]?.history,at=ts(h?.observedAt),identity={start:old.start,ids:old.ids.slice().sort()};
 if(h?.state!=='verified-payload'||!finite(at)||at>now||now-at>=86400000||h.fixtureId!==old.id.split(':').at(-1)||h.fixtureStart!==identity.start||JSON.stringify(h.participantIds)!==JSON.stringify(identity.ids)||!historicalDates(old).includes(h.date))return null;
 return {...h,reusedFromPriorReport:true};
}
function reusableHistoricalDetail(previous,sport,old,now){
 const d=previous.scopes?.[sport]?.detail,at=ts(d?.observedAt);
 if(!reusableHistorical(previous,sport,old,now)||d?.state!=='verified-payload'||d.historical!==true||d.fixtureId!==old.id.split(':').at(-1)||!finite(at)||at>now||now-at>=86400000)return null;
 return {...d,reusedFromPriorReport:true};
}
function scopeState(current,history,summary){if(current.some(x=>x.state==='verified-payload')&&summary?.state==='verified-payload')return 'schedule-and-detail-verified';if(current.some(x=>x.state==='verified-payload'))return 'schedule-verified-detail-unverified';if(history?.state==='verified-payload')return 'historical-route-verified-current-unconfirmed';if(current.every(x=>x.state==='empty-schedule'))return 'reachable-empty-schedule';return 'unverified'}
// Candidate probes never silently replace production data or imply equivalent coverage.
function freeSourcePlan(providers,now){
 const bad=k=>providers[k]?.state!=='verified-payload',year=new Date(now).getUTCFullYear(),start=new Date(now).getUTCMonth()>=6?year:year-1,season=start+'-'+String(start+1).slice(-2);
 const soccer=bad('striker')||bad('sportsdb')||bad('api-football'),out=[];
 if(soccer){
  for(const league of ['en.1','es.1','de.1','it.1','fr.1'])out.push({id:'openfootball-'+league,url:'https://raw.githubusercontent.com/openfootball/football.json/master/'+season+'/'+league+'.json',coverage:'fixtures and final scores only',kind:'fixtures',season});
  out.push({id:'football-data-catalog',url:'https://api.football-data.org/v4/competitions',coverage:'competition catalog; free key required for match data',kind:'catalog'});
  out.push({id:'statsbomb-catalog',url:'https://raw.githubusercontent.com/hudl/open-data/master/data/competitions.json',coverage:'selected historical event data; not live player statistics',kind:'historical'});
 }
 if(bad('sportsdb'))out.push({id:'sportsdb-public',url:'https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=Arsenal',coverage:'public test tier; team metadata only',kind:'team'});
 if(bad('ufc-independent'))out.push({id:'fight-canon-release',url:'https://api.github.com/repos/jadevit/fight-canon-db/releases/latest',coverage:'historical database release; not independent fight-level verification',kind:'release'});
 return out
}
function reusableCandidate(previous,spec,now){
 const p=previous?.freeAlternatives?.[spec.id],at=ts(p?.observedAt);
 if(previous?.version!==VERSION||p?.source!==spec.url||p.productionEligible!==false||!['candidate-payload-verified','catalog-verified-key-required','historical-catalog-verified','archive-release-verified'].includes(p.state)||!finite(at)||at>now||now-at>=86400000)return null;
 return {...p,reusedFromPriorReport:true};
}
function validateFreeSource(spec,data,now){
 if(spec.kind==='fixtures'){
  const rows=arr(data?.matches),valid=rows.filter(x=>typeof x.team1==='string'&&typeof x.team2==='string'&&x.team1!==x.team2&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)),finals=valid.filter(x=>Array.isArray(x.score?.ft)&&x.score.ft.length===2&&x.score.ft.every(v=>Number.isSafeInteger(v)&&v>=0)&&Date.parse(x.date)<now);
  const latest=finals.map(x=>x.date).sort().at(-1)||null;
  return {state:rows.length&&valid.length===rows.length&&finals.length?'candidate-payload-verified':'unverified-payload',records:valid.length,finals:finals.length,latestFinalDate:latest};
 }
 if(spec.kind==='catalog')return {state:arr(data?.competitions).some(x=>x.code==='PL'&&validId(x.id))?'catalog-verified-key-required':'unverified-payload',records:arr(data?.competitions).length};
 if(spec.kind==='historical')return {state:arr(data).some(x=>Number.isInteger(x.competition_id)&&Number.isInteger(x.season_id))?'historical-catalog-verified':'unverified-payload',records:arr(data).length};
 if(spec.kind==='team')return {state:arr(data?.teams).some(x=>validId(x.idTeam)&&String(x.strTeam||'').toLowerCase()==='arsenal')?'candidate-payload-verified':'unverified-payload'};
 if(spec.kind==='release')return {state:arr(data?.assets).some(x=>x.name==='canon.db')?'archive-release-verified':'unverified-payload',publishedAt:data?.published_at||null};
 return {state:'unverified-payload'}
}
// Recovered V88 NBA directories. Compare both participants against the
// scheduled fixture without joining unrelated provider IDs or using odds.
function nbaDirectory(provider,data,fixture){
 const bdl=provider==='balldontlie',rows=arr(bdl?data?.data:data?.teams);
 const norm=x=>typeof x==='string'?x.trim().toLowerCase().replace(/\s+/g,' '):'';
 const teams=rows.filter(x=>x&&(bdl||String(x.idLeague)==='4387'&&x.strSport==='Basketball'))
  .map(x=>({id:id(bdl?x.id:x.idTeam),name:norm(bdl?x.full_name:x.strTeam)})).filter(t=>validId(t.id)&&t.name);
 const names=arr(fixture?.participants).map(t=>norm(t.name));
 const matches=names.map(name=>teams.filter(t=>t.name===name));
 const ok=names.length===2&&new Set(names).size===2&&matches.every(m=>m.length===1&&teams.filter(t=>t.id===m[0].id).length===1);
 return {state:ok?'verified-payload':teams.length?'identity-unconfirmed':'unverified-payload',
  records:teams.length,coverage:'NBA team names only',productionEligible:false};
}
// Current franchise names and exact home/away plus scheduled UTC timestamp.
const nbaName=x=>String(x??'').trim().toLowerCase().replace(/\s+/g,' ').replace(/^la (clippers|lakers)$/,'los angeles $1');
function nbaGameFixture(g){
 const sides=g?.competitions?.[0]?.competitors||g?.competitors||[];
 return {start:Date.parse(g?.date),participants:sides.map(x=>({side:x.homeAway,name:x.team?.displayName}))};
}
function bdlSlateUrl(days){
 const u=new URL('https://api.balldontlie.io/v1/games');u.searchParams.set('per_page','100');
 for(const d of [...new Set(days)].filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)).slice(0,3))u.searchParams.append('dates[]',d);
 return u.toString();
}
function bdlDays(stamp){
 const day=t=>new Date(t).toISOString().slice(0,10);
 return [day(stamp-86400000),day(stamp),day(stamp+86400000)];
}
function bdlGameMatch(data,fixture){
 const rows=arr(data?.data),a=fixture?.participants?.find(x=>x.side==='away'),h=fixture?.participants?.find(x=>x.side==='home');
 if(!a||!h||!nbaName(a.name)||!nbaName(h.name)||nbaName(a.name)===nbaName(h.name)||!finite(fixture.start)||!Array.isArray(data?.data))return null;
 const matches=rows.filter(r=>validId(r?.id)&&validId(r.visitor_team?.id)&&validId(r.home_team?.id)&&String(r.visitor_team.id)!==String(r.home_team.id)&&r.postponed!==true&&nbaName(r.visitor_team.full_name)===nbaName(a.name)&&nbaName(r.home_team.full_name)===nbaName(h.name)&&finite(ts(r.datetime))&&Math.abs(ts(r.datetime)-fixture.start)<=15*60000);
 if(matches.length!==1||rows.filter(r=>id(r?.id)===id(matches[0].id)).length!==1)return null;
 return matches[0];
}
function bdlFinalCheck(data,event,teamId,record){
 const match=bdlGameMatch(data,nbaGameFixture(event));if(!match)return 'unconfirmed';
 if(!['final'].includes(String(match.status_state||match.status).toLowerCase())||![match.visitor_team_score,match.home_team_score,record?.scoreFor,record?.scoreAgainst].every(x=>Number.isSafeInteger(x)&&x>=0)||match.visitor_team_score===match.home_team_score)return 'unconfirmed';
 const own=(event.competitions?.[0]?.competitors||event.competitors||[]).find(x=>String(x.team?.id)===String(teamId));
 if(!['away','home'].includes(own?.homeAway))return 'unconfirmed';
 const [forScore,against]=own.homeAway==='away'?[match.visitor_team_score,match.home_team_score]:[match.home_team_score,match.visitor_team_score];
 return forScore===record.scoreFor&&against===record.scoreAgainst?'verified':'conflict';
}
// A provider game can independently validate at most one canonical fixture.
// Keep identical observations, but quarantine every association involved in
// conflicting identities or scores, including cross-date/slate duplicates.
function uniquelyMappedFinals(rows){
 const byEvent=new Map(),byProvider=new Map();
 for(const r of rows){
  if(!validId(r?.eventId)||!validId(r?.providerGameId)||!finite(ts(r.observedAt)))continue;
  const key=(r.scope||'')+'|'+r.eventId,provider=String(r.providerGameId);
  if(!byEvent.has(key))byEvent.set(key,[]);
  byEvent.get(key).push(r);
  if(!byProvider.has(provider))byProvider.set(provider,new Set());
  byProvider.get(provider).add(key);
 }
 const signature=r=>JSON.stringify([r.kickoff,r.awayId,r.homeId,r.awayScore,r.homeScore,String(r.providerGameId)]);
 return [...byEvent.values()].flatMap(group=>{
  if(new Set(group.map(signature)).size!==1||group.some(r=>byProvider.get(String(r.providerGameId)).size!==1))return [];
  return [group.reduce((latest,r)=>ts(r.observedAt)>ts(latest.observedAt)?r:latest)];
 });
}
// Reuse the existing slate response. Persist only compact, identity-linked final evidence.
function bdlFinalEvidence(data,fixtures,observedAt){
 const at=ts(observedAt);if(!finite(at))return [];
 const out=[];
 for(const f of fixtures||[]){
  if(!f.completed||!validId(f.eventId)||!finite(f.start)||f.start>=at)continue;
  const a=f.participants?.find(x=>x.side==='away'),h=f.participants?.find(x=>x.side==='home'),m=bdlGameMatch(data,f);
  if(!a||!h||!validId(a.id)||!validId(h.id)||a.id===h.id||!m||String(m.status_state||m.status).toLowerCase()!=='final'||![m.visitor_team_score,m.home_team_score].every(x=>Number.isSafeInteger(x)&&x>=0)||m.visitor_team_score===m.home_team_score)continue;
  const value={eventId:String(f.eventId),kickoff:new Date(f.start).toISOString(),awayId:String(a.id),homeId:String(h.id),awayScore:m.visitor_team_score,homeScore:m.home_team_score,providerGameId:String(m.id),observedAt};
  out.push(value);
 }
 return uniquelyMappedFinals(out).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,40);
}
// Existing NBA key only. One bounded stat capability request for a recently
// completed identity-linked fixture; no subscription changes or retries on refusal.
// Persist only exact paired workload evidence, never raw player records.
function bdlWorkloadEvidence(data,fixture,match,summary,observedAt){
 const W=require('../ai-core/workload-standard.js'),at=ts(observedAt),a=fixture?.participants?.find(x=>x.side==='away'),h=fixture?.participants?.find(x=>x.side==='home');
 if(!a||!h||!fixture.completed||!sameFixture(fixture,summary,'nba')||!match||bdlGameMatch({data:[match]},fixture)!==match||String(match.status_state||match.status).toLowerCase()!=='final'||!finite(at)||!(fixture.start<at)||!Array.isArray(data?.data)||!data.data.length||data.meta?.next_cursor!=null)return [];
 const comp=summary.header.competitions.find(x=>id(x.id||summary.header.id)===fixture.gameId),score=side=>Number(comp.competitors.find(x=>x.homeAway===side)?.score);
 if(score('away')!==match.visitor_team_score||score('home')!==match.home_team_score)return [];
 const g={scope:'nba',gameId:fixture.gameId,eventId:fixture.eventId,kickoff:new Date(fixture.start).toISOString(),sides:[{id:a.id,side:'away'},{id:h.id,side:'home'}]},official=W.historical(g,summary,at);if(!official)return [];
 const norm=x=>String(x??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''),rows=data.data,providerIds=rows.map(x=>id(x.player?.id)),out=[];
 for(const [side,providerTeam] of [['away',match.visitor_team],['home',match.home_team]]){
  const teamId=id(providerTeam?.id),players=official.sides[side].players;
  for(const p of players){
   const name=norm(p.name),same=rows.filter(x=>id(x.game?.id)===id(match.id)&&id(x.team?.id)===teamId&&norm([x.player?.first_name,x.player?.last_name].join(' '))===name);
   if(!name||players.filter(x=>norm(x.name)===name).length!==1||same.length!==1)continue;
   const x=same[0],providerPlayerId=id(x.player?.id);if(!validId(providerPlayerId)||providerIds.filter(y=>y===providerPlayerId).length!==1)continue;
   for(const metric of ['minutes','fga','fta']){
    const actual=p.metrics[metric],value=metric==='minutes'?W.number(x.min,'minutes'):x[metric];
    if(!finite(actual)||actual<0||!finite(value)||value<0||metric!=='minutes'&&(!Number.isSafeInteger(value)||!Number.isSafeInteger(actual)))continue;
    // Minutes can be rounded by either provider. Verify only exact agreement;
    // never turn precision differences into mismatched player participation.
    if(metric==='minutes'&&Math.abs(actual-value)>1e-7)continue;
    out.push({teamId:official.sides[side].teamId,playerId:p.id,providerPlayerId,metric,official:actual,provider:value,status:actual===value||metric==='minutes'?'verified':'conflict'});
   }
  }
 }
 return out;
}
async function bdlWorkloadProbe(slate,fixtures,get,now,key,previous){
 const old=previous?.providers?.balldontlie?.workload,stamp=ts(old?.observedAt);
 if(old?.state==='authorization-blocked')return {...old,requests:0,reusedFromPriorReport:true,requestSuppressed:true};
 if(finite(stamp)&&now-stamp<DAY)return {...old,requests:0,reusedFromPriorReport:true};
 if(!key||slate?.meta?.state!=='reachable'||!Number.isInteger(slate.meta.quota?.remaining)||slate.meta.quota.remaining<2)return {state:'quota-or-access-unverified',requests:0};
 const unique=new Map(fixtures.filter(f=>f.completed&&f.start<now&&now-f.start<3*DAY).map(f=>[f.eventId,f]));
 const selected=[...unique.values()].sort((a,b)=>b.start-a.start).map(f=>({f,m:bdlGameMatch(slate.data,f)})).find(({m})=>m&&String(m.status_state||m.status).toLowerCase()==='final');
 if(!selected)return {state:'no-eligible-final',requests:0};
 const {f,m}=selected,u='https://api.balldontlie.io/v1/stats?per_page=100&game_ids%5B%5D='+encodeURIComponent(String(m.id));
 const response=await get(u,{headers:{Authorization:key}}),observedAt=response.meta.observedAt,base={state:response.meta.state,observedAt,httpStatus:response.meta.httpStatus,requests:1,eventId:f.eventId,providerGameId:String(m.id),kickoff:new Date(f.start).toISOString(),awayId:f.participants.find(x=>x.side==='away').id,homeId:f.participants.find(x=>x.side==='home').id};
 if(response.meta.state!=='reachable')return base;
 const result=await get(BASE+'basketball/nba/summary?event='+encodeURIComponent(f.eventId)),evidence=bdlWorkloadEvidence(response.data,f,m,result.data,result.meta.observedAt),verified=evidence.filter(x=>x.status==='verified'),both=new Set(verified.map(x=>x.teamId)).size===2;
 return {...base,providerObservedAt:base.observedAt,observedAt:result.meta.observedAt,requests:2,state:both?'verified-paired-workload':'insufficient-paired-workload',verified:verified.length,conflicts:evidence.length-verified.length,evidence:both?evidence:[]};
}
// API-Football fixture identity: same competition, explicit home/away names,
// same start, and FT regulation score. No odds or prediction endpoints.
const FOOTBALL_LEAGUES={'soccer-england':39,'soccer-spain':140,'soccer-italy':135,'soccer-germany':78,'soccer-france':61,'soccer-mls':253,'soccer-mexico':262,'soccer-ucl':2,'soccer-uel':3};
function footballPlan(fixtures,now){
 const groups=new Map();
 for(const f of fixtures||[]){
  const league=FOOTBALL_LEAGUES[f.sport];if(!league||!f.completed||!finite(f.start)||f.start>=now||now-f.start>3*DAY)continue;
  const d=new Date(f.start),date=d.toISOString().slice(0,10),key=f.sport+'|'+date;
  if(!groups.has(key))groups.set(key,{sport:f.sport,league,date,fixtures:[]});
  groups.get(key).fixtures.push(f);
 }
 return [...groups.values()].sort((a,b)=>b.date.localeCompare(a.date)||b.fixtures.length-a.fixtures.length).slice(0,3);
}
// Group the existing bounded league/date workload by provider league and season.
// API-Football fixtures supports date or from/to; never combine distinct seasons.
function footballBatchPlan(fixtures,now){
 const batches=new Map();
 for(const group of footballPlan(fixtures,now)){
  const d=new Date(group.date+'T00:00:00Z'),season=d.getUTCFullYear()-(!['soccer-mls'].includes(group.sport)&&d.getUTCMonth()<6?1:0);
  const key=group.sport+'|'+group.league+'|'+season;
  if(!batches.has(key))batches.set(key,{...group,season,dates:[],fixtures:[]});
  const batch=batches.get(key);batch.dates.push(group.date);batch.fixtures.push(...group.fixtures);
 }
 return [...batches.values()].map(group=>({...group,dates:group.dates.sort()}));
}
function footballFinalEvidence(rows,group,observedAt,deferUniqueness=false){
 if(!Array.isArray(rows)||!finite(ts(observedAt)))return [];
 const norm=v=>typeof v==='string'?v.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
 const out=[];
 for(const f of group.fixtures||[]){
  const a=f.participants?.find(x=>x.side==='away'),h=f.participants?.find(x=>x.side==='home');
  if(!a||!h||!validId(a.id)||!validId(h.id)||a.id===h.id||!validId(f.eventId)||!norm(a.name)||!norm(h.name)||norm(a.name)===norm(h.name)||f.start>=ts(observedAt))continue;
  const matches=rows.filter(r=>r?.league?.id===group.league&&r.fixture?.status?.short==='FT'&&validId(r.fixture.id)&&validId(r.teams?.away?.id)&&validId(r.teams?.home?.id)&&r.teams.away.id!==r.teams.home.id&&norm(r.teams.away.name)===norm(a.name)&&norm(r.teams.home.name)===norm(h.name)&&finite(ts(r.fixture.date))&&Math.abs(ts(r.fixture.date)-f.start)<=15*60000&&[r.goals?.away,r.goals?.home].every(x=>Number.isSafeInteger(x)&&x>=0));
  if(matches.length!==1||rows.filter(r=>id(r?.fixture?.id)===id(matches[0].fixture.id)).length!==1)continue;
  const m=matches[0],scope='soccer:'+R.FEEDS[group.sport][0].slice(7),v={scope,eventId:String(f.eventId),kickoff:new Date(f.start).toISOString(),awayId:String(a.id),homeId:String(h.id),awayScore:m.goals.away,homeScore:m.goals.home,providerGameId:String(m.fixture.id),observedAt};
  out.push(v);
 }
 return deferUniqueness?out:uniquelyMappedFinals(out);
}
// Persist only safe, scoped failure metadata. Never retain a rejected payload
// as model evidence, and never extend a retry window merely by skipping it.
function footballFailure(r){
 const j=r.data,keys=Object.keys(j?.errors||{}).join(' ').toLowerCase();
 const category=r.meta.diagnostic?.category||(/plan|subscription|season_access/.test(keys)?'plan':/request|limit|quota/.test(keys)?'quota':/key|token|auth|access/.test(keys)?'authentication':null);
 if(category==='plan')return {category,delay:12*3600000};
 if(category==='quota'||r.meta.state==='rate-limited'||r.meta.quota?.remaining===0||String(j?.quota?.dailyRemaining)==='0'){
  return {category:'quota',delay:Math.min(86400000,Math.max(3600000,(r.meta.quota?.retryAfterSeconds||0)*1000))};
 }
 return null;
}
function footballCooldown(previous,scope,route,season,now){
 if(previous?.version!==VERSION)return null;
 const at=ts(previous.generatedAt),rows=arr(previous.providers?.['api-football']?.historyDiagnostics);
 if(!finite(at)||at>now||now-at>86400000)return null;
 for(const p of rows){
  const category=p.diagnostic?.category;
  if(!['quota','plan'].includes(category)||p.route!==route||category==='plan'&&(p.scope!==scope||p.season!=null&&p.season!==season))continue;
  const until=p.cooldownUntil?ts(p.cooldownUntil):at+(category==='plan'?12:1)*3600000;
  if(finite(until)&&until>now&&until<=now+86400000)return {category,until};
 }
 return null;
}
async function footballHistory(fixtures,get,now,key,token,previous=null,reuseFinalObservations=false){
 if(!key&&!token)return {state:'not-configured',credentialResponseVerified:false,finalEvidence:[],requests:0};
 const plan=footballBatchPlan(fixtures,now),finalEvidence=[],states=[],diagnostics=[];let authenticated=false,requests=0;const localPlans=new Map();
 for(const group of plan){
  const url=new URL(key?'https://v3.football.api-sports.io/fixtures':WORKER+'/internal/providers/api-sports'),route=key?'direct':'existing-worker';
  if(!key){url.searchParams.set('sport','football');url.searchParams.set('resource','fixtures');}
  url.searchParams.set('league',String(group.league));url.searchParams.set('timezone','UTC');
  if(group.dates.length===1)url.searchParams.set('date',group.dates[0]);
  else{url.searchParams.set('from',group.dates[0]);url.searchParams.set('to',group.dates.at(-1));}
  const season=group.season;
  url.searchParams.set('season',String(season));
  const planKey=group.sport+'|'+season,blocked=localPlans.get(planKey)||footballCooldown(previous,group.sport,route,season,now);
  if(blocked){
   const state=blocked.category+'-cooldown';states.push(state);diagnostics.push({scope:group.sport,season,route,state,httpStatus:null,requestSuppressed:true,diagnostic:{category:blocked.category},cooldownUntil:new Date(blocked.until).toISOString()});
   if(blocked.category==='quota')break;continue;
  }
  const old=previous?.providers?.['api-football'],scope='soccer:'+R.FEEDS[group.sport][0].slice(7),priorDiag=arr(old?.historyDiagnostics).find(d=>d.scope===group.sport&&JSON.stringify(Array.isArray(d.dates)?d.dates:[d.date])===JSON.stringify(group.dates)&&d.season===season&&d.route===route&&d.state==='reachable'&&d.httpStatus===200&&!d.diagnostic?.category);
  if(reuseFinalObservations&&priorDiag&&old.historyVerification==='verified-payload'){
   const prior=reusableFinalSlate({...previous,providers:{'api-football':{state:old.historyVerification,credentialResponseVerified:old.credentialResponseVerified,finalEvidence:arr(old.finalEvidence).filter(r=>r?.scope===scope&&typeof r.kickoff==='string'&&group.dates.includes(r.kickoff.slice(0,10)))}}},'api-football',group.fixtures,scope,now);
   if(prior){authenticated=true;finalEvidence.push(...prior.finalEvidence);states.push('received');diagnostics.push({...priorDiag,reusedFromPriorReport:true});continue;}
  }
  const r=await get(url,{headers:key?{'x-apisports-key':key}:{Authorization:'Bearer '+token},safeProviderError:!key});if(!r.meta.requestSuppressed)requests++;
  const failure=footballFailure(r),diag={scope:group.sport,date:group.date,dates:group.dates,season,state:r.meta.state,httpStatus:r.meta.httpStatus,route,...(r.meta.diagnostic?{diagnostic:r.meta.diagnostic}:{})};
  if(failure){diag.diagnostic={...diag.diagnostic,category:failure.category};diag.cooldownUntil=new Date(now+failure.delay).toISOString();if(failure.category==='plan')localPlans.set(planKey,{category:'plan',until:now+failure.delay});}
  diagnostics.push(diag);
  const j=r.data,rows=key?j?.response:j?.ok===true&&j.provider==='api-sports'&&j.sport==='football'?j.data:null;
  const complete=Array.isArray(rows)&&(!key||(!j.errors||Object.keys(j.errors).length===0)&&(!j.paging||j.paging.total===1));
  if(r.meta.state==='reachable'&&complete){authenticated=true;finalEvidence.push(...footballFinalEvidence(rows,group,r.meta.observedAt,true));states.push('received');}
  else states.push(failure?failure.category+'-blocked':r.meta.state==='reachable'?'invalid-schema':r.meta.state);
  if(failure?.category==='quota')break;
 }
 return {state:authenticated?'verified-payload':states[0]||'no-recent-fixtures',credentialResponseVerified:authenticated,finalEvidence:uniquelyMappedFinals(finalEvidence).slice(0,60),requests,states,diagnostics};
}
// Official NHL standings team directory (2026–27). The score endpoint also
// returns a compact team shape with only abbreviation and nickname. Accept
// that shape only when both exact values agree; no fuzzy name matching.
const NHL_SCORE_TEAMS=Object.freeze({"ANA":["Anaheim Ducks","Ducks"],"BOS":["Boston Bruins","Bruins"],"BUF":["Buffalo Sabres","Sabres"],"CAR":["Carolina Hurricanes","Hurricanes"],"CBJ":["Columbus Blue Jackets","Blue Jackets"],"CGY":["Calgary Flames","Flames"],"CHI":["Chicago Blackhawks","Blackhawks"],"COL":["Colorado Avalanche","Avalanche"],"DAL":["Dallas Stars","Stars"],"DET":["Detroit Red Wings","Red Wings"],"EDM":["Edmonton Oilers","Oilers"],"FLA":["Florida Panthers","Panthers"],"LAK":["Los Angeles Kings","Kings"],"MIN":["Minnesota Wild","Wild"],"MTL":["Montréal Canadiens","Canadiens"],"NJD":["New Jersey Devils","Devils"],"NSH":["Nashville Predators","Predators"],"NYI":["New York Islanders","Islanders"],"NYR":["New York Rangers","Rangers"],"OTT":["Ottawa Senators","Senators"],"PHI":["Philadelphia Flyers","Flyers"],"PIT":["Pittsburgh Penguins","Penguins"],"SEA":["Seattle Kraken","Kraken"],"SJS":["San Jose Sharks","Sharks"],"STL":["St. Louis Blues","Blues"],"TBL":["Tampa Bay Lightning","Lightning"],"TOR":["Toronto Maple Leafs","Maple Leafs"],"UTA":["Utah Mammoth","Mammoth"],"VAN":["Vancouver Canucks","Canucks"],"VGK":["Vegas Golden Knights","Golden Knights"],"WPG":["Winnipeg Jets","Jets"],"WSH":["Washington Capitals","Capitals"]});
function nhlScoreTeam(t){
 const full=[t?.placeName?.default,t?.commonName?.default].filter(Boolean).join(' ');
 const compact=t?.name?.default,abbr=t?.abbrev;
 let name=full;
 if(abbr||compact){
  const expected=Object.hasOwn(NHL_SCORE_TEAMS,abbr)?NHL_SCORE_TEAMS[abbr]:null;
  const norm=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
  if(!expected||compact&&norm(compact)!==norm(expected[1])||full&&norm(full)!==norm(expected[0])||!full&&!compact)name='';
  else name=expected[0];
 }
 return {id:t?.id,name,score:t?.score};
}
// Native league feeds use the same compact final-score evidence boundary.
function nativeFinalEvidence(data,fixtures,sport,observedAt,deferUniqueness=false){
 const rows=sport==='nhl'?arr(data?.games).filter(r=>['OFF','FINAL'].includes(r.gameState)).map(r=>({id:r.id,start:r.startTimeUTC,away:nhlScoreTeam(r.awayTeam),home:nhlScoreTeam(r.homeTeam)})):
 sport==='mlb'?arr(data?.dates).flatMap(d=>arr(d.games)).filter(r=>r.status?.abstractGameState==='Final'&&!/suspend|postpon|cancel|forfeit/i.test(r.status?.detailedState||'')).map(r=>({id:r.gamePk,start:r.gameDate,away:{id:r.teams?.away?.team?.id,name:r.teams?.away?.team?.name,score:r.teams?.away?.score},home:{id:r.teams?.home?.team?.id,name:r.teams?.home?.team?.name,score:r.teams?.home?.score}})):[];
 return matchFinalRows(rows,fixtures,sport,observedAt,deferUniqueness);
}
function matchFinalRows(rows,fixtures,sport,observedAt,deferUniqueness=false){
 const norm=v=>typeof v==='string'?v.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
 if(!finite(ts(observedAt)))return [];
 const out=[];
 for(const f of fixtures||[]){
  const a=f.participants?.find(x=>x.side==='away'),h=f.participants?.find(x=>x.side==='home');
  if(!f.completed||!validId(f.eventId)||!a||!h||!validId(a.id)||!validId(h.id)||a.id===h.id||!norm(a.name)||!norm(h.name)||norm(a.name)===norm(h.name)||!finite(f.start)||f.start>=ts(observedAt))continue;
  const m=rows.filter(r=>validId(r.id)&&validId(r.away.id)&&validId(r.home.id)&&r.away.id!==r.home.id&&norm(r.away.name)===norm(a.name)&&norm(r.home.name)===norm(h.name)&&finite(ts(r.start))&&Math.abs(ts(r.start)-f.start)<=15*60000&&[r.away.score,r.home.score].every(x=>Number.isSafeInteger(x)&&x>=0)&&(sport.startsWith('soccer:')||r.away.score!==r.home.score));
  if(m.length!==1||rows.filter(r=>id(r.id)===id(m[0].id)).length!==1)continue;
  const r=m[0],v={scope:sport,eventId:String(f.eventId),kickoff:new Date(f.start).toISOString(),awayId:String(a.id),homeId:String(h.id),awayScore:r.away.score,homeScore:r.home.score,providerGameId:String(r.id),observedAt};
  out.push(v);
 }
 return deferUniqueness?out:uniquelyMappedFinals(out).slice(0,40);
}
const nativeDay=start=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(start));
// Reuse a fully verified, unchanged final slate for at most three hours.
// Checking current scoreboard scores, exact sides, identities and kickoff ensures
// corrected, added, partial, ambiguous or expired results require a fresh source.
function reusableNativeFinals(previous,active,dates,sport,now){
 const old=previous?.version===VERSION?previous.providers?.[sport+'-native']:null;
 if(old?.state!=='verified-payload'||old.credentialResponseVerified!==true||!arr(old.states).length||old.states.some(x=>x!=='received'))return null;
 const expected=new Map(),providerIds=new Set(),seen=new Set(),rows=arr(old.finalEvidence);
 for(const f of active.filter(f=>dates.includes(nativeDay(f.start)))){
  const a=f.participants?.find(p=>p.side==='away'),h=f.participants?.find(p=>p.side==='home'),scores=f.nativeFinalScores;
  if(!validId(f.eventId)||!a||!h||!validId(a.id)||!validId(h.id)||a.id===h.id||![scores?.away,scores?.home].every(x=>Number.isSafeInteger(x)&&x>=0)||scores.away===scores.home)return null;
  const v={kickoff:new Date(f.start).toISOString(),awayId:String(a.id),homeId:String(h.id),awayScore:scores.away,homeScore:scores.home};
  const prior=expected.get(String(f.eventId));if(prior&&JSON.stringify(prior)!==JSON.stringify(v))return null;
  expected.set(String(f.eventId),v);
 }
 if(!expected.size||rows.length!==expected.size)return null;
 for(const r of rows){
  const key=String(r.eventId),v=expected.get(key),at=ts(r.observedAt);
  if(!v||r.scope!==sport||!validId(r.providerGameId)||seen.has(key)||providerIds.has(String(r.providerGameId))||!finite(at)||at>now||at<=ts(v.kickoff)||now-at>=3*3600000||Object.keys(v).some(k=>r[k]!==v[k]))return null;
  seen.add(key);providerIds.add(String(r.providerGameId));
 }
 return {...old,requests:0,reusedFromPriorReport:true};
}
async function nativeHistory(fixtures,sport,get,now,previous=null){
 const active=(fixtures||[]).filter(f=>f.completed&&finite(f.start)&&f.start<now&&now-f.start<=3*DAY);
 // One source call per actual league slate, not per team or game.
 const dates=[...new Set(active.map(f=>nativeDay(f.start)))].sort().reverse().slice(0,2);
 const reused=reusableNativeFinals(previous,active,dates,sport,now);if(reused)return reused;
 let verified=false,requests=0;const evidence=[],states=[];
 for(const date of dates){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))continue;
  const url=sport==='nhl'?'https://api-web.nhle.com/v1/score/'+date:'https://statsapi.mlb.com/api/v1/schedule?sportId=1&date='+date;
  const r=await get(url);requests++;
  const valid=r.meta.state==='reachable'&&(sport==='nhl'?Array.isArray(r.data?.games):Array.isArray(r.data?.dates));
  if(valid){verified=true;evidence.push(...nativeFinalEvidence(r.data,active,sport,r.meta.observedAt,true));states.push('received');}else states.push(r.meta.state==='reachable'?'invalid-schema':r.meta.state);
 }
 return {state:verified?'verified-payload':states[0]||'no-recent-fixtures',credentialResponseVerified:verified,finalEvidence:uniquelyMappedFinals(evidence).slice(0,60),requests,states,coverage:'Official league final results only'};
}
// During MLB's empty schedule, verify one already archived exact final via
// the official source. This is historical evidence, not present-day coverage.
// Reuse the original observation for a day; the independent-history consumer
// still enforces its own six-hour freshness limit.
async function mlbHistoricalSample(old,history,get,now,previous=null){
 const base={historicalSample:true,coverage:'One archived MLB final; no recent fixture coverage',requests:0,credentialResponseVerified:false,finalEvidence:[],states:[]};
 if(!old||old.sport!=='mlb'||!R.valid(old,now)||!['0','1'].includes(String(old.outcome))||history?.state!=='verified-payload'||history.fixtureId!==old.id.split(':').at(-1)||history.fixtureStart!==old.start||JSON.stringify(history.participantIds)!==JSON.stringify(old.ids.slice().sort())||!historicalDates(old).includes(history.date)||!finite(ts(history.observedAt))||ts(history.observedAt)>now||now-ts(history.observedAt)>=DAY)return {...base,state:'historical-fixture-unconfirmed'};
 const fixtureId=history.fixtureId,expected={fixtureId,kickoff:new Date(old.start).toISOString(),awayId:old.ids[0],homeId:old.ids[1],winner:String(old.outcome)};
 const previousSample=previous?.version===VERSION?previous.providers?.['mlb-native']:null;
 const sameSample=previousSample?.historicalSample===true&&JSON.stringify(previousSample.sampleIdentity)===JSON.stringify(expected);
 const checkedAt=ts(previousSample?.checkedAt);
 if(sameSample&&finite(checkedAt)&&checkedAt<=now&&now-checkedAt<DAY){
  const rows=arr(previousSample.finalEvidence),row=rows[0],seen=ts(row?.observedAt);
  const validRow=rows.length===1&&row.scope==='mlb'&&row.eventId===fixtureId&&row.kickoff===expected.kickoff&&row.awayId===expected.awayId&&row.homeId===expected.homeId&&validId(row.providerGameId)&&finite(seen)&&seen>old.start&&seen<=checkedAt&&[row.awayScore,row.homeScore].every(x=>Number.isSafeInteger(x)&&x>=0)&&row.awayScore!==row.homeScore;
  const agrees=validRow&&String(row.awayScore>row.homeScore?0:1)===expected.winner;
  if(previousSample.credentialResponseVerified===true&&validRow&&(previousSample.state==='verified-payload'&&agrees||previousSample.state==='score-conflict'))return {...previousSample,requests:0,historicalScoreboardRequests:0,reusedFromPriorReport:true};
  if(previousSample.credentialResponseVerified===false&&!rows.length)return {...previousSample,requests:0,historicalScoreboardRequests:0,reusedFromPriorReport:true};
 }
 const done=(extra)=>({...base,sampleIdentity:expected,checkedAt:new Date(now).toISOString(),...extra});
 const b=await get(boardUrl('baseball/mlb',history.date,'mlb')),v=schedule(b.data,'mlb',old.start-DAY,old.start+DAY),f=matchHistorical(old,v.fixtures);
 const a=f?.participants?.find(p=>p.side==='away'),h=f?.participants?.find(p=>p.side==='home'),s=f?.nativeFinalScores;
 if(b.meta.state!=='reachable'||v.state!=='verified-payload'||!f||a?.id!==expected.awayId||h?.id!==expected.homeId||![s?.away,s?.home].every(x=>Number.isSafeInteger(x)&&x>=0)||s.away===s.home||String(s.away>s.home?0:1)!==expected.winner)return done({state:'historical-scoreboard-unconfirmed',historicalScoreboardRequests:1,states:[b.meta.state]});
 const r=await get('https://statsapi.mlb.com/api/v1/schedule?sportId=1&date='+nativeDay(old.start)),valid=r.meta.state==='reachable'&&Array.isArray(r.data?.dates);
 const rows=valid?nativeFinalEvidence(r.data,[f],'mlb',r.meta.observedAt):[],row=rows[0],agree=rows.length===1&&row.awayScore===s.away&&row.homeScore===s.home;
 return done({state:rows.length?(agree?'verified-payload':'score-conflict'):valid?'historical-result-unmatched':r.meta.state==='reachable'?'invalid-schema':r.meta.state,credentialResponseVerified:rows.length===1,finalEvidence:rows,requests:1,historicalScoreboardRequests:1,states:[valid?'received':r.meta.state],checkedAt:r.meta.observedAt||new Date(now).toISOString()});
}
// Independent soccer history from Highlightly: only named domestic competitions,
 // regulation finals, exact fixture identities. Use the existing shared gate.
const HIGHLIGHTLY_LEAGUES={'soccer-england':['England','Premier League'],'soccer-spain':['Spain','La Liga'],'soccer-italy':['Italy','Serie A'],'soccer-germany':['Germany','Bundesliga'],'soccer-france':['France','Ligue 1'],'soccer-mexico':['Mexico','Liga MX'],'soccer-mls':['USA','Major League Soccer']};
function highlightlyFinalEvidence(data,group,observedAt){
 const expected=HIGHLIGHTLY_LEAGUES[group?.sport];if(!expected||!R.FEEDS[group.sport])return [];
 const rows=arr(data?.data).flatMap(r=>{
  if(r?.country?.name!==expected[0]||r?.league?.name!==expected[1]||!validId(r.league.id)||r.state?.description!=='Finished')return [];
  const score=String(r.state?.score?.current||'').match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if(!score||r.state?.score?.penalties&&r.state.score.penalties!=='-')return [];
  return [{id:r.id,start:r.date,away:{...r.awayTeam,score:Number(score[2])},home:{...r.homeTeam,score:Number(score[1])}}];
 });
 return matchFinalRows(rows,group.fixtures,'soccer:'+R.FEEDS[group.sport][0].slice(7),observedAt);
}
// Reuse only a fully covered, unchanged final slate. No raw data, new timestamp,
// or fresh quota claim is carried forward. New finals, score corrections,
// missing evidence, identity changes and expired records always trigger a read.
function reusableFinalSlate(previous,name,fixtures,scope,now){
 const old=previous?.version===VERSION?previous.providers?.[name]:null;
 if(!old||old.credentialResponseVerified!==true||!['verified-payload','authenticated-payload'].includes(old.state))return null;
 const expected=new Map(),seen=new Set(),providerIds=new Set(),rows=arr(old.finalEvidence);
 for(const f of fixtures){
  if(!f.completed||!finite(f.start)||f.start>=now)continue;
  const a=f.participants?.find(p=>p.side==='away'),h=f.participants?.find(p=>p.side==='home'),s=f.settlementScores;
  if(!validId(f.eventId)||!validId(a?.id)||!validId(h?.id)||a.id===h.id||![s?.away,s?.home].every(x=>Number.isSafeInteger(x)&&x>=0)||(scope==='nba'&&s.away===s.home))return null;
  const key=String(f.eventId),value={kickoff:new Date(f.start).toISOString(),awayId:String(a.id),homeId:String(h.id),awayScore:s.away,homeScore:s.home};
  if(expected.has(key)&&JSON.stringify(expected.get(key))!==JSON.stringify(value))return null;
  expected.set(key,value);
 }
 if(!expected.size||rows.length!==expected.size)return null;
 for(const r of rows){
  if(!r||typeof r!=='object')return null;
  const key=String(r.eventId),v=expected.get(key),at=ts(r.observedAt);
  if(!v||(name==='balldontlie'?r.scope!=null:r.scope!==scope)||!validId(r.providerGameId)||seen.has(key)||providerIds.has(String(r.providerGameId))||!finite(at)||at>now||at<=ts(v.kickoff)||now-at>=5*3600000||Object.keys(v).some(k=>r[k]!==v[k]))return null;
  seen.add(key);providerIds.add(String(r.providerGameId));
 }
 const {quota,...prior}=old;return {...prior,requests:0,reusedFromPriorReport:true,independentLiveProbe:false};
}
function fixtureIdentity(f){return f&&{eventId:f.eventId,kickoff:new Date(f.start).toISOString(),participants:f.participants.map(p=>[p.side,p.id,p.name]).sort((a,b)=>a[0].localeCompare(b[0]))};}
function reusableBDL(previous,fixtures,primary,now){
 const row=reusableFinalSlate(previous,'balldontlie',fixtures,'nba',now),old=row?.workload;
 if(!row||row.fixtureIdentityVerified!==true||JSON.stringify(row.fixtureIdentity)!==JSON.stringify(fixtureIdentity(primary))||!(old?.state==='authorization-blocked'||finite(ts(old?.observedAt))&&ts(old.observedAt)<=now&&now-ts(old.observedAt)<DAY))return null;
 return {...row,workload:{...old,requests:0,reusedFromPriorReport:true}};
}
async function highlightlyHistory(fixtures,get,now,token,previous=null){
 const group=footballPlan(fixtures,now).find(g=>HIGHLIGHTLY_LEAGUES[g.sport]);
 if(!token||!group)return null;
 const prior=reusableFinalSlate(previous,'highlightly',group.fixtures,'soccer:'+R.FEEDS[group.sport][0].slice(7),now);
 if(prior&&prior.scope===group.sport)return prior;
 const url=new URL(WORKER+'/internal/providers/highlightly');
 url.search=new URLSearchParams({sport:'football',resource:'matches',date:group.date,countryName:HIGHLIGHTLY_LEAGUES[group.sport][0],leagueName:HIGHLIGHTLY_LEAGUES[group.sport][1],limit:'100'});
 const r=await get(url,{headers:{Authorization:'Bearer '+token},safeProviderError:true}),data=r.data?.data;
 const valid=r.meta.state==='reachable'&&r.data?.ok===true&&r.data.provider==='highlightly'&&Array.isArray(data?.data);
 return {state:valid?'verified-payload':r.meta.state==='reachable'?'invalid-schema':r.meta.state,credentialResponseVerified:valid,finalEvidence:valid?highlightlyFinalEvidence(data,group,r.meta.observedAt):[],records:valid?data.data.length:null,observedAt:r.meta.observedAt,httpStatus:r.meta.httpStatus,requests:1,scope:group.sport,...(r.meta.diagnostic?{diagnostic:r.meta.diagnostic}:{})};
}
// SportStatsAPI league codes are documented, country-scoped values.
// A final must carry that exact code AND the name, correct participants and time.
const SPORTSTATS_LEAGUES={'soccer-england':['l30','England: Premier League'],'soccer-spain':['l6t','Spain: LaLiga'],'soccer-germany':['l3k','Germany: Bundesliga'],'soccer-italy':['l4b','Italy: Serie A']};
function sportStatsFinalEvidence(data,group,observedAt){
 const expected=SPORTSTATS_LEAGUES[group?.sport];if(!expected||!R.FEEDS[group.sport])return [];
 const rows=arr(data).filter(r=>r?.league_code===expected[0]&&r.league_name===expected[1]&&r.status==='FT'&&r.status_code==='final')
 .map(r=>({id:r.code,start:r.start_at,away:{id:r.away_team?.code,name:r.away_team?.display_name||r.away_team?.name,score:r.away_team?.score},home:{id:r.home_team?.code,name:r.home_team?.display_name||r.home_team?.name,score:r.home_team?.score}}));
 return matchFinalRows(rows,group.fixtures,'soccer:'+R.FEEDS[group.sport][0].slice(7),observedAt);
}
async function sportStatsHistory(fixtures,get,now,token,previous=null){
 const group=footballPlan(fixtures,now).find(g=>SPORTSTATS_LEAGUES[g.sport]);
 if(!token||!group)return null;
 const prior=reusableFinalSlate(previous,'sportstats',group.fixtures,'soccer:'+R.FEEDS[group.sport][0].slice(7),now);
 if(prior&&prior.scope===group.sport)return prior;
 const url=new URL(WORKER+'/internal/providers/sportstats');
 url.search=new URLSearchParams({sport:'soccer',resource:'matches',date:group.date,league_id:SPORTSTATS_LEAGUES[group.sport][0],limit:'50'});
 const r=await get(url,{headers:{Authorization:'Bearer '+token},safeProviderError:true}),data=r.data?.data,valid=r.meta.state==='reachable'&&r.data?.ok===true&&r.data.provider==='sportstats'&&Array.isArray(data);
 return {state:valid?'verified-payload':r.meta.state==='reachable'?'invalid-schema':r.meta.state,credentialResponseVerified:valid,finalEvidence:valid?sportStatsFinalEvidence(data,group,r.meta.observedAt):[],records:valid?data.length:null,observedAt:r.meta.observedAt,httpStatus:r.meta.httpStatus,requests:1,scope:group.sport,...(r.meta.diagnostic?{diagnostic:r.meta.diagnostic}:{})};
}
// SportScore public data is attributed on the production site. Its fixture
// result is only eligible with real provider identities; no synthetic team IDs.
const SPORTSCORE_LEAGUES={'soccer-england':['english-premier-league','English Premier League'],'soccer-spain':['spanish-la-liga','Spanish La Liga'],'soccer-italy':['italian-serie-a','Italian Serie A'],'soccer-germany':['bundesliga','Bundesliga'],'soccer-france':['french-ligue-1','French Ligue 1']};
function sportScoreRows(data){return Array.isArray(data)?data:Array.isArray(data?.fixtures)?data.fixtures:Array.isArray(data?.matches)?data.matches:null}
function sportScoreFinalEvidence(data,group,observedAt){
 const expected=SPORTSCORE_LEAGUES[group?.sport];if(!expected||!R.FEEDS[group.sport])return [];
 const integer=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:typeof v==='string'&&/^\d{1,2}$/.test(v)?Number(v):null;
 const rows=arr(sportScoreRows(data)).filter(r=>r?.competition===expected[1]&&r.status==='finished')
 .map(r=>({id:r.id||r.match_id,start:r.time,away:{id:r.away_id||r.away_slug,name:r.away,score:integer(r.away_score)},home:{id:r.home_id||r.home_slug,name:r.home,score:integer(r.home_score)}}));
 return matchFinalRows(rows,group.fixtures,'soccer:'+R.FEEDS[group.sport][0].slice(7),observedAt);
}
async function sportScoreHistory(fixtures,get,now,token,previous=null){
 const group=footballPlan(fixtures,now).find(g=>SPORTSCORE_LEAGUES[g.sport]);
 if(!token||!group)return null;
 const prior=reusableFinalSlate(previous,'sportscore',group.fixtures,'soccer:'+R.FEEDS[group.sport][0].slice(7),now);
 if(prior&&prior.scope===group.sport)return prior;
 const url=new URL(WORKER+'/internal/providers/sportscore');
 url.search=new URLSearchParams({sport:'football',resource:'fixtures',date:group.date,competition:SPORTSCORE_LEAGUES[group.sport][0]});
 const r=await get(url,{headers:{Authorization:'Bearer '+token},safeProviderError:true}),data=r.data?.data,rows=sportScoreRows(data),valid=r.meta.state==='reachable'&&r.data?.ok===true&&r.data.provider==='sportscore'&&Array.isArray(rows);
 return {state:valid?'verified-payload':r.meta.state==='reachable'?'invalid-schema':r.meta.state,credentialResponseVerified:valid,finalEvidence:valid?sportScoreFinalEvidence(data,group,r.meta.observedAt):[],records:valid?rows.length:null,observedAt:r.meta.observedAt,httpStatus:r.meta.httpStatus,requests:1,scope:group.sport,attribution:'Powered by SportScore',...(r.meta.diagnostic?{diagnostic:r.meta.diagnostic}:{})};
}
async function universalConnections(get,token,nbaFixtures=[],soccerFixtures=[],now=Date.now(),previous=null){
 if(!token)return {};
 const specs=[{id:'highlightly',params:{sport:'football',resource:'teams',limit:'1'}},{id:'sportstats',params:{}},{id:'sportscore',params:{sport:'tennis',resource:'matches',limit:'1'}},{id:'sportsgameodds',params:{league:'NBA'}}];
 const out={};
 const football=await highlightlyHistory(soccerFixtures,get,now,token,previous),stats=await sportStatsHistory(soccerFixtures,get,now,token,previous),scores=await sportScoreHistory(soccerFixtures,get,now,token,previous);
 for(const x of specs){
  if(x.id==='highlightly'&&football){out[x.id]=football;continue;}
  if(x.id==='sportstats'&&stats){out[x.id]=stats;continue;}
  if(x.id==='sportscore'&&scores){out[x.id]=scores;continue;}
  if(x.id==='sportsgameodds'){const prior=reusableFinalSlate(previous,x.id,nbaFixtures.filter(f=>f.start>=now-DAY),'nba',now);if(prior){out[x.id]=prior;continue;}}
  const u=new URL(WORKER+'/internal/providers/'+x.id);for(const [k,v] of Object.entries(x.params))u.searchParams.set(k,v);
  const r=await get(u,{headers:{Authorization:'Bearer '+token},safeProviderError:true});
  const row=r.data,valid=r.meta.state==='reachable'&&row?.ok===true&&row.provider===x.id&&row.data!==undefined&&row.data!==null;
  const data=row?.data,count=Array.isArray(data)?data.length:Array.isArray(data?.data)?data.data.length:Array.isArray(data?.matches)?data.matches.length:null;
  const finals=x.id==='sportsgameodds'&&valid?matchFinalRows(arr(data).filter(r=>r.league==='NBA'&&r.finalized===true).map(r=>({id:r.id,start:r.start,away:{...r.away,score:r.awayScore},home:{...r.home,score:r.homeScore}})),nbaFixtures,'nba',r.meta.observedAt):[];
  out[x.id]={...(x.id==='sportsgameodds'?{credentialResponseVerified:valid,finalEvidence:finals}:{}),state:valid?'authenticated-payload':r.meta.state==='reachable'?'invalid-schema':r.meta.state,httpStatus:r.meta.httpStatus,observedAt:r.meta.observedAt,records:valid?count:null,productionEligible:finals.length>0,...(r.meta.diagnostic?{diagnostic:r.meta.diagnostic}:{})};
 }
 return out;
}
async function nbaTeamSearch(nba,get,now){
 const names=arr(nba?.participants).map(t=>id(t.name));
 const unavailable={state:'identity-unconfirmed',productionEligible:false,coverage:'NBA team names only'};
 if(names.length!==2||names.some(n=>!n||n.length>100)||new Set(names).size!==2)return unavailable;
 // A successful league lookup can contain zero teams. Use the same bounded
 // public search as the soccer check and require both specific opponents.
 const responses=await Promise.all(names.map(name=>get('https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t='+encodeURIComponent(name))));
 const failed=responses.find(r=>r.meta.state!=='reachable');
 if(failed)return {...unavailable,state:failed.meta.state,httpStatus:failed.meta.httpStatus,observedAt:failed.meta.observedAt};
 const teams=responses.flatMap((r,i)=>arr(r.data?.teams).filter(t=>id(t?.strTeam).toLowerCase()===names[i].toLowerCase()));
 const result=nbaDirectory('sportsdb-nba',{teams},nba);
 const checks=responses.map(r=>probeResult(r,result,now,DAY));
 const weakest=checks.find(c=>c.state!=='verified-payload')||checks[0];
 return {...weakest,lookup:'team-search',requests:2};
}
// Reuse quota/status evidence from the actual paid collectors instead of
// issuing duplicate probes. Distinguish observed payloads from prediction use.
function collectorEvidence(load,now){
 const out={},status=(stamp,fields,ttl=48*3600000)=>({...fields,observedAt:stamp||null,sourceFreshness:freshness(stamp,now,ttl),independentLiveProbe:false,state:freshness(stamp,now,ttl)==='fresh'?fields.state:'unverified-or-stale'});
 const live=load('tennis/live-tennis-health.json',{}),cito=load('tennis/cito-health.json',{}),box=load('boxing/latest.json',{});
 const n=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 out['live-tennis']=status(live.observedAt,{state:live.authStatus===200&&live.upcomingStatus===200&&live.schemaValid===true?'partial-payload':live.authStatus===401||live.authStatus===403?'authorization-blocked':live.authStatus===429?'rate-limited':'unverified-payload',httpStatus:live.upcomingStatus??live.authStatus??null,records:n(live.upcoming),matched:n(live.matched),remaining:n(live.remainingDay),requests:n(live.requests),coverage:'Upcoming singles; ITF fixture and player identity gates remain'},6*3600000);
 out.cito=status(cito.observedAt,{state:arr(cito.tennis).some(x=>x.status===200&&x.schemaValid===true)?'partial-payload':'unverified-payload',records:arr(cito.tennis).reduce((sum,x)=>sum+(n(x.rows)||0),0),matched:n(cito.matched),remaining:n(cito.creditsRemaining),requests:n(cito.requests),coverage:'Tennis measured history and bounded reconciliation; UFC access separately recorded'});
 for(const [key,check] of [['boxing',box.status?.primarySchedule],['boxing-rapidapi',box.status?.rapidSchedule]])out[key]=status(box.observedAt,{state:check?.status===200&&check.valid===true?'partial-payload':check?.status==='permission-cooldown'?'authorization-blocked':Number.isInteger(check?.status)&&check.status>=400?classifyHttp(check.status):'unverified-payload',httpStatus:n(check?.lastHttpStatus??check?.status),records:n(check?.rows),matched:arr(box.fixtures).length,coverage:'Schedule; independent fighter-history and settlement gates remain',...(key==='boxing-rapidapi'?{monthlyRequests:n(box.usage?.rapid),retryAt:check?.retryAt||null}:{})});
 const cfbd=load('ncaa/cfbd-health.json',{});out['cfbd-production']=status(cfbd.attemptedAt,{state:cfbd.authenticated===true&&cfbd.status==='active_evidence'?'archive-available':'unverified-payload',records:n(cfbd.coverage?.matchedFinals),requests:n(cfbd.requests),coverage:'Matched NCAA completed-game evidence'});
 // Mon-Sun key already used by the NFL weekly evidence ledger.
 const monday=require('../dashboard/weekly-picks.js').mondayKey(now),nfl=load('nfl-winner-evidence/'+monday+'.json',{});
 const counts={bigballs:0,statyx:0};
 for(const [id,g] of Object.entries(nfl.games||{})){
  const x=g?.providerEvidence;if(!x||x.gameId!==id||x.awayId!==g.awayId||x.homeId!==g.homeId||x.kickoff!==g.kickoff||freshness(x.observedAt,now,6*3600000)!=='fresh'||Date.parse(x.kickoff)<=now||Date.parse(x.observedAt)>=Date.parse(x.kickoff))continue;
  const sides=[x.sides?.away,x.sides?.home];if(!sides.every(Boolean))continue;
  if(sides.every(z=>Number.isInteger(z.matchedFinals)&&z.matchedFinals>0&&z.conflictingFinals===0))counts.bigballs++;
  if(sides.every(z=>Number.isInteger(z.depthIdentityMatched)&&z.depthIdentityMatched>0))counts.statyx++;
 }
 for(const [k,count] of Object.entries(counts))out[k]=status(nfl.generatedAt,{state:count?'archive-available':'unverified-payload',records:count,coverage:k==='bigballs'?'NFL matched final history':'NFL identity-checked personnel depth evidence'},6*3600000);
 out.propline={state:'display-only',coverage:'Existing website release feed; excluded from prediction and learning',independentLiveProbe:false};
 return out;
}
async function run({now=Date.now(),fetcher=fetch,load=read,nbaKey=process.env.BALLDONTLIE_API_KEY?.trim(),footballKey=process.env.API_FOOTBALL_KEY?.trim(),footballToken=process.env.NFL_DIAGNOSTIC_TOKEN?.trim(),reuseFinalObservations=process.env.GITHUB_EVENT_NAME==='schedule'}={}){
 const currentDate=day(now),dates=[day(now-DAY),currentDate,day(now+DAY)],scopes={},providers={};let nbaFixtures=[],soccerFixtures=[],nativeFixtures={nhl:[],mlb:[]};
 const manager=createRequestManager({fetcher,maxRequests:200});const get=manager.get,previousReport=load('provider-verification/report.json',null);
 const finalPrevious=reuseFinalObservations?previousReport:null;
 const timed=(r,v,ttl)=>probeResult(r,v,Date.now(),ttl);
 async function eachScope([sport,[route]]){
  const current=[];let games=[];for(const date of dates){const r=await get(boardUrl(route,date,sport)),mid=ts(date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6,8)+'T00:00:00Z'),v=schedule(r.data,sport,mid-12*3600000,mid+36*3600000);games.push(...v.fixtures);const {fixtures,...summary}=v;current.push({...timed(r,summary),date,requestType:'daily-scoreboard'})}
  if(sport==='nba')nbaFixtures=games.slice();
  if(Object.hasOwn(nativeFixtures,sport))nativeFixtures[sport]=games.slice();
  if(sport.startsWith('soccer-'))soccerFixtures.push(...games.map(f=>({...f,sport})));
  const primary=games.sort((a,b)=>Math.abs(a.start-now)-Math.abs(b.start-now))[0],archive=load('stabilization/results/'+sport+'.json',[]),old=verifiedHistorical(sport,archive,now);let history=null,detail=null,fallback=null;
  if(old){history=reusableHistorical(previousReport,sport,old,now);if(history&&!primary&&!individual(sport)){detail=reusableHistoricalDetail(previousReport,sport,old,now);if(!detail)history=null;else fallback=previousReport.scopes[sport].fallback||null;}if(!history){const attempted=[];let matched=null;for(const date of historicalDates(old)){const r=await get(boardUrl(route,date,sport)),v=schedule(r.data,sport,old.start-DAY,old.start+DAY);matched=matchHistorical(old,v.fixtures);attempted.push(date);history=timed(r,{state:matched?'verified-payload':'historical-fixture-unconfirmed',fixtureId:old.id.split(':').at(-1),fixtureStart:old.start,participantIds:old.ids.slice().sort(),date,attemptedDates:attempted.slice(),archiveResultCount:archive.length});if(matched)break}if(!primary&&matched)games.push(matched)}}
  const g=primary||games[0];if(g&&!individual(sport)){const r=await get(BASE+route+'/summary?event='+encodeURIComponent(g.eventId));detail=timed(r,{state:sameFixture(g,r.data,sport)?'verified-payload':'identity-unconfirmed',fixtureId:g.eventId,historical:!primary});const team=g.participants.find(x=>x.side==='away');if(team&&detail.state==='verified-payload')fallback={state:'not-needed-detail-verified',provider:'ESPN',independentProvider:false};if(team&&detail.state!=='verified-payload'){const p=await get(BASE+route+'/teams/'+encodeURIComponent(team.id)+'/schedule');const rows=arr(p.data?.events),match=rows.some(e=>{const x=fixture(e.competitions?.[0],e,sport);return x?.gameId===g.gameId&&x.start===g.start&&x.ids.join('|')===g.ids.join('|')&&g.participants.every(p=>x.participants.some(y=>y.id===p.id&&y.side===p.side))});fallback=timed(p,{state:match?'verified-payload':rows.length?'unverified-payload':'empty-payload',fixtureId:g.eventId,provider:'ESPN',independentProvider:false})}}
  if(sport.startsWith('tennis-')){const j=load('tennis/history-'+sport.split('-')[1]+'.json',{});fallback=archivedStatus(j,arr(j.rows).filter(x=>x.tourVerified===sport.split('-')[1]&&R.tennisRow(x,sport,now)),now)}
  if(sport==='ufc'){const j=load('ufc/latest.json',{});fallback={...archivedStatus(j,arr(j.fighters).filter(x=>validId(x.fighterId)&&typeof x.source==='string'),now),source:'UFCStats historical mirror',crossProviderVerified:arr(j.fighters).filter(x=>x.verification?.verified===true).length}}
  scopes[sport]={route,current,history,detail,fallback,state:scopeState(current,history,detail),currentFixtures:new Set(games.filter(x=>x.start>=now-DAY&&x.start<=now+2*DAY).map(x=>x.gameId)).size,fixture:primary||null,sourceTimestampVerified:false};
 }
 const entries=Object.entries(R.FEEDS);for(let i=0;i<entries.length;i+=4)await Promise.all(entries.slice(i,i+4).map(eachScope));
 async function check(name,url,fn,ttl){const r=await get(url);providers[name]=timed(r,fn(r.data),ttl);return r.data}
 const cfbd=cfbdProbeSpec(now),worker=await check('worker',workerUrl('/health'),j=>inspectHealth(j,'worker'));
 for(const name of ['kalshi-direct','nfl-player-markets','basketball-markets'])providers[name]={state:'disabled'};
 await check('worker-ai',WORKER+'/ai-health',j=>inspectHealth(j,'ai'));
 await Promise.all([
 check('cfbd',cfbd.url,cfbd.inspect,60*60000),
 check('fpl',workerUrl('/fpl'),j=>arrayStatus(j?.elements,x=>validId(x.id)&&validId(x.team)),60*60000),
 check('sportsdb',workerUrl('/sportsdb',{team:'Arsenal'}),j=>arrayStatus(j?.teams,x=>validId(x.idTeam)&&String(x.strTeam||'').toLowerCase()==='arsenal'),60*60000),
 check('api-football',workerUrl('/teams',{search:'Arsenal'}),j=>j?.errors&&Object.keys(j.errors).length?{state:'provider-error'}:arrayStatus(j?.response,x=>validId(x.team?.id)&&String(x.team?.name||'').toLowerCase()==='arsenal'),60*60000),
 check('striker',WORKER+'/soccer-shot-map?team=ARS',j=>j?.ok===true&&j.source==='StrikerAPI'&&j.team==='ARS'&&finite(j.totals?.goals)&&finite(j.totals?.xg)&&Array.isArray(j.grid?.cells)?{state:'verified-payload',records:j.grid.cells.length,coverage:'Arsenal aggregated shot-map',sourceTimestamp:j.fetchedAt,timestampKind:'gateway-retrieval'}:{state:'unverified-payload'},12*3600000),
 check('ufc-independent',workerUrl('/ufc-status'),j=>inspectHealth(j,'ufc')),
 ]);
 const nba=scopes.nba?.fixture;
 if(nba){
  providers['sportsdb-nba']=await nbaTeamSearch(nba,get,Date.now());
  if(nbaKey){
   const prior=reusableBDL(finalPrevious,nbaFixtures,nba,now);
   if(prior){providers.balldontlie=prior;}else{
   const response=await get(bdlSlateUrl(bdlDays(nba.start)),{headers:{Authorization:nbaKey}});
   const matched=bdlGameMatch(response.data,nba);
   providers.balldontlie=timed(response,{state:matched?'verified-payload':Array.isArray(response.data?.data)?'identity-unconfirmed':'invalid-schema',
    credentialResponseVerified:response.meta.state==='reachable'&&Array.isArray(response.data?.data),records:arr(response.data?.data).length,
    fixtureIdentityVerified:!!matched,coverage:'NBA game identity, schedule and final scores; not player-stat entitlement',
    productionEligible:!!matched,providerGameId:matched?id(matched.id):null,fixtureIdentity:fixtureIdentity(nba),requests:1,finalEvidence:response.meta.state==='reachable'?bdlFinalEvidence(response.data,nbaFixtures,response.meta.observedAt):[]},DAY);
   providers.balldontlie.workload=await bdlWorkloadProbe(response,nbaFixtures,get,now,nbaKey,previousReport);
   }
  }else providers.balldontlie={state:'not-configured',productionEligible:false};
 }
 for(const sport of ['nhl','mlb'])providers[sport+'-native']=await nativeHistory(nativeFixtures[sport],sport,get,now,previousReport);
 if(providers['mlb-native'].state==='no-recent-fixtures'&&scopes.mlb?.current?.every(x=>x.state==='empty-schedule')){
  const old=verifiedHistorical('mlb',load('stabilization/results/mlb.json',[]),now);
  if(old&&scopes.mlb.history?.state==='verified-payload')providers['mlb-native']=await mlbHistoricalSample(old,scopes.mlb.history,get,now,previousReport);
 }

 Object.assign(providers,await universalConnections(get,footballToken,nbaFixtures,soccerFixtures,now,finalPrevious));
 const soccerCheck=await footballHistory(soccerFixtures,get,now,footballKey,footballToken,previousReport,reuseFinalObservations);
 providers['api-football']={...providers['api-football'],historyVerification:soccerCheck.state,credentialResponseVerified:soccerCheck.credentialResponseVerified,finalEvidence:soccerCheck.finalEvidence,historyRequests:soccerCheck.requests,historyDiagnostics:soccerCheck.diagnostics||[]};
 const nfl=scopes.nfl?.fixture;if(nfl){const team=nfl.participants.find(x=>x.side==='away');if(team)await check('nfl-personnel',WORKER+'/nfl-week-personnel?event='+encodeURIComponent(nfl.eventId)+'&team='+encodeURIComponent(team.id),j=>j?.ok===true&&id(j.gameId)===nfl.eventId&&id(j.teamId)===team.id?{state:j.depthVerified&&j.injuryReportAvailable?'verified-payload':'partial-payload',depthRecords:arr(j.depth).length,injuryRecords:arr(j.players).length,sourceTimestamp:j.fetchedAt,timestampKind:'gateway-retrieval',completeLineupVerified:false}:{state:'identity-unconfirmed'},30*60000)}
 Object.assign(providers,collectorEvidence(load,now));
 const diag=load('provider-verification/ai-direct.json',{});for(const name of ['groq','gemini']){const x=diag[name],fresh=freshness(diag.runAt,now,24*3600000),attempts=name==='gemini'?arr(x?.generationAttempts):x?.testedModel?[{model:x.testedModel,status:x.generationStatus,answerPresent:x.generatedAnswerPresent}]:[],passed=attempts.find(y=>y.status===200&&y.answerPresent===true),configured=diag.existingCredentialsPresent?.[name];providers['direct-'+name]={state:fresh!=='fresh'?'unverified-or-stale':configured!==true?'not-configured-in-actions':passed?'inference-verified':attempts.some(y=>y.status===429)?'rate-limited':x?.modelListStatus===401||x?.modelListStatus===403?'authorization-blocked':'inference-unverified',observedAt:diag.runAt||null,model:passed?.model||null,modelListStatus:x?.modelListStatus??null,sourceFreshness:fresh,workerBindingVerified:false}}
 providers['ai-gateway']={state:diag.gateway?.status===200&&diag.gateway?.answerPresent===true?(freshness(diag.runAt,now,48*3600000)==='fresh'?'inference-verified':'archive-stale-or-unverified'):diag.gateway?.status===401||diag.gateway?.status===403?'authorization-blocked':'inference-unverified',observedAt:diag.runAt||null,httpStatus:Number.isInteger(diag.gateway?.status)?diag.gateway.status:null,coverage:'Authenticated BYOK-only Groq route; Worker credentials tracked separately'};
 const ai=load('ai/game-reviews.json',{});providers['archived-ai-reviews']={state:ai.successfulAIReviews>0?'archive-available':'archive-unavailable',records:ai.successfulAIReviews??null,providers:arr(ai.providersUsed).filter(x=>['Gemini','Groq','Workers AI'].includes(x)),reportGeneratedAt:ai.generatedAt||null,sourceFreshness:freshness(ai.generatedAt,now,48*3600000),independentLiveProbe:false};
 const freeAlternatives={};await Promise.all(freeSourcePlan(providers,now).map(async spec=>{const reuse=reusableCandidate(previousReport,spec,now);if(reuse){freeAlternatives[spec.id]=reuse;return;}const r=await get(spec.url);freeAlternatives[spec.id]={...timed(r,validateFreeSource(spec,r.data,now),48*3600000),source:spec.url,coverage:spec.coverage,productionEligible:false}}));
 manager.metrics.finalProviderSlatesReused=['balldontlie','highlightly','sportstats','sportscore','sportsgameodds'].filter(k=>providers[k]?.reusedFromPriorReport===true).length+arr(providers['api-football']?.historyDiagnostics).filter(x=>x.reusedFromPriorReport===true).length;
 manager.metrics.historicalDiagnosticsReused=Object.values(scopes).reduce((n,s)=>n+Number(s.history?.reusedFromPriorReport===true)+Number(s.detail?.reusedFromPriorReport===true),0);
 manager.metrics.nativeFinalDiagnosticsReused=['nhl','mlb'].filter(s=>providers[s+'-native']?.reusedFromPriorReport===true&&!providers[s+'-native']?.historicalSample).length;
 manager.metrics.nativeHistoricalSampleReused=Number(providers['mlb-native']?.historicalSample===true&&providers['mlb-native']?.reusedFromPriorReport===true);
 manager.metrics.candidateDiagnosticsReused=Object.values(freeAlternatives).filter(x=>x.reusedFromPriorReport===true).length;
 manager.metrics.providerCooldownSuppressed=arr(providers['api-football']?.historyDiagnostics).filter(x=>x.requestSuppressed===true).length+Number(providers.balldontlie?.workload?.requestSuppressed===true);
 const archiveUfc=load('ufc/health.json',{}),archiveTennis=load('tennis/health.json',{});const report={schemaVersion:1,version:VERSION,generatedAt:new Date().toISOString(),pacificDate:currentDate,scopes,providers,freeAlternatives,requests:manager.metrics.network,requestEfficiency:manager.metrics,summary:{competitionFeeds:Object.keys(scopes).length,schedulePayloadVerified:Object.values(scopes).filter(x=>x.current.some(y=>y.state==='verified-payload')).length,scheduleAndDetailVerified:Object.values(scopes).filter(x=>x.state==='schedule-and-detail-verified').length,historicalFixtureVerified:Object.values(scopes).filter(x=>x.history?.state==='verified-payload').length,providerPayloadVerified:Object.values(providers).filter(x=>x.state==='verified-payload').length,providerChecks:Object.keys(providers).length},archivedCollectors:{ufc:archiveUfc.collectedAt||archiveUfc.generatedAt||archiveUfc.observedAt||null,tennis:archiveTennis.generatedAt||archiveTennis.observedAt||null},phase2Complete:false,productionChanged:false,limitations:['HTTP success is not payload validation. Empty schedules are not outages or verified coverage.','Observation time is not an exchange or provider data timestamp.','Same-provider fallback and archived records are not independent live confirmation.','AI bindings and historical reviews do not prove current inference; existing credential diagnostic remains separate.','No missing data, unsupported route, or absent quote is converted to a prediction.']};
 // Avoid publishing raw fixture/player data, credentials, response bodies, or provider error messages.
 for(const v of Object.values(scopes))delete v.fixture;return report
}
if(require.main===module)run().then(r=>{A.write(path.join(ROOT,'provider-verification/report.json'),r);console.log(JSON.stringify({summary:r.summary,providers:Object.fromEntries(Object.entries(r.providers).map(([k,v])=>[k,v.state])),phase2Complete:r.phase2Complete}))}).catch(e=>{console.error('Provider verification failed:',e.name);process.exitCode=1});
module.exports={VERSION,reusableFinalSlate,reusableBDL,fixtureIdentity,uniquelyMappedFinals,cfbdProbeSpec,quotaInfo,createRequestManager,collectorEvidence,bdlSlateUrl,bdlDays,bdlGameMatch,bdlFinalCheck,bdlFinalEvidence,bdlWorkloadEvidence,bdlWorkloadProbe,footballPlan,footballBatchPlan,footballFinalEvidence,footballHistory,universalConnections,highlightlyFinalEvidence,highlightlyHistory,sportStatsFinalEvidence,sportScoreFinalEvidence,sportStatsHistory,sportScoreHistory,matchFinalRows,nativeFinalEvidence,nativeHistory,mlbHistoricalSample,nbaTeamSearch,nbaDirectory,day,freshness,fixture,schedule,sameFixture,request,probeResult,inspectHealth,archivedStatus,scopeState,historicalDates,matchHistorical,reusableHistorical,reusableHistoricalDetail,freeSourcePlan,reusableCandidate,validateFreeSource,run};
