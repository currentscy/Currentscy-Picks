/* Dedicated scheduled diagnosis of settled archive records. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),D=require('./postgame-diagnosis.cjs');
const T=require('../ai-core/tactical-intelligence.js');
const root=path.join(__dirname,'../research-ledger'),dir=path.join(root,'postgame-diagnosis'),BASE='https://site.api.espn.com/apis/site/v2/sports/';
const routes={nfl:'football/nfl',nba:'basketball/nba',ncaa:'football/college-football',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb',ufc:'mma/ufc'};
function scan(folder){if(!fs.existsSync(folder))return [];return fs.readdirSync(folder,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scan(path.join(folder,x.name)):x.name.endsWith('.json')?A.read(path.join(folder,x.name),[]):[]).filter(Boolean)}
function collectJobs(predictions,results,boards,boardResults,now=Date.now()){
 const out=[],seen=new Set(),add=(p,r)=>{if(D.valid(p,r,now)&&!seen.has(p.id)){seen.add(p.id);out.push({p,r})}};
 const by=new Map(results.map(x=>[x.id,x]));
 for(const p of predictions){if(!['top','matchup','upset'].includes(p.kind))continue;const sport=p.scope.split(':')[0],sourcePath=p.sourcePath||(sport==='soccer'&&p.scope!=='soccer:all'?'soccer/'+p.scope.split(':')[1]:routes[sport]);const r=by.get(p.id);if(r)add({...p,sport,sourcePath},{...r,summarySource:sourcePath?BASE+sourcePath+'/summary?event='+encodeURIComponent(p.eventId):null})}
 const br=new Map(boardResults.map(x=>[x.id,x]));
 for(const b of boards){const result=br.get(b.id);if(!result||String(result.gameId)!==String(b.gameId)||result.sport!==b.sport)continue;for(const l of b.legs||[]){const x=result.legs?.find(r=>r.key===l.key);if(!x||!Number.isFinite(x.actual)||!Number.isFinite(l.line)||!['hit','miss'].includes(x.status))continue;const expected=l.direction==='under'?x.actual<l.line:x.actual>=l.line;if(expected!==(x.status==='hit'))continue;const id=b.id+'|'+l.key,sourcePath=routes[b.sport],p={id,scope:b.sport,sport:b.sport,kind:'player_leg',gameId:b.gameId,eventId:b.gameId,sourcePath,kickoff:b.kickoff,capturedAt:b.capturedAt,modelVersion:b.modelVersion,sides:[{id:String(b.awayId),name:'Away',side:'away'},{id:String(b.homeId),name:'Home',side:'home'}],winner:l.name+' · '+l.label,reason:(l.reason||[]).join('; '),rankScore:l.confidence,playerId:l.playerId,playerName:l.name,playerWorkload:x.workload||null};add(p,{id,status:x.status,actual:x.actual,observedAt:x.observedAt||result.observedAt,source:result.source,summarySource:sourcePath?BASE+sourcePath+'/summary?event='+encodeURIComponent(b.gameId):null})}}
 return out
}
function jobs(now=Date.now()){const mr=path.join(root,'matchup-decisions');return collectJobs(scan(path.join(A.root,'predictions')),scan(path.join(A.root,'results')),scan(path.join(mr,'predictions')),scan(path.join(mr,'results')),now)}
// Separate evidence collection from quota-limited AI review, with fair scope lanes.
function fair(rows,limit){
 const lanes=new Map();for(const x of rows){const k=x.p.scope+'|'+(x.p.kind==='player_leg'?'player':'team');if(!lanes.has(k))lanes.set(k,[]);lanes.get(k).push(x)}
 const out=[];for(let i=0;out.length<limit;i++){let added=false;for(const lane of lanes.values()){if(i<lane.length){out.push(lane[i]);added=true;if(out.length===limit)break}}if(!added)break}return out
}
function priorityQueue(all,prior,now,limit){
 const team=all.filter(x=>x.p.kind!=='player_leg'),player=all.filter(x=>x.p.kind==='player_leg');
 const order=rows=>fair(D.queue(rows,prior,now,rows.length),limit);
 const g=order(team),p=order(player),first=g.slice(0,Math.ceil(limit/2)),second=p.slice(0,limit-first.length);
 return [...first,...second,...g.slice(first.length)].slice(0,limit)
}
function evidenceQueue(all,prior,now,limit){return priorityQueue(all.filter(x=>!prior.has(x.p.id)),prior,now,limit)}
function reviewQueue(all,prior,now,limit){return priorityQueue(all.filter(x=>prior.has(x.p.id)),prior,now,limit)}
async function main(){
 const now=Date.now(),all=jobs(now),records=scan(path.join(dir,'records')),prior=new Map();
 for(const r of records){const p=prior.get(r.predictionId);if(!p||Date.parse(r.diagnosedAt)>Date.parse(p.diagnosedAt))prior.set(r.predictionId,r)}
 const recovery=['1','true'].includes(process.env.DIAGNOSIS_RECOVERY),limit=recovery?400:160,aiLimit=recovery?48:18,deadline=now+(recovery?19:10)*60000,evidenceDeadline=now+(recovery?10:5)*60000;
 const summaries=new Map(),session=D.providerSession(records,now),files=new Map();
 let reviewed=0,attempts=0,providerFailures=0,initialProcessed=0,reviewProcessed=0;
 const persist=(p,r,packet,review)=>{const d=D.record(p,r,packet,review,Date.now()),file=path.join(dir,'records',A.scopePath(p.scope),A.dateKey(p.kickoff)+'.json');if(!files.has(file))files.set(file,A.read(file,[]));files.get(file).push(d);records.push(d);prior.set(p.id,d)};
 const flush=()=>{for(const [file,rows] of files)A.write(file,rows);files.clear()};
 const get=async url=>{if(!url||!url.startsWith(BASE))return null;if(!summaries.has(url))summaries.set(url,(async()=>{try{const response=await fetch(url,{signal:AbortSignal.timeout(9000)});return response.ok?await response.json():null}catch(_){return null}})());return summaries.get(url)};
 const packetFor=async(p,r)=>{let summary=await get(r.summarySource);
 // For individual sports the original scoreboard may contain nested completed contests.
 // The existing identity/date/completion gate remains the final authority.
 if(['tennis','ufc'].includes(p.sport)&&!D.competition(p,summary)&&typeof r.source==='string'&&p.sourcePath&&r.source.startsWith(BASE+p.sourcePath+'/scoreboard?')){
  const board=await get(r.source),competitions=(board?.events||[]).flatMap(e=>[...(e.competitions||[]),...(e.groupings||[]).flatMap(g=>g.competitions||[])]);
  if(D.competition(p,{competitions})){summary={competitions};r={...r,summarySource:r.source}}
 }
 const scope=T.scopeOf(p),tactical=T.scopes.includes(scope)&&p.kind==='matchup'?A.read(path.join(root,'tactical-intelligence/fixtures',A.scopePath(scope),T.safeId(p.gameId)+'.json'),[]).filter(x=>T.valid(x,{...p,scope},now)&&x.baseline?.id===p.id).sort((a,b)=>Date.parse(a.capturedAt)-Date.parse(b.capturedAt)).find(x=>x.metrics?.length):null;
 return D.evidence(p,r,summary,tactical)};
 const initial=evidenceQueue(all,prior,now,limit);
 // Bounded concurrency and shared in-flight requests prevent repeated fetches for the same game.
 for(let i=0;i<initial.length&&Date.now()<evidenceDeadline;i+=6){
  const batch=initial.slice(i,i+6),packets=await Promise.all(batch.map(({p,r})=>packetFor(p,r)));
  batch.forEach(({p,r},j)=>{persist(p,r,packets[j],{status:'queued',attempts:[]});initialProcessed++});flush()
 }
 // AI review is a separate lane; never let cooldowns prevent an initial diagnosis.
 const queue=reviewQueue(all,prior,Date.now(),limit);
 for(let i=0;i<queue.length;){
  if(Date.now()>=deadline||attempts>=aiLimit||providerFailures>=5||!D.providerReady(session))break;
  const batch=queue.slice(i,i+4);i+=batch.length;
  const items=(await Promise.all(batch.map(async({p,r})=>({p,r,previous:prior.get(p.id),packet:await packetFor(p,r)})))).filter(({previous,packet})=>!((previous?.verifiedSummary||previous?.aiStatus==='reviewed')&&!packet.verifiedSummary));
  if(!items.length)continue;
  attempts++;const reviews=await D.aiBatch(items,fetch,process.env,session);
  providerFailures=reviews.some(x=>x.status==='reviewed'||x.status==='invalid_review')?0:providerFailures+1;
  items.forEach(({p,r,packet,previous},j)=>{const review=reviews[j];if(previous?.aiStatus==='reviewed'&&review.status!=='reviewed')return;if(review.status==='reviewed')reviewed++;persist(p,r,packet,review);reviewProcessed++});flush();
 }
 const report=D.report(all,records,Date.now());
 report.recovery={version:'V4.5.3.1',mode:recovery?'backlog':'scheduled',aiAttemptLimit:aiLimit,initialLimit:limit,reviewBatchSize:4,initialProcessed,reviewProcessed,providerCircuitOpen:providerFailures>=5||!D.providerReady(session),providerCalls:session.calls,providerCooldowns:Object.fromEntries(Object.entries(session.cooldowns).map(([k,v])=>[k,new Date(v).toISOString()]))};
 A.write(path.join(dir,'report.json'),report);
 console.log(JSON.stringify({version:D.VERSION,recoveryVersion:'V4.5.3.1',eligible:all.length,initialProcessed,reviewProcessed,aiAttempts:attempts,aiReviewed:reviewed,scopes:Object.keys(report.scopes),activeModelChanged:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={jobs,collectJobs,priorityQueue,evidenceQueue,reviewQueue,fair};
