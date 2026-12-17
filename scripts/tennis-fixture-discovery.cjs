/* Public event discovery and verified pregame two-sided winner quotes. No model inputs or grading. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const BASE='https://fixtures.invalid/trade-api/v2';
const SERIES={KXATPMATCH:'ATP',KXWTAMATCH:'WTA',KXATPCHALLENGERMATCH:'ATP Challenger',KXWTACHALLENGERMATCH:'WTA Challenger',KXITFMATCH:'ITF'};
const DAY=86400000;
const key=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').trim().replace(/\s+/g,' ');
function fullNames(e,title){
 const parts=title.split(/\s+(?:vs\.?|versus)\s+/i);if(parts.length!==2)return null;
 const labels=[...new Set((e.markets||[]).filter(m=>m.event_ticker===e.event_ticker).map(m=>String(m.yes_sub_title||'').trim()).filter(n=>/^[\p{L}][\p{L} .’'-]+$/u.test(n)&&key(n).split(' ').length>=2))];
 const names=parts.map(p=>{const k=key(p),matches=labels.filter(n=>key(n)===k||key(n).endsWith(' '+k));return matches.length===1?matches[0]:null});
 return names.every(Boolean)&&key(names[0])!==key(names[1])?names:null;
}
// Match-winner quotes only: full participant labels, two distinct active
// contracts, bounded spreads, pregame milestone, and actual fetch time.
function winnerMarket(e,names,start,observed){
 if(!names||names.length!==2||!Number.isFinite(observed)||observed>=start||e.markets?.length!==2)return null;
 const quotes=[],price=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=1?Number(v):null;
 for(const n of names){const matches=e.markets.filter(m=>key(m.yes_sub_title)===key(n)&&m.event_ticker===e.event_ticker);if(matches.length!==1)return null;const m=matches[0],bid=price(m.yes_bid_dollars),ask=price(m.yes_ask_dollars),updated=Date.parse(m.updated_time);
  if(typeof m.ticker!=='string'||!m.ticker.startsWith(e.event_ticker+'-')||!['active','open'].includes(m.status)||bid===null||ask===null||bid>ask||ask-bid>.12||Number.isFinite(updated)&&(updated>observed||updated>=start))return null;
  quotes.push({ticker:m.ticker,name:n,bid,ask,mid:(bid+ask)/2});
 }
 const sum=quotes[0].mid+quotes[1].mid;if(quotes[0].ticker===quotes[1].ticker||sum<.85||sum>1.15)return null;
 return {source:'Kalshi public markets',eventTicker:e.event_ticker,observedAt:new Date(observed).toISOString(),quotes};
}
function normalize(payload,series,now,observed=now){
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
  const names=fullNames(e,title),market=winnerMarket(e,names,start,observed);
  out.push({id:e.event_ticker,title,playerNames:names,...(market?{winnerMarket:market}:{}),tour:SERIES[series],start:new Date(start).toISOString(),source:'Kalshi event milestone',sourceURL:BASE+'/events/'+encodeURIComponent(e.event_ticker),milestoneIds:dated.map(m=>m.id).filter(x=>typeof x==='string'),observedAt:new Date(now).toISOString(),status:'Match time listed; live status unverified',modelEligible:false});
 }
 return out
}
async function collect(fetcher,now=Date.now()){
 if(!fetcher||fetcher===globalThis.fetch)return {schemaVersion:1,status:'disabled',health:{},matches:[],coverageComplete:false,productionChanged:false};
 const health={},rows=[];
 for(const series of Object.keys(SERIES)){
  let cursor='',seen=new Set(),pages=0,events=0,state='complete';
  try{do{
   const query=new URLSearchParams({series_ticker:series,status:'open',with_milestones:'true',with_nested_markets:'true',limit:'100',...(cursor?{cursor}:{})});
   const response=await fetcher(BASE+'/events?'+query,{signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('HTTP '+response.status);
   const payload=await response.json();rows.push(...normalize(payload,series,now,fetcher===fetch?Date.now():now));events+=payload.events.length;pages++;
   cursor=String(payload.cursor||'');if(cursor&&seen.has(cursor))throw Error('Repeated cursor');seen.add(cursor);
  }while(cursor&&pages<5);if(cursor)state='capped'}catch(e){state='failed';health[series]={state,pages,events,error:String(e.message).slice(0,150)};continue}
  health[series]={state,pages,events}
 }
 const matches=[...new Map(rows.map(r=>[r.id,r])).values()].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.id.localeCompare(b.id));
 return {schemaVersion:1,version:'tennis-discovery-v4531',observedAt:new Date(now).toISOString(),health,matches,coverageComplete:false,productionChanged:false}
}
async function main(){const report=await collect();const dir=path.join(__dirname,'../research-ledger/tennis');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'fixture-discovery.json'),JSON.stringify(report)+'\n');console.log(JSON.stringify({matches:report.matches.length,health:report.health}));if(report.status!=='disabled'&&Object.values(report.health).every(x=>x.state==='failed'))process.exitCode=1}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={normalize,collect,SERIES,fullNames,winnerMarket};
