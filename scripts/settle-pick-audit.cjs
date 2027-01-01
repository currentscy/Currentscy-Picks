/* Settle only immutable pregame website decisions against source finals.
 * Keep short explanations, not raw postgame statistics. Candidate filters are shadow only.
 */
const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),L=require('./postgame-learning.cjs');
const BASE='https://site.api.espn.com/apis/site/v2/sports/',DAY=86400000;
const adapters={nfl:'football/nfl',nba:'basketball/nba',ncaa:'football/college-football',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb',ufc:'mma/ufc'};
const F=require('./ncaa-qb-feedback.cjs'),capture=require('./game-capture.cjs');
const stamp=Date.parse,finite=Number.isFinite,code=t=>new Date(t).toISOString().slice(0,10).replace(/-/g,'');
function sourcePath(p){const canonical=adapters[p.scope]||(/^soccer:[a-z0-9]+(?:_[a-z0-9]+)*(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)*$/.test(p.scope)?'soccer/'+p.scope.split(':')[1]:/^tennis:(atp|wta)$/.test(p.scope)?'tennis/'+p.scope.split(':')[1]:null);if(p.scope==='soccer:all')return /^soccer\/[a-z0-9]+(?:_[a-z0-9]+)*(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)*$/.test(p.sourcePath||'')&&p.sourcePath!=='soccer/all'?p.sourcePath:null;if(p.scope==='tennis')return /^tennis\/(atp|wta)$/.test(p.sourcePath||'')?p.sourcePath:null;return canonical&&(!p.sourcePath||p.sourcePath===canonical)?canonical:null}
function readAll(dir){if(!fs.existsSync(dir))return [];return fs.readdirSync(dir,{withFileTypes:true}).flatMap(d=>d.isDirectory()?readAll(path.join(dir,d.name)):d.name.endsWith('.json')?A.read(path.join(dir,d.name),[]):[])}
function numeric(v){if(v==null||v===''||typeof v==='boolean')return null;const raw=typeof v==='object'?v.value??v.displayValue:v;if(raw==null||raw===''||typeof raw==='boolean')return null;const n=Number(raw);return finite(n)?n:null}
function soccerRegulationProof(c,e){
 const status=c.status||e.status||{},state=status.type||{},period=Number(status.period),desc=[state.name,state.description,state.detail,state.shortDetail].filter(Boolean).join(' ');
 if(state.completed!==true||period!==2||/extra.time|after.extra|penalt|shootout|aet|status_final_(?:et|pk)|\b(?:ET|PK|PSO)\b/i.test(desc)||!(c.competitors||[]).every(x=>x.shootoutScore==null||Number(x.shootoutScore)===0))return false;
 return true
}
function finalFrom(p,boards,now=Date.now()){
 const special=p.scope==='tennis'||p.scope==='ufc',soccer=p.scope.startsWith('soccer:'),id=String(special?p.gameId.split(':').at(-1):p.eventId),expected=p.sides.map(x=>String(x.id)).sort().join('|'),route=sourcePath(p),expectedURL=BASE+route+'/scoreboard',captured=stamp(p.capturedAt),kickoff=stamp(p.kickoff),matches=[];
 if(!route||!finite(captured)||!finite(kickoff)||captured>=kickoff||kickoff>now||p.sides.length!==2||new Set(p.sides.map(x=>String(x.id))).size!==2||(!p.sides.some(x=>String(x.id)===String(p.winnerId))&&!(soccer&&p.winnerId==='draw')))return null;
 for(const {data,url} of boards){
 if(typeof url!=='string'||!(url===expectedURL||url.startsWith(expectedURL+'?')))continue;
 for(const e of data.events||[]){
  if(String(e.id)!==String(p.eventId))continue;
  const cs=[...(e.competitions||[]),...(e.groupings||[]).flatMap(g=>g.competitions||[])];
  for(const c of cs){
   if(String(c.id)!==id)continue;
   const competitors=c.competitors||[];if(competitors.length!==2)continue;
   const ids=competitors.map(x=>String(x.team?.id||x.athlete?.id||x.id||''));
   if(ids.slice().sort().join('|')!==expected)continue;
   if(!special&&p.sides.some(side=>!competitors.some((x,i)=>ids[i]===String(side.id)&&x.homeAway===side.side)))continue;
   const t=stamp(c.date||c.startDate||e.date);if(!finite(t)||t<=captured||t>now||(!special?t!==kickoff:Math.abs(t-kickoff)>36*3600000))continue;
   const state=c.status?.type||(!special?e.status?.type:null)||{},desc=[state.name,state.description,state.detail,state.shortDetail].filter(Boolean).join(' ');
   if(/cancel|abandon|walkover|withdraw|retir|disqualif|no.contest|default|forfeit/i.test(desc)){matches.push({status:'void',actualWinnerId:null,actualOutcome:null,actual:null,source:url,detail:desc.slice(0,160)});continue;}
   if(state.completed!==true||/postpon|suspend|delay|in.progress/i.test(desc))continue;
   if(!special&&!/^STATUS_FINAL(?:_|$)/.test(state.name||'')&&!(soccer&&state.name==='STATUS_FULL_TIME'))continue;
   const scores=Object.fromEntries(competitors.map((x,i)=>[ids[i],numeric(x.score)])),hasScores=Object.values(scores).every(v=>Number.isSafeInteger(v)&&v>=0);
   if(!special&&!hasScores)continue;
   if(soccer&&!soccerRegulationProof(c,e))continue;
   const flagged=competitors.map((x,i)=>x.winner===true?ids[i]:null).filter(Boolean);
   let winner=flagged.length===1?flagged[0]:null;
   if(!special){const [a,b]=ids;const byScore=scores[a]===scores[b]?null:scores[a]>scores[b]?a:b;if(flagged.length>1||winner&&winner!==byScore)continue;winner=byScore;}
   if(!winner&&!soccer){if(p.scope==='nfl'&&hasScores&&scores[ids[0]]===scores[ids[1]])matches.push({status:'void',actualWinnerId:null,actualOutcome:null,actual:scores,source:url,detail:'Official tied NFL game; no winner'});continue;}
   const actualOutcome=soccer&&!winner?'draw':winner;
   const provenance=p.scope==='ncaa'?{version:'ncaa-settlement-v1',eventId:String(e.id),competitionId:String(c.id),kickoff:new Date(t).toISOString(),awayId:ids[competitors.findIndex(x=>x.homeAway==='away')],homeId:ids[competitors.findIndex(x=>x.homeAway==='home')],status:state.name,completed:true,predictionHash:F.predictionHash(p)}:null;
   const strict=!special&&/^STATUS_FINAL(?:_|$)/.test(state.name||'')&&(p.kind==='matchup'||p.kind==='tactical_trial'&&p.scope==='nfl'&&p.scoreIntegrity?.hybrid?.jointRemovalPolicy==='nfl-fixed-family-replay-v1')&&String(p.gameId)===id;
   const contextualSettlement=strict?{version:'contextual-final-v1',eventId:String(e.id),competitionId:String(c.id),kickoff:new Date(t).toISOString(),awayId:ids[competitors.findIndex(x=>x.homeAway==='away')],homeId:ids[competitors.findIndex(x=>x.homeAway==='home')],completed:true,status:state.name,predictionHash:F.predictionHash(p)}:null;
   matches.push({status:actualOutcome===String(p.winnerId)?'hit':'miss',actualWinnerId:winner,actualOutcome,actual:hasScores?scores:null,source:url,detail:desc.slice(0,160),...(soccer?{regulationVerified:true}:{}),...(provenance?{provenance}:{}),...(contextualSettlement?{contextualSettlement}:{})});
  }
 }}
 const signature=r=>JSON.stringify([r.status,r.actualOutcome,Object.entries(r.actual||{}).sort()]);
 return matches.length&&matches.every(x=>signature(x)===signature(matches[0]))?matches[0]:null;
}
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const reviewMetrics={
 nfl:[['turnovers','Turnovers',-1],['totalYards','Total yards',1],['rushingYards','Rushing yards',1]],
 ncaa:[['turnovers','Turnovers',-1],['totalYards','Total yards',1],['rushingYards','Rushing yards',1]],
 nba:[['turnovers','Turnovers',-1],['totalRebounds','Rebounds',1],['threePointFieldGoalPct','Three-point percentage',1]],
 ncaab:[['turnovers','Turnovers',-1],['totalRebounds','Rebounds',1],['threePointFieldGoalPct','Three-point percentage',1]],
 nhl:[['shotsTotal','Shots on goal',1],['shotsOnGoal','Shots on goal',1],['giveaways','Giveaways',-1]],
 soccer:[['shotsOnTarget','Shots on target',1],['totalShots','Shots',1],['expectedGoals','Expected goals',1]],
 mlb:[['hits','Hits',1],['errors','Errors',-1]]
};
function statReasons(p,result,summary){
 if(!result.actualWinnerId)return [];
 const groups=summary?.boxscore?.teams||[],winner=result.actualWinnerId,loser=p.sides.find(s=>s.id!==winner)?.id;
 const get=id=>groups.find(g=>String(g.team?.id||g.teamId)===id);
 const a=get(winner),b=get(loser);if(!a||!b)return [];
 const find=(g,k)=>{const v=(g.statistics||[]).find(s=>norm(s.name||s.label||s.abbreviation)===norm(k));return numeric(String(v?.displayValue??v?.value??'').replace(/%$/,''))};
 const rows=[];for(const [k,label,dir] of reviewMetrics[p.scope.split(':')[0]]||[]){
  const x=find(a,k),y=find(b,k);if(finite(x)&&finite(y)&&dir*(x-y)>0&&!rows.some(r=>r.startsWith(label+':')))rows.push(label+': '+x+' vs '+y);
 }
 return rows.slice(0,2);
}
function makeReview(p,r,summary){
 const winner=p.sides.find(x=>x.id===r.actualWinnerId)?.name;
 if(r.status==='void')return 'Excluded: '+(r.detail||'official result was not a normal completed contest')+'.';
 const prediction=p.winner,actual=r.actual? p.sides.map(x=>x.name+' '+r.actual[x.id]).join(' – '):null;
 const parts=[r.status==='hit'?prediction+' won as predicted.':winner?prediction+' was predicted; '+winner+' actually won.':prediction+' was predicted; the game ended in a draw.'];
 if(actual)parts.push('Final: '+actual+'.');
 if(p.scope.startsWith('soccer:')&&finite(p.outcomeModel?.draw))parts.push('Pregame draw model: '+Math.round(p.outcomeModel.draw*100)+'% (uncalibrated).');
 if(p.projected&&typeof p.projected==='object'&&r.actual)parts.push(p.sides.every(x=>p.projected[x.id]===r.actual[x.id])?'Exact score hit.':'Exact score missed.');
 if(r.detail&&p.scope==='ufc')parts.push('Official result: '+r.detail+'.');
 const evidence=statReasons(p,r,summary);if(evidence.length)parts.push('Observed winner advantages: '+evidence.join('; ')+'.');
 const aligned=(p.factors||[]).filter(f=>f.favors===r.actualWinnerId),opposed=(p.factors||[]).filter(f=>f.favors!==r.actualWinnerId);
 if(aligned.length)parts.push('Pregame signals aligned: '+aligned.map(x=>x.label).join(', ')+'.');
 if(opposed.length)parts.push('Signals that did not align: '+opposed.map(x=>x.label).join(', ')+'.');
 if(p.scope.startsWith('soccer:')&&r.actualOutcome==='draw'&&r.status==='miss')parts.push('Review draw-risk and finishing assumptions; draw alone does not establish a tactical cause.');
 if(r.status==='miss'&&!evidence.length)parts.push('The result identifies a failed forecast; the decisive tactical cause is not verified.');
 else if(evidence.length)parts.push('Observed differences do not prove causation.');
 return parts.join(' ');
}
function counts(rows){const hits=rows.filter(r=>r.status==='hit').length,misses=rows.filter(r=>r.status==='miss').length,graded=hits+misses;return {total:rows.length,hits,misses,graded,void:rows.filter(r=>r.status==='void').length,pending:rows.filter(r=>r.status==='pending').length,accuracy:graded?hits/graded:null}}
function wilson(h,n){if(!n)return null;const p=h/n,z=1.96;return (p+z*z/(2*n)-z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/(1+z*z/n)}
function target(rows){
 const graded=rows.filter(r=>['hit','miss'].includes(r.status)).sort((a,b)=>stamp(a.kickoff)-stamp(b.kickoff));
 if(graded.length<90)return {threshold:null,target:.9,reason:'Need at least 60 training and 30 later results'};
 const cut=graded.length-Math.max(30,Math.floor(graded.length*.3)),boundary=stamp(graded[cut].kickoff),train=graded.filter(r=>stamp(r.kickoff)<boundary),hold=graded.filter(r=>stamp(r.kickoff)>=boundary);
 if(train.length<60||hold.length<30)return {threshold:null,target:.9,reason:'Need non-overlapping chronological samples'};
 const candidates=[...new Set([0,.25,.5,.65,.75,.85,.9,...[.25,.5,.75].map(q=>train.map(r=>r.rankScore).sort((a,b)=>a-b)[Math.floor((train.length-1)*q)])])];
 const baseline=counts(hold);
 let best=null;for(const t of candidates){const selected=train.filter(r=>r.rankScore>=t),c=counts(selected);if(c.graded<30||c.accuracy<.9)continue;if(!best||c.graded>best.n||c.graded===best.n&&c.accuracy>best.accuracy)best={t,n:c.graded,accuracy:c.accuracy}}
 if(!best)return {threshold:null,target:.9,reason:'No training filter reached 90% with enough picks',baseline:baseline.accuracy};
 const selected=hold.filter(r=>r.rankScore>=best.t),s=counts(selected),lower=wilson(s.hits,s.graded);
 return {threshold:best.t,target:.9,trainCount:best.n,trainAccuracy:best.accuracy,holdoutCount:s.graded,holdoutHits:s.hits,holdoutAccuracy:s.accuracy,holdoutCoverage:s.graded/hold.length,holdoutLower95:lower,baselineHoldoutAccuracy:baseline.accuracy,eligible:s.graded>=30&&s.accuracy>=.9&&s.accuracy>baseline.accuracy&&lower>=.8,active:false};
}
// Keep every archived selection visible, but count each physical matchup only once.
function dailyAudit(predictions,results,day,now=Date.now()){
 const resultById=new Map(),conflicts=new Set();
 for(const r of results||[]){if(!r?.id)continue;const old=resultById.get(r.id);if(old&&(old.status!==r.status||String(old.actualOutcome??old.actualWinnerId??'')!==String(r.actualOutcome??r.actualWinnerId??'')))conflicts.add(r.id);else if(!old)resultById.set(r.id,r);}
 const scopes={},valid=p=>p?.id&&p.scope&&p.gameId&&finite(stamp(p.kickoff))&&finite(stamp(p.capturedAt))&&stamp(p.capturedAt)<stamp(p.kickoff)&&stamp(p.capturedAt)<=now&&A.dateKey(p.kickoff)===day;
 const status=p=>{const r=resultById.get(p.id);if(conflicts.has(p.id))return 'conflict';if(p.scope.startsWith('soccer:')&&r?.regulationVerified===false)return 'unresolved';if(r&&finite(stamp(r.observedAt))&&stamp(r.observedAt)>=stamp(p.kickoff)&&stamp(r.observedAt)<=now&&['hit','miss','void'].includes(r.status))return r.status;return stamp(p.kickoff)>now?'scheduled':'unresolved';};
 const counts=()=>({records:0,hit:0,miss:0,void:0,scheduled:0,unresolved:0,conflict:0});
 const add=(x,s)=>{x.records++;x[s]++};
 const seen=new Set(),ordered=(predictions||[]).filter(valid).sort((a,b)=>stamp(a.capturedAt)-stamp(b.capturedAt)||String(a.id).localeCompare(String(b.id)));
 for(const p of ordered){if(seen.has(p.id))continue;seen.add(p.id);const x=scopes[p.scope]??={kinds:{},firstMatchups:counts(),fixtures:[],_seen:new Set()};const s=status(p);add(x.kinds[p.kind]??=counts(),s);
  if(p.kind!=='matchup')continue;const key=(p.sourcePath||p.scope)+'|'+p.gameId;if(x._seen.has(key))continue;x._seen.add(key);add(x.firstMatchups,s);
  const r=resultById.get(p.id);x.fixtures.push({gameId:p.gameId,sourcePath:p.sourcePath||null,kickoff:p.kickoff,predictionId:p.id,pick:p.winner,status:s,actualWinnerId:['hit','miss'].includes(s)?r.actualWinnerId??null:null});
 }
 for(const x of Object.values(scopes)){delete x._seen;for(const b of [...Object.values(x.kinds),x.firstMatchups]){b.graded=b.hit+b.miss;b.accuracy=b.graded?b.hit/b.graded:null;}x.fixtures.sort((a,b)=>stamp(a.kickoff)-stamp(b.kickoff));}
 return {day,generatedAt:new Date(now).toISOString(),scope:'archived pregame predictions; not a complete external schedule audit',scopes};
}
function report(predictions,results,now=Date.now(),tacticalPackets=[]){
 const by=new Map(),conflicts=new Set(),scopes={};for(const r of results){const old=by.get(r.id),sig=x=>JSON.stringify([x.status,x.actualOutcome??x.actualWinnerId??null,Object.entries(x.actual||{}).sort()]);if(old&&sig(old)!==sig(r))conflicts.add(r.id);else if(!old)by.set(r.id,r);}
 for(const p of predictions){const candidate=by.get(p.id),r=conflicts.has(p.id)||p.scope.startsWith('soccer:')&&candidate?.regulationVerified===false?null:candidate,x={...p,status:r?.status||'pending',actual:r?.actual||null,review:r?.review||null,actualWinnerId:r?.actualWinnerId||null,actualOutcome:r?.actualOutcome||null,observedAt:r?.observedAt||null,resultSource:r?.source||null,regulationVerified:r?.regulationVerified??null};(scopes[p.scope]||=[]).push(x)}
 const out={};for(const [scope,rows] of Object.entries(scopes)){
  const top=rows.filter(r=>r.kind==='top'),matchup=rows.filter(r=>r.kind==='matchup'),unique=new Map();
  for(const r of [...matchup,...top])if(['hit','miss'].includes(r.status)&&r.actualWinnerId)unique.set(r.gameId+'|'+r.kickoff,r);
  const signals=new Map();for(const r of unique.values())for(const f of r.factors||[]){if(!f.favors)continue;const s=signals.get(f.label)||{label:f.label,n:0,correct:0};s.n++;s.correct+=Number(f.favors===r.actualWinnerId);signals.set(f.label,s)}
  const exact=top.filter(r=>['hit','miss'].includes(r.status)&&r.actual&&r.projected&&typeof r.projected==='object');
  const modelRows=top.filter(r=>r.modelVersion===(scope==='nfl'?'nfl-v4.2.15':'soccer-v4.2.14'));
  const upsetRows=rows.filter(r=>r.kind==='upset');const cardRecord=({id,gameId,eventId,sourcePath,kind,rank,kickoff,capturedAt,boardPublishedAt,sides,winnerId,winner,rankScore,reason,status,actual,actualWinnerId,actualOutcome,observedAt,resultSource,regulationVerified,review,modelVersion})=>({id,gameId,eventId,sourcePath,kind,rank,kickoff,capturedAt,boardPublishedAt,sides,winnerId,winner,rankScore,reason,status,actual,actualWinnerId,actualOutcome,observedAt,resultSource,regulationVerified,review,modelVersion});
  out[scope]={top:counts(top),matchup:counts(matchup),upsets:counts(upsetRows),recentUpsets:upsetRows.sort((a,b)=>stamp(b.kickoff)-stamp(a.kickoff)).slice(0,60).map(cardRecord),...(scope==='nfl'?{currentModel:counts(modelRows),currentModelThreshold:target(modelRows)}:{}),...(scope.startsWith('soccer:')?{currentModel:counts(modelRows),currentModelThreshold:target(modelRows),exactScore:{graded:exact.length,hits:exact.filter(r=>r.sides.every(x=>r.projected[x.id]===r.actual[x.id])).length},drawMisses:top.filter(r=>r.status==='miss'&&r.actualOutcome==='draw').length}:{}),factors:[...signals.values()].map(s=>({...s,accuracy:s.correct/s.n})).sort((a,b)=>b.n-a.n||b.accuracy-a.accuracy),target:target(top),recentTop:top.sort((a,b)=>stamp(b.kickoff)-stamp(a.kickoff)).slice(0,60).map(cardRecord),recent:rows.filter(r=>r.kind==='top'||r.kind==='matchup').sort((a,b)=>stamp(b.kickoff)-stamp(a.kickoff)||Number(b.kind==='top')-Number(a.kind==='top')).slice(0,100).map(({id,gameId,eventId,sourcePath,kind,rank,kickoff,capturedAt,boardPublishedAt,sides,winnerId,winner,rankScore,projected,reason,status,actual,actualWinnerId,actualOutcome,observedAt,resultSource,regulationVerified,review,modelVersion})=>({id,gameId,eventId,sourcePath,kind,rank,kickoff,capturedAt,boardPublishedAt,sides,winnerId,winner,rankScore,projected,reason,status,actual,actualWinnerId,actualOutcome,observedAt,resultSource,regulationVerified,review,modelVersion}))};
 }
 return {schemaVersion:1,generatedAt:new Date(now).toISOString(),marginLearning:require('../ai-core/margin-learning.js').fixtureLearning(predictions,results,now,tacticalPackets),scopes:out,daily:[A.dateKey(now),A.dateKey(now-86400000)].map(day=>dailyAudit(predictions,results,day,now)),targetAccuracy:.9,activeModelChanged:false,notes:'Measured hit rate of archived website winner picks. Source-final only; forecasts never rewritten. Score-residual comparisons use chronological validation, including league-checked same-version soccer pooling; winner model remains separate.'}
}
async function json(url){const res=await fetch(url,{signal:AbortSignal.timeout(12000)});if(!res.ok)throw Error('HTTP '+res.status);return res.json()}
function reportOnly(now=Date.now(),root=A.root){
 const predictions=readAll(path.join(root,'predictions')),results=readAll(path.join(root,'results'));
 // The same validated residual implementation as settlement, on existing frozen evidence only.
 const result=report(predictions,results,now,readAll(path.join(root,'..','tactical-intelligence','fixtures')));
 A.write(path.join(root,'report.json'),result);
 return {predictions:predictions.length,settled:results.length,providerCalls:0};
}
async function main(ncaaOnly=process.argv.includes('--ncaa-only')){
 if(process.argv.includes('--report-only')){if(ncaaOnly)throw Error('Report-only and NCAA-only are mutually exclusive');console.log(JSON.stringify(reportOnly()));return;}
 // Recover only original, time-verified published board entries; never recreate a forecast after kickoff.
 const existing=readAll(path.join(A.root,'predictions')),known=new Set(existing.map(p=>p.id)),restored=[...new Map(capture.recoverFrozenBoards().filter(p=>(!ncaaOnly||p.scope==='ncaa')&&!known.has(p.id)).map(p=>[p.id,p])).values()];
 for(const scope of new Set(restored.map(p=>p.scope)))A.append(scope,restored.filter(p=>p.scope===scope));
 const predictions=[...existing,...restored],results=readAll(path.join(A.root,'results')),settled=new Set(results.map(r=>r.id)),now=Date.now(),pending=predictions.filter(p=>(!ncaaOnly||p.scope==='ncaa')&&!settled.has(p.id)&&finite(stamp(p.kickoff))&&stamp(p.kickoff)<now&&stamp(p.capturedAt)<stamp(p.kickoff)),groups=new Map();
 for(const p of pending){const sport=sourcePath(p);if(!sport)continue;const day=A.dateKey(p.kickoff),key=sport+'|'+day;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p)}
 let count=0;const attemptsFile=path.join(A.root,'settlement-attempts.json'),attempts=A.read(attemptsFile,{}).groups||{},ordered=capture.selectGroups(groups,attempts,now,ncaaOnly?[]:capture.coverageGroups(now));
 for(const [key,picks] of ordered){const [sport,day]=key.split('|'),utc=Date.UTC(+day.slice(0,4),+day.slice(4,6)-1,+day.slice(6,8)),dates=[day,code(utc+DAY)],boards=[];
  for(const d of dates){const url=BASE+sport+'/scoreboard?dates='+d+'&limit=500'+(sport==='football/college-football'?'&groups=80':sport==='basketball/mens-college-basketball'?'&groups=50':'');try{boards.push({data:await json(url),url})}catch(_){}}
  if(sport.startsWith('mma/')||sport.startsWith('tennis/')){const url=BASE+sport+'/scoreboard?dates='+dates.join('-')+'&limit=500';try{boards.push({data:await json(url),url})}catch(_){}}
  const observed=capture.scoreboardGames(sport,boards,day),scope=capture.scopeFor(sport);
  if(scope)capture.save(scope,observed,now,{day,partial:boards.length<(sport.startsWith('mma/')||sport.startsWith('tennis/')?3:2)||boards.some(b=>!Array.isArray(b.data?.events)||b.data.events.length>=500)});
  attempts[key]={at:new Date(now).toISOString(),requested:picks.length,successfulBoards:boards.length,fixturesObserved:observed.length};const summaries=new Map(),byFile=new Map();
  for(const p of picks){const result=finalFrom(p,boards,now);if(!result)continue;
   let summary=null;if(reviewMetrics[p.scope.split(':')[0]]&&result.status!=='void' ){
    if(!summaries.has(p.eventId)){const url=BASE+sport+'/summary?event='+encodeURIComponent(p.eventId);try{summaries.set(p.eventId,await json(url))}catch(_){summaries.set(p.eventId,null)}}summary=summaries.get(p.eventId);
   }
   const r={id:p.id,...result,review:makeReview(p,result,summary),observedAt:new Date(now).toISOString()};const floorEvaluation=require('../ai-core/soccer-score-floor.js').evaluate(p,r,now);if(floorEvaluation){r.soccerScoreFloorEvaluation=floorEvaluation;r.review+=' '+(floorEvaluation.expectedGoals?'Matchup-adjusted scoreline':'Low-goal scoreline')+' '+floorEvaluation.applied.away+'–'+floorEvaluation.applied.home+' ('+(floorEvaluation.appliedExact?'exact hit':'not exact')+'); absolute goal error '+floorEvaluation.appliedError+' vs original '+floorEvaluation.baseError+'. Separate scoreline trial; winner grade unchanged.';}results.push(r);settled.add(r.id);count++;
   const file=path.join(A.root,'results',A.scopePath(p.scope),A.dateKey(p.kickoff)+'.json');if(!byFile.has(file))byFile.set(file,A.read(file,[]));byFile.get(file).push(r);
  }
  for(const [file,rows] of byFile)A.write(file,rows);
 }
 if(ncaaOnly){console.log(JSON.stringify({scope:'ncaa',newSettlements:count}));return;}
 capture.writeCoverage(predictions,results,now);
 A.write(attemptsFile,{generatedAt:new Date(now).toISOString(),groups:attempts});A.write(path.join(A.root,'report.json'),report(predictions,results,now,readAll(path.join(A.root,'..','tactical-intelligence','fixtures'))));
 // V4.2.28: dedicated postgame diagnosis workflow consumes immutable results.
 A.write(path.join(A.root,'learning-candidates.json'),{schemaVersion:1,generatedAt:new Date().toISOString(),models:L.fit(predictions,results),active:false});console.log(JSON.stringify({predictions:predictions.length,settled:results.length,newSettlements:count,restoredPregameRecords:restored.length}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={finalFrom,makeReview,report,reportOnly,dailyAudit,target,soccerRegulationProof};
