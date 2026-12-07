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
// Reserve at least half of a bounded queue for game-level reviews; preserve a player lane.
function priorityQueue(all,prior,now,limit){
 const team=all.filter(x=>x.p.kind!=='player_leg'),player=all.filter(x=>x.p.kind==='player_leg');
 const order=(rows,budget)=>{const fresh=D.queue(rows.filter(x=>!prior.has(x.p.id)),prior,now,budget),retry=D.queue(rows.filter(x=>prior.has(x.p.id)),prior,now,budget),reserved=Math.min(retry.length,Math.floor(budget/3)),out=[...fresh.slice(0,budget-reserved),...retry.slice(0,reserved)];const used=new Set(out.map(x=>x.p.id));return [...out,...fresh.filter(x=>!used.has(x.p.id)),...retry.filter(x=>!used.has(x.p.id))].slice(0,budget)};
 const g=order(team,limit),p=order(player,limit),first=g.slice(0,Math.ceil(limit/2)),second=p.slice(0,limit-first.length);return [...first,...second,...g.slice(first.length)].slice(0,limit)
}
async function main(){const now=Date.now(),all=jobs(now),records=scan(path.join(dir,'records')),prior=new Map();for(const r of records){const p=prior.get(r.predictionId);if(!p||Date.parse(r.diagnosedAt)>Date.parse(p.diagnosedAt))prior.set(r.predictionId,r)}
 const recovery=['1','true'].includes(process.env.DIAGNOSIS_RECOVERY),limit=recovery?200:80,aiLimit=recovery?48:18,deadline=now+(recovery?16:8)*60000;const queue=priorityQueue(all,prior,now,limit),retry=queue.filter(x=>prior.has(x.p.id));
 const summaries=new Map(),session=D.providerSession(records,now);let reviewed=0,attempts=0,providerFailures=0;
 for(const {p,r} of queue){let summary=null;const url=r.summarySource;if(Date.now()<deadline&&url&&url.startsWith(BASE)){if(!summaries.has(url)){try{const response=await fetch(url,{signal:AbortSignal.timeout(9000)});summaries.set(url,response.ok?await response.json():null)}catch(_){summaries.set(url,null)}}summary=summaries.get(url)}
 const scope=T.scopeOf(p),tactical=T.scopes.includes(scope)&&p.kind==='matchup'?A.read(path.join(root,'tactical-intelligence/fixtures',A.scopePath(scope),T.safeId(p.gameId)+'.json'),[]).filter(x=>T.valid(x,{...p,scope},now)&&x.baseline?.id===p.id).sort((a,b)=>Date.parse(a.capturedAt)-Date.parse(b.capturedAt)).find(x=>x.metrics?.length):null;
 const packet=D.evidence(p,r,summary,tactical);let review={status:'queued',attempts:[]};const previous=prior.get(p.id);
 if(previous?.aiStatus==='reviewed'&&!packet.verifiedSummary)continue;
 // Reserve provider calls for the retry lane as well as first-time decisions.
 const canCall=Date.now()<deadline&&attempts<aiLimit&&providerFailures<5&&D.providerReady(session)&&(!previous?attempts<Math.max(1,aiLimit-(retry.length?Math.min(12,retry.length):0)):true);
 if(canCall){attempts++;review=await D.ai(p,r,packet,fetch,process.env,session);providerFailures=review.status==='reviewed'||review.status==='invalid_review'?0:providerFailures+1}
 if(review.status==='reviewed')reviewed++;
 if(previous?.aiStatus==='reviewed'&&review.status!=='reviewed')continue;if(previous&&!canCall)continue;
 const d=D.record(p,r,packet,review,Date.now()),file=path.join(dir,'records',A.scopePath(p.scope),A.dateKey(p.kickoff)+'.json'),rows=A.read(file,[]);rows.push(d);A.write(file,rows);records.push(d)}
 const report=D.report(all,records,Date.now());report.recovery={mode:recovery?'backlog':'scheduled',aiAttemptLimit:aiLimit,initialLimit:limit,providerCircuitOpen:providerFailures>=5||!D.providerReady(session),providerCalls:session.calls,providerCooldowns:Object.fromEntries(Object.entries(session.cooldowns).map(([k,v])=>[k,new Date(v).toISOString()]))};A.write(path.join(dir,'report.json'),report);
 console.log(JSON.stringify({version:D.VERSION,eligible:all.length,processed:queue.length,aiAttempts:attempts,aiReviewed:reviewed,scopes:Object.keys(report.scopes),activeModelChanged:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={jobs,collectJobs,priorityQueue};
