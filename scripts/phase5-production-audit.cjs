/* Read-only cross-sport production evidence, without new provider requests.
 * Publish one small rolling summary; never rewrite captured picks or outcomes. */
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),A=require('./pick-audit.cjs');
const SPORTS=['nfl','nba','ncaa','ncaab','nhl','mlb','ufc','soccer','tennis'];
const ROOT=path.join(__dirname,'..');
function counts(v){
 if(!v)return {status:'no-sample',graded:0,hits:0,misses:0,pending:0,void:0,accuracy:null};
 const keys=['total','graded','hits','misses','pending','void'];
 if(!keys.every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)||v.graded!==v.hits+v.misses||v.total!==v.graded+v.void+v.pending)return {status:'invalid-counts'};
 return {status:v.graded?'measured':'no-graded-sample',...Object.fromEntries(keys.map(k=>[k,v[k]])),accuracy:v.graded?v.hits/v.graded:null};
}
function freshness(v,now,limit=24*3600000){
 const t=Date.parse(v);return !Number.isFinite(t)?'missing':t>now?'future-timestamp':now-t>=limit?'stale':'current';
}
function board(v,day,key='entries'){
 if(!v)return {status:'missing',count:0};
 const date=v.day??v.weekKey??v.week??v.key,normalized=typeof date==='number'&&Number.isFinite(date)?new Date(date).toISOString().slice(0,10).replace(/-/g,''):date;
 if(normalized!==day||!Array.isArray(v[key]))return {status:'invalid-or-stale',count:0};
 return {status:v[key].length?'published':v.status||'empty',count:v[key].length,scheduled:v.scheduled??null,observedAt:v.observedAt??v.capturedAt??null};
}
function storage(root){
 try{const output=execFileSync('git',['ls-tree','-rl','HEAD'],{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024});let files=0,bytes=0,ledgerBytes=0;
 for(const line of output.split('\n')){const m=line.match(/^\d+ blob [a-f0-9]+\s+(\d+)\t(.+)$/);if(!m)continue;files++;bytes+=Number(m[1]);if(m[2].startsWith('research-ledger/'))ledgerBytes+=Number(m[1])}
 return {trackedFiles:files,trackedBytes:bytes,ledgerBytes,measure:'uncompressed tracked HEAD bytes; not billed storage'};
 }catch{return {status:'unavailable'}}
}
// Validate the same rolling data the game cards consume. Counts describe
// exchange events, not confirmed matches to a fixture or executable combos.
function marketCoverage(snapshot,registry,now){
 const U=require('../upset-picks.js'),M=require('../market-favorite.js');
 const fixed={...U.SERIES,nfl:['KXNFLGAME']};
 const known=new Set(Object.values(fixed).flat());
 const expected={...fixed,soccer:require('./winner-markets.cjs').seriesList(registry,now).filter(t=>!known.has(t))};
 return Object.fromEntries(SPORTS.map(sport=>{
  const series=expected[sport],invalid=[];
  let events=0;
  for(const id of series){
   const c=M.snapshotCatalogs(snapshot,[id],now)?.[0];
   if(!c||snapshot.failed?.includes(id)||c.events.some(e=>e.markets.some(q=>{
    const b=q.yes_bid_dollars,a=q.yes_ask_dollars;
    return !Number.isFinite(a)||!Number.isFinite(b)||a<=0||a>=1||b<0||b>a;
   }))){invalid.push(id);continue}
   events+=c.events.length;
  }
  return [sport,{expectedSeries:series.length,validSeries:series.length-invalid.length,invalid,events,
   status:!series.length?'no-scheduled-series':invalid.length?'incomplete':events?'priced-events':'no-open-events'}];
 }));
}
// A healthy catalog does not imply an individual matchup has a price.
// Exercise the actual archived game-card matcher on the 48-hour slate.
function soccerFixturePrices(snapshot,registry,now){
 const U=require('../upset-picks.js'),S=require('../soccer-evidence.js'),M=require('../market-favorite.js');
 const Registry=require('../soccer-competition-registry.js');
 if(!Registry.validSnapshot(registry,now))return {status:'schedule-unavailable',checked:null,matched:null};
 const scheduled=require('./verified-fixtures.cjs').soccerGames(registry,now);
 const ids=new Set(scheduled.map(x=>x.scope+'|'+x.gameId));
 const unmatched=[];
 let checked=0;
 for(const c of registry.competitions){
  const games=c.games.map(e=>e.game);
  const catalogs=M.snapshotCatalogs(snapshot,S.SERIES[c.id],now);
  const events=catalogs?.flatMap(x=>x.events)||[],at=catalogs?.length?new Date(Math.max(...catalogs.map(x=>x.finishedAt))).toISOString():null;
  for(const g of games){
   if(!ids.delete('soccer:'+c.id+'|'+g.id))continue;
   checked++;
   const market=at&&U.uniqueDailyFixture(g,games)&&S.marketFor(g,c.id,events,at);
   const source=market?events.filter(e=>e.event_ticker===market.eventTicker):[];
   const exact=source.length===1?S.marketFor(g,c.id,source,source[0].quoteObservedAt):null;
   if(!M.fromQuotes(g,null,'soccer',exact,now,true))unmatched.push({league:c.id,gameId:String(g.id)});
  }
 }
 return {status:!checked?'no-upcoming':unmatched.length?'incomplete':'matched',checked,matched:checked-unmatched.length,unmatched};
}
function build(root=ROOT,now=Date.now(),storageFn=storage){
 const read=p=>A.read(path.join(root,'research-ledger',p),null),day=A.dateKey(now),monday=require('../weekly-picks.js').mondayKey(now);
 const picks=read('pick-audit/report.json'),tactical=read('tactical-intelligence/report.json'),workload=read('workload-standard/report.json'),provider=read('provider-verification/report.json'),registry=read('soccer-registry/latest.json');
 const today=registry?.day===day&&freshness(registry.observedAt,now)==='current'&&Array.isArray(registry.today)?registry.today:[];
 const leagues=today.map(id=>({league:id,winners:board(read('daily/soccer-'+id+'/'+day+'.json'),day),upsets:board(read('upsets/soccer-'+id+'/'+day+'.json'),day)}));
 const daily=(scope,kind)=>board(read(kind+'/'+scope+'/'+day+'.json'),day);
 const sports={};
 for(const sport of SPORTS){
  const scope=sport==='soccer'?'soccer:all':sport,source=picks?.scopes?.[scope],scopes=sport==='soccer'?today.map(id=>'soccer:'+id):sport==='tennis'?['tennis:atp','tennis:wta']:[sport];
  const detail=scopes.map(k=>({scope:k,tacticalFixtures:tactical?.groups?.[k]?.fixtures??null,withMetrics:tactical?.groups?.[k]?.withMetrics??null,workloadFixtures:workload?.groups?.[k]?.workloadFixtures??null,individualContextFixtures:workload?.groups?.[k]?.individualContextFixtures??null,completeReportedLineups:workload?.groups?.[k]?.completeReportedLineups??null}));
  const routes=sport==='soccer'?Object.keys(provider?.scopes||{}).filter(k=>k.startsWith('soccer-')):sport==='tennis'?['tennis-atp','tennis-wta']:[sport];
  const routeEvidence=routes.map(k=>{const v=provider?.scopes?.[k];const r=v?.current?.find(x=>x.date===day&&x.requestType==='daily-scoreboard');return {scope:k,state:r?.state||'not-observed',http:r?.httpStatus??null,events:r?.count??null,observedAt:r?.observedAt??null}});
  const winners=sport==='nfl'?board(read('weekly/nfl/'+monday+'.json'),monday):sport==='ncaa'?board(read('ncaa/daily-top.json'),day):sport==='tennis'?board(read('tennis/daily-top-v3.json'),day):daily(sport==='soccer'?'soccer-all':sport,'daily');
  const upsets=sport==='nfl'?board(read('upsets/nfl/'+monday+'.json'),monday):daily(sport==='soccer'?'soccer-all':sport,'upsets');
  let players=null;if(['nfl','nba','nhl'].includes(sport)){const k=sport==='nfl'?monday:day,p=(sport==='nfl'?'weekly':'daily')+'-player-picks/'+sport;players=board(read(p+'/predictions/'+k+'.json'),k,'picks')}
  sports[sport]={routes:routeEvidence,winners,upsets,players,settlement:{top:counts(source?.top),matchup:counts(source?.matchup),upsets:counts(source?.upsets)},tactical:detail};
 }
 const quotes=read('winner-markets.json'),quoteAge=freshness(quotes?.generatedAt,now,6*3600000);
 const series=quotes?.schemaVersion===1&&quoteAge==='current'?quotes.series||{}:{};
 const snapshot={status:quoteAge,generatedAt:quotes?.generatedAt??null,series:Object.keys(series).length,
  failed:quotes?.failed||[],events:Object.values(series).reduce((n,s)=>n+(s?.events?.length||0),0)};
 const coverage=marketCoverage(quotes,registry,now);
 for(const sport of SPORTS)sports[sport].winnerMarkets=coverage[sport];
 coverage.soccer.upcoming48h=soccerFixturePrices(quotes,registry,now);
 const providerStatus=Object.fromEntries(Object.entries(provider?.providers||{}).map(([k,v])=>[k,{state:v.state??null,http:v.httpStatus??null,observedAt:v.observedAt??null}]));
 const soccer={displayWindows:registry?.competitions?.filter(c=>c.coverage==='14-day'||c.coverage==='visibility-window'&&c.windowDays>=require('../soccer-competition-registry.js').visibilityDays(c.id)).length??0,status:freshness(registry?.observedAt,now),candidateCount:registry?.candidateCount??null,verifiedCompetitions:registry?.competitions?.length??null,unverifiedCompetitions:registry?.failed?.length??null,unmappedSeries:registry?.unmapped?.length??null,providerCatalogStatus:registry?.providerCatalogStatus??null,providerLeagueCount:registry?.providerLeagueCount??null,kalshiCatalogStatus:registry?.kalshiCatalogStatus??'legacy-snapshot',fullWindow:registry?.competitions?.filter(c=>c.coverage==='14-day').length??null,partialWindow:registry?.competitions?.filter(c=>c.coverage!=='14-day').length??null,today:leagues};
 const sources=Object.fromEntries(Object.entries({picks,tactical,workload,provider}).map(([k,v])=>[k,{observedAt:v?.generatedAt??null,status:freshness(v?.generatedAt,now)}]));
 const blockers=[];
 for(const [sport,v] of Object.entries(sports)){
  if(v.winnerMarkets.invalid.length)blockers.push(sport+': scheduled Kalshi series missing, stale or invalid');
  if(!v.routes.length||v.routes.some(r=>!['verified-payload','empty-schedule'].includes(r.state)))blockers.push(sport+': schedule evidence incomplete');
  if(['missing','invalid-or-stale'].includes(v.winners.status)||['missing','invalid-or-stale'].includes(v.upsets.status))blockers.push(sport+': current board missing');
  if(v.players&&v.players.status!=='published')blockers.push(sport+': no current published player board');
  if(v.settlement.top.status!=='measured'||v.settlement.top.accuracy<0.9)blockers.push(sport+': 90% winner target not demonstrated');
  if(!v.tactical.length||v.tactical.some(t=>!t.withMetrics||(['tennis','ufc'].includes(sport)?!t.individualContextFixtures:!t.workloadFixtures)))blockers.push(sport+': tactical/workload evidence incomplete');
 }
 if(soccer.status!=='current'||soccer.unverifiedCompetitions!==0||soccer.unmappedSeries!==0||soccer.providerCatalogStatus!=='available'||soccer.partialWindow!==0)blockers.push('soccer: full catalog and schedule coverage not demonstrated');
 if(leagues.some(l=>l.winners.status==='insufficient-evidence'))blockers.push('soccer: missing forecast evidence for one or more competitions');
 if(leagues.some(l=>[l.winners,l.upsets].some(b=>['missing','invalid-or-stale'].includes(b.status))))blockers.push('soccer: current league board missing');
 if(Object.values(sources).some(s=>s.status!=='current'))blockers.push('source evidence stale or missing');
 if(coverage.soccer.upcoming48h.status==='incomplete')blockers.push('soccer: at least one upcoming match lacks a verified saved Kalshi price');
 if(!snapshot.series||snapshot.failed.length)blockers.push('Kalshi: scheduled winner catalogs missing, stale or incomplete');
 if(providerStatus['kalshi-direct']?.state!=='verified-payload')blockers.push('Kalshi: archived direct provider check not verified');
 if(providerStatus.worker?.state!=='verified-payload')blockers.push('Worker: archived gateway check not verified');
 if(tactical?.coverageComplete!==true||workload?.coverageComplete!==true)blockers.push('full tactical and workload parity not demonstrated');
 return {schemaVersion:1,generatedAt:new Date(now).toISOString(),day,coverageComplete:blockers.length===0,scope:'repository evidence only; separate live post-deploy asset check',sources,sports,soccer,winnerMarkets:snapshot,providers:providerStatus,storage:storageFn(root),blockers};
}
function main(){
 const report=build(),file=path.join(ROOT,'research-ledger/validation/phase5-production.json');
 if(process.argv.includes('--write')){const prior=A.read(file,null),meaningful=v=>{if(!v)return null;const {generatedAt,storage,...summary}=v;return JSON.stringify(summary)};
 // Storage is measured on every run but its own growth must not trigger a self-perpetuating commit.
 if(!prior||meaningful(prior)!==meaningful(report)||freshness(prior.generatedAt,Date.now(),12*3600000)!=='current')A.write(file,report);
 }
 console.log(JSON.stringify({day:report.day,coverageComplete:report.coverageComplete,sports:Object.keys(report.sports),soccer:report.soccer,storage:report.storage,blockers:report.blockers},null,2));
}
if(require.main===module)main();
module.exports={SPORTS,marketCoverage,soccerFixturePrices,counts,freshness,board,storage,build};
