/* Live, bounded source collection and independent workload challenger validation. */
'use strict';
const F=require('./verified-fixtures.cjs'),Role=require('./role-workload-cohort.cjs');
const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),T=require('../ai-core/tactical-intelligence.js'),W=require('../ai-core/workload-standard.js'),R=require('./stabilize-learning.cjs'),Q=require('./collect-tactical-intelligence.cjs'),finite=Number.isFinite,ts=Date.parse,DAY=R.DAY,VERSION=W.VERSION;
const root=path.join(__dirname,'../research-ledger'),dir=path.join(root,'workload-standard'),read=(p,d)=>A.read(path.join(root,p),d),scan=p=>fs.existsSync(p)?fs.readdirSync(p,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scan(path.join(p,x.name)):x.name.endsWith('.json')?[A.read(path.join(p,x.name),null)].flat().filter(Boolean):[]):[];
const file=(kind,scope)=>path.join(dir,kind,A.scopePath(scope)+'.json'),load=(kind,scope)=>A.read(file(kind,scope),[]),append=(kind,scope,row)=>{const rows=load(kind,scope);if(!rows.some(x=>x.id===row.id)){A.write(file(kind,scope),[...rows,row]);return true}return false};
const sourceKey=scope=>Object.keys(R.FEEDS).find(k=>R.FEEDS[k][0]===T.route(scope));
function capture(g,summary,history,individualRows,now,supplement={},roleReport=null){if(!T.sides(g)||!W.profile(g.scope)||!finite(ts(g.kickoff))||now>=ts(g.kickoff))return null;const p=W.profile(g.scope),individual=p.starterCount===null,personnel=individual?null:T.personnel(g,summary,now),lineups={};if(!individual&&personnel.status==='unavailable')return null;
 if(personnel)for(const side of ['away','home']){const v=personnel.sides[side],ids=[...new Set((v?.reportedStarters||[]).map(x=>x.id))];lineups[side]={ids,complete:ids.length===p.starterCount&&(!v?.starterStatus||v.starterStatus==='source_reported_five'),injuryReportPresent:v?.injuryReportPresent===true}}
 const expectations=individual?[]:W.expectations(g,history,personnel,now,supplement),context=individual?W.individualContext(g,individualRows,now):null;
 for(const p of expectations){const f=W.roleForecast(g.scope,p,roleReport,now,g.kickoff);if(f)p.roleForecast=f;}
 return {schemaVersion:1,version:VERSION,revision:W.REVISION,id:[g.scope,g.gameId,g.kickoff,new Date(now).toISOString()].join('|'),scope:g.scope,gameId:String(g.gameId),eventId:String(g.eventId||g.gameId),kickoff:g.kickoff,sides:g.sides,capturedAt:new Date(now).toISOString(),lineups,expectations,individual:context,source:individual?'Verified completed-event archive':personnel.source,productionChanged:false};
}
function cohort(captures,results,now){const by=new Map(),first=new Map();for(const r of results){if(!r?.id)continue;if(by.has(r.id)&&JSON.stringify(by.get(r.id))!==JSON.stringify(r))by.set(r.id,null);else if(!by.has(r.id))by.set(r.id,r)}for(const c of captures.filter(c=>c.version===VERSION&&c.revision===W.REVISION&&finite(ts(c.capturedAt))&&ts(c.capturedAt)<ts(c.kickoff)&&ts(c.capturedAt)<=now&&(c.expectations?.length||Object.values(c.lineups||{}).some(x=>x.complete))).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){const k=c.scope+'|'+c.gameId+'|'+ts(c.kickoff);if(!first.has(k))first.set(k,c)}
 return [...first.values()].flatMap(c=>{const r=by.get(c.id),at=ts(r?.observedAt);if(!r||r.scope!==c.scope||r.gameId!==c.gameId||ts(r.kickoff)!==ts(c.kickoff)||ts(r.capturedAt)!==ts(c.capturedAt)||!finite(at)||at<=ts(c.kickoff)||at>now||r.source!==T.BASE+T.route(c.scope)+'/summary?event='+encodeURIComponent(c.eventId||c.gameId))return [];const keys=new Set(),m=(r.metrics||[]).filter(x=>{const k=x.teamId+'|'+x.playerId+'|'+x.metric,p=c.expectations.find(y=>y.teamId===x.teamId&&y.playerId===x.playerId&&y.metric===x.metric);if(keys.has(k)||!p||p.baseline!==x.baseline||p.candidate!==x.candidate||!finite(x.actual)||x.actual<0||p.baseline<=0||Math.abs(p.candidate/p.baseline-1)>.0500001||Math.abs(x.baseError-Math.abs(x.actual-p.baseline)/p.baseline)>1e-9||Math.abs(x.candidateError-Math.abs(x.actual-p.candidate)/p.baseline)>1e-9||!finite(x.baseError)||!finite(x.candidateError))return false;keys.add(k);return true}).map(x=>{const p=c.expectations.find(y=>y.teamId===x.teamId&&y.playerId===x.playerId&&y.metric===x.metric),{roleForecastError,...rest}=x;return W.boundRoleForecast(c.scope,p,c.capturedAt)&&finite(roleForecastError)&&Math.abs(roleForecastError-Math.abs(x.actual-p.roleForecast.expected)/p.baseline)<1e-9?{...rest,roleForecastError}:rest});return [{...r,metrics:m}]});
}
// Independent source evidence is attached only to a newly observed official
// workload grade. A contradiction quarantines that metric; no historical grade
// or prior prediction is modified, and absent provider access is neutral.
function crossCheckGrade(c,r,report,now){
 const q=report?.providers?.balldontlie?.workload,at=ts(q?.observedAt),providerAt=ts(q?.providerObservedAt),kick=ts(c?.kickoff),sides=T.sides(c);
 if(!r||c.scope!=='nba'||!sides||report?.version!=='provider-verification-v452'||q?.state!=='verified-paired-workload'||q.eventId!==String(c.eventId||c.gameId)||ts(q.kickoff)!==kick||q.awayId!==sides.away.id||q.homeId!==sides.home.id||!(kick<providerAt&&providerAt<=at&&at<=ts(report.generatedAt)&&ts(report.generatedAt)<=now&&now-at<=3*DAY)||!Array.isArray(q.evidence))return r;
 const checked=[],metrics=[];
 for(const x of r.metrics||[]){
  const matches=q.evidence.filter(y=>y.teamId===x.teamId&&y.playerId===x.playerId&&y.metric===x.metric);
  const e=matches[0],valid=matches.length===1&&typeof e.providerPlayerId==='string'&&/^[0-9]+$/.test(e.providerPlayerId)&&['minutes','fga','fta'].includes(e.metric)&&finite(e.official)&&finite(e.provider)&&e.official===x.actual&&e.provider>=0;
  if(!valid){metrics.push(x);continue;}
  const agree=e.metric==='minutes'?Math.abs(e.official-e.provider)<=1e-7:e.official===e.provider;
  if(agree&&e.status==='verified'){checked.push({playerId:x.playerId,teamId:x.teamId,metric:x.metric,status:'verified'});metrics.push({...x,independentWorkloadVerified:true});}
  else if(!agree&&e.metric!=='minutes'&&Number.isSafeInteger(e.official)&&Number.isSafeInteger(e.provider)&&e.status==='conflict')checked.push({playerId:x.playerId,teamId:x.teamId,metric:x.metric,status:'conflict'});
  else metrics.push(x);
 }
 return checked.length?{...r,metrics,independentWorkload:{provider:'BALLDONTLIE',providerGameId:q.providerGameId,observedAt:q.observedAt,checked}}:r;
}
function matchupSupplement(g,data,now){const H=require('../dashboard/matchup-history.js'),out={away:[],home:[]},sport=g.scope;if(!['nfl','nba'].includes(sport))return out;const fixture={id:g.gameId,date:g.kickoff,competitors:g.sides.map(x=>({homeAway:x.side,team:{id:x.id}}))};if(!H.valid(data,sport,fixture,now))return out;for(const side of ['away','home']){const id=g.sides.find(x=>x.side===side).id,team=data.teams.find(x=>String(x.id)===id);out[side]=team.games.map(x=>({gameId:String(x.gameId),kickoff:x.date,teamId:id,players:x.players.filter(p=>sport!=='nba'||p.stats?.minutes>0).map(p=>({id:String(p.id),name:p.name||String(p.id),starter:null,metrics:Object.fromEntries(Object.keys(W.profile(sport).metrics).filter(k=>finite(p.stats?.[k])&&p.stats[k]>=0).map(k=>[k,p.stats[k]]))})).filter(p=>Object.keys(p.metrics).length)}))}return out}
// College supplemental history uses the same ESPN IDs as the canonical workload collector.
function collegeSupplement(g,data,raw,now){
 const out={away:[],home:[]},at=ts(data?.generatedAt),kick=ts(g.kickoff),pair=T.sides(g);
 if(g.scope!=='ncaab'||!pair||!finite(kick)||now>=kick||data?.version!=='ncaab-sdv-workload-v1'||data.productionChanged!==false||!finite(at)||at>now||at>=kick||now-at>48*3600000||!/^https:\/\/github\.com\/sportsdataverse\/sportsdataverse-data\/releases\/download\/espn_mens_college_basketball_player_boxscores\/player_box_\d{4}\.csv$/.test(data.source||''))return out;
 const finals=new Map(),conflicts=new Set();
 for(const x of raw||[]){if(x.sport!=='ncaab'||!R.valid(x,now)||!finite(ts(x.observedAt))||ts(x.observedAt)>now||ts(x.observedAt)<=x.start)continue;const id=x.id.slice(6),old=finals.get(id);if(old&&(old.start!==x.start||old.ids.join('|')!==x.ids.join('|')||old.outcome!==x.outcome))conflicts.add(id);else finals.set(id,x)}
 for(const side of ['away','home']){
  const id=pair[side].id,seen=new Set(),rows=Array.isArray(data.teams?.[id])?data.teams[id]:[];
  for(const x of rows){const f=finals.get(x.gameId),observed=ts(x.finalObservedAt),start=ts(x.kickoff);
   if(!f||conflicts.has(x.gameId)||seen.has(x.gameId)||x.teamId!==id||String(x.gameId)===String(g.gameId)||!f.ids.includes(id)||start!==f.start||!finite(observed)||observed<=start||observed>at||start>=kick||start>=at||!Array.isArray(x.players)||x.players.length<5||x.players.length>20)continue;
   const players=x.players.filter(p=>/^\d+$/.test(p.id)&&typeof p.name==='string'&&finite(p.metrics?.minutes)&&p.metrics.minutes>0&&p.metrics.minutes<=80).map(p=>({id:p.id,name:p.name,starter:null,metrics:Object.fromEntries(Object.keys(W.profile('ncaab').metrics).filter(k=>finite(p.metrics[k])&&p.metrics[k]>=0&&p.metrics[k]<=80).map(k=>[k,p.metrics[k]]))}));
   if(players.length<5||new Set(players.map(p=>p.id)).size!==players.length)continue;
   seen.add(x.gameId);out[side].push({gameId:x.gameId,kickoff:x.kickoff,teamId:id,players})
  }
  out[side].sort((a,b)=>ts(b.kickoff)-ts(a.kickoff));out[side]=out[side].slice(0,12)
 }
 return out
}
function measure(rows){const eligible=rows.filter(r=>r.metrics.length>0),avg=k=>eligible.length?eligible.reduce((n,r)=>n+r.metrics.reduce((v,x)=>v+x[k],0)/r.metrics.length,0)/eligible.length:null,b=avg('baseError'),c=avg('candidateError');return {games:eligible.length,observations:eligible.reduce((n,r)=>n+r.metrics.length,0),baselineError:b,candidateError:c,relativeImprovement:b>0?(b-c)/b:null}}
function passes(m,n){return m.games>=n&&finite(m.relativeImprovement)&&m.relativeImprovement>=.05}
function gate(rows,prior,now){const sorted=rows.filter(x=>x.metrics.length).sort((a,b)=>ts(a.kickoff)-ts(b.kickoff)||a.id.localeCompare(b.id)),train=sorted.slice(0,100),boundary=train.length===100?Math.max(...train.map(x=>ts(x.observedAt))):Infinity,hold=sorted.filter(x=>ts(x.capturedAt)>boundary).slice(0,50),t=measure(train),h=measure(hold),base={train:t,holdout:h,state:'hold',productionChanged:false};
 if(prior?.state==='rolled_back'||prior?.state==='rejected')return prior;
 if(['prospective','advisory-qualified'].includes(prior?.state)&&finite(ts(prior.frozenAt))&&ts(prior.frozenAt)<=now&&passes(prior.train,100)&&passes(prior.holdout,50)){const after=sorted.filter(x=>ts(x.capturedAt)>ts(prior.frozenAt)),forward=measure(after.slice(0,50));if(prior.state==='advisory-qualified'){const monitor=measure(after.filter(x=>ts(x.capturedAt)>ts(prior.qualifiedAt)).slice(-50));return monitor.games>=50&&monitor.relativeImprovement<=-.03?{...prior,state:'rolled_back',monitor,rolledBackAt:new Date(now).toISOString()}:{...prior,monitor}}if(forward.games<50)return {...prior,forward};return passes(forward,50)?{...prior,state:'advisory-qualified',forward,qualifiedAt:new Date(now).toISOString()}:{...prior,state:'rejected',forward,rejectedAt:new Date(now).toISOString()}}
 return passes(t,100)&&passes(h,50)?{...base,state:'prospective',frozenAt:new Date(now).toISOString(),forward:measure([])}:base;
}
function report(captures,results,historical,calibration,readiness,tactical,previous,now,health={}){const all=cohort(captures,results,now),groups={};for(const scope of F.activeScopes([...captures,...historical])){const c=captures.filter(x=>x.scope===scope&&x.version===VERSION&&x.revision===W.REVISION&&ts(x.capturedAt)<ts(x.kickoff)&&ts(x.capturedAt)<=now),latest=new Map();for(const x of c.sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)))latest.set(x.gameId+'|'+x.kickoff,x);const rows=[...latest.values()],r=all.filter(x=>x.scope===scope),lineup=r.flatMap(x=>x.lineup||[]),cal=calibration?.historical?.[sourceKey(scope)]||{},ind=W.profile(scope).starterCount===null;groups[scope]={focus:W.profile(scope).focus,individual:ind,fixtures:rows.length,workloadFixtures:rows.filter(x=>x.expectations.length).length,individualContextFixtures:rows.filter(x=>x.individual&&Object.values(x.individual).every(y=>y.recent>0)).length,completeReportedLineups:rows.reduce((n,x)=>n+Object.values(x.lineups).filter(v=>v.complete).length,0),lineupApplicable:!ind,lineupGraded:lineup.reduce((n,x)=>n+x.reported,0),lineupMatched:lineup.reduce((n,x)=>n+x.matched,0),workload:measure(r),policy:gate(r,previous?.version===VERSION?previous.groups?.[scope]?.policy:null,now),historyRecords:historical.filter(x=>x.scope===scope&&x.revision===W.REVISION).length,historyFinals:cal.observedFinals??null,reconstructed:cal.eligibleReconstructed??null,independentTests:cal.walkForwardScored??null,tacticalFixtures:tactical?.groups?.[scope]?.withMetrics??null}}
 const applied=all.filter(x=>x.metrics.some(m=>finite(m.roleForecastError))),appliedRows=applied.flatMap(x=>x.metrics.filter(m=>finite(m.roleForecastError)));return {schemaVersion:1,version:VERSION,revision:W.REVISION,generatedAt:new Date(now).toISOString(),groups,roleForecastUsage:{gradedFixtures:applied.length,gradedObservations:appliedRows.length,meanNormalizedError:applied.length?applied.reduce((n,g)=>{const a=g.metrics.filter(m=>finite(m.roleForecastError));return n+a.reduce((v,m)=>v+m.roleForecastError,0)/a.length},0)/applied.length:null,winnerModelChanged:false},roleCohorts:Role.report(captures,all,previous?.roleCohorts,now),health,existingLearning:{policies:readiness?.policyCount??null,active:readiness?.active??null,held:readiness?.held??null,integrity:readiness?.policyIntegrity===true},probabilityPolicies:calibration?.policyStates||null,productionChanged:false,coverageComplete:false,note:'Same evidence standard across scopes, different workload units. Five prior appearances, source-reported lineups, paired fixture-level errors, 100 train + 50 untouched holdout + 50 frozen prospective games before advisory qualification. Winner model unchanged.'}}
