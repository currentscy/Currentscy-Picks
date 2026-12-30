/* Lower-tour identity bridge: provider IDs plus repeated independently recorded results. Shadow only. */
'use strict';
const M=require('../ai-core/tennis.js'),DAY=86400000,ts=Date.parse,finite=Number.isFinite;
const BASE='https://api.livetennisapi.com/api/public/v1',SOURCE='https://www.valuebetennis.com/en/donnees.htm';
const name=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N} ]/gu,' ').trim().split(/\s+/).sort().join(' ');
const pair=ns=>ns.map(name).sort().join('|'),gender=s=>['male','men'].includes(s)?'atp':['female','women'].includes(s)?'wta':null;
const iso=t=>new Date(t).toISOString(),goodIds=a=>Array.isArray(a)&&a.length===2&&a.every(x=>typeof x==='string'&&x.length>0)&&a[0]!==a[1];
const validNames=a=>Array.isArray(a)&&a.length===2&&a.every(x=>name(x).split(' ').length>=2)&&name(a[0])!==name(a[1]);
const push=(m,k,v)=>{if(!m.has(k))m.set(k,new Set());m.get(k).add(v)};
function historyPlan(rows,prior,now){
 const month=iso(now).slice(0,7),same=prior?.month===month,calls=same?prior.callsThisMonth||0:0,last=ts(prior?.lastAttemptAt);
 if(calls>=8||finite(last)&&now-last<3*DAY||same&&[401,403,429].includes(prior?.status))return null;
 // Allocate the limited monthly budget to distinct-opponent evidence,
 // not raw match count. A capped response triggers smaller rotating queries.
 const seen=new Map(),opponents=new Map(),requests=prior?.playerRequests||{};
 const key=(g,id)=>g+'|'+id;
 for(const r of prior?.rows||[])if(['atp','wta'].includes(r.gender)&&goodIds(r.ids)&&finite(r.stamp)&&r.stamp<now-2*DAY&&r.stamp>=now-365*DAY){
  for(let i=0;i<2;i++)push(opponents,key(r.gender,r.ids[i]),r.ids[1-i]);
 }
 for(const r of rows||[])if(['challenger','itf'].includes(r.tour)&&gender(r.gender)&&goodIds(r.ids))for(const id of r.ids)if(/^\d+$/.test(id)){
  const k=key(gender(r.gender),id),n=opponents.get(k)?.size||0,old=seen.get(id),priority=n===1?0:n===0?1:2;
  const requested=ts(requests[id]);const last=finite(requested)?requested:-Infinity;
  const item={id,priority,last,n};
  if(!old||priority<old.priority)seen.set(id,item);
 }
 const cap=prior?.capped===true?20:50;
 const ids=[...seen.values()].sort((a,b)=>a.last===b.last?a.priority-b.priority||a.n-b.n||a.id.localeCompare(b.id):a.last-b.last).slice(0,cap).map(x=>x.id);
 if(!ids.length)return null;
 const from=iso(now-120*DAY).slice(0,10),to=iso(now-2*DAY).slice(0,10);
 return {month,calls:calls+1,ids,from,to,route:'/matches?status=completed&draw=singles&limit=200&from='+from+'&to='+to+ids.map(id=>'&player='+encodeURIComponent(id)).join('')};
}
function normalizeFinal(x,now,embargo=2*DAY){
 const ids=[x?.players?.p1,x?.players?.p2].map(p=>String(p?.id??'')),names=[x?.players?.p1?.name,x?.players?.p2?.name],stamp=ts(x?.scheduled_time),id=String(x?.id??''),g=gender(x?.gender);
 if(!id||!goodIds(ids)||!validNames(names)||!g||!['atp','wta','challenger','itf'].includes(x?.tour)||x.draw!=='singles'||x.status!=='completed'||x.outcome!=='completed'||![1,2].includes(x.winner)||!finite(stamp)||stamp>=now-embargo)return null;
 return {id,ids,names,stamp,gender:g,winner:x.winner-1,tour:x.tour,version:Number.isInteger(x.result_version)&&x.result_version>=1?x.result_version:1,observedAt:iso(now)};
}
function mergeHistory(prior,plan,response,now){
 const by=new Map(),bad=new Set(prior?.conflicts||[]);for(const x of prior?.rows||[])if(finite(x.stamp)&&x.stamp>=now-365*DAY)by.set(x.id,x);
 const data=response.status===200&&Array.isArray(response.body?.data)?response.body.data:null;
 for(const x of data||[]){const r=normalizeFinal(x,now);if(!r){const old=by.get(String(x?.id??''));if(old&&x?.status==='completed'&&x.outcome&&x.outcome!=='completed'&&Number.isInteger(x.result_version)&&x.result_version>=old.version)bad.add(old.id);continue}if(!r.ids.some(id=>plan.ids.includes(id)))continue;const old=by.get(r.id);
  if(old&&old.version===r.version&&(old.gender!==r.gender||old.stamp!==r.stamp||old.ids[old.winner]!==r.ids[r.winner]||old.ids.slice().sort().join('|')!==r.ids.slice().sort().join('|'))){bad.add(r.id);continue}
  if(!old||r.version>old.version)by.set(r.id,r);
 }
 const playerRequests=Object.fromEntries(Object.entries(prior?.playerRequests||{}).filter(([id,at])=>/^\d+$/.test(id)&&finite(ts(at))&&ts(at)>=now-120*DAY&&ts(at)<=now));
 for(const id of plan.ids)if(/^\d+$/.test(id))playerRequests[id]=iso(now);
 return {schemaVersion:1,playerRequests,month:plan.month,callsThisMonth:plan.calls,lastAttemptAt:iso(now),observedAt:iso(now),status:response.status,schemaValid:!!data,capped:!!data&&data.length>=200,rows:[...by.values()].filter(r=>!bad.has(r.id)).sort((a,b)=>b.stamp-a.stamp).slice(0,2000),conflicts:[...bad].slice(0,2000),complete:false};
}
function historyIndex(rows,now,lookback=365*DAY){
 const unique=new Map(),bad=new Set();
 for(const r of rows||[]){
  const g=String(r.genre||'').toLowerCase(),ids=[r.joueur1_id,r.joueur2_id].map(x=>String(x||'')),names=[r.joueur1,r.joueur2],stamp=ts(String(r.date||'').trim().replace(' ','T')+(/Z$|[+-]\d\d:\d\d$/.test(String(r.date||''))?'':'Z')),winner=ids.indexOf(String(r.vainqueur_id||'')),id=String(r.match_id||'');
  if(!['atp','wta'].includes(g)||!id||!goodIds(ids)||!validNames(names)||!finite(stamp)||stamp>=now-2*DAY||stamp<now-lookback||winner<0||!/^\d/.test(String(r.score||'').trim())||/ret|walkover|w\/o|abandon|default/i.test(r.score))continue;
  const parsed=require('../ai-core/tennis-sources.js').completedSets(String(r.score||''),winner);if(!parsed)continue;const k=g+':'+id,category=String(r.categorie||''),providerTour=/challenger|wta\s*125/i.test(category)?'challenger':/\bitf\b|\bfutures\b|\b[wm](15|25|35|50|60|75|80|100)\b/i.test(category)?'itf':null,x={id:'valuebetennis/'+k,stamp,ids:ids.map(v=>'valuebetennis:'+g+':'+v),names,winner,completed:true,exceptional:false,sets:parsed?.sets||[[],[]],stats:[{},{}],providerTour,surfaceDetail:require('../ai-core/tennis-surface.js').court(r.surface),surface:/terre|clay/i.test(r.surface)?'Clay':/dur|hard/i.test(r.surface)?'Hard':/grass|gazon/i.test(r.surface)?'Grass':null,tier:r.categorie||null,bestOf:parsed?.bestOf||null,source:SOURCE,gender:g};
  if(unique.has(k)&&JSON.stringify(unique.get(k))!==JSON.stringify(x))bad.add(k);else unique.set(k,x);
 }
 const list=[],byPair=new Map(),byPlayer=new Map(),byName=new Map();
 for(const [k,r] of unique){if(bad.has(k))continue;list.push(r);const pk=r.gender+'|'+pair(r.names);if(!byPair.has(pk))byPair.set(pk,[]);byPair.get(pk).push(r);for(let i=0;i<2;i++){const id=r.ids[i];push(byName,r.gender+'|'+name(r.names[i]),id);if(!byPlayer.has(id))byPlayer.set(id,[]);byPlayer.get(id).push(r)}}
 return {list,byPair,byPlayer,byName};
}
function bridge(index,finals,now,diagnostics=null){
 const forward=new Map(),reverse=new Map(),anchors=new Map(),matches=new Map(),bad=new Set(),counts={sourceRows:0,invalid:0,embargoed:0,noPairDate:0,ambiguousPairDate:0,winnerConflict:0,corroborated:0,duplicateHistoryMatches:0,oneAnchorPlayers:0,verifiedPlayers:0,ambiguousPlayers:0};
 // A provider match identifier may not point to two different opponents,
 // results or dates. Quarantine both conflicting variants before identity linking.
 const providerMatches=new Map(),providerConflicts=new Set();
 for(const r of finals||[]){
  if(!r?.id||!goodIds(r.ids)||!validNames(r.names)||!['atp','wta'].includes(r.gender)||![0,1].includes(r.winner)||!finite(r.stamp)||r.stamp>=now-2*DAY||!(ts(r.observedAt)<=now)||ts(r.observedAt)<r.stamp)continue;
  const identity=JSON.stringify([r.gender,r.stamp,r.ids.map((id,i)=>[id,name(r.names[i])]).sort((a,b)=>a[0].localeCompare(b[0])),r.ids[r.winner]]);
  const old=providerMatches.get(r.id);
  if(old&&old!==identity)providerConflicts.add(r.id);else if(!old)providerMatches.set(r.id,identity);
 }
 counts.providerIdConflicts=providerConflicts.size;
 for(const r of finals||[]){
  counts.sourceRows++;if(providerConflicts.has(r?.id)){counts.invalid++;continue}
  if(!r?.id||!goodIds(r.ids)||!validNames(r.names)||!['atp','wta'].includes(r.gender)||![0,1].includes(r.winner)||!finite(r.stamp)||!(ts(r.observedAt)<=now)||ts(r.observedAt)<r.stamp){counts.invalid++;continue}
  if(r.stamp>=now-2*DAY){counts.embargoed++;continue}
  const options=(index.byPair.get(r.gender+'|'+pair(r.names))||[]).filter(x=>Math.abs(x.stamp-r.stamp)<DAY);
  if(!options.length){counts.noPairDate++;continue}if(options.length!==1){counts.ambiguousPairDate++;continue}const x=options[0];if(name(x.names[x.winner])!==name(r.names[r.winner])){counts.winnerConflict++;continue}counts.corroborated++;if(matches.has(x.id)&&matches.get(x.id)!==r.id)bad.add(x.id);else matches.set(x.id,r.id);
  for(let i=0;i<2;i++){const j=x.names.findIndex(n=>name(n)===name(r.names[i]));if(j<0||index.byName.get(r.gender+'|'+name(r.names[i]))?.size!==1)continue;const pid=r.gender+':'+r.ids[i],sid=x.ids[j],k=pid+'|'+sid;push(forward,pid,sid);push(reverse,sid,pid);const a=anchors.get(k)||{pid,sid,proof:new Map()};a.proof.set(x.id,{providerMatchId:r.id,historyMatchId:x.id,opponent:x.ids[1-j],stamp:r.stamp,source:r.source||'live-tennis-history',corroboration:r.proof||null});anchors.set(k,a)}
 }
 const linked=new Map();for(const a of anchors.values()){const proofs=[...a.proof.values()].filter(x=>!bad.has(x.historyMatchId));if(proofs.length>=2&&new Set(proofs.map(x=>x.opponent)).size>=2&&new Set(proofs.map(x=>x.providerMatchId)).size>=2&&forward.get(a.pid).size===1&&reverse.get(a.sid).size===1)linked.set(a.pid,{historyId:a.sid,proofs:proofs.slice(0,5)})}
 counts.duplicateHistoryMatches=bad.size;counts.verifiedPlayers=linked.size;const progress={};for(const a of anchors.values()){const proofs=[...a.proof.values()].filter(x=>!bad.has(x.historyMatchId)),n=new Set(proofs.map(x=>x.opponent)).size,ambiguous=forward.get(a.pid).size!==1||reverse.get(a.sid).size!==1;const old=progress[a.pid];progress[a.pid]={distinctOpponents:Math.max(n,old?.distinctOpponents||0),ambiguous:ambiguous||!!old?.ambiguous};}counts.oneAnchorPlayers=Object.values(progress).filter(x=>x.distinctOpponents===1&&!x.ambiguous).length;counts.ambiguousPlayers=Object.values(progress).filter(x=>x.ambiguous).length;if(diagnostics)Object.assign(diagnostics,counts,{progress});
 return linked;
}
// Only transfer measured rates after unique pair/date, winner and full score agreement.
function enrichStats(index,evidence,now){
 const counts={archiveCandidates:0,citoCandidates:0,matched:0,conflicting:0,unmatched:0},proposals=new Map(),bad=new Set(),used=new Map();
 const keys=require('../ai-core/tennis-serve-return.js').KEYS;
 const valid=v=>finite(v)&&v>=0&&v<=1;
 const clean=s=>Object.fromEntries(keys.filter(k=>valid(s?.[k])).map(k=>[k,s[k]]));
 const score=(sets,w)=>Array.isArray(sets)&&sets.length===2&&sets.every(a=>Array.isArray(a)&&a.length>=2)&&sets[0].length===sets[1].length&&sets.every(a=>a.every(Number.isInteger))?JSON.stringify([sets[w],sets[1-w]]):null;
 const accept=(x,stats,at,sourceId)=>{
  if(!sourceId||!goodIds(x.ids)||!validNames(x.names)||!['atp','wta'].includes(x.gender)||![0,1].includes(x.winner)||!finite(x.stamp)||x.stamp>=now-2*DAY||x.stamp<now-120*DAY||!finite(ts(at))||ts(at)<x.stamp||ts(at)>now){counts.unmatched++;return}
  const opts=(index.byPair.get(x.gender+'|'+pair(x.names))||[]).filter(m=>Math.abs(m.stamp-x.stamp)<DAY);
  if(opts.length!==1){counts.unmatched++;return}
  const m=opts[0],s=score(x.sets,x.winner);
  if(!s||s!==score(m.sets,m.winner)||name(x.names[x.winner])!==name(m.names[m.winner])||x.surface&&m.surface&&x.surface!==m.surface){counts.unmatched++;return}
  if(m.names.some((n,i)=>index.byName.get(m.gender+'|'+name(n))?.size!==1||!index.byName.get(m.gender+'|'+name(n))?.has(m.ids[i]))){counts.unmatched++;return}
  const values=m.names.map(n=>clean(stats?.[x.names.findIndex(k=>name(k)===name(n))]));
  if(!values.every(v=>Object.keys(v).length)){counts.unmatched++;return}
  const previous=used.get(sourceId);if(previous&&previous!==m.id){bad.add(previous);bad.add(m.id);return}used.set(sourceId,m.id);
  const old=proposals.get(m.id);
  if(old&&old.stats.some((v,i)=>Object.keys(v).some(k=>valid(values[i][k])&&Math.abs(v[k]-values[i][k])>.03))){bad.add(m.id);return}
  proposals.set(m.id,{row:m,stats:old?values.map((v,i)=>({...old.stats[i],...v})):values});
 };
 const archive=evidence?.archive,archiveBad=new Set(archive?.conflicts||[]),primary=new Map(),duplicate=new Set();
 for(const x of evidence?.primary||[]){if(!x?.id||!x.completed||x.exceptional)continue;if(primary.has(x.id)&&JSON.stringify([primary.get(x.id).ids,primary.get(x.id).stamp,primary.get(x.id).winner,primary.get(x.id).sets])!==JSON.stringify([x.ids,x.stamp,x.winner,x.sets]))duplicate.add(x.id);else primary.set(x.id,x)}
 for(const [id,a] of Object.entries(archive?.matches||{})){
  counts.archiveCandidates++;const x=primary.get(id),g=id.match(/^tennis\/(atp|wta):/)?.[1];
  if(archiveBad.has(id)||duplicate.has(id)||!g||!x||a.id!==id||a.stamp!==x.stamp||a.winner!==x.winner||!goodIds(a.ids)||!a.ids.every((v,i)=>v===x.ids[i])||!String(x.source||'').startsWith('https://site.api.espn.com/apis/site/v2/sports/tennis/'+g+'/')){counts.unmatched++;continue}
  accept({...x,gender:g},a.stats,a.observedAt,a.sourceMatchId);
 }
 const cito=evidence?.cito,citoBad=new Set(cito?.conflicts||[]);
 for(const x of cito?.rows||[]){if(!x.measured)continue;counts.citoCandidates++;if(citoBad.has(x.id)||x.statsConflict){counts.unmatched++;continue}accept({...x,sets:x.measured.sets,surface:x.measured.surface},x.measured.stats,x.measured.observedAt,x.id)}
 for(const [id,p] of proposals){if(bad.has(id))continue;p.row.stats=p.stats;counts.matched++}
 counts.conflicting=bad.size;return counts;
}
function report(secondary,fixtures,source,prior,now,select=null,statsEvidence=null){
 const index=historyIndex(secondary,now),statsCoverage=enrichStats(index,statsEvidence,now),identityDiagnostics={},links=bridge(index,source?.rows,now,identityDiagnostics),old=Array.isArray(prior?.forecasts)?prior.forecasts:[],forecasts=old.slice(),seen=new Set(old.map(p=>p.matchId)),coverage=[];
 if(statsEvidence?.apiTennis)statsCoverage.apiTennis=require('./tennis-provider-integration.cjs').applyApiTennis(index.list,statsEvidence.apiTennis,now);
 for(const f of fixtures||[]){
  const stamp=ts(f.providerStart),at=ts(f.observedAt),g=gender(f.providerGender),pid=f.providerPlayerIds,matchId='live-tennis:'+f.sourceMatchId;
  if(!['itf','challenger'].includes(f.providerTour)||!f.sourceMatchId||!g||!goodIds(pid)||!validNames(f.playerNames)||!finite(stamp)||stamp<=now||!finite(at)||at>now||now-at>6*3600000||at>=stamp)continue;
  const a=pid.map(id=>links.get(g+':'+id)),row={matchId,fixtureId:f.id,tour:f.tour,providerTour:f.providerTour,providerGender:g,providerIds:pid.slice(),surface:f.surface||null,stamp,linkedPlayers:a.filter(Boolean).length,modelEligible:false};
  row.anchorProgress=pid.map(id=>identityDiagnostics.progress[g+':'+id]||{distinctOpponents:0,ambiguous:false});coverage.push(row);if(a.some(x=>!x)){row.state='awaiting-independent-identity-anchors';continue}
  const ids=a.map(x=>x.historyId);if(!goodIds(ids)||ids.some((id,i)=>index.byName.get(g+'|'+name(f.playerNames[i]))?.size!==1||!index.byName.get(g+'|'+name(f.playerNames[i]))?.has(id))){row.state='identity-conflict';continue}
  const direct=ids.flatMap(id=>index.byPlayer.get(id)||[]),opps=new Set(direct.flatMap(r=>r.ids)),pool=new Map();for(const id of opps)for(const r of index.byPlayer.get(id)||[])pool.set(r.id,r);
  row.historySamples=ids.map(id=>(index.byPlayer.get(id)||[]).length);row.measuredSamples=ids.map(id=>(index.byPlayer.get(id)||[]).filter(m=>Object.keys(m.stats[m.ids.indexOf(id)]||{}).length>=3).length);row.identityProof=a;row.profiles=require('./itf-phase-readiness.cjs').profiles(ids,index.byPlayer,stamp,now,f.surface);row.state='verified-history-linked';
  if(seen.has(matchId)){const saved=forecasts.find(p=>p.matchId===matchId);const exact=saved?.target?.stamp===stamp&&saved.target.providerGender===g&&saved.target.providerIds?.length===2&&pid.every((id,i)=>id===saved.target.providerIds[i]);row.state=!exact?'frozen-fixture-changed':saved.shadowOnly?'shadow-forecast-frozen':'production-forecast-frozen';row.modelEligible=!!exact&&saved.shadowOnly===false&&[0,1].includes(saved.winner)&&finite(ts(saved.asOf))&&ts(saved.asOf)<stamp&&ts(saved.asOf)<=now;row.modelCoverage=exact?saved.coverage??null:null;continue}
  const capture=Date.now();if(capture>=stamp||capture<now)continue;
  const target={id:matchId,stamp,ids,names:f.playerNames,providerIds:pid,providerGender:g,providerTour:f.providerTour,sourceMatchId:String(f.sourceMatchId),surface:f.surface||null,bestOf:[3,5].includes(f.bestOf)?f.bestOf:null,tier:f.tier||null,tournament:f.tournament||null,source:f.sourceURL||BASE+'/matches/'+f.sourceMatchId,tourVerified:g,completed:false,exceptional:false};
  const p=M.build(target,[...pool.values()],capture,null,2*DAY);
  if(p.winner===null||Date.now()>=stamp){row.state='insufficient-model-evidence';row.modelCoverage=p.coverage;row.blockers=[!p.summaries.every(s=>s.n>=10)?'insufficient-player-history':null,p.coverage<50?'coverage-below-50':null,!p.features.some(f=>f.label==='Court surface'||f.label==='Serve and return')?'missing-surface-or-serve':null,!finite(p.score)||Math.abs(p.score)<.08?'insufficient-model-edge':null].filter(Boolean);continue}
  const surfaceChallenger=require('../ai-core/tennis-surface.js').challenge(target,[...pool.values()],capture,p,2*DAY);
  const chosen=select?select(target,p,[...pool.values()],capture):p;if(Date.now()>=stamp)continue;
  // The selection callback may abstain, but cannot change fixture identity or capture time.
  if(!chosen||![0,1].includes(chosen.winner)||chosen.matchId!==matchId||chosen.target?.id!==matchId||chosen.target?.stamp!==stamp||!goodIds(chosen.target?.ids)||!ids.every((v,i)=>v===chosen.target.ids[i])||!goodIds(chosen.target?.providerIds)||!pid.every((v,i)=>v===chosen.target.providerIds[i])||chosen.target.providerGender!==g||chosen.target.providerTour!==f.providerTour||ts(chosen.asOf)!==capture){row.state='selection-abstained';row.blockers=['selection-abstained-or-fixture-mismatch'];continue}
  forecasts.push({...chosen,identityProof:a,shadowOnly:!select,surfaceChallenger});seen.add(matchId);row.state=select?'production-forecast-frozen':'shadow-forecast-frozen';row.modelEligible=!!select;row.modelCoverage=p.coverage;
 }
 const {progress,...diagnosticCounts}=identityDiagnostics;return {schemaVersion:1,version:'lower-tour-identity-v1',observedAt:iso(now),sourceRows:source?.rows?.length||0,verifiedPlayerLinks:links.size,identityDiagnostics:diagnosticCounts,statsCoverage,coverage,forecasts,productionChanged:forecasts.some(p=>!p.shadowOnly),calibrated:false,limitations:'Two distinct cross-source opponent/result anchors required; same-provider IDs retained; no name-only promotion, no invented statistics. Forecasts require verified identities; lower-tour results are graded separately.'};
}
module.exports={historyPlan,normalizeFinal,mergeHistory,historyIndex,enrichStats,bridge,report};

