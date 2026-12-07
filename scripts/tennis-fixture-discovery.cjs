/* Public event discovery only. No prices, odds, model inputs or grading. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const BASE='https://external-api.kalshi.com/trade-api/v2';
const SERIES={KXATPMATCH:'ATP',KXWTAMATCH:'WTA',KXATPCHALLENGERMATCH:'ATP Challenger',KXWTACHALLENGERMATCH:'WTA Challenger',KXITFMATCH:'ITF'};
const DAY=86400000;
function normalize(payload,series,now){
 if(!SERIES[series]||!Array.isArray(payload.events))throw Error('Invalid event list');
 const milestones=Array.isArray(payload.milestones)?payload.milestones:[],out=[];
 for(const e of payload.events){
  if(e.series_ticker!==series||typeof e.event_ticker!=='string'||!e.event_ticker.startsWith(series+'-')||e.category!=='Sports')continue;
  const title=String(e.title||'').trim();
  if(!title||title.length>180||!/\b(?:vs\.?|versus)\s/i.test(title)||/\b(?:doubles|tournament winner|championship winner)\b/i.test(title))continue;
  const ms=milestones.filter(m=>m.category==='Sports'&&[...(m.primary_event_tickers||[]),...(m.related_event_tickers||[])].includes(e.event_ticker));
  const dated=ms.filter(m=>Number.isFinite(Date.parse(m.start_date))),starts=[...new Set(dated.map(m=>Date.parse(m.start_date)))];
  if(starts.length!==1)continue;
  const start=starts[0];if(start<now-18*3600000||start>now+14*DAY)continue;
  out.push({id:e.event_ticker,title,tour:SERIES[series],start:new Date(start).toISOString(),source:'Kalshi event milestone',sourceURL:BASE+'/events/'+encodeURIComponent(e.event_ticker),milestoneIds:dated.map(m=>m.id).filter(x=>typeof x==='string'),observedAt:new Date(now).toISOString(),status:'Match time listed; live status unverified',modelEligible:false});
 }
 return out
}
async function collect(fetcher=fetch,now=Date.now()){
 const health={},rows=[];
 for(const series of Object.keys(SERIES)){
  let cursor='',seen=new Set(),pages=0,events=0,state='complete';
  try{do{
   const query=new URLSearchParams({series_ticker:series,status:'open',with_milestones:'true',limit:'100',...(cursor?{cursor}:{})});
   const response=await fetcher(BASE+'/events?'+query,{signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('HTTP '+response.status);
   const payload=await response.json();rows.push(...normalize(payload,series,now));events+=payload.events.length;pages++;
   cursor=String(payload.cursor||'');if(cursor&&seen.has(cursor))throw Error('Repeated cursor');seen.add(cursor);
  }while(cursor&&pages<5);if(cursor)state='capped'}catch(e){state='failed';health[series]={state,pages,events,error:String(e.message).slice(0,150)};continue}
  health[series]={state,pages,events}
 }
 const matches=[...new Map(rows.map(r=>[r.id,r])).values()].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.id.localeCompare(b.id));
 return {schemaVersion:1,version:'tennis-discovery-v4531',observedAt:new Date(now).toISOString(),health,matches,coverageComplete:false,productionChanged:false}
}
async function main(){const report=await collect();const dir=path.join(__dirname,'../research-ledger/tennis');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'fixture-discovery.json'),JSON.stringify(report)+'\n');console.log(JSON.stringify({matches:report.matches.length,health:report.health}));if(Object.values(report.health).every(x=>x.state==='failed'))process.exitCode=1}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={normalize,collect,SERIES};