// Verify the original adapters by identity. Additional competitions must
// pass the same count and policy checks as the baseline groups.
function validGroups(groups){
 if(!groups||Array.isArray(groups)||!T.scopes.every(s=>Object.hasOwn(groups,s)))return false;
 return Object.entries(groups).every(([scope,g])=>{
  if(!T.route(scope)||!g||g.individual!==(W.profile(scope).starterCount===null))return false;
  const counts=[g.fixtures,g.workloadFixtures,g.individualContextFixtures,g.lineupMatched,g.lineupGraded,g.historyRecords];
  return counts.every(v=>Number.isSafeInteger(v)&&v>=0)&&g.lineupMatched<=g.lineupGraded&&
   g.workloadFixtures<=g.fixtures&&g.individualContextFixtures<=g.fixtures&&g.policy?.productionChanged===false;
 });
}
function dueFixtures(games,captures,now,limit){
 const last=new Map();
 const key=x=>x.gameId+'|'+ts(x.kickoff);
 for(const c of captures){
  const at=ts(c.capturedAt);
  if(at<=now&&at<ts(c.kickoff))last.set(key(c),Math.max(last.get(key(c))||0,at));
 }
 return games.filter(g=>ts(g.kickoff)>now&&(!last.has(key(g))||now-last.get(key(g))>=2*3600000))
  .sort((a,b)=>Number(last.has(key(a)))-Number(last.has(key(b)))||ts(a.kickoff)-ts(b.kickoff)).slice(0,limit);
}
// ESPN can reject multi-day scoreboards even when each daily feed is
// healthy. Read each Pacific date once and verify each game at its summary.
async function teamSchedule(scope,start,request){
 if(!T.route(scope)||W.profile(scope)?.starterCount==null)return [];
 const group=scope==='ncaa'?'&groups=80':scope==='ncaab'?'&groups=50':'';
 const dates=new Set([0,1,2].map(n=>A.dateKey(start+n*DAY)));
 const rows=new Map(),conflicts=new Set();
 for(const day of dates){
  const board=await request(T.BASE+T.route(scope)+'/scoreboard?dates='+day+'&limit=500'+group);
  if(!Array.isArray(board?.events)||board.events.length>=500)continue;
  if(scope.startsWith('soccer:')&&!board.leagues?.some(l=>l.slug===scope.slice(7)))continue;
  for(const e of board.events){
   const c=e?.competitions?.[0],kick=c?.date||e?.date,status=c?.status?.type;
   if(!/^\d+$/.test(e?.id)||status?.state!=='pre'||status.completed===true||
      /postpon|cancel|suspend|abandon/i.test([status.name,status.description,status.detail].join(' '))||
      !(ts(kick)>start&&ts(kick)<=start+2*DAY)||!Array.isArray(c.competitors))continue;
   const gameId=String(e.id),sides=c.competitors.map(t=>({id:String(t?.team?.id||''),side:t?.homeAway,name:t?.team?.displayName||''}));
   const g={scope,gameId,eventId:gameId,kickoff:kick,sides};
   if(!T.sides(g))continue;
   const old=rows.get(gameId);
   if(old&&(ts(old.kickoff)!==ts(kick)||!sides.every(t=>old.sides.some(y=>y.id===t.id&&y.side===t.side))))conflicts.add(gameId);
   rows.set(gameId,g);
  }
 }
 return [...rows.values()].filter(g=>!conflicts.has(g.gameId));
}
async function main(){const start=Date.now(),pred=scan(path.join(A.root,'predictions')),events=read('unified-events.json',{}).events||[],items=Q.candidates(pred,events,start,F.scheduled(read,start)),health={requests:0,success:0,failed:0,captured:0,graded:0,history:0};const cached=new Map(),get=g=>request(T.BASE+T.route(g.scope)+'/summary?event='+encodeURIComponent(g.eventId||g.gameId)),request=async url=>{if(cached.has(url))return cached.get(url);if(health.requests>=150||Date.now()-start>5*60000)return null;health.requests++;const p=(async()=>{try{const x=await fetch(url,{signal:AbortSignal.timeout(9000)});if(!x.ok)throw Error('HTTP '+x.status);const j=await x.json();health.success++;return j}catch{health.failed++;return null}})();cached.set(url,p);return p};
 // Keep prior competitions eligible for grading after they leave the schedule.
 const tracked=scan(path.join(dir,'captures')),roleReport=read('workload-standard/report.json',null),providerReport=read('provider-verification/report.json',null);
 const fixtures=Object.fromEntries(F.activeScopes([...items,...tracked]).map(s=>[s,items.filter(x=>x.g.scope===s).map(x=>x.g).sort((a,b)=>ts(a.kickoff)-ts(b.kickoff))]));
 // Discover actual upcoming fixtures from existing schedule, even if no prediction was captured.
 const registry=read('soccer-registry/latest.json',null);
 const covered=new Set(require('../dashboard/soccer-competition-registry.js').validSnapshot(registry,start)?
  registry.competitions.filter(c=>['14-day','visibility-window'].includes(c.coverage)).map(c=>'soccer:'+c.id):[]);
 await Promise.all(T.scopes.filter(s=>W.profile(s).starterCount!==null&&!covered.has(s)).map(async scope=>{
  const fresh=await teamSchedule(scope,start,request);
  const ids=new Set(fresh.map(g=>g.gameId));
  fixtures[scope]=[...fresh,...fixtures[scope].filter(g=>!ids.has(g.gameId))];
 }));
 const order=Object.keys(fixtures).sort((a,b)=>scopePriority(a)-scopePriority(b)||next(a)-next(b));
 function scopePriority(s){
  if(W.profile(s).starterCount===null)return 0;
  if(!fixtures[s].length)return 4;
  if(!s.startsWith('soccer:'))return 1;
  return fixtures[s].some(g=>!tracked.some(x=>x.scope===s&&x.gameId===g.gameId&&ts(x.kickoff)===ts(g.kickoff)))?2:3;
 }
 function next(s){return Math.min(...fixtures[s].map(x=>ts(x.kickoff)))}
 for(const scope of order){
 if(Date.now()-start>5*60000)break;
 const source=sourceKey(scope);
 let raw=source?read('stabilization/results/'+source+'.json',[]).filter(x=>x.sport===source&&R.valid(x,start)):[];
 const history=load('history',scope).filter(x=>x.revision===W.REVISION),captures=load('captures',scope).filter(x=>x.revision===W.REVISION),done=new Set(load('results',scope).map(x=>x.id)),individual=W.profile(scope).starterCount===null;
 if(!individual){for(const c of captures.filter(x=>ts(x.kickoff)+2*3600000<start&&!done.has(x.id)).slice(0,3)){const j=await get(c),v=W.historical(c,j,Date.now()),r=v&&crossCheckGrade(c,W.grade(c,v,Date.now()),providerReport,Date.now());if(r&&append('results',scope,r)){health.graded++;if(r.independentWorkload){health.independentWorkloadVerified=(health.independentWorkloadVerified||0)+r.independentWorkload.checked.filter(x=>x.status==='verified').length;health.independentWorkloadConflicts=(health.independentWorkloadConflicts||0)+r.independentWorkload.checked.filter(x=>x.status==='conflict').length}}}}
 if(!individual&&fixtures[scope].length===0){const past=raw.slice().sort((a,b)=>b.start-a.start).filter(x=>!history.some(v=>v.gameId===x.id.split(':').at(-1))).slice(0,3);for(const x of past){const id=x.id.split(':').at(-1),g={scope,gameId:id,eventId:id,kickoff:new Date(x.start).toISOString(),sides:x.ids.map((id,i)=>({id,side:i?'home':'away'}))},j=await get(g),v=W.historical(g,j,Date.now());if(v&&append('history',scope,v)){history.push(v);health.history++}}}
 const work=dueFixtures(fixtures[scope],captures,start,individual?32:1);
 if(work.length&&scope.startsWith('tennis:')){
  const tour=scope.slice(7);
  const archived=F.tennisEvidence(raw,tour,read('tennis/history-recovery.json',{}),start);
  const recent=await F.recentTennis(tour,start,request,work.flatMap(g=>g.sides.map(x=>x.id)));
  raw=R.dedupe([...recent,...archived],start).filter(x=>x.start>=start-180*DAY);
 }
 for(const g of work){
 if(ts(g.kickoff)<=Date.now())continue;
 const summary=individual?null:await get(g);
 if(!individual&&!T.identity(g,summary,false))continue;
 if(!individual){const needed=new Map();for(const s of g.sides)for(const x of raw.filter(x=>R.valid(x,start)&&x.ids.includes(s.id)).sort((a,b)=>b.start-a.start).slice(0,6)){const id=x.id.split(':').at(-1);if(!history.some(v=>v.gameId===id))needed.set(id,{scope,gameId:id,eventId:id,kickoff:new Date(x.start).toISOString(),sides:x.ids.map((id,i)=>({id,side:i?'home':'away'}))})}
 for(const x of F.recentSoccer(g,summary,start))if(!history.some(v=>v.gameId===x.gameId))needed.set(x.gameId,x);
 await Promise.all([...needed.values()].slice(0,12).map(async x=>{const j=await get(x),v=W.historical(x,j,Date.now());if(v&&append('history',scope,v)){history.push(v);health.history++}}))}
 const at=Date.now(),supplement=scope==='ncaab'?collegeSupplement(g,read('ncaab/workload-history.json',null),raw,at):matchupSupplement(g,read('matchup-history/'+scope+'/'+g.gameId+'.json',null),at),c=capture(g,summary,history,raw,at,supplement,roleReport);if(c&&append('captures',scope,c))health.captured++;
 }}
 publishReport(Date.now(),health);
}
function publishReport(now,health={requests:0,success:0,failed:0,captured:0,graded:0,history:0,reportOnly:true}){const v=report(scan(path.join(dir,'captures')),scan(path.join(dir,'results')),scan(path.join(dir,'history')),read('calibration/report.json',{}),read('stabilization/release-readiness.json',{}),read('tactical-intelligence/report.json',{}),read('workload-standard/report.json',null),now,health);A.write(path.join(dir,'report.json'),v);console.log(JSON.stringify({health,groups:Object.fromEntries(Object.entries(v.groups).map(([k,x])=>[k,{fixtures:x.fixtures,workload:x.workloadFixtures,history:x.historyRecords,policy:x.policy.state,independentTests:x.independentTests}])),roleCohorts:Object.fromEntries(Object.entries(v.roleCohorts.policies).map(([k,x])=>[k,{state:x.state,train:x.train,holdout:x.holdout}]))}));return v;
}
if(require.main===module)(process.argv.includes('--report-only')?Promise.resolve().then(()=>publishReport(Date.now())):main()).catch(e=>{console.error(e);process.exitCode=1});module.exports={crossCheckGrade,validGroups,teamSchedule,dueFixtures,capture,cohort,measure,gate,report,matchupSupplement,collegeSupplement};
