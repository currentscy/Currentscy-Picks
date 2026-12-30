/* Dedicated scheduled diagnosis of settled archive records. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),A=require('./pick-audit.cjs'),D=require('./postgame-diagnosis.cjs');
const T=require('../ai-core/tactical-intelligence.js');
const root=path.join(__dirname,'../research-ledger'),dir=path.join(root,'postgame-diagnosis'),BASE='https://site.api.espn.com/apis/site/v2/sports/';
const routes={nfl:'football/nfl',nba:'basketball/nba',ncaa:'football/college-football',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb',ufc:'mma/ufc'};
function scan(folder){
 // Filter archived comparisons at ingestion, before evidence assembly, AI prompts or learning.
 return require('../dashboard/market-access.js').learningRows(scanFiles(folder));
}
function scanFiles(folder){if(!fs.existsSync(folder))return [];return fs.readdirSync(folder,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scanFiles(path.join(folder,x.name)):x.name.endsWith('.json')?A.read(path.join(folder,x.name),[]):[]).filter(Boolean)}
function collectJobs(predictions,results,boards,boardResults,now=Date.now()){
 const out=[],seen=new Set(),add=(p,r)=>{if(D.valid(p,r,now)&&!seen.has(p.id)){seen.add(p.id);out.push({p,r})}};
 const by=new Map(results.map(x=>[x.id,x]));
 for(const p of predictions){if(!['top','matchup','upset','tactical_trial'].includes(p.kind))continue;const sport=p.scope.split(':')[0],sourcePath=p.sourcePath||(sport==='soccer'&&p.scope!=='soccer:all'?'soccer/'+p.scope.split(':')[1]:routes[sport]);const r=by.get(p.id);if(r)add({...p,sport,sourcePath},{...r,summarySource:sourcePath?BASE+sourcePath+'/summary?event='+encodeURIComponent(p.eventId):null})}
 const br=new Map(boardResults.map(x=>[x.id,x]));
 const audit=require('./parlay-audit-v448.cjs'),V=require('../dashboard/matchup-board.js');
 for(const b of boards){const result=br.get(b.id);if(!result||String(result.gameId)!==String(b.gameId)||result.sport!==b.sport)continue;
 if(b.researchOnly===true&&!V.researchValid(b,b.sport,{id:b.gameId,date:b.kickoff,competitors:[{homeAway:'away',team:{id:b.awayId}},{homeAway:'home',team:{id:b.homeId}}]},now))continue;
 const boardLegs=b.legs||[],validGrades=boardLegs.map(l=>audit.stat(b,l,result,now));
 const boardContext={boardId:b.id,legs:boardLegs.length,graded:validGrades.filter(Boolean).length,hits:validGrades.filter(x=>x==='hit').length,misses:validGrades.filter(x=>x==='miss').length};
 for(const l of boardLegs){const x=result.legs?.find(r=>r.key===l.key);if(!x||!audit.stat(b,l,result,now))continue;const expected=l.direction==='under'?x.actual<l.line:x.actual>=l.line;if(expected!==(x.status==='hit'))continue;const id=b.id+'|'+l.key,sourcePath=routes[b.sport],p={id,scope:b.sport,sport:b.sport,kind:'player_leg',gameId:b.gameId,eventId:b.gameId,sourcePath,kickoff:b.kickoff,capturedAt:b.capturedAt,modelVersion:b.researchOnly===true?b.modelVersion+'-research-'+b.researchStage:b.modelVersion,researchOnly:b.researchOnly===true,researchStage:b.researchOnly===true?b.researchStage:null,sides:[{id:String(b.awayId),name:'Away',side:'away'},{id:String(b.homeId),name:'Home',side:'home'}],winner:l.name+' · '+l.label,reason:(l.reason||[]).join('; '),rankScore:l.confidence,playerId:l.playerId,playerName:l.name,playerWorkload:x.workload||null,playerLine:l.line,playerDirection:l.direction,boardContext,...(b.sport==='nfl'&&l.context?.unifiedTactical?.policy==='nfl-unified-overlap-v1'?{unifiedTactical:{...l.context.unifiedTactical,factors:Object.entries({...l.context.offensiveTrials,...l.context.tacticalTrials}).filter(([k,t])=>t?.active===true&&Number.isFinite(t.combinedMean)&&Number.isFinite(t.withoutMean)).map(([k,t])=>({field:k,combinedMean:t.combinedMean,withoutMean:t.withoutMean,weight:t.weight}))}}:{})};add(p,{id,status:x.status,actual:x.actual,observedAt:x.observedAt||result.observedAt,source:result.source,summarySource:sourcePath?BASE+sourcePath+'/summary?event='+encodeURIComponent(b.gameId):null})}}
 return out
}
function jobs(now=Date.now()){const mr=path.join(root,'matchup-decisions');return collectJobs(scan(path.join(A.root,'predictions')),scan(path.join(A.root,'results')),[...scan(path.join(mr,'predictions')),...scan(path.join(mr,'research-predictions'))],[...scan(path.join(mr,'results')),...scan(path.join(mr,'research-results'))],now)}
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
// Repair incomplete evidence independently of AI availability, including legacy reviewed rows.
function repairQueue(all,prior,now,limit){
 return fair(all.filter(x=>{const d=prior.get(x.p.id);return !!d&&(d.verifiedSummary===false&&now-Date.parse(d.diagnosedAt)>=30*60000||x.p.sport==='tennis'&&d.tennisEvidenceRevision!=='tennis-final-evidence-v2'&&now-Date.parse(x.p.kickoff)<14*86400000)}).sort((a,b)=>Date.parse(prior.get(a.p.id).diagnosedAt)-Date.parse(prior.get(b.p.id).diagnosedAt)),limit)
}
function packetKey(p,r){return createHash('sha256').update(JSON.stringify([D.DEPTH_VERSION,p.sport==='tennis'?'tennis-final-evidence-v2':null,p,r])).digest('hex')}
function cachedPacket(cache,p,r){
 const item=cache.get(packetKey(p,r));
 return item?.verifiedSummary===true&&Array.isArray(item.rows)&&item.rows.some(e=>e.id==='P1'&&e.type==='forecast')&&item.rows.some(e=>e.id==='F1'&&e.type==='result')?item:null
}
// Spend at least 80% of eligible review slots on failed picks while both lanes have work.
// Top winners and player-leg misses share the first priority; other losses precede wins.
// Keep a small control lane of successful picks to avoid learning only from failures.
function reviewQueue(all,prior,now,limit){
 const eligible=D.queue(all.filter(x=>prior.has(x.p.id)&&D.requiresAI(x.p,x.r)&&prior.get(x.p.id)?.verifiedSummary!==false),prior,now,all.length);
 const primary=x=>x.p.kind==='top'||x.p.kind==='player_leg';
 const missed=eligible.filter(x=>x.r.status==='miss'),hits=eligible.filter(x=>x.r.status==='hit');
 const severe=x=>x.p.scope==='nfl'&&D.scoreError(x.p,x.r)>=21;
 const critical=missed.filter(severe).sort((a,b)=>D.scoreError(b.p,b.r)-D.scoreError(a.p,a.r));
 const urgent=critical.slice(0,Math.max(1,Math.floor(limit/4))),urgentIds=new Set(urgent.map(x=>x.p.id));
 const rest=missed.filter(x=>!urgentIds.has(x.p.id));
 const misses=[...urgent,...priorityQueue(rest.filter(primary),prior,now,rest.length),...fair(rest.filter(x=>!primary(x)).sort((a,b)=>D.scoreError(b.p,b.r)-D.scoreError(a.p,a.r)),rest.length)];
 const controls=[...priorityQueue(hits.filter(primary),prior,now,hits.length),...fair(hits.filter(x=>!primary(x)),hits.length)];
 const controlLimit=Math.floor(limit/5),out=[];let m=0,h=0;
 while(out.length<limit&&(m<misses.length||h<Math.min(controlLimit,controls.length))){
  for(let j=0;j<4&&m<misses.length&&out.length<limit;j++)out.push(misses[m++]);
  if(h<Math.min(controlLimit,controls.length)&&out.length<limit)out.push(controls[h++]);
 }
 return out
}
function depthUpgradeQueue(all,prior,now,limit=12){return fair(all.filter(({p,r})=>{const d=prior.get(p.id),kick=Date.parse(p.kickoff);return r.status==='miss'&&d?.aiStatus==='reviewed'&&d.verifiedSummary===true&&d.depth?.version!==D.DEPTH_VERSION&&kick<=now&&now-kick<7*86400000}).sort((a,b)=>Date.parse(b.p.kickoff)-Date.parse(a.p.kickoff)),limit)}
function attributionUpgradeQueue(all,prior,now,limit=16){return fair(all.filter(({p,r})=>{const d=prior.get(p.id),kick=Date.parse(p.kickoff);return r.status==='miss'&&d?.aiStatus==='reviewed'&&d.verifiedSummary===true&&d.depth?.version===D.DEPTH_VERSION&&d.attribution?.version!==D.ATTRIBUTION_VERSION&&kick<=now&&now-kick<7*86400000}).sort((a,b)=>Date.parse(b.p.kickoff)-Date.parse(a.p.kickoff)),limit)}
function reuseVerifiedReview(p,r,packet,previous){if(!packet.verifiedSummary||previous?.aiStatus!=='reviewed'||!previous.findings?.length)return null;const options=D.optionsFor(packet,p,r),ids=[];for(const f of previous.findings){const o=options.find(x=>x.category===f.category&&(x.diagnostic?.key||null)===(f.diagnostic?.key||null)&&JSON.stringify(x.evidenceIds)===JSON.stringify(f.evidenceIds));if(!o||!o.evidenceIds.every(id=>{const old=previous.evidence?.find(x=>x.id===id),fresh=packet.rows.find(x=>x.id===id);return old&&fresh&&JSON.stringify(old)===JSON.stringify(fresh)}))return null;ids.push(o.id)}const findings=D.selection({selected:ids},options,packet,p,r);return findings?{status:'reviewed',provider:previous.provider,model:previous.providerModel,findings,attempts:[],reusedReviewId:previous.id}:null}
// Recover legacy reviews without requesting another AI response. A failed
// evidence match preserves the original review and is retried only after cooldown.
function legacyEvidenceQueue(all,prior,attempts,now,limit=24,pending={}){
 const eligible=all.filter(({p,r})=>{const d=prior.get(p.id),kick=Date.parse(p.kickoff),last=Date.parse(attempts[p.id]);return r.status==='miss'&&d?.aiStatus==='reviewed'&&d.verifiedSummary===true&&!(d.attribution?.version===D.ATTRIBUTION_VERSION&&d.attribution.fullPacket===true)&&Number.isFinite(kick)&&kick<=now&&pending[p.id]?.reviewId!==d.id&&(!Number.isFinite(last)||now-last>=24*3600000);});
 return fair(eligible.sort((a,b)=>Number(b.p.kind==='matchup')-Number(a.p.kind==='matchup')||Date.parse(b.p.kickoff)-Date.parse(a.p.kickoff)||a.p.id.localeCompare(b.p.id)),limit);
}
// Pending changed-evidence reviews remain eligible even after the legacy
// fetch cooldown and the recent-depth upgrade window. Never downgrade a review.
function legacyReReviewQueue(all,prior,pending,now,limit=12){
 return fair(all.filter(({p,r})=>{const d=prior.get(p.id),v=pending[p.id];return r.status==='miss'&&d?.aiStatus==='reviewed'&&d.verifiedSummary===true&&!(d.attribution?.version===D.ATTRIBUTION_VERSION&&d.attribution.fullPacket===true)&&v?.reviewId===d.id&&Number.isFinite(Date.parse(v.queuedAt))&&Date.parse(v.queuedAt)<=now&&(!Number.isFinite(Date.parse(v.lastAIAt))||now-Date.parse(v.lastAIAt)>=6*3600000);}).sort((a,b)=>Date.parse(pending[a.p.id].queuedAt)-Date.parse(pending[b.p.id].queuedAt)||a.p.id.localeCompare(b.p.id)),limit);
}
// Phase 8: bounded, one successful reanalysis per distinct feature question
// set. Provider failures get a cooldown; a prior reviewed diagnosis is preserved.
function featureReviewQueue(all,prior,attempts,now,limit=8){
 const E=require('./learning-evidence-audit.cjs'),rows=[];
 for(const {p,r} of all){const d=prior.get(p.id),opts=E.opportunities(p,r,d);if(!opts.length)continue;
 const fingerprint=createHash('sha256').update(JSON.stringify([p.id,opts.map(x=>x.key).sort()])).digest('hex'),v=attempts[fingerprint];
 if(v?.completed===true&&v.protocol==='explicit-v2'&&Array.isArray(v.checks)&&opts.every(o=>v.checks.some(c=>c.key===o.key&&['test_hypothesis','hold_confounded','insufficient_evidence'].includes(c.status)))||v?.completed!==true&&Number.isFinite(Date.parse(v?.attemptedAt))&&now-Date.parse(v.attemptedAt)<30*60000)continue;
 rows.push({p,r,fingerprint,keys:opts.map(x=>x.key).sort()});}
 return fair(rows.sort((a,b)=>b.keys.length-a.keys.length||Date.parse(b.p.kickoff)-Date.parse(a.p.kickoff)||a.p.id.localeCompare(b.p.id)),limit);
}
async function main(){
 const now=Date.now(),all=jobs(now),records=scan(path.join(dir,'records')),prior=new Map();
 for(const r of records){const p=prior.get(r.predictionId);if(!p||Date.parse(r.diagnosedAt)>Date.parse(p.diagnosedAt))prior.set(r.predictionId,r)}
 const recovery=['1','true'].includes(process.env.DIAGNOSIS_RECOVERY),limit=recovery?400:160,aiLimit=recovery?48:18,deadline=now+(recovery?19:10)*60000,evidenceDeadline=now+(recovery?10:5)*60000;
 const summaries=new Map(),session=D.mergeProviderCooldowns(D.mergeProviderCooldowns(D.providerSession(records,now),A.read(path.join(root,'ai/game-reviews.json'),{}).providerCooldowns,now),A.read(path.join(dir,'report.json'),{}).recovery?.providerCooldowns,now),files=new Map(),packetCache=new Map();
 for(const d of records)if(d.evidencePacketKey&&d.verifiedSummary&&Array.isArray(d.evidencePacketRows))packetCache.set(d.evidencePacketKey,{verifiedSummary:true,rows:d.evidencePacketRows});
 let reviewed=0,attempts=0,providerFailures=0,initialProcessed=0,reviewProcessed=0,quotaSkipped=0,repaired=0,repairAttempts=0,packetCacheHits=0;const reviewAllocation={miss:0,hit:0,topMiss:0,playerLegMiss:0,otherMiss:0};
 const persist=(p,r,packet,review)=>{const d=D.record(p,r,packet,review,Date.now()),file=path.join(dir,'records',A.scopePath(p.scope),A.dateKey(p.kickoff)+'.json');if(review.reusedReviewId)d.reusedReviewId=review.reusedReviewId;if(packet.verifiedSummary&&review.status!=='reviewed'&&D.requiresAI(p,r)&&!cachedPacket(packetCache,p,r)){const key=packetKey(p,r);d.evidencePacketKey=key;d.evidencePacketRows=packet.rows;packetCache.set(key,packet)}if(!files.has(file))files.set(file,A.read(file,[]));files.get(file).push(d);records.push(d);prior.set(p.id,d)};
 const flush=()=>{for(const [file,rows] of files)A.write(file,rows);files.clear()};
 const get=async url=>{if(!url||!url.startsWith(BASE))return null;if(!summaries.has(url))summaries.set(url,(async()=>{try{const response=await fetch(url,{signal:AbortSignal.timeout(9000)});return response.ok?await response.json():null}catch(_){return null}})());return summaries.get(url)};
 const packetFor=async(p,r)=>{const cached=cachedPacket(packetCache,p,r);if(cached){packetCacheHits++;return cached}let summary=await get(r.summarySource);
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
  batch.forEach(({p,r},j)=>{persist(p,r,packets[j],{status:D.requiresAI(p,r)?'queued':'evidence_only',attempts:[]});initialProcessed++});flush()
 }
 // Missing evidence gets its own bounded recovery lane, even during provider cooldown.
 const repairs=repairQueue(all,prior,Date.now(),24);
 for(let i=0;i<repairs.length&&Date.now()<evidenceDeadline;i+=6){
  const batch=repairs.slice(i,i+6),packets=await Promise.all(batch.map(({p,r})=>packetFor(p,r)));
  batch.forEach(({p,r},j)=>{repairAttempts++;if(packets[j].verifiedSummary){const reused=reuseVerifiedReview(p,r,packets[j],prior.get(p.id));persist(p,r,packets[j],reused||{status:D.requiresAI(p,r)?'queued':'evidence_only',attempts:[]});repaired++}});flush()
 }
 // Upgrade existing specific reviews against the exact same evidence; no new AI call.
 const attributionUpgrades=attributionUpgradeQueue(all,prior,Date.now());let attributionUpgraded=0;
 for(let i=0;i<attributionUpgrades.length&&Date.now()<deadline-60000;i+=4){const batch=attributionUpgrades.slice(i,i+4),packets=await Promise.all(batch.map(({p,r})=>packetFor(p,r)));batch.forEach(({p,r},j)=>{const review=reuseVerifiedReview(p,r,packets[j],prior.get(p.id));if(review){persist(p,r,packets[j],review);attributionUpgraded++}});flush()}
 // Separate quota-free legacy lane; only re-use a review when every selected
 // evidence row and diagnostic identity matches the newly verified packet.
 const previousCoverage=A.read(path.join(dir,'evidence-optimization.json'),{}),legacyAttempts=Object.fromEntries(Object.entries(previousCoverage.retryAfter||{}).filter(([,v])=>Number.isFinite(Date.parse(v))&&now-Date.parse(v)<24*36000000));
 const pendingLegacy=Object.fromEntries(Object.entries(previousCoverage.pendingReview||{}).filter(([id,v])=>prior.get(id)?.id===v?.reviewId&&!(prior.get(id)?.attribution?.version===D.ATTRIBUTION_VERSION&&prior.get(id)?.attribution?.fullPacket===true)));const legacy=legacyEvidenceQueue(all,prior,legacyAttempts,Date.now(),recovery?144:48,pendingLegacy);let legacyChecked=0,legacyReused=0,legacyNeedsReview=0,legacyUnavailable=0,legacyAIReviewed=0;
 for(let i=0;i<legacy.length&&Date.now()<evidenceDeadline;i+=4){const batch=legacy.slice(i,i+4),packets=await Promise.all(batch.map(({p,r})=>packetFor(p,r)));batch.forEach(({p,r},j)=>{legacyChecked++;legacyAttempts[p.id]=new Date().toISOString();if(!packets[j].verifiedSummary){legacyUnavailable++;return;}const review=reuseVerifiedReview(p,r,packets[j],prior.get(p.id));if(review){persist(p,r,packets[j],review);legacyReused++;delete legacyAttempts[p.id];delete pendingLegacy[p.id];}else{legacyNeedsReview++;const d=prior.get(p.id);pendingLegacy[p.id]||={reviewId:d.id,queuedAt:new Date().toISOString()};}});flush();}
 // AI review is a separate lane; never let cooldowns prevent an initial diagnosis.
 const legacyAI=legacyReReviewQueue(all,prior,pendingLegacy,Date.now(),12),legacyAIIds=new Set(legacyAI.map(x=>x.p.id)),featureAttempts=previousCoverage.featureReviewAttempts||{},featureQueue=featureReviewQueue(all,prior,featureAttempts,Date.now(),recovery?40:16).filter(x=>!legacyAIIds.has(x.p.id)),featureById=new Map(featureQueue.map(x=>[x.p.id,x])),upgrades=depthUpgradeQueue(all,prior,Date.now(),Math.min(12,Math.floor(limit/5))).filter(x=>!legacyAIIds.has(x.p.id)&&!featureById.has(x.p.id)),upgradeIds=new Set([...legacyAI,...featureQueue,...upgrades].map(x=>x.p.id)),queue=[...legacyAI,...featureQueue,...upgrades,...reviewQueue(all,prior,Date.now(),limit).filter(x=>!upgradeIds.has(x.p.id))].slice(0,limit);let depthUpgraded=0,featureChecked=0,featureReviewed=0,featureSelected=0;
 for(let i=0;i<queue.length;){
  if(Date.now()>=deadline||attempts>=aiLimit||providerFailures>=5||!D.providerReady(session))break;
  const targeted=featureById.has(queue[i].p.id),batch=[];while(i<queue.length&&batch.length<4&&featureById.has(queue[i].p.id)===targeted)batch.push(queue[i++]);
  const items=(await Promise.all(batch.map(async({p,r})=>({p,r,previous:prior.get(p.id),packet:await packetFor(p,r)})))).filter(({previous,packet})=>!((previous?.verifiedSummary||previous?.aiStatus==='reviewed')&&!packet.verifiedSummary));
  // Never spend AI quota on an unchanged completed review or on missing match evidence.
  for(let j=items.length-1;j>=0;j--){const {p,previous,packet}=items[j];if(!packet.verifiedSummary||previous?.aiStatus==='reviewed'&&!upgradeIds.has(p.id)){items.splice(j,1);quotaSkipped++;}}
  // Recheck exact opportunities against fresh full evidence before spending quota.
  for(let j=items.length-1;j>=0;j--){const {p,r,packet,previous}=items[j],x=featureById.get(p.id);if(!x)continue;featureChecked++;const eligible=require('./learning-evidence-audit.cjs').opportunities(p,r,{...previous,evidence:packet.rows,verifiedSummary:packet.verifiedSummary});if(!x.keys.every(k=>eligible.some(o=>o.key===k))){featureAttempts[x.fingerprint]={attemptedAt:new Date().toISOString(),completed:false,status:'fresh_evidence_no_match'};items.splice(j,1);}else items[j].featureKeys=x.keys;}
  if(!items.length)continue;
  attempts++;for(const {p,r} of items){if(pendingLegacy[p.id])pendingLegacy[p.id].lastAIAt=new Date().toISOString();const feature=featureById.get(p.id);if(feature)featureAttempts[feature.fingerprint]={attemptedAt:new Date().toISOString(),completed:false,status:'attempted'};reviewAllocation[r.status]++;if(r.status==='miss')reviewAllocation[p.kind==='top'?'topMiss':p.kind==='player_leg'?'playerLegMiss':'otherMiss']++}const reviews=targeted?await D.aiFeatureBatch(items,fetch,process.env,session):await D.aiBatch(items,fetch,process.env,session);
  providerFailures=reviews.some(x=>x.status==='reviewed'||x.status==='invalid_review')?0:providerFailures+1;
  items.forEach(({p,r,packet,previous},j)=>{const review=reviews[j],feature=featureById.get(p.id);if(feature){const completed=review.status==='reviewed'&&Array.isArray(review.featureChecks)&&feature.keys.every(k=>review.featureChecks.some(x=>x.key===k));featureAttempts[feature.fingerprint]={protocol:'explicit-v2',predictionId:p.id,priorReviewId:previous.id,attemptedAt:new Date().toISOString(),completed,status:review.status,checks:review.featureChecks||[],provider:review.provider||null,model:review.model||null,attempts:review.attempts||[]};if(completed){featureReviewed++;if(review.featureChecks.some(f=>f.status==='test_hypothesis'))featureSelected++;if(!review.findings?.length)return;}else return;}if(previous?.aiStatus==='reviewed'&&review.status!=='reviewed')return;if(review.status==='reviewed'){reviewed++;if(upgradeIds.has(p.id))depthUpgraded++;if(pendingLegacy[p.id]){legacyAIReviewed++;delete pendingLegacy[p.id];delete legacyAttempts[p.id];}}persist(p,r,packet,review);reviewProcessed++});flush();
 }
 const report=D.report(all,records,Date.now());
 report.recovery={version:'V4.5.3.2',mode:recovery?'backlog':'scheduled',aiAttemptLimit:aiLimit,initialLimit:limit,reviewBatchSize:4,reviewPolicy:'all-misses-required-stable-10-percent-win-controls-max-20-percent-slots-v2',reviewAllocation,depthUpgradeRequested:upgrades.length,depthUpgraded,attributionUpgradeRequested:attributionUpgrades.length,attributionUpgraded,initialProcessed,reviewProcessed,quotaSkipped,repaired,repairAttempts,packetCacheHits,providerCircuitOpen:providerFailures>=5||!D.providerReady(session),providerCalls:session.calls,providerCooldowns:Object.fromEntries(Object.entries(session.cooldowns).map(([k,v])=>[k,new Date(v).toISOString()]))};
 const optimization=require('./learning-evidence-audit.cjs').audit(all,records,Date.now());
 optimization.recovery={requested:legacy.length,checked:legacyChecked,reused:legacyReused,needsNewReview:legacyNeedsReview,unavailable:legacyUnavailable,newAIRequests:0};
 optimization.retryAfter=legacyAttempts;optimization.pendingReview=pendingLegacy;optimization.recovery.pendingNewReview=Object.keys(pendingLegacy).length;optimization.recovery.remainingQuotaFree=legacyEvidenceQueue(all,prior,{},Date.now(),all.length,pendingLegacy).length;optimization.recovery.eligibleNow=legacyEvidenceQueue(all,prior,legacyAttempts,Date.now(),all.length,pendingLegacy).length;optimization.recovery.awaitingProvider=legacyReReviewQueue(all,prior,pendingLegacy,Date.now(),all.length).length;optimization.recovery.providerAvailable=D.providerReady(session);optimization.recovery.completedNewReview=legacyAIReviewed;optimization.recovery.newAIRequests=undefined;optimization.recovery.quotaFreeLaneAIRequests=0;
 optimization.featureReviewAttempts=featureAttempts;
 optimization.featureReview={version:'stage2-phase8-v1',requested:featureQueue.length,checked:featureChecked,reviewed:featureReviewed,selectedExactQuestion:featureSelected,remainingEligible:featureReviewQueue(all,prior,featureAttempts,Date.now(),all.length).length,remainingIncludingCooldown:featureReviewQueue(all,prior,Object.fromEntries(Object.entries(featureAttempts).filter(([,v])=>v.completed===true)),Date.now(),all.length).length,explicitCompleted:Object.values(featureAttempts).filter(v=>v.protocol==='explicit-v2'&&v.completed===true).length,providerAvailable:D.providerReady(session),productionChanged:false};
 A.write(path.join(dir,'evidence-optimization.json'),optimization);
 report.featureReview=optimization.featureReview;
 report.evidenceOptimization={version:optimization.version,...optimization.stats,recovery:optimization.recovery};
 const memory=require('./contextual-learning-memory.cjs').build(all,records,Date.now());
 A.write(path.join(dir,'learning-memory.json'),memory);
 report.learningMemory={version:memory.version,...memory.stats,activeModelChanged:false};
 const retrieval=require('./contextual-learning-memory.cjs').retrievalReport(memory,scan(path.join(A.root,'predictions')),scan(path.join(root,'tactical-intelligence','fixtures')),Date.now());
 A.write(path.join(dir,'lesson-retrieval.json'),retrieval);
 report.lessonRetrieval={version:retrieval.version,...retrieval.stats,automaticModelChange:false};
 const V=require('./contextual-validation.cjs'),predictions=scan(path.join(A.root,'predictions')),results=scan(path.join(A.root,'results')),byId=new Map(predictions.map(p=>[p.id,p]));
 const trialFile=path.join(dir,'contextual-trials.json'),trials=A.read(trialFile,[]),seenTrials=new Set(trials.map(x=>x.id));for(const x of retrieval.applications||[])if(x.application.shadow&&!seenTrials.has(x.id)&&memory.lessons.some(l=>l.id===x.application.shadow.lessonId&&l.independentFixtures>=5&&!l.testPlan.requiresFeatureMapping)){const c=V.freeze(x,byId.get(x.predictionId),memory);if(c){trials.push(c);seenTrials.add(x.id);}}
 const featureValidation=require('./contextual-feature-validation.cjs').audit(predictions,results,scan(path.join(root,'tactical-intelligence','fixtures')),Date.now());
 A.write(path.join(dir,'feature-validation.json'),featureValidation);
 report.featureValidation={version:featureValidation.version,...featureValidation.stats,productionChanged:false};
 const contribution=require('./contextual-contribution.cjs').audit(predictions,results,scan(path.join(root,'tactical-intelligence','fixtures')),Date.now());
 A.write(path.join(dir,'feature-contribution.json'),contribution);
 report.featureContribution={version:contribution.version,...contribution.stats,productionChanged:false};
 const nativeAblation=require('./native-ablation.cjs').audit(predictions,results,A.read(path.join(root,'tennis','forecasts.json'),[]),A.read(path.join(root,'tennis','outcomes.json'),[]),Date.now());
 A.write(path.join(dir,'native-ablation.json'),nativeAblation);report.nativeAblation={version:nativeAblation.version,...nativeAblation.stats,coverage:nativeAblation.coverage,productionChanged:false};
 const interactions=require('./feature-interactions.cjs').audit(predictions,results,A.read(path.join(root,'tennis','forecasts.json'),[]),A.read(path.join(root,'tennis','outcomes.json'),[]),Date.now());
 A.write(path.join(dir,'feature-interactions.json'),interactions);report.featureInteractions={version:interactions.version,...interactions.stats,coverage:interactions.coverage,productionChanged:false};
 const validation=V.evaluate(trials,predictions,results,all,records,memory,Date.now());
 A.write(path.join(dir,'contextual-validation.json'),validation);report.contextualValidation={version:validation.version,...validation.stats,activePolicies:validation.activePolicies};
 A.write(trialFile,trials);
 const application={version:'stage2-phase5-v1',generatedAt:new Date().toISOString(),stats:{...retrieval.applicationStats,frozenTrials:trials.length},current:retrieval.applications||[],productionChanged:false,validation:'Shadow-only until independent prospective validation; unmatched and unmapped lessons remain neutral.'};
 A.write(path.join(dir,'lesson-application.json'),application);
 report.lessonApplication={version:application.version,...application.stats,productionChanged:false};
 A.write(path.join(dir,'report.json'),report);
 console.log(JSON.stringify({version:D.VERSION,recoveryVersion:'V4.5.3.2',eligible:all.length,initialProcessed,reviewProcessed,aiAttempts:attempts,aiReviewed:reviewed,scopes:Object.keys(report.scopes),activeModelChanged:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={jobs,collectJobs,priorityQueue,evidenceQueue,reviewQueue,fair,repairQueue,packetKey,cachedPacket,depthUpgradeQueue,attributionUpgradeQueue,reuseVerifiedReview,legacyEvidenceQueue,legacyReReviewQueue,featureReviewQueue};
