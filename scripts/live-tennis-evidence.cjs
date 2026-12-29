/* Secret-backed read-only Live Tennis API. No raw response or key retained. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),ROOT=path.join(__dirname,'../research-ledger/tennis'),BASE='https://api.livetennisapi.com/api/public/v1',DAY=86400000;
const read=(p,d)=>{try{return JSON.parse(fs.readFileSync(path.join(ROOT,p),'utf8'))}catch(e){if(e.code==='ENOENT')return d;throw e}};
const write=(p,v)=>{fs.mkdirSync(ROOT,{recursive:true});fs.writeFileSync(path.join(ROOT,p),JSON.stringify(v)+'\n')};
const name=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L} ]/gu,' ').trim().replace(/\s+/g,' '),pair=a=>a.map(name).sort().join('|');
const surface=s=>({hard:'Hard',clay:'Clay',grass:'Grass'})[s]||null;
async function request(route,key,fetcher=fetch){try{const r=await fetcher(BASE+route,{headers:{'X-API-Key':key},redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok)return {status:r.status};return {status:r.status,body:await r.json()}}catch{return {status:0}}}
function normalize(data,now){const out=new Map(),bad=new Set();for(const x of data||[]){const p=[x.players?.p1,x.players?.p2],names=p.map(z=>z?.name),ids=p.map(z=>String(z?.id??'')),t=Date.parse(x.scheduled_time),id=String(x.id??'');if(!id||!ids.every(Boolean)||ids[0]===ids[1]||!names.every(n=>name(n).split(' ').length>=2)||name(names[0])===name(names[1])||x.draw!=='singles'||x.status!=='upcoming'||!['atp','wta','challenger','itf','juniors'].includes(x.tour)||!Number.isFinite(t)||t<=now||t>now+14*DAY||['Cancelled','Postponed','Walk Over','Retired','Defaulted','Awarded'].includes(x.event_status))continue;const r={id,ids,names,stamp:t,tour:x.tour,gender:x.gender??null,tier:x.tier??null,tournament:x.tournament??null,surface:surface(x.surface),bestOf:x.format==='BO3'?3:x.format==='BO5'?5:null,source:BASE+'/matches/'+encodeURIComponent(id)};if(out.has(id)&&JSON.stringify(out.get(id))!==JSON.stringify(r))bad.add(id);else out.set(id,r)}return [...out].filter(([id])=>!bad.has(id)).map(([,r])=>r)}
function reconcile(rows,primary,now){const out={},used=new Set();for(const x of rows){const tour=x.tour==='atp'?'atp':x.tour==='wta'?'wta':null;if(!tour)continue;const found=primary.filter(r=>r.id?.startsWith('tennis/'+tour+':')&&!r.completed&&!r.exceptional&&r.stamp>now&&Math.abs(r.stamp-x.stamp)<=2*3600000&&r.names?.length===2&&pair(r.names)===pair(x.names));if(found.length!==1)continue;const r=found[0];if(used.has(r.id)){delete out[r.id];continue}used.add(r.id);out[r.id]={id:r.id,ids:r.ids,stamp:r.stamp,sourceMatchId:x.id,surface:x.surface,bestOf:x.bestOf,source:x.source}}return out}
// Distinct source fixture IDs; cross-provider corroboration does not establish a
// historical player identity or authorize a prediction by itself.
function discovery(rows,primary,kalshi,now){
 const at=Date.parse(kalshi?.observedAt),fresh=Number.isFinite(at)&&at<=now&&now-at<6*3600000,existing=fresh?kalshi.matches||[]:[],matches=[];
 for(const x of rows){if(primary.some(r=>!r.completed&&!r.exceptional&&r.stamp>now&&Math.abs(r.stamp-x.stamp)<=2*3600000&&r.names?.length===2&&pair(r.names)===pair(x.names)))continue;
 const tour=x.tour==='atp'?'ATP':x.tour==='wta'?'WTA':x.tour==='itf'?'ITF':x.tour==='challenger'?(x.gender==='male'||x.gender==='men'?'ATP Challenger':x.gender==='female'||x.gender==='women'?'WTA Challenger':'Challenger'):x.tour==='juniors'?'Juniors':null;
 if(!tour)continue;const peers=existing.filter(k=>k.playerNames?.length===2&&pair(k.playerNames)===pair(x.names)&&Math.abs(Date.parse(k.start)-x.stamp)<=2*3600000&&(k.tour===tour||tour==='Challenger'&&/Challenger/.test(k.tour)));
 if(peers.length>1)continue;
 matches.push({id:peers.length===1?peers[0].id:'live-tennis:'+x.id,title:x.names.join(' vs '),playerNames:peers.length===1?peers[0].playerNames:x.names,tour:peers.length===1?peers[0].tour:tour,start:peers.length===1?peers[0].start:new Date(x.stamp).toISOString(),source:peers.length===1?'Live Tennis + Kalshi':'Live Tennis',sourceURL:x.source,sourceMatchId:x.id,providerPlayerIds:(peers.length===1?peers[0].playerNames:x.names).map(n=>x.ids[x.names.findIndex(v=>name(v)===name(n))]),providerGender:x.gender,providerTour:x.tour,providerStart:new Date(x.stamp).toISOString(),tier:x.tier,tournament:x.tournament,surface:x.surface,bestOf:x.bestOf,observedAt:new Date(now).toISOString(),modelEligible:false});
 }
 const counts=new Map();for(const r of matches)counts.set(r.id,(counts.get(r.id)||0)+1);
 return {schemaVersion:1,observedAt:new Date(now).toISOString(),matches:matches.filter(r=>counts.get(r.id)===1),productionChanged:false}
}
function apply(rows,cache,now){const at=Date.parse(cache?.observedAt);if(cache?.schemaVersion!==1||!Number.isFinite(at)||at>now||now-at>6*3600000)return 0;let n=0;for(const r of rows){const x=cache.matches?.[r.id];if(!x||r.completed||r.exceptional||r.stamp<=now||r.stamp!==x.stamp||r.ids?.length!==2||!r.ids.every((id,i)=>id===x.ids?.[i]))continue;if((r.surface&&x.surface&&r.surface!==x.surface)||(r.bestOf&&x.bestOf&&r.bestOf!==x.bestOf))continue;let changed=false;if(!r.surface&&['Hard','Clay','Grass'].includes(x.surface)){r.surface=x.surface;r.surfaceInferred=false;changed=true}if(!r.bestOf&&[3,5].includes(x.bestOf)){r.bestOf=x.bestOf;changed=true}if(changed){r.liveTennisMetadataSource=x.source;n++}}return n}
// Share the hourly research run. One list refresh per cycle at most. Detail calls
// keep the old six-hour cadence and the provider reserve, even after a restart.
function planCycle(prior,now){
 const elapsed=now-Date.parse(prior?.observedAt),lastDetail=prior?.lastDetailAt||prior?.lowerTourRecovery&&prior.observedAt;
 return {skip:elapsed>=0&&elapsed<40*60000&&prior?.schemaValid===true,
  detail:!Number.isFinite(Date.parse(lastDetail))||now-Date.parse(lastDetail)>=6*3600000,lastDetail};
}
async function main(){const now=Date.now(),previous=read('live-tennis-health.json',{}),cycle=planCycle(previous,now);
 if(cycle.skip){console.log('Reusing recent Live Tennis collection');return}
 const key=process.env.LIVE_TENNIS_API_KEY,observedAt=new Date(now).toISOString();if(!key){console.log('Live Tennis secret unavailable');process.exitCode=1;return}const u=await request('/usage',key),b=u.body||{},health={schemaVersion:1,observedAt,history:previous.history||null,lastDetailAt:cycle.lastDetail||null,lowerTourRecovery:previous.lowerTourRecovery||null,authStatus:u.status,tier:typeof b.tier==='string'?b.tier:null,remainingDay:Number.isInteger(b.today?.remaining_day)?b.today.remaining_day:null,requests:0,usageRequests:1,rawResearchRetained:0};if(u.status!==200){write('live-tennis-health.json',health);process.exitCode=1;return}
 if(health.remainingDay===null||health.remainingDay<15){health.state='quota-reserve';write('live-tennis-health.json',health);return}
 const list=await request('/matches?status=upcoming&draw=singles&limit=100',key);health.requests++;health.upcomingStatus=list.status;health.schemaValid=Array.isArray(list.body?.data);const rows=normalize(list.body?.data,now);health.upcoming=rows.length;health.tours={};for(const r of rows)health.tours[r.tour]=(health.tours[r.tour]||0)+1;const primary=['atp','wta'].flatMap(t=>read('history-'+t+'.json',{rows:[]}).rows||[]),matches=reconcile(rows,primary,now);health.matched=Object.keys(matches).length;
 if(health.schemaValid){write('live-tennis-metadata.json',{schemaVersion:1,observedAt,matches});const d=discovery(rows,primary,null,now);write('live-tennis-discovery.json',d);health.additionalFixtures=d.matches.length;health.crossVerifiedFixtures=d.matches.filter(x=>x.source==='Live Tennis + Kalshi').length;}
 const Recovery=require('./tennis-lower-tour-recovery.cjs'),tracked=Recovery.track(read('lower-tour-tracked.json',null),rows,now);
 if(!cycle.detail||!health.schemaValid){
  if(health.schemaValid)write('lower-tour-tracked.json',tracked);
  write('live-tennis-health.json',health);console.log(JSON.stringify(health));return
 }
 health.lastDetailAt=observedAt;
 const pending=Recovery.plan(tracked,Number.isInteger(health.remainingDay)?health.remainingDay-health.requests:null,now,read('lower-tour-shadow.json',null));let detailCalls=0,blocked=false;
 for(const f of pending){const q=await request('/matches/'+encodeURIComponent(f.id),key);health.requests++;detailCalls++;Recovery.accept(tracked,f,q,Date.now());if([401,403,429].includes(q.status)){blocked=true;break}}
 write('lower-tour-tracked.json',tracked);health.lowerTourRecovery={tracked:Object.keys(tracked.fixtures).length,detailCalls,completed:Object.values(tracked.detail).filter(x=>x.final).length,blockedMonth:tracked.blockedMonth,conflicts:tracked.conflicts.length};
 // Existing scheduled collector; no new cron or paid plan. Save only compact completed evidence.
 if(!blocked&&health.schemaValid&&Number.isInteger(health.remainingDay)&&health.remainingDay-health.requests>=10){
  const B=require('./tennis-lower-tour-identity.cjs'),prior=read('lower-tour-source-history.json',null),plan=B.historyPlan(rows,prior,now);
  if(plan){const q=await request(plan.route,key);health.requests++;if([401,403,429].includes(q.status))blocked=true;const result=B.mergeHistory(prior,plan,q,now);write('lower-tour-source-history.json',result);health.lowerTourHistory={status:q.status,rows:result.rows.length,callsThisMonth:result.callsThisMonth,capped:result.capped,complete:false};}
 }

 // At most one monthly historical coverage probe. Never request paid tape automatically.
 const prior=read('live-tennis-health.json',{}),month=observedAt.slice(0,7);health.history=prior.history||null;
 if(!blocked&&health.history?.month!==month&&list.status===200&&health.remainingDay-health.requests>=10){const q=await request('/history/coverage',key);health.requests++;health.history={month,status:q.status,coverageAvailable:q.status===200&&!!q.body?.buckets,asOf:typeof q.body?.as_of==='string'?q.body.as_of:null};}
 write('live-tennis-health.json',health);console.log(JSON.stringify(health));if(!health.schemaValid)process.exitCode=1
}
if(require.main===module)main().catch(()=>{console.error('Live Tennis collection failed; sensitive details suppressed');process.exitCode=1});
module.exports={planCycle,normalize,reconcile,apply,request,discovery};
