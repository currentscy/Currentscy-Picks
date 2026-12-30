/* V4.1.0 Soccer match-tendency and verified event-based goal/assist research.
 * NEVER label team-event coverage as individual player appearances, confirmed
 * starters, or a calibrated probability. Do not force three betting legs.
 */
(function(root){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const date=s=>{const t=Date.parse(s);return Number.isFinite(t)?t:null};
function historic(games,league,kickoff){
 const before=date(kickoff);
 if(!Array.isArray(games)||before===null)return [];
 const ids=new Map();
 for(const g of games){
  const at=date(g?.scheduledStart);
  if(!g||g.league!==league||g.complete!==true||at===null||at>=before||
    g.eventCoverage!=='reported'||!g.gameKey||!g.teams?.home?.id||!g.teams?.away?.id)continue;
  const h=g.teams.home,a=g.teams.away;
  if(!Number.isInteger(h.score)||!Number.isInteger(a.score)||h.score<0||a.score<0)continue;
  if(!Array.isArray(g.events))continue;
  const goals=g.events.filter(e=>e?.kind==='goal'&&e.minute>=0&&e.minute<=130);
  // Provider summaries can omit goals, own goals, penalty corrections, etc.
  // Do not characterize a halftime score unless events reconcile to the final.
  if(goals.filter(e=>String(e.teamId)===String(h.id)).length!==h.score||
    goals.filter(e=>String(e.teamId)===String(a.id)).length!==a.score)continue;
  if(!ids.has(g.gameKey))ids.set(g.gameKey,g);
 }
 return [...ids.values()].sort((a,b)=>date(b.scheduledStart)-date(a.scheduledStart));
}
function halfScore(g){
 const scores={home:0,away:0};
 for(const e of g.events||[]){
  if(e.kind!=='goal'||e.minute>45)continue;
  if(String(e.teamId)===String(g.teams.home.id))scores.home++;
  else if(String(e.teamId)===String(g.teams.away.id))scores.away++;
 }
 return scores;
}
function teamTrend(games,league,kickoff,teamId,n=10){
 const sample=historic(games,league,kickoff).filter(g=>
   [g.teams.home.id,g.teams.away.id].some(v=>String(v)===String(teamId))).slice(0,n);
 let halfLeads=0,halfLost=0,halfDeficits=0,comebacks=0,lateGoalsFor=0,lateGoalsAgainst=0;
 const examples=[];
 for(const g of sample){
  const own=String(g.teams.home.id)===String(teamId)?'home':'away';
  const other=own==='home'?'away':'home',half=halfScore(g);
  const mHalf=half[own]-half[other],mFinal=g.teams[own].score-g.teams[other].score;
  halfLeads+=Number(mHalf>0);halfLost+=Number(mHalf>0&&mFinal<0);
  halfDeficits+=Number(mHalf<0);comebacks+=Number(mHalf<0&&mFinal>0);
  lateGoalsFor+=g.teams[own].score-half[own];
  lateGoalsAgainst+=g.teams[other].score-half[other];
  examples.push({gameKey:g.gameKey,halfMargin:mHalf,finalMargin:mFinal,opponent:g.teams[other].name});
 }
 return {teamId:String(teamId),games:sample.length,halftimeLeads:halfLeads,leadsLost:halfLost,
  halftimeDeficits:halfDeficits,comebacks,secondHalfGoalsFor:lateGoalsFor,
  secondHalfGoalsAgainst:lateGoalsAgainst,
  secondHalfGoalDiff:sample.length?Number(((lateGoalsFor-lateGoalsAgainst)/sample.length).toFixed(2)):null,
  examples:examples.slice(0,5),qualified:sample.length>=5};
}
function assistName(e){
 if(!e||e.kind!=='goal')return null;
 const raw=String(e.text||'');
 const hit=raw.match(/\bAssisted by ([^\n.;]{2,85}?)(?=\s+(?:with|following|from|after|and then)\b|[.;]|$)/i);
 if(!hit)return null;
 const name=hit[1].trim().replace(/[(),]$/,'');
 // Text parsing is only for explicitly named assists; no invented passer.
 if(name.length<3||name.length>65||/\b(unknown|own goal|team goal)\b/i.test(name))return null;
 return name;
}
function playerWatchlist(games,league,kickoff,awayId,homeId){
 const report=[];
 const historicGames=historic(games,league,kickoff);
 for(const teamId of [String(awayId),String(homeId)]){
  const sample=historicGames.filter(g=>[g.teams.away.id,g.teams.home.id].some(
   id=>String(id)===teamId)).slice(0,10);
  const players=new Map();
  for(const g of sample){
   const seen=new Map();
   const opponent=String(g.teams.away.id)===teamId?g.teams.home.name:g.teams.away.name;
   for(const e of g.events){
    if(e.kind!=='goal'||String(e.teamId)!==teamId)continue;
    if(e.player&&!/\bown goal\b/i.test(e.text||'')){
     const key=e.player.trim().toLocaleLowerCase('en');
     if(!seen.has(key))seen.set(key,{name:e.player.trim(),goals:0,assists:0});
     seen.get(key).goals++;
    }
    const passer=assistName(e);
    if(passer){
     const key=passer.toLocaleLowerCase('en');
     if(!seen.has(key))seen.set(key,{name:passer,goals:0,assists:0});
     seen.get(key).assists++;
    }
   }
   for(const [key,v] of seen){
    const p=players.get(key)||{name:v.name,teamId,goals:0,assists:0,
     teamMatchesWithOutcome:0,lastObservedGame:null};
    p.goals+=v.goals;p.assists+=v.assists;p.teamMatchesWithOutcome++;
    if(!p.lastObservedGame)p.lastObservedGame={gameKey:g.gameKey,opponent};
    players.set(key,p);
   }
  }
  report.push({teamId,completedTeamMatches:sample.length,
   available:sample.length>=5,
   candidates:[...players.values()].map(p=>({...p,observedTeamMatches:sample.length}))
    .sort((a,b)=>b.teamMatchesWithOutcome-a.teamMatchesWithOutcome||
      b.goals+b.assists-(a.goals+a.assists)||a.name.localeCompare(b.name))});
 }
 const candidates=report.flatMap(t=>t.available?t.candidates:[]).filter(p=>p.teamMatchesWithOutcome>=2)
  .sort((a,b)=>b.teamMatchesWithOutcome/b.observedTeamMatches-
   a.teamMatchesWithOutcome/a.observedTeamMatches||
   b.goals+b.assists-a.goals-a.assists).slice(0,3);
 return {teams:report,candidates,validatedAsPlayerAppearances:false,
  startersConfirmed:false,calibrated:false,
  limitations:'Goal and explicitly named assist events in recent completed TEAM games only. Player appearances, minutes, confirmed starters, defender matchups and official prop odds not verified.'};
}
function renderTrends(games,league,game){
 const cs=game?.competitors||[];
 const a=cs.find(x=>x.homeAway==='away'),h=cs.find(x=>x.homeAway==='home');
 if(!a?.team?.id||!h?.team?.id)return '';
 const trends=[[a.team,teamTrend(games,league,game.date,a.team.id)],
  [h.team,teamTrend(games,league,game.date,h.team.id)]];
 const cards=trends.filter(x=>x[1].qualified).map(([team,t])=>
  '<div class="soccer-trend-item"><strong>'+esc(team.displayName||team.name)+'</strong>'+
  '<div>Halftime leads surrendered '+esc(t.leadsLost)+'/'+esc(t.halftimeLeads)+
  ' · halftime deficits reversed '+esc(t.comebacks)+'/'+esc(t.halftimeDeficits)+'</div>'+
  '<small>2nd-half goal margin/game '+esc(t.secondHalfGoalDiff)+' · '+
  esc(t.games)+' reconciled source matches</small></div>').join('');
 return '<section class="soccer-research-card"><h3>Late-game team tendencies</h3>'+
  (cards||'<p>Not enough reconciled goal timelines yet to measure repeated halftime collapses or comebacks.</p>')+
  '<p class="soccer-research-note">Observed goals before and after halftime; not evidence of fatigue, substitutions or specific coaching causes. Source events must reconcile with each final score.</p></section>';
}
function renderPlayers(games,league,game){
 const cs=game?.competitors||[];
 const a=cs.find(x=>x.homeAway==='away'),h=cs.find(x=>x.homeAway==='home');
 if(!a?.team?.id||!h?.team?.id)return '';
 const report=playerWatchlist(games,league,game.date,a.team.id,h.team.id);
 const names=Object.fromEntries([[a.team.id,a.team.displayName],[h.team.id,h.team.displayName]].map(
  ([id,name])=>[String(id),name]));
 const rows=report.candidates.map((p,i)=>
  '<div class="soccer-player-candidate"><b>'+esc(i+1)+'. '+esc(p.name)+'</b>'+
  '<span>'+esc(names[p.teamId]||'Team')+' · Goal or assist in '+
  esc(p.teamMatchesWithOutcome)+'/'+esc(p.observedTeamMatches)+' observed TEAM games</span>'+
  '<small>'+esc(p.goals)+' goals · '+esc(p.assists)+' explicitly credited assists</small></div>').join('');
 return '<section class="soccer-research-card"><h3>Goal + assist research · up to 3 candidates</h3>'+
  (rows||'<p>Not enough source-verified recent goal/assist events to rank three candidates.</p>')+
  '<p class="soccer-research-note">Research watchlist, NOT three verified betting selections. Denominator is TEAM matches, not player appearances. Starters, minutes, opponent positional defense, market thresholds and calibrated probabilities have not been verified.</p></section>';
}
/* Match-specific supplemental ESPN history, independent of the live ledger cadence. */
const fixtureHistory=new Map();
function fixtureKey(league,game){return league+':'+String(game?.id)+':'+String(game?.date)+':'+(game?.competitors||[]).map(x=>String(x.team?.id)).sort().join(',')}
function normalizedFinal(league,event,summary){
 const teams={},cs=event?.competitions?.[0]?.competitors||[];
 if(event?.status?.type?.completed!==true||!event.id||cs.length!==2||!Array.isArray(summary?.keyEvents))return null;
 for(const c of cs){const score=c.score===null||c.score===undefined||c.score===''?NaN:Number(c.score);if(!['home','away'].includes(c.homeAway)||!c.team?.id||!Number.isInteger(score)||score<0||score>35)return null;teams[c.homeAway]={id:String(c.team.id),name:c.team.displayName||'',score}}
 if(!teams.home||!teams.away||teams.home.id===teams.away.id)return null;
 const header=summary.header?.competitions?.[0];if(header){if(header.id&&String(header.id)!==String(event.id))return null;const ids=(header.competitors||[]).map(c=>String(c.team?.id||c.id||''));if(ids.length&&(!ids.includes(teams.home.id)||!ids.includes(teams.away.id)))return null}
 const goals=new Map();
 for(const e of summary.keyEvents){
  const type=String(e?.type?.type||e?.type?.text||e?.type?.displayName||'').toLowerCase().replace(/[_-]/g,' ');
  if(!/goal/.test(type)||/miss|save|disallow|cancel/.test(type))continue;
  const teamId=String(e.team?.id||''),clock=String(e.clock?.displayValue??e.clock??'');
  const m=clock.match(/^\s*(\d{1,3})(?:\+(\d{1,2}))?(?:['’:](?:\d*)?)?\s*$/);
  if(!m||![teams.home.id,teams.away.id].includes(teamId))continue;
  const minute=Number(m[1])+Number(m[2]||0);if(minute>130)continue;
  const text=String(e.text||e.shortText||''),athlete=e.participants?.[0]?.athlete,player=athlete?.displayName||athlete?.fullName||null;
  const key=String(e.id||[teamId,minute,text].join('|'));
  goals.set(key,{kind:'goal',teamId,minute,text,player,playerId:athlete?.id||null,eventId:key});
 }
 const row={gameKey:league+':'+event.id,eventId:String(event.id),league,complete:true,scheduledStart:event.date,teams,events:[...goals.values()],eventCoverage:'reported',sourceUrl:'https://site.api.espn.com/apis/site/v2/sports/soccer/'+league+'/summary?event='+event.id};
 return historic([row],league,new Date(Date.parse(event.date)+1).toISOString()).length?row:null;
}
async function fetchMatchHistory(league,game,archive=[],fetcher=fetch){
 if(!/^(eng\.1|esp\.1|ita\.1|ger\.1|fra\.1|uefa\.champions|uefa\.europa|usa\.1|mex\.1)$/.test(league))return archive;
 const ids=(game?.competitors||[]).map(c=>String(c.team?.id||''));const cutoff=Math.min(Date.now(),Date.parse(game?.date));
 if(ids.length!==2||ids.some(x=>!x)||!Number.isFinite(cutoff))return archive;
 const base='https://site.api.espn.com/apis/site/v2/sports/soccer/'+league+'/',read=async url=>{try{const r=await fetcher(url,{signal:AbortSignal.timeout(10000)});return r.ok?await r.json():null}catch{return null}};
 const existing=historic(archive,league,new Date(cutoff).toISOString());
 const counts=id=>existing.filter(g=>[g.teams.home.id,g.teams.away.id].map(String).includes(id)).length;
 if(ids.every(id=>counts(id)>=10))return archive;
 // Recover against reconciled coverage, not raw scoreboard event counts.
 const merged=new Map(existing.map(g=>[String(g.eventId||g.gameKey.split(':').at(-1)),g]));
 const tried=new Set(merged.keys()),attempts=new Map(ids.map(id=>[id,0]));
 const target=10,perTeamLimit=24;
 const teamIds=e=>(e.competitions?.[0]?.competitors||[]).map(c=>String(c.team?.id||''));
 const verified=id=>[...merged.values()].filter(g=>[g.teams.home.id,g.teams.away.id].map(String).includes(id)).length;
 const needs=id=>verified(id)<target&&(attempts.get(id)||0)<perTeamLimit;
 const code=t=>new Date(t).toISOString().slice(0,10).replace(/-/g,'');
 // Same league-only, 120-day scoreboard budget; at most 24 summary attempts
 // per undercovered team. Invalid timelines do not count toward the target.
 for(let offset=0;offset<120&&ids.some(needs);offset+=10){
  const days=Array.from({length:Math.min(10,120-offset)},(_,i)=>code(cutoff-(offset+i)*86400000));
  const pages=await Promise.all(days.map(d=>read(base+'scoreboard?dates='+d+'&limit=500')));
  const events=new Map();
  for(const page of pages)for(const e of page?.events||[]){
   const teams=teamIds(e),at=Date.parse(e.date);
   if(e.id&&e.status?.type?.completed===true&&Number.isFinite(at)&&at<cutoff&&teams.some(id=>ids.includes(id)))events.set(String(e.id),e);
  }
  const sorted=[...events.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  let batch=[];
  const flush=async()=>{
   const rows=await Promise.all(batch.map(async e=>normalizedFinal(league,e,await read(base+'summary?event='+encodeURIComponent(e.id)))));
   for(const g of rows.filter(Boolean))merged.set(g.eventId,g);
   batch=[];
  };
  for(const e of sorted){
   const key=String(e.id),relevant=teamIds(e).filter(id=>ids.includes(id));
   if(tried.has(key)||!relevant.some(needs))continue;
   tried.add(key);
   for(const id of relevant)attempts.set(id,(attempts.get(id)||0)+1);
   batch.push(e);
   if(batch.length>=5)await flush();
  }
  if(batch.length)await flush();
 }
 return [...merged.values()];
}
function loadFixture(league,game,archive,onReady){
 const key=fixtureKey(league,game),old=fixtureHistory.get(key);
 if(old&&(old.status==='loading'||Date.now()-old.at<120000))return;
 fixtureHistory.set(key,{status:'loading',at:Date.now(),rows:old?.rows||[]});
 fetchMatchHistory(league,game,archive).then(rows=>fixtureHistory.set(key,{status:'ready',rows,at:Date.now()})).catch(()=>fixtureHistory.set(key,{status:'unavailable',rows:old?.rows||[],at:Date.now()})).finally(()=>onReady?.());
}
function fixtureRows(league,game,archive=[]){
 const extra=fixtureHistory.get(fixtureKey(league,game))?.rows||[],merged=new Map();
 const cutoff=new Date(Math.min(Date.now(),Date.parse(game.date))).toISOString();
 for(const g of [...historic(archive,league,cutoff),...historic(extra,league,cutoff)])merged.set(String(g.eventId||g.gameKey.split(':').at(-1)),g);
 return [...merged.values()];
}
const api={historic,halfScore,teamTrend,assistName,playerWatchlist,renderTrends,renderPlayers,normalizedFinal,fetchMatchHistory,loadFixture,fixtureRows};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscySoccerResearch=api;
})(typeof window!=='undefined'?window:globalThis);
