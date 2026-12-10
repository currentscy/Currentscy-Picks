const fs=require('node:fs'),finite=Number.isFinite,ts=Date.parse,norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const blocked=s=>/\b(out|inactive|injured reserve|ir|pup|suspended|doubtful|questionable|will not play|ruled out|game.time.decision|limited|did not practice)\b/i.test(String(s||''));
const slots={lt:'LT',lefttackle:'LT',lg:'LG',leftguard:'LG',c:'C',center:'C',rg:'RG',rightguard:'RG',rt:'RT',righttackle:'RT',ot:'OT',offensivetackle:'OT',og:'OG',offensiveguard:'OG',ol:'OL',offensiveline:'OL',le:'LE',lde:'LE',leftdefensiveend:'LE',re:'RE',rde:'RE',rightdefensiveend:'RE',de:'DE',defensiveend:'DE',edge:'EDGE',edgerusher:'EDGE',dt:'DT',ldt:'LDT',rdt:'RDT',leftdefensivetackle:'LDT',rightdefensivetackle:'RDT',defensivetackle:'DT',nt:'NT',nosetackle:'NT',lolb:'LOLB',rolb:'ROLB',leftoutsidelinebacker:'LOLB',rightoutsidelinebacker:'ROLB',lwr:'LWR',leftwidereceiver:'LWR',rwr:'RWR',rightwidereceiver:'RWR',swr:'SWR',slotwidereceiver:'SWR',slotreceiver:'SWR',wr:'WR',widereceiver:'WR',wr1:'WR',wr2:'WR',wr3:'WR',te:'TE',tightend:'TE',rb:'RB',runningback:'RB',hb:'RB',fb:'RB',fullback:'RB',lcb:'LCB',leftcornerback:'LCB',rcb:'RCB',rightcornerback:'RCB',nb:'NB',nickel:'NB',nickelback:'NB',slotcornerback:'NB',scb:'NB',cb:'CB',cornerback:'CB',fs:'FS',freesafety:'FS',ss:'SS',strongsafety:'SS',s:'S',safety:'S',ilb:'LB',mlb:'LB',olb:'LB',lb:'LB',linebacker:'LB',middlelinebacker:'LB',insidelinebacker:'LB',outsidelinebacker:'LB'};
function depth(payload){const out=new Map(),seen=new WeakSet();function walk(x,ctx=null,level=0){if(!x||typeof x!=='object'||level>15||seen.has(x))return;seen.add(x);if(Array.isArray(x)){for(const y of x.slice(0,180))walk(y,ctx,level+1);return}const s=[x.position?.abbreviation,x.position?.name,x.position?.displayName,x.positionGroup?.abbreviation,x.abbreviation,x.displayName,x.name].map(k=>slots[norm(k)]).find(Boolean)||ctx;
 const add=(row,i)=>{const a=row.athlete||row.player||row,rank=Number(row.rank??row.depth??row.depthOrder??row.order??(i===null?NaN:i+1));if(!s||!a.id||!Number.isInteger(rank)||rank<1||rank>4)return;const id=String(a.id),key=id+':'+s,p={id,name:String(a.displayName||a.fullName||''),slot:s,rank};if(p.name&&(!out.has(key)||out.get(key).rank>rank))out.set(key,p)};if(x.athlete||x.player)add(x,null);if(Array.isArray(x.athletes))x.athletes.forEach(add);for(const [k,y] of Object.entries(x))if(!['athlete','player','athletes'].includes(k)&&y&&typeof y==='object')walk(y,slots[norm(k)]||s,level+1)}walk(payload);return [...out.values()]}
