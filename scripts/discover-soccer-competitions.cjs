/* Read-only discovery and fixture cache; one shared GitHub collection, no Cloudflare writes. */
const fs=require('node:fs'),path=require('node:path'),R=require('../soccer-competition-registry.js'),W=require('../weekly-picks.js');
const K='https://external-api.kalshi.com/trade-api/v2/',E='https://site.api.espn.com/apis/site/v2/sports/soccer';
const output=path.join(__dirname,'../research-ledger/soccer-registry/latest.json');
async function json(url){const r=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{Accept:'application/json'}});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function leagueIdentity(l,c){return l?.slug===c.id&&[l.name,l.abbreviation,l.shortName].some(n=>[c.label,...c.aliases].map(R.norm).includes(R.norm(n)))}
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
// capped, or lacks league metadata, retry only the two UTC dates that
// cover today's Pacific fixtures. Partial coverage is never called full.
async function collectSchedule(c,start,now,fetchJSON=json){
 const date=n=>new Date(start+n*86400000).toISOString().slice(0,10).replace(/-/g,'');
 const url=(dates,host=E)=>host+'/'+c.id+'/scoreboard?dates='+dates+'&limit=500';
 const alternate=E.replace('site.api.espn.com','site.web.api.espn.com');
 try{
  const data=await fetchJSON(url(date(0)+'-'+date(14)));
  return {games:fixtures(data,c,start,now),coverage:'14-day',failedDates:[]};
 }catch(error){
  // The website already uses this alternate ESPN host. Do not weaken
  // competition identity checks to recover a failed transport.
  if(fetchJSON===json){try{const data=await fetchJSON(url(date(0)+'-'+date(14),alternate));return {games:fixtures(data,c,start,now),coverage:'14-day',failedDates:[],transport:'alternate-espn'}}catch(_){}}
  const by=new Map(),failedDates=[],failures=[],days=R.visibilityDays(c.id);
  // Start from today's Pacific calendar date, and include each UTC date
  // intersecting the exact rolling visibility horizon (including today's finals).
  const last=Math.floor((now+days*86400000-start)/86400000);
  const offsets=Array.from({length:last+1},(_,i)=>i);
  for(let i=0;i<offsets.length;i+=3)await Promise.all(offsets.slice(i,i+3).map(async n=>{
   const d=date(n);
   try{const data=await fetchJSON(url(d));for(const e of fixtures(data,c,start,now))if(Date.parse(e.date)<=now+days*86400000)by.set(e.id,e)}
   catch(e){failedDates.push(d);failures.push(String(e.message).slice(0,160))}
  }));
  if(failedDates.length===offsets.length)throw Error('range: '+String(error.message).slice(0,160)+'; daily: '+failures.join('; '));
  return {games:[...by.values()],coverage:failedDates.length?'partial-window':'visibility-window',windowDays:days,failedDates,rangeError:String(error.message).slice(0,160)};
 }
}
async function main(){
 const now=Date.now(),start=W.pacificDate(now),date=n=>new Date(start+n*86400000).toISOString().slice(0,10).replace(/-/g,'');
 const series=await json(K+'series?category=Sports&tags=Soccer');if(!Array.isArray(series.series)||!series.series.length)throw Error('Empty Kalshi catalog');
  // Discover previously unseen leagues only when a unique provider name and slug are available.
 let extra=[],providerCatalogStatus='unavailable';
 try{
  const catalog=await json(E);
  const leagues=[...(catalog.leagues||[]),...(catalog.sports||[]).flatMap(s=>s.leagues||[])];
  extra=leagues.filter(l=>/^[a-z0-9]+(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)+$/.test(l.slug||'')&&typeof l.name==='string').map(l=>({id:l.slug,label:l.name,aliases:[l.abbreviation,l.shortName].filter(x=>typeof x==='string'&&x.length>2)}));
  extra=[...new Map(extra.map(c=>[c.id,c])).values()];providerCatalogStatus=extra.length?'available':'empty';
 }catch(_){}
 const {mapped,unmapped}=R.crosswalk(series.series,extra),competitions=[],failed=[];
 const candidates=R.candidatePool(extra).filter(c=>R.legacy.includes(c.id)||mapped[c.id]?.length);
 for(let i=0;i<candidates.length;i+=5)await Promise.all(candidates.slice(i,i+5).map(async c=>{
  try{const schedule=await collectSchedule(c,start,now);competitions.push({id:c.id,label:c.label,series:[...new Set(mapped[c.id]||[])],...schedule});if(schedule.coverage!=='14-day')console.warn('Limited schedule '+c.id+': '+schedule.coverage+' '+schedule.rangeError)}
  catch(e){failed.push({id:c.id,label:c.label,reason:e.message})}
 }));
 if(!competitions.length){console.error(JSON.stringify({stage:'schedule-verification',catalogSeries:series.series.length,mappedLeagues:Object.keys(mapped).length,failed,unmapped:unmapped.slice(0,30)}));throw Error('No verified competition schedules; preserve previous snapshot')}
 const today=competitions.filter(c=>c.games.some(e=>W.pacificDate(Date.parse(e.date))===start)).map(c=>c.id);
 const snapshot={schemaVersion:1,observedAt:new Date(now).toISOString(),day:date(0),candidateCount:R.candidates.length,providerCatalogStatus,seriesCount:series.series.length,competitions:competitions.sort((a,b)=>a.id.localeCompare(b.id)),failed,unmapped,noSeries:R.candidates.filter(c=>!mapped[c.id]?.length&&!R.legacy.includes(c.id)).map(c=>({id:c.id,label:c.label})),today};
 if(!R.validSnapshot(snapshot,Date.now()))throw Error('Invalid snapshot');
 fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(snapshot)+'\n');
 // Keep existing nine daily publishers while adding only verified leagues with fixtures today.
 const scopes=['nfl','nba','ncaab','nhl','mlb','ufc',...[...new Set([...R.legacy,...today])].map(x=>'soccer:'+x)];
 if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'scopes='+JSON.stringify(scopes)+'\n');
 console.log(JSON.stringify({candidates:R.candidates.length,verified:competitions.length,failed:failed.length,unmapped:unmapped.length,today:today.length}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={leagueIdentity,fixtures,collectSchedule};
