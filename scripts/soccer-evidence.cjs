/* Read-only collection; historical details are never future or post-kickoff. */
const fs=require('node:fs'),path=require('node:path'),E=require('../dashboard/soccer-evidence.js'),T=require('../ai-core/soccer-tactical-interactions.js');
const S=require('../dashboard/soccer-standings.js');
const root=path.join(__dirname,'..'),BASE='https://site.api.espn.com/apis/site/v2/sports/soccer/',K='https://fixtures.invalid/trade-api/v2/events';
async function json(url){const r=await fetch(url,{signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
async function marketEvents(league,fetchJSON){
 if(!fetchJSON||fetchJSON===globalThis.fetch)return {status:'disabled',events:[],complete:0,failed:0,conflicts:0};
 const out=[],bad=new Set(),by=new Map();let complete=0,failed=0;
 for(const series of E.SERIES[league]||[]){
  const staged=[];let cursor='',done=false;const cursors=new Set();
  try{for(let i=0;i<3;i++){
   const u=new URL(K);for(const [k,v] of Object.entries({series_ticker:series,status:'open',with_nested_markets:'true',limit:'200'}))u.searchParams.set(k,v);
   if(cursor)u.searchParams.set('cursor',cursor);
   const x=await fetchJSON(u),observedAt=new Date().toISOString();
   if(!Array.isArray(x.events)||x.events.some(e=>e.series_ticker!==series||!e.event_ticker))throw Error('Invalid series response');
   staged.push(...x.events.map(e=>({...e,quoteObservedAt:observedAt})));
   cursor=x.cursor;if(!cursor){done=true;break}if(cursors.has(cursor))throw Error('Repeated cursor');cursors.add(cursor);
  }if(!done)throw Error('Catalog pagination incomplete');complete++;out.push(...staged)}
  catch(err){failed++;console.log('Market source unavailable '+series+': '+err.message)}
 }
 for(const e of out){const k=e.event_ticker,old=by.get(k),signature=v=>JSON.stringify([v.series_ticker,v.title,v.markets]);if(old&&signature(old)!==signature(e))bad.add(k);else if(!old)by.set(k,e)}
 return {events:[...by].filter(([k])=>!bad.has(k)).map(([,v])=>v),complete,failed,conflicts:bad.size};
}

const dayKey=x=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(x)).filter(p=>['year','month','day'].includes(p.type)).sort((a,b)=>['year','month','day'].indexOf(a.type)-['year','month','day'].indexOf(b.type)).map(p=>p.value).join('');
function needsHistory(games,old,now){
 return games.some(g=>{const e=old[g.id];return !E.validEvidence(g,e,now)||!Object.keys(e.history?.away||{}).length||!Object.keys(e.history?.home||{}).length});
}
async function collect(league,games){
 const now=Date.now(),day=dayKey(now),future=games.filter(g=>Date.parse(g.date)>now&&dayKey(g.date)===day&&E.sides(g));if(!future.length)return {};
 const dir=path.join(root,'research-ledger/soccer-evidence',league),file=path.join(dir,day+'.json');let old={};try{old=JSON.parse(fs.readFileSync(file,'utf8')).games||{}}catch{};
 const tablePromise=future.some(g=>!S.validSnapshot(g,league,old[g.id]?.standingsContext,now))?S.getTable(league):Promise.resolve(null);
 const catalog=await marketEvents(league),events=catalog.events,marketAt=new Date().toISOString(),history=new Map(),summaryCache=new Map(),readSummary=id=>{if(!summaryCache.has(id))summaryCache.set(id,json(BASE+league+'/summary?event='+encodeURIComponent(id)).catch(()=>null));return summaryCache.get(id)};
 const dateCode=x=>new Date(x).toISOString().slice(0,10).replace(/-/g,'');
 // One scoreboard request per UTC day, batched, to avoid using season endpoints with ambiguous date filters.
 const dates=Array.from({length:/^(uefa\.|concacaf\.|conmebol\.|afc\.|caf\.|fifa\.)/.test(league)?90:45},(_,i)=>dateCode(now-(i+1)*86400000));
 if(needsHistory(future,old,now)||future.some(g=>old[g.id]?.tactical?.version!==T.VERSION||old[g.id]?.tactical?.leagueConditional?.league!==league||old[g.id]?.tactical?.coachingContext?.league!==league||old[g.id]?.tactical?.needsPersonnelRefresh===true))for(let i=0;i<dates.length;i+=8)await Promise.all(dates.slice(i,i+8).map(async d=>{try{const v=await json(BASE+league+'/scoreboard?dates='+d+'&limit=500');if(!Array.isArray(v.events)||v.events.length>=500||!v.leagues?.some(l=>l.slug===league))return;for(const e of v.events){if(e.status?.type?.completed!==true||!e.id||/cancel|abandon|postpon|suspend|forfeit|walkover/i.test([e.status.type.name,e.status.type.description].join(' ')))continue;const cs=e.competitions?.[0]?.competitors||[],g={id:String(e.id),date:e.date,competitors:cs,league};if(E.sides(g))history.set(g.id,g)}}catch{}}));
 const out={};
 for(let i=0;i<future.length;i+=3)await Promise.all(future.slice(i,i+3).map(async g=>{
  const s=E.sides(g),priorEvidence=E.validEvidence(g,old[g.id],now)?old[g.id]:null,market=null,summary=await readSummary(g.id),hist={},tacticalRows={away:[],home:[]},performanceRows={away:[],home:[]};
  for(const side of ['away','home']){
   if(Object.keys(priorEvidence?.history?.[side]||{}).length&&priorEvidence?.tactical?.version===T.VERSION&&!history.size){hist[side]=priorEvidence.history[side];continue}
   const id=String(s[side].id),prior=[...history.values()].filter(x=>Date.parse(x.date)<now&&x.competitors.some(c=>String(c.team?.id)===id)).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,8);
   const rs=await Promise.all(prior.map(async x=>T.snapshot(await readSummary(x.id),x,id,new Date().toISOString(),g.date)));tacticalRows[side]=rs.filter(Boolean);hist[side]=E.aggregate(rs.slice(0,5));
    // Descriptive only: preserve the tactical/forecast inputs unchanged.
    performanceRows[side]=rs.flatMap((r,i)=>{if(!r)return [];const game=prior[i],own=game.competitors.find(c=>String(c.team?.id)===id),opp=game.competitors.find(c=>c!==own);const score=c=>{const x=c?.score,v=x&&typeof x==='object'?x.value??x.displayValue:x;return /^(0|[1-9]\d*)$/.test(String(v))?Number(v):null;};const gf=score(own),ga=score(opp);return [{...r,venue:own?.homeAway,verifiedScore:Number.isInteger(gf)&&Number.isInteger(ga)?{gf,ga}:null}]});
  }
  const table=await tablePromise,observedAt=new Date().toISOString();if(Date.parse(observedAt)>=Date.parse(g.date))return;
   const previousTable=priorEvidence?.standingsContext,standingsCandidate=table?S.resolve(table,g,league):null;
   const standingsContext=S.validSnapshot(g,league,previousTable,Date.parse(observedAt))?previousTable:S.validSnapshot(g,league,standingsCandidate,Date.parse(observedAt))?standingsCandidate:null;
   const performanceContext=(performanceRows.away.length||performanceRows.home.length)?S.capturePerformance(g,league,performanceRows,observedAt):S.validPerformance(g,league,priorEvidence?.performanceContext,Date.parse(observedAt))?priorEvidence.performanceContext:null;
  const conflictingXi=E.lineupConflict(summary,g),latestXi=E.lineup(summary,g,observedAt),cachedXi=priorEvidence?.lineups,xi=conflictingXi?null:latestXi||(E.validLineups(cachedXi)?cachedXi:null);
  const tactics=tacticalRows.away.length||tacticalRows.home.length?T.build(summary,g,tacticalRows,observedAt,league):null;
  const cached=priorEvidence?.tactical,ctx=cached?.coachingContext;
  // Do not carry a pregame tactical trace across a newly reported XI,
  // coach or formation. A changed lineup requires fresh historical matching.
  const awayNow=T.personnel(summary,s.away.id),homeNow=T.personnel(summary,s.home.id);
  const changed=ctx&&((awayNow&&T.personnelKey(awayNow)!==ctx.awayKey)||(homeNow&&T.personnelKey(homeNow)!==ctx.homeKey));
  const tactical=conflictingXi?null:tactics||(!changed?cached:null)||T.build(summary,g,tacticalRows,observedAt,league);
  if(changed&&!tactics&&tactical)tactical.needsPersonnelRefresh=true;
  const playerProfiles=tacticalRows.away.length||tacticalRows.home.length?{away:T.playerProfiles(tacticalRows.away,Date.parse(observedAt)),home:T.playerProfiles(tacticalRows.home,Date.parse(observedAt))}:priorEvidence?.playerProfiles||null;
  out[g.id]={gameId:String(g.id),kickoff:g.date,awayId:String(s.away.id),homeId:String(s.home.id),observedAt,market:E.validMarket(g,market,league,Date.parse(observedAt))?market:null,lineups:xi,history:hist,tactical,playerProfiles,standingsContext,performanceContext,source:'ESPN summary'};out[g.id].coverage=require('./tactical-coverage.cjs').report(out[g.id],'soccer');
 }));
 fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(file,JSON.stringify({schemaVersion:1,league,day,generatedAt:new Date().toISOString(),games:require('../dashboard/market-access.js').sportsOnly({...old,...out})})+'\n');console.log(JSON.stringify({league,fixtures:Object.keys(out).length,markets:Object.values(out).filter(x=>x.market).length,marketCatalog:{complete:catalog.complete,failed:catalog.failed,conflicts:catalog.conflicts},lineups:Object.values(out).filter(x=>x.lineups?.away&&x.lineups?.home).length,xg:Object.values(out).filter(x=>x.history.away.xg&&x.history.home.xg).length}));return out;
}
async function refreshNearKickoff(){
 const now=Date.now(),day=dayKey(now),end=now+2*3600000,dates=[...new Set([new Date(now),new Date(end)].map(x=>x.toISOString().slice(0,10).replace(/-/g,'')))];
 for(const league of Object.keys(E.SERIES)){
  try{const found=new Map();for(const date of dates){const v=await json(BASE+league+'/scoreboard?dates='+date+'&limit=500');for(const e of v.events||[]){const kick=Date.parse(e.date);if(!e.id||!Number.isFinite(kick)||kick<=now||kick>end||dayKey(e.date)!==day||e.status?.type?.completed||e.status?.type?.state!=='pre')continue;const g={id:String(e.id),date:e.date,competitors:e.competitions?.[0]?.competitors||[]};if(E.sides(g))found.set(g.id,g)}}
   if(found.size)await collect(league,[...found.values()]);
  }catch(err){console.warn('Pregame refresh '+league+': '+err.message)}
 }
}
if(require.main===module)refreshNearKickoff().catch(e=>{console.error(e);process.exitCode=1});
module.exports={collect,refreshNearKickoff,needsHistory,marketEvents};