function inactive(summary,id){const out=[];for(const g of summary?.inactivePlayers||[]){if(String(g.team?.id||g.teamId)!==String(id))continue;for(const x of g.athletes||g.players||[]){const a=x.athlete||x.player||x;if(a.id)out.push({id:String(a.id),name:String(a.displayName||a.fullName||''),status:'Inactive',source:'ESPN game inactive list'})}}return out}
function lineup(summary,id){const out=[];for(const g of summary?.boxscore?.players||[]){if(String(g.team?.id)!==String(id))continue;for(const s of g.statistics||[])for(const x of s.athletes||[])if(x.starter===true&&x.athlete?.id)out.push(String(x.athlete.id))}return [...new Set(out)]}
function allowed(p,rows){return !rows.some(x=>((x.id&&String(x.id)===String(p.id))||(x.name&&norm(x.name)===norm(p.name)))&&blocked(x.status))}
function frontMatchup(own,opp,evidence){
 if(!own?.reported||!opp?.reported)return null;
 const ol=['LT','LG','C','RG','RT','OT','OG','OL'],dl=['LE','RE','DE','EDGE','DT','LDT','RDT','NT','LOLB','ROLB','LB'];
 const absent=s=>/\b(out|inactive|injured reserve|ir|pup|suspended|ruled out|will not play)\b/i.test(String(s||''));
 function group(side,slots,profiles){
  const out=[];
  for(const slot of slots){
   const depth=(side.defensiveDepth||[]).filter(x=>x.slot===slot).sort((a,b)=>a.rank-b.rank);
   const state=d=>(side.players||[]).find(x=>x.id&&String(x.id)===String(d.id)||x.name&&norm(x.name)===norm(d.name))?.status||'not listed';
   const available=depth.filter(d=>!absent(state(d)));
   if(!available.length)continue;
   const rank=available[0].rank;
   for(const d of available.filter(d=>d.rank===rank)){
    const p=profiles?.[d.id],status=state(d),prior=depth.filter(x=>x.rank<rank),replacement=rank>1&&prior.length>0&&prior.every(x=>absent(state(x)));
    const profile=p?{rushGames:p.rushGames,pressures:p.pressures??null,pressuresGames:p.pressuresGames??0,sacks:p.sacks??null,sacksGames:p.sacksGames??0,qbHits:p.qbHits??null,hurries:p.hurries??null,recentSnapGames:p.recentSnapGames,recentOffenseShare:p.recentOffenseShare??null,recentDefenseShare:p.recentDefenseShare??null,onFieldAssociation:(ol.includes(slot)?p.offensePresence:p.defensePresence)||null,runTacklePlays:p.runTacklePlays??null,nonPositiveRunTacklePlays:p.nonPositiveRunTacklePlays??null,runTackleGames:p.runTackleGames??null,missedTackleRate:p.missedTackleRate||null}:null;
    out.push({...d,status,availability:blocked(status)?'uncertain':'not ruled out',replacement,lineup:side.starters?.includes(d.id)?'reported starter':'depth chart only',profile});
   }
  }return out;
 }
 const blockers=group(own,ol,evidence?.own?.frontProfiles),rushers=group(opp,dl,evidence?.opponent?.frontProfiles);
 if(!blockers.length&&!rushers.length)return null;
 // Pair only explicit opposite-side front roles. Interior positions indicate possible
 // matchups; stunts, blitzes and protection calls can alter them.
 const lanes={LT:['RE','ROLB','DE','EDGE'],RT:['LE','LOLB','DE','EDGE'],LG:['RDT','DT','NT'],RG:['LDT','DT','NT'],C:['NT','DT','LDT','RDT']};
 const pairs=blockers.filter(b=>lanes[b.slot]).map(b=>({blockerId:b.id,slot:b.slot,rusherIds:[...new Set(rushers.filter(d=>lanes[b.slot].includes(d.slot)).map(d=>d.id))]}));
 return {status:'projected_front_roles',blockers,rushers,pairs,scope:'Depth-chart candidates and recent snap participation; not confirmed blocking assignments or pass-block grades',individualBlockingEfficiency:null,exactAssignments:false};
}
// Project five unique available line slots; unclear injuries suppress numeric effects.
function offensiveLine(own,evidence,now=Date.now(),kickoff){
 const at=ts(own?.statusFetchedAt),observed=ts(evidence?.observedAt),start=ts(kickoff);
 if(!own?.reported||!Array.isArray(own.defensiveDepth)||!finite(at)||at>now||now-at>3600000||!finite(observed)||observed>now||now-observed>=72*3600000||!finite(start)||at>=start||observed>=start)return null;
 const slots=['LT','LG','C','RG','RT'],absent=s=>/\b(out|inactive|injured reserve|ir|pup|suspended|ruled out|will not play)\b/i.test(String(s||''));
 const state=d=>{const rows=(own.players||[]).filter(x=>x.id?String(x.id)===String(d.id):x.name&&norm(x.name)===norm(d.name));return rows.find(x=>absent(x.status))?.status||rows.find(x=>blocked(x.status)||x.questionableThisWeek)?.status||rows[0]?.status||'not listed'};
 const projected=[],changes=[];
 for(const slot of slots){
  const depth=own.defensiveDepth.filter(x=>x.slot===slot).sort((a,b)=>a.rank-b.rank),available=depth.filter(d=>!absent(state(d))),first=available[0];
  if(!first||available.filter(d=>d.rank===first.rank).length!==1||!first.id||!allowed(first,own.players||[])||(own.players||[]).some(x=>(x.id?String(x.id)===String(first.id):x.name&&norm(x.name)===norm(first.name))&&x.questionableThisWeek)||blocked(state(first)))return {status:'unresolved_line',reason:'Missing, ambiguous or uncertain projected line slot: '+slot,scope:'Depth chart only; no numerical adjustment'};
  if(first.rank>1){const above=depth.filter(d=>d.rank<first.rank);if(!above.length||!above.every(d=>absent(state(d))))return {status:'unresolved_line',reason:'Unverified replacement at '+slot};changes.push({slot,out:above.map(d=>({id:String(d.id),name:d.name,status:state(d)})),replacement:String(first.id)})}
  projected.push({id:String(first.id),name:first.name,slot,rank:first.rank,status:state(first),lineup:own.starters?.includes(String(first.id))?'reported starter':'projected depth role'});
 }
 if(new Set(projected.map(d=>d.id)).size!==5)return {status:'unresolved_line',reason:'Repeated projected blocker across slots'};
 const data=evidence?.own?.offensiveLine;
 return {status:'projected_five',projected,changes,observedAt:evidence.observedAt,personnelObservedAt:own.statusFetchedAt,games:Array.isArray(data?.games)?data.games:[],source:data?.source||null,scope:'Projected starters and game-level snap overlap, not simultaneous unit snaps, individual pass-block grades or exact assignments'};
}
function personnelImpact(p,opp,evidence,now=Date.now(),kickoff){
 const receiving=['recYds','receptions'].includes(p.metric),passing=['passYds','passCmp'].includes(p.metric),rushing=p.metric==='rushYds';
 if(!receiving&&!passing&&!rushing||!opp?.reported||!Array.isArray(opp.defensiveDepth)||!opp.defensiveDepth.length||!finite(ts(opp.statusFetchedAt))||ts(opp.statusFetchedAt)>now||now-ts(opp.statusFetchedAt)>3600000||ts(opp.statusFetchedAt)>=ts(kickoff)||!finite(ts(kickoff)))return null;
 const data=evidence?.opponent;if(!data||!finite(ts(evidence.observedAt))||ts(evidence.observedAt)>now||now-ts(evidence.observedAt)>=72*3600000||ts(evidence.observedAt)>=ts(kickoff))return null;
 const secondary=['LCB','RCB','NB','CB','FS','SS','S'],front=['LE','RE','DE','EDGE','DT','LDT','RDT','NT','LOLB','ROLB'],lb=['LB'];
 const relevant=receiving?[...secondary,...lb]:rushing?[...front,...lb,...secondary.filter(x=>['FS','SS','S'].includes(x))]:[...secondary,...front,...lb];
 const absent=s=>/\b(out|inactive|injured reserve|ir|pup|suspended|ruled out|will not play)\b/i.test(String(s||''));
 const state=d=>{const rows=(opp.players||[]).filter(x=>x.id?String(x.id)===String(d.id):x.name&&norm(x.name)===norm(d.name));return rows.find(x=>absent(x.status))||rows.find(x=>blocked(x.status))||rows[0]||{status:'not listed'}};
 const workload=d=>data.defensiveWorkload?.[String(d.id)]||null;
 const profile=d=>{
  const w=workload(d),c=(data.defenders||[]).find(x=>String(x.id)===String(d.id))?.windows?.season,f=data.frontProfiles?.[String(d.id)];
  return {id:String(d.id),name:d.name,slot:d.slot,rank:d.rank,status:state(d).status,availability:absent(state(d).status)?'out':blocked(state(d).status)?'uncertain':'not ruled out',lineup:opp.starters?.includes(String(d.id))?'reported starter':'depth chart',workload:w?{recentGamesObserved:w.recentGamesObserved,recentGamesEligible:w.recentGamesEligible,recentMeanShare:w.recentMeanShare,recentMeanSnaps:w.recentMeanSnaps,last2Share:w.last2Share,previous3Share:w.previous3Share,shareChange:w.shareChange??null,snapsLast14Days:w.snapsLast14Days,daysSinceTeamGame:w.daysSinceTeamGame,daysSinceLastObservedDefensiveSnap:w.daysSinceLastObservedDefensiveSnap}:null,coverage:c?.sampleAdequate?{targets:c.targets,games:c.games,yardsPerTarget:c.yardsPerTarget,completionRate:c.completionRate}:null,front:f?{pressures:f.pressures??null,pressuresGames:f.pressuresGames??0,sacks:f.sacks??null,defenseSnaps:f.defenseSnaps??null,pressuresPer100DefenseSnaps:f.pressuresPer100DefenseSnaps||null,missedTackleRate:f.missedTackleRate||null}:null};
 };
 const changes=new Map(),rotation=new Map();
 for(const slot of relevant){
  const depth=opp.defensiveDepth.filter(x=>x.slot===slot).sort((a,b)=>a.rank-b.rank);
  if(!depth.length)continue;
  const starters=depth.filter(d=>d.rank===1);
  for(const d of starters){
   const original=profile(d);if(original.availability==='not ruled out')continue;
   const candidates=depth.filter(x=>x.rank>1&&!absent(state(x).status)),rank=candidates[0]?.rank;
   const replacements=candidates.filter(x=>x.rank===rank).map(profile),confirmedOut=original.availability==='out';
   const replacement=confirmedOut&&replacements.length===1&&replacements[0].availability==='not ruled out'&&starters.length===1?replacements[0]:null;
   const prior=changes.get(original.id);
   if(!prior||!prior.replacement&&replacement)changes.set(original.id,{original,replacement,alternatives:replacements.map(x=>({id:x.id,name:x.name,status:x.status})),confirmedOut,observedAt:opp.statusFetchedAt,coverageDelta:replacement&&original.coverage&&replacement.coverage?{yardsPerTarget:replacement.coverage.yardsPerTarget-original.coverage.yardsPerTarget,completionRate:replacement.coverage.completionRate-original.coverage.completionRate,scope:'Same season individual charting; not matchup-adjusted'}:null,pressureDelta:replacement&&finite(replacement.front?.pressuresPer100DefenseSnaps?.value)&&finite(original.front?.pressuresPer100DefenseSnaps?.value)?{per100DefenseSnaps:replacement.front.pressuresPer100DefenseSnaps.value-original.front.pressuresPer100DefenseSnaps.value,scope:'All defensive snaps, not pass-rush win rate'}:null});
  }
  for(const d of depth.filter(x=>!absent(state(x).status))){
   const w=workload(d);if(!w||!finite(w.recentMeanShare)||w.recentGamesObserved<3||w.recentMeanShare<.1)continue;
   if(!rotation.has(String(d.id)))rotation.set(String(d.id),profile(d));
  }
 }
 const changesList=[...changes.values()].sort((a,b)=>(b.original.workload?.recentMeanShare??-1)-(a.original.workload?.recentMeanShare??-1));
 const rot=[...rotation.values()].sort((a,b)=>b.workload.recentMeanShare-a.workload.recentMeanShare).slice(0,6);
 // Only one directly relevant confirmed-out player with prior high-share evidence.
 // Never sum overlapping team outcome contrasts or use questionable as absent.
 const qualified=changesList.filter(x=>x.confirmedOut&&x.original.workload?.recentGamesObserved>=3&&x.original.workload.recentMeanShare>=.5).flatMap(x=>{const m=data.defensiveWorkload?.[x.original.id]?.teamOutcomeContrast?.metrics?.[p.metric];return m?[{defenderId:x.original.id,defenderName:x.original.name,...m}]:[]});
 return {scope:'Pregame injury and depth evidence; projected replacements, observed snap workload, no measured fatigue or causal attribution',observedAt:opp.statusFetchedAt,evidenceObservedAt:evidence.observedAt,changes:changesList.slice(0,8),rotation:rot,contrast:qualified[0]||null};
}
function aggregate(rows){const groups=new Map();for(const x of rows){const id=String(x.defenderId),a=groups.get(id)||{defenderId:id,targets:0,completions:0,yards:0,games:new Set(),sources:new Set()};a.targets++;a.completions+=Number(x.complete);a.yards+=x.yards;a.games.add(String(x.gameId));a.sources.add(x.source);groups.set(id,a)}return [...groups.values()].map(x=>({...x,games:x.games.size,sources:[...x.sources],yardsPerTarget:x.yards/x.targets,status:'provider_charted_historical'}))}
function projected(p,own,opp,tactics,exact=[]){if(!['WR','TE','RB','FB'].includes(p.position)||!['recYds','receptions'].includes(p.metric))return null;
 if(!own?.depthVerified||!opp?.reported||!opp?.defensiveDepth?.length)return {status:'unavailable',reason:'Defensive depth or injury report missing',candidates:[],historical:[]};
 const aligns=[...new Set((own.defensiveDepth||[]).filter(x=>x.id===String(p.playerId)&&['LWR','RWR','SWR'].includes(x.slot)).map(x=>x.slot))],explicit=aligns.length===1?aligns[0]:null,desired=explicit==='LWR'?['RCB','CB']:explicit==='RWR'?['LCB','CB']:explicit==='SWR'?['NB','CB','S']:p.position==='WR'?['LCB','RCB','CB','NB']:['LB','SS','FS','S','NB'];
 const cov=tactics?.opponent?.coverage,profiles=tactics?.opponent?.defenders||[],events=tactics?.own?.observedDefenderEvents?.[String(p.playerId)]||[],absence=x=>(opp.players||[]).some(v=>(v.id?String(v.id)===String(x.id):v.name&&norm(v.name)===norm(x.name))&&/\b(out|inactive|injured reserve|ir|pup|suspended|ruled out|will not play)\b/i.test(v.status)),available=opp.defensiveDepth.filter(x=>desired.includes(x.slot)&&!absence(x)),chosen=new Map();
 for(const s of desired){const rows=available.filter(x=>x.slot===s).sort((a,b)=>a.rank-b.rank);if(!rows.length)continue;for(const x of rows.filter(x=>x.rank===rows[0].rank)){const prev=chosen.get(x.id);if(!prev||x.rank<prev.rank)chosen.set(x.id,x)}}
 const candidates=[...chosen.values()].map(d=>{const profile=profiles.find(x=>String(x.id)===d.id),event=events.find(x=>String(x.defenderId)===d.id);const valid=profile&&finite(profile.yardsPerTarget)&&finite(profile.targets)&&profile.targets>0;return {...d,availability:allowed(d,opp.players||[])?'not ruled out':'uncertain',profile:valid?{games:profile.games,targets:profile.targets,yards:profile.yards??null,yardsPerTarget:profile.yardsPerTarget,completions:profile.completions,completionRate:finite(profile.completionRate)?profile.completionRate:finite(profile.completions)?profile.completions/profile.targets:null,profileWindow:profile.profileWindow||'last5',sampleAdequate:profile.sampleAdequate??(profile.games>=3&&profile.targets>=8),windows:profile.windows||null,source:profile.source||'PFR defensive charting via nflverse'}:null,profileStatus:valid?(profile.sampleAdequate??(profile.games>=3&&profile.targets>=8)?'adequate_sample':'limited_sample'):'missing_charted_profile',observedEvents:event?.events||0,lineup:opp.starters?.includes(d.id)?'reported starter':'depth chart only'}}).sort((a,b)=>a.rank-b.rank||desired.indexOf(a.slot)-desired.indexOf(b.slot)).slice(0,6),ids=new Set(candidates.map(x=>x.id));
 return {status:candidates.length?'projected_not_confirmed':'unavailable',alignment:explicit||'unknown',alignmentSource:explicit?'ESPN depth-chart alignment; not measured snap frequency':null,scheme:cov?{season:cov.season,currentSeason:cov.currentSeason===true,coach:cov.coach||null,shells:cov.shells,scope:'team/coordinator context only'}:null,candidates,historical:aggregate(exact.filter(x=>String(x.receiverId)===String(p.playerId)&&ids.has(String(x.defenderId)))),observedEvents:events.filter(x=>ids.has(String(x.defenderId))),reason:'Depth role candidates; no confirmed upcoming assignment or individual probability'}}
