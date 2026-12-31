/* Two owner-selected providers, secrets remain in Actions. Keep one compact
 * ledger, no new Worker, D1 write, odds input or paid route. */
'use strict';
const B=require('../ai-core/boxing.js'),fs=require('node:fs'),path=require('node:path'),file=path.join(__dirname,'../research-ledger/boxing/latest.json'),iso=t=>new Date(t).toISOString(),DAY=86400000;
const primaryBase='https://api.boxingapi.net/v1',rapidBase='https://boxing-data-api.p.rapidapi.com/v2',day=t=>iso(t).slice(0,10);
async function request(url,headers,fetcher=fetch){try{const r=await fetcher(url,{headers,signal:AbortSignal.timeout(15000),redirect:'error'});if(!r.ok)return {status:r.status,rows:[]};const json=await r.json();return {status:r.status,valid:Array.isArray(json?.data),rows:Array.isArray(json?.data)?json.data:[]}}catch{return {status:0,rows:[]}}}
const read=()=>{try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(e){if(e.code==='ENOENT')return {};throw e}};
// One bounded mixed-kind bout history call per fighter; never query individual
// opponents, repeat a same-day denial, or upgrade a plan automatically.
async function primaryBackfill(prior,now,keys,fetcher=fetch){
 const date=day(now);if(prior.primaryHistoryAttemptDay===date)return prior;
 const schedule=prior.primarySchedule||[],confirmed=new Set((prior.forecasts||[]).map(f=>f.fixtureId)),upcoming=schedule.filter(f=>f.dateConfirmed===true&&(Number.isFinite(f.start)?f.start>now:f.day>date)&&!confirmed.has(f.id)).sort((a,b)=>a.day.localeCompare(b.day)||((a.start??Infinity)-(b.start??Infinity))||a.id.localeCompare(b.id));
 let histories=prior.primaryHistory||[],queried={...prior.primaryHistoryQueried},status={...prior.status},calls=0,permission=Date.parse(prior.primaryHistoryRetryAt),retryAt=prior.primaryHistoryRetryAt||null;
 const due=id=>!queried[id]||now-Date.parse(queried[id])>=7*DAY;
 if(!keys.primary)status.primaryHistory={status:'secret-unavailable'};
 else if(Number.isFinite(permission)&&permission>now)status.primaryHistory={status:'permission-cooldown',retryAt};
 else for(const id of [...new Set(upcoming.flatMap(f=>f.ids).filter(due))].slice(0,2)){
  const result=await request(primaryBase+'/bouts?fighter='+encodeURIComponent(id)+'&per_page=50',{'Authorization':'Bearer '+keys.primary},fetcher);calls++;
  status.primaryHistory={status:result.status,valid:!!result.valid,rows:result.rows.length,requests:calls};
  if([401,403,429].includes(result.status)){retryAt=iso(now+(result.status===429?DAY:7*DAY));status.primaryHistory.retryAt=retryAt;break;}
  if(result.valid){queried[id]=iso(now);histories=B.primaryHistoryUnique([...histories,...result.rows.map(x=>B.primaryHistory(x,now)).filter(x=>x&&x.ids.includes(id))]);}else break;
 }
 const keep=new Set(upcoming.flatMap(f=>f.ids));if(upcoming.length)histories=histories.filter(r=>r.ids.some(id=>keep.has(id)));
 histories=histories.slice(-500);
 return {...prior,primaryHistoryAttemptDay:date,primaryHistoryRetryAt:retryAt,primaryHistoryQueried:queried,primaryHistory:histories,primaryAnalysis:upcoming.map(f=>B.primaryProjection(f,histories,now)).filter(Boolean),status};
}
async function collect(prior,now,keys,fetcher=fetch){
 const date=day(now),month=date.slice(0,7),usage={day:date,month,rapid:prior.usage?.month===month?prior.usage.rapid||0:0};
 if(prior.usage?.day===date)return primaryBackfill(prior,now,keys,fetcher);
 const status={},pa=keys.primary?{'Authorization':'Bearer '+keys.primary}:null,ra=keys.rapid?{'X-RapidAPI-Key':keys.rapid,'X-RapidAPI-Host':'boxing-data-api.p.rapidapi.com'}:null;
 const previousRapid=prior.status?.rapidSchedule||{},blocked=[401,403].includes(previousRapid.status)?Date.parse(prior.observedAt)+7*DAY:Date.parse(previousRapid.retryAt);
 const permissionCooldown=Number.isFinite(blocked)&&blocked>now&&!keys.retryRapid;
 const get=async(label,url,headers,rapid=false)=>{if(rapid&&permissionCooldown){status[label]={status:'permission-cooldown',lastHttpStatus:previousRapid.lastHttpStatus??previousRapid.status,retryAt:iso(blocked)};return null}if(!headers||rapid&&usage.rapid>=75){status[label]={status:!headers?'secret-unavailable':'monthly-budget'};return null}if(rapid)usage.rapid++;const r=await request(url,headers,fetcher);status[label]={status:r.status,valid:!!r.valid,rows:r.rows.length};return r.valid?r.rows:null};
 const ps=await get('primarySchedule',primaryBase+'/fights/upcoming?days=30&per_page=50',pa),pr=await get('primaryResults',primaryBase+'/results/yesterday?per_page=50',pa);
 const rs=await get('rapidSchedule',rapidBase+'/fights/schedule?days=7&page_size=50&date_sort=ASC',ra,true);
 if(status.rapidSchedule.valid!==undefined)status.rapidSchedule.requestedDays=7;
 const primary=(ps||[]).map(x=>B.primary(x,now)).filter(Boolean),rapid=(rs||[]).map(x=>B.rapid(x,now)).filter(Boolean),fixtures=B.fixtures(primary,rapid,now);
 let history=prior.history||[],primaryFinals=B.unique([...(prior.primaryFinals||[]),...(pr||[]).map(x=>B.primary(x,now,true)).filter(Boolean)]).filter(x=>Date.parse(x.day)>=now-60*DAY),forecast=(prior.forecasts||[]).slice(),settlements=prior.settlements||[],queried={...prior.queried};
 // Two history reads per day at most. Prioritize exact pending settlements,
 // then both upcoming fighters whose histories are absent or stale.
 const old=forecast.filter(p=>[0,1].includes(p.winner)&&p.start<now&&p.start>now-14*DAY&&!settlements.some(s=>s.fixtureId===p.fixtureId));
 // A pre-fight history read cannot settle a finished bout. Prioritize one
 // fighter per pending bout before the usual seven-day history refresh.
 const due=id=>!queried[id]||now-Date.parse(queried[id])>=7*DAY;
 const pending=old.flatMap(p=>p.rapidIds.filter(id=>due(id)||Date.parse(queried[id])<p.start).slice(0,1));
 const next=[...new Set([...pending,...old.flatMap(p=>p.rapidIds).filter(due),...fixtures.flatMap(f=>f.rapidIds).filter(due)])].slice(0,2);
 if(rs&&status.rapidSchedule.status===200)for(const id of next){const q=await get('history'+next.indexOf(id),rapidBase+'/fights/?fighter_id='+encodeURIComponent(id)+'&page_size=25&date_sort=DESC',ra,true);if(q){queried[id]=iso(now);history=B.unique([...history,...q.map(x=>B.rapid(x,now,true)).filter(x=>x&&x.ids.includes(id))]);}else if([401,403,429].includes(status['history'+next.indexOf(id)].status))break}
 const freeze=new Set(forecast.map(x=>x.fixtureId)),analysis=[];for(const f of fixtures){const p=B.projection(f,history,now);if(p)analysis.push(p);if(!freeze.has(f.id)&&p&&p.winner!==null){forecast.push(p);freeze.add(f.id)}}
 const done=new Set(settlements.map(x=>x.fixtureId));settlements=[...settlements,...B.settle(forecast,primaryFinals,history,now).filter(x=>!done.has(x.fixtureId))];
 // A missing feed is not evidence of cancellation. Retain bounded history
 // for frozen forecasts, and never evict records solely on a provider outage.
 const keep=new Set([...fixtures.flatMap(f=>f.rapidIds),...forecast.filter(p=>p.start>=now-14*DAY&&!done.has(p.fixtureId)).flatMap(p=>p.rapidIds)]);
 if(ps&&rs)history=history.filter(x=>x.ids.some(id=>keep.has(id)));
 history=history.slice(-1200);
 return primaryBackfill({schemaVersion:1,version:B.VERSION,observedAt:iso(now),usage,status,fixtures,analysis,primarySchedule:ps?primary:(prior.primarySchedule||[]),rapidSchedule:rapid,history,queried,primaryFinals,forecasts:forecast,settlements,calibrated:false,primaryHistory:B.primaryHistoryUnique([...(prior.primaryHistory||[]),...(pr||[]).map(x=>B.primaryHistory(x,now)).filter(Boolean)]),primaryHistoryQueried:prior.primaryHistoryQueried||{},primaryHistoryRetryAt:prior.primaryHistoryRetryAt||null},now,keys,fetcher);
}
async function main(){const prior=read(),next=await collect(prior,Date.now(),{primary:process.env.BOXING_API_KEY,rapid:process.env.BOXING_RAPIDAPI_KEY,retryRapid:process.env.BOXING_RETRY_PERMISSION==='true'});if(next===prior)return;fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(next)+'\n');console.log(JSON.stringify({status:next.status,fixtures:next.fixtures.length,forecasts:next.forecasts.length,settlements:next.settlements.length,usage:next.usage}));}
if(require.main===module)main().catch(e=>{console.error(String(e.message));process.exitCode=1});module.exports={collect,request};
