/* Read-only discovery and fixture cache; one shared GitHub collection, no Cloudflare writes. */
const fs=require('node:fs'),path=require('node:path'),R=require('../dashboard/soccer-competition-registry.js'),W=require('../dashboard/weekly-picks.js');
const E='https://site.api.espn.com/apis/site/v2/sports/soccer';
const output=path.join(__dirname,'../research-ledger/soccer-registry/latest.json');
async function json(url){const r=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{Accept:'application/json'}});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
// Exact scoreboard aliases seen for these ESPN slugs. Do not reuse them to
// expand exchange mappings or accept similarly named leagues on another route.
const scheduleNames={
 'ita.super_cup':'Italian Supercoppa','ned.2':'Dutch Keuken Kampioen Divisie',
 'fra.w.1':'French Première Ligue','ned.cup':'Dutch KNVB Beker',
 'tur.2':'Turkish 1. Ligi','rou.1':'Romanian Liga 1','cze.1':'Gambrinus Liga',
 'arg.1':'Argentine Liga Profesional de Fútbol','ecu.1':'LigaPro Ecuador',
 'bol.1':'Bolivian Liga Profesional','idn.1':'Indonesian Super League',
 'ned.w.1':'Dutch Vrouwen Eredivisie','swe.2':'Swedish SuperEttan'
};
function leagueIdentity(l,c){return l?.slug===c.id&&[l.name,l.abbreviation,l.shortName].some(n=>[c.label,...c.aliases,scheduleNames[c.id]].filter(Boolean).map(R.norm).includes(R.norm(n)))}
function fixtures(data,c,start,now){
 if(!Array.isArray(data?.events))throw Error('Missing events array');
 if(data.events.length>=500)throw Error('Capped competition schedule');
 if(!data.leagues?.some(l=>leagueIdentity(l,c)))throw Error('Competition identity mismatch: '+JSON.stringify((data.leagues||[]).slice(0,3).map(l=>({slug:l.slug,name:l.name,abbreviation:l.abbreviation}))).slice(0,250));
 const rows=new Map();
 for(const e of data.events){
  const t=Date.parse(e.date),pd=W.pacificDate(t),cs=e.competitions?.[0]?.competitors,st=e.status?.type;
  if(!e.id||!Number.isFinite(t)||pd<start||pd>=start+14*86400000||!Array.isArray(cs)||cs.length!==2||!['away','home'].every(k=>cs.filter(x=>x.homeAway===k&&x.team?.id).length===1)||String(cs[0].team.id)===String(cs[1].team.id))continue;
  if(/cancel|postpon|abandon|suspend|forfeit|walkover/i.test(st?.description||''))continue;
  const id=String(e.id),game={id,date:e.date,name:e.name,status:st?.description||'Scheduled',statusState:st?.state||null,completed:st?.completed===true,competitors:cs,sportsbookOdds:e.competitions[0].odds||[],sportsbookObservedAt:new Date(now).toISOString()};
  rows.set(id,{id,date:e.date,league:c.id,game});
 }
 return [...rows.values()];
}
// Keep collection bounded. If the 14-day scoreboard request is rejected,
// capped, or lacks league metadata, use the dates in the league's display
// window. Retry a transient daily transport failure once on the alternate host.
async function collectSchedule(c,start,now,fetchJSON=json,prior=null){
 const date=n=>new Date(start+n*86400000).toISOString().slice(0,10).replace(/-/g,'');
 const url=(dates,host=E)=>host+'/'+c.id+'/scoreboard?dates='+dates+'&limit=500';
 const alternate=E.replace('site.api.espn.com','site.web.api.espn.com');
 // A valid daily schedule plus a recent HTTP 400 on this exact league
 // means repeating the unsupported date range is unnecessary. Keep the
 // original attempt time so discovery tries the long window again tomorrow.
 const lastRange=Date.parse(prior?.rangeAttemptedAt);
 const skipRange=prior?.id===c.id&&prior.coverage==='visibility-window'&&prior.rangeError==='HTTP 400'&&
  lastRange<=now&&now-lastRange<86400000;
 const rangeAttemptedAt=new Date(skipRange?lastRange:now).toISOString();
 let rangeError=skipRange?prior.rangeError:null;
 if(!skipRange){
  try{
   const data=await fetchJSON(url(date(0)+'-'+date(14)));
   return {games:fixtures(data,c,start,now),coverage:'14-day',failedDates:[]};
  }catch(error){
   rangeError=String(error.message).slice(0,160);
   if(fetchJSON===json){
    try{
     const data=await fetchJSON(url(date(0)+'-'+date(14),alternate));
     return {games:fixtures(data,c,start,now),coverage:'14-day',failedDates:[],transport:'alternate-espn'};
    }catch(_){}
   }
  }
 }
  const by=new Map(),failedDates=[],failures=[],days=R.visibilityDays(c.id);
  // Start from today's Pacific calendar date, and include each UTC date
  // intersecting the exact rolling visibility horizon (including today's finals).
  const last=Math.floor((now+days*86400000-start)/86400000);
  const offsets=Array.from({length:last+1},(_,i)=>i);
  for(let i=0;i<offsets.length;i+=3)await Promise.all(offsets.slice(i,i+3).map(async n=>{
   const d=date(n);
   try{
    let data;
    try{data=await fetchJSON(url(d))}
    catch(e){
     if(!/^HTTP (408|429|5\d\d)$/.test(e.message)&&!['AbortError','TimeoutError','TypeError'].includes(e.name))throw e;
     data=await fetchJSON(url(d,alternate));
    }
    // Never retry a wrong competition or trust a replacement without validating it.
    for(const e of fixtures(data,c,start,now))if(Date.parse(e.date)<=now+days*86400000)by.set(e.id,e);
   }catch(e){failedDates.push(d);failures.push(String(e.message).slice(0,160))}
  }));
  if(failedDates.length===offsets.length)throw Error('range: '+rangeError+'; daily: '+failures.join('; '));
  return {games:[...by.values()],coverage:failedDates.length?'partial-window':'visibility-window',windowDays:days,failedDates,rangeError,rangeAttemptedAt};
}
// Shared, rolling international workload snapshot. One collection for
// all league publishers; no raw summaries or player biographies stored.
function dutyAppearance(summary,g,league){
 const E=require('../dashboard/soccer-evidence.js'),c=summary?.header?.competitions?.[0],st=c?.status?.type;
 if(!E.identity(summary,g)||st?.completed!==true||/cancel|abandon|postpon|suspend|forfeit|walkover/i.test([st.name,st.description,st.detail].join(' ')))return null;
 const sides=new Set(g.competitors.map(x=>String(x.team.id))),by=new Map(),bad=new Set();
 for(const roster of summary.rosters||[]){if(!sides.has(String(roster.team?.id)))continue;for(const p of roster.roster||[]){const id=String(p.athlete?.id||''),s=(p.stats||[]).find(x=>['minutesplayed','minutes'].includes(String(x.name||'').toLowerCase())),raw=s?.value??s?.displayValue,m=Number(raw);if(!id||raw==null||raw===''||!Number.isInteger(m)||m<=0||m>120)continue;const old=by.get(id);if(old&&old!==m)bad.add(id);else by.set(id,m)}}
 return {id:String(g.id),league,date:g.date,players:[...by].filter(([id])=>!bad.has(id))};
}
async function collectDuty(now,fetchJSON=json){
 const M=require('../dashboard/matchup-recent-evidence.js'),dest=path.join(__dirname,'../research-ledger/soccer-registry/international-duty.json');let prior;try{prior=JSON.parse(fs.readFileSync(dest,'utf8'))}catch{}
 const at=Date.parse(prior?.observedAt);if(prior?.schemaVersion===1&&Number.isFinite(at)&&at<=now&&now-at<12*3600000)return prior;
 const days=Array.from({length:9},(_,i)=>new Date(now-i*86400000).toISOString().slice(0,10).replace(/-/g,'')),jobs=M.nationalRoutes.flatMap(league=>days.map(date=>({league,date}))),found=new Map(),bad=new Set();let failed=0;
 for(let i=0;i<jobs.length;i+=12)await Promise.all(jobs.slice(i,i+12).map(async ({league,date})=>{try{const v=await fetchJSON(E+'/'+league+'/scoreboard?dates='+date+'&limit=500');if(!Array.isArray(v.events)||v.events.length>=500||!v.leagues?.some(l=>l.slug===league))throw Error('unverified');for(const e of v.events){const t=Date.parse(e.date),s=e.status?.type,cs=e.competitions?.[0]?.competitors;if(!e.id||!Number.isFinite(t)||t>=now||t<now-8*86400000||s?.completed!==true||/cancel|abandon|postpon|suspend|forfeit|walkover/i.test([s.name,s.description].join(' '))||!Array.isArray(cs)||cs.length!==2||!['away','home'].every(k=>cs.filter(x=>x.homeAway===k&&x.team?.id).length===1)||String(cs[0].team.id)===String(cs[1].team.id))continue;const g={id:String(e.id),date:e.date,competitors:cs,league};const old=found.get(g.id);if(old&&(old.league!==league||old.date!==g.date||JSON.stringify(old.competitors.map(x=>[x.homeAway,x.team.id]).sort())!==JSON.stringify(cs.map(x=>[x.homeAway,x.team.id]).sort())))bad.add(g.id);else if(!old)found.set(g.id,g)}}catch{failed++}}));
 if(failed===jobs.length)return prior||null;
 const candidates=[...found].filter(([id])=>!bad.has(id)).map(([,g])=>g).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)),events=[];let missing=0;
 for(let i=0;i<Math.min(candidates.length,64);i+=8)await Promise.all(candidates.slice(i,i+8).slice(0,64-i).map(async g=>{try{const q=dutyAppearance(await fetchJSON(E+'/'+g.league+'/summary?event='+encodeURIComponent(g.id)),g,g.league);if(q?.players.length)events.push(q);else missing++}catch{missing++}}));
 const snapshot={schemaVersion:1,observedAt:new Date(now).toISOString(),partial:failed>0||missing>0||bad.size>0||candidates.length>64,requested:jobs.length,failed,fixtures:candidates.length,missingSummaries:missing,events:events.sort((a,b)=>a.id.localeCompare(b.id))};
 fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(snapshot)+'\n');console.log(JSON.stringify({internationalDuty:{fixtures:snapshot.fixtures,observed:events.length,failed,partial:snapshot.partial}}));return snapshot;
}
// A recent verified crosswalk is only an identity recovery hint, never a
// substitute for a live price or newly verified schedule.
function catalogCrosswalk(series,extra,prior,now){
 if(Array.isArray(series)&&series.length)return {...R.crosswalk(series,extra),extra,status:'live',observedAt:new Date(now).toISOString(),seriesCount:series.length};
 const at=Date.parse(prior?.kalshiCatalogObservedAt||prior?.observedAt);
 if(prior?.schemaVersion!==1||!Number.isFinite(at)||at>now||now-at>7*86400000||!Array.isArray(prior.competitions))return {mapped:{},unmapped:[],extra,status:'unavailable',observedAt:null,seriesCount:null};
 const recovered=prior.competitions.filter(c=>c&&/^[a-z0-9]+(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)+$/.test(c.id)&&typeof c.label==='string'&&c.label.trim()&&Array.isArray(c.series));
 const owners=new Map();
 for(const c of recovered)for(const ticker of c.series.filter(R.winnerSeries)){if(!owners.has(ticker))owners.set(ticker,new Set());owners.get(ticker).add(c.id)}
 const mapped={};
 for(const c of recovered){const ticks=c.series.filter(t=>R.winnerSeries(t)&&owners.get(t)?.size===1);if(ticks.length)mapped[c.id]=[...new Set([...(mapped[c.id]||[]),...ticks])]}
 return {mapped,unmapped:[],extra:[...extra,...recovered.map(c=>({id:c.id,label:c.label,aliases:[]}))],status:Object.keys(mapped).length?'archived-crosswalk':'unavailable',observedAt:new Date(at).toISOString(),seriesCount:null};
}
// The site sport root no longer lists leagues. The core catalog returns
// references, not league names. Never request URLs supplied in those refs.
const core='https://sports.core.api.espn.com/v2/sports/soccer/leagues';
const additionalLeagues=[
 ['sco.cis','Scottish League Cup'],
 ['concacaf.leagues.cup','Leagues Cup'],
 ['fra.super_cup','French Trophee des Champions','France Super Cup'],
 ['eng.w.league_cup','English WSL Players Cup','England Women League Cup'],
 ['afc.champions','AFC Champions League Elite','AFC Champions League'],
 ['afc.cup','AFC Champions League Two'],
 ['usa.usl.l1','USL League One'],
 ['usa.usl.l1.cup','USL Cup'],
 ['mex.2','Mexican Liga de Expansión MX','Liga Expansion'],
 ['aff.championship','ASEAN Championship','ASEAN'],
 ['uefa.w.europa',"UEFA Women's Europa Cup",'UEFA Women Europa Cup'],
 ['eng.trophy','English EFL Trophy','EFL Trophy'],
 ['arg.copa','Copa Argentina','Argentina Cup'],
 ['arg.supercopa','Argentine Supercopa','Argentina Super Cup'],
 ['chi.1','Chilean Primera División','Chile Liga de Primera'],
 ['uru.1','Liga AUF Uruguaya','Uruguay Primera Division'],
 ['col.copa','Copa Colombia','Colombia Cup'],
 ['par.1','Paraguayan Primera División','APF Division de Honor'],
 ['afc.saff.championship','SAFF Championship'],
 ['usa.w.usl.1','USL Super League','USL Super League Women']
];
function providerCatalog(data){
 if(!Array.isArray(data?.items)||data.pageIndex!==1||data.pageCount!==1||
    !data.items.length||data.count!==data.items.length)throw Error('Incomplete soccer league catalog');
 const ids=new Set();
 for(const item of data.items){
  const u=new URL(item.$ref);
  if(!['http:','https:'].includes(u.protocol)||u.host!=='sports.core.api.espn.com'||u.username||u.password||
     !u.pathname.startsWith('/v2/sports/soccer/leagues/'))throw Error('Unexpected competition reference');
  const id=u.pathname.slice('/v2/sports/soccer/leagues/'.length);
  if(!/^[a-z0-9]+(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)*$/.test(id)||ids.has(id))throw Error('Invalid league identity');
  ids.add(id);
 }
 return {ids,count:ids.size,extra:additionalLeagues.filter(([id])=>ids.has(id)).map(([id,label,...aliases])=>({id,label,aliases}))};
}
async function main(){
 const now=Date.now(),start=W.pacificDate(now),date=n=>new Date(start+n*86400000).toISOString().slice(0,10).replace(/-/g,'');
 let prior=null;try{prior=JSON.parse(fs.readFileSync(output,'utf8'))}catch{}
 let providerIds=null,extra=[],providerCatalogStatus='unavailable',providerLeagueCount=null;
 try{
  const found=providerCatalog(await json(core+'?limit=1000'));
  providerIds=found.ids;extra=found.extra;providerLeagueCount=found.count;providerCatalogStatus='available';
 }catch(e){
  console.warn('League index unavailable: '+e.message);
  // Retain only recently verified routes when discovery is temporarily down.
  if(R.validSnapshot(prior,now))extra=additionalLeagues.filter(([id])=>prior.competitions.some(c=>c.id===id)).map(([id,label,...aliases])=>({id,label,aliases}));
 }
 // Schedules must stand on the provider's own fixture and competition identity.
 const catalog={status:'disabled',observedAt:null,seriesCount:0},mapped={},unmapped=[],competitions=[],failed=[];
 const previous=new Map((R.validSnapshot(prior,now)?prior.competitions:[]).map(c=>[c.id,{...c,rangeAttemptedAt:c.rangeAttemptedAt??prior.observedAt}]));
 // Do not retry a known unsupported league across several daily windows.
 // A verified recent schedule still works during a provider catalog outage.
 const pool=R.candidatePool(extra),unlisted=pool.filter(c=>providerIds&&!providerIds.has(c.id)&&!R.legacy.includes(c.id)&&!previous.has(c.id));
 const candidates=pool.filter(c=>!unlisted.includes(c));
 for(let i=0;i<candidates.length;i+=5)await Promise.all(candidates.slice(i,i+5).map(async c=>{
  try{const schedule=await collectSchedule(c,start,now,json,previous.get(c.id));competitions.push({id:c.id,label:c.label,series:[],...schedule});if(schedule.coverage!=='14-day')console.warn('Limited schedule '+c.id+': '+schedule.coverage+' '+schedule.rangeError)}
  catch(e){failed.push({id:c.id,label:c.label,reason:e.message})}
 }));
 if(!competitions.length){console.error(JSON.stringify({stage:'schedule-verification',catalogSeries:catalog.seriesCount,mappedLeagues:Object.keys(mapped).length,failed,unmapped:unmapped.slice(0,30)}));throw Error('No verified competition schedules; preserve previous snapshot')}
 const today=competitions.filter(c=>c.games.some(e=>W.pacificDate(Date.parse(e.date))===start)).map(c=>c.id);
 const snapshot={schemaVersion:1,observedAt:new Date(now).toISOString(),day:date(0),candidateCount:pool.length,unlisted:unlisted.map(c=>c.id),providerCatalogStatus,providerLeagueCount,kalshiCatalogStatus:catalog.status,kalshiCatalogObservedAt:catalog.observedAt,seriesCount:catalog.seriesCount,competitions:competitions.sort((a,b)=>a.id.localeCompare(b.id)),failed,unmapped,noSeries:[],today};
 if(!R.validSnapshot(snapshot,Date.now()))throw Error('Invalid snapshot');
 fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(snapshot)+'\n');
 const capture=require('./game-capture.cjs'),days=[start,start+86400000];
 for(const c of competitions)capture.save('soccer:'+c.id,c.games.filter(e=>days.includes(W.pacificDate(Date.parse(e.date)))).map(e=>e.game),now,{day:date(0),partial:!!c.failedDates?.length});
 for(const c of failed)capture.save('soccer:'+c.id,[],now,{day:date(0),partial:true});
 try{await collectDuty(now)}catch(e){console.warn('International workload snapshot unavailable: '+e.message)}
 // Keep existing nine daily publishers while adding only verified leagues with fixtures today.
 const scopes=['nfl','nba','ncaab','nhl','mlb','ufc',...[...new Set([...R.legacy,...today,...competitions.filter(c=>c.games.some(e=>W.pacificDate(Date.parse(e.date))===start+86400000)).map(c=>c.id)])].map(x=>'soccer:'+x)];
 if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'scopes='+JSON.stringify(scopes)+'\n');
 console.log(JSON.stringify({candidates:snapshot.candidateCount,verified:competitions.length,failed:failed.length,unmapped:unmapped.length,today:today.length}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={providerCatalog,leagueIdentity,fixtures,collectSchedule,dutyAppearance,catalogCrosswalk};
