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
const api={historic,halfScore,teamTrend,assistName,playerWatchlist,renderTrends,renderPlayers};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscySoccerResearch=api;
})(typeof window!=='undefined'?window:globalThis);