function validateFeed(data,now=Date.now()){if(data?.schemaVersion!==1||data.licenseAllowsPublication!==true||typeof data.provider!=='string'||!data.provider.trim()||!finite(ts(data.generatedAt))||ts(data.generatedAt)>now||!Array.isArray(data.assignments))return [];const seen=new Map();for(const x of data.assignments){if(!x||x.assignmentType!=='primary_target_coverage'||!['gameId','playId','receiverId','defenderId','offenseTeamId','defenseTeamId'].every(k=>/^\d+$/.test(String(x[k]||'')))||String(x.receiverId)===String(x.defenderId)||String(x.offenseTeamId)===String(x.defenseTeamId)||!finite(ts(x.kickoff))||!finite(ts(x.observedAt))||ts(x.kickoff)>=ts(x.observedAt)||ts(x.observedAt)>now||ts(x.observedAt)>ts(data.generatedAt)||!/^https:\/\//.test(x.source||'')||typeof x.complete!=='boolean'||!finite(x.yards)||!x.complete&&x.yards!==0)continue;const key=x.gameId+':'+x.playId;if(seen.has(key))seen.set(key,null);else seen.set(key,{...x,provider:data.provider})}return [...seen.values()].filter(Boolean)}
async function loadExact(now,fetchSummary){const file=process.env.COVERAGE_ASSIGNMENTS_FILE;if(!file)return {status:'not_configured',rows:[]};let rows;try{rows=validateFeed(JSON.parse(fs.readFileSync(file,'utf8')),now)}catch{return {status:'invalid_export',rows:[]}}const games=new Map(),out=[];for(const x of rows){if(!games.has(x.gameId))games.set(x.gameId,await fetchSummary(x.gameId));const j=games.get(x.gameId),c=j?.header?.competitions?.[0];if(!c||String(c.id||j.header?.id)!==String(x.gameId)||c.status?.type?.completed!==true||Math.abs(ts(c.date)-ts(x.kickoff))>15*60000)continue;const sides=(c.competitors||[]).map(t=>String(t.team?.id));if(sides.length!==2||!sides.includes(String(x.offenseTeamId))||!sides.includes(String(x.defenseTeamId)))continue;const has=(team,id)=>(j?.boxscore?.players||[]).some(g=>String(g.team?.id)===String(team)&&(g.statistics||[]).some(s=>(s.athletes||[]).some(a=>String(a.athlete?.id)===String(id))));if(has(x.offenseTeamId,x.receiverId)&&has(x.defenseTeamId,x.defenderId))out.push(x)}return {status:out.length?'verified_historical_rows':'no_verified_rows',rows:out}}
module.exports={offensiveLine,personnelImpact,frontMatchup,depth,inactive,lineup,allowed,projected,validateFeed,loadExact,aggregate};