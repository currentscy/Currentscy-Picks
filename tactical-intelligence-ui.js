/* V4.3.0 shared, read-only tactical tab. No network calls to new external services. */
(function(root){'use strict';
const T=root.CurrentscyTacticalIntelligence||(typeof require==='function'?require('./ai-core/tactical-intelligence.js'):null),cache=new Map(),finite=Number.isFinite,ts=Date.parse,esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>finite(x)?Number(x.toFixed(2)).toString():'—';
function fixture(sp,g,league){const scope=sp==='soccer'?'soccer:'+league:sp==='tennis'?'tennis:'+String(g.sourcePath||g.id).match(/tennis\/(atp|wta)/)?.[1]:sp;return {scope,gameId:String(g.id),kickoff:g.date,sides:(g.competitors||[]).map(x=>({id:String(x.team?.id||''),side:x.homeAway,name:x.team?.displayName||''}))}}
function latest(rows,g,now=Date.now()){return (Array.isArray(rows)?rows:[]).filter(x=>T.valid(x,g,now)).sort((a,b)=>ts(b.capturedAt)-ts(a.capturedAt))[0]||null}
// Archived college workloads are observed historical samples, never starting-lineup or matchup assignments.
function collegeWorkload(p,g){
 if(g.scope!=='ncaab')return '';
 const k=p.keylessEvidence,at=ts(p.capturedAt),observed=ts(k?.observedAt),source=k?.providers?.['sportsdataverse-player'],sourceAt=ts(source?.observedAt);
 if(k?.version!=='ncaab-keyless-v1'||k.productionChanged!==false||!finite(observed)||observed>at||!finite(sourceAt)||sourceAt>at||at-sourceAt>36*3600000||source.status!=='verified-payload')return '';
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(at)),part=t=>parts.find(x=>x.type===t)?.value,day=[part('year'),part('month'),part('day')].join('-');
 const sections=['away','home'].map(side=>{
  const team=g.sides.find(x=>x.side===side),v=k.sides?.[side];if(!team||v?.teamId!==team.id)return '';
  const rows=Object.entries(v.recentPlayers||{}).filter(([id,x])=>/^\d+$/.test(id)&&x&&Number.isInteger(x.games)&&x.games>=3&&x.games<=10&&typeof x.through==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.through)&&finite(ts(x.through))&&x.through<day&&finite(x.minutes)&&x.minutes>0&&x.minutes<=80&&Number.isInteger(x.historicalStarts)&&x.historicalStarts>=0&&x.historicalStarts<=x.games).sort((a,b)=>b[1].minutes-a[1].minutes||a[0].localeCompare(b[0])).slice(0,10);
  if(!rows.length)return '';
  return '<h3>'+esc(team.name)+'</h3>'+rows.map(([id,x])=>'<div class="tactical-compact-row"><b>'+esc(typeof x.name==='string'&&x.name.trim()?x.name:'ESPN player '+id)+'</b><span>'+fmt(x.minutes)+' MIN · '+fmt(x.points)+' PTS · '+fmt(x.rebounds)+' REB · '+fmt(x.assists)+' AST · '+fmt(x.fga)+' FGA</span><small>'+x.games+' appearances · '+x.historicalStarts+'/'+x.games+' historical starts · through '+esc(x.through)+'</small></div>').join('');
 }).join('');
 return sections?'<details class="prediction-fold"><summary>College player workload & historical roles</summary>'+sections+'<p class="muted">SportsDataverse ESPN-derived box scores · observed '+esc(source.observedAt)+' · recent appearances, not confirmed availability, future minutes, exact defensive assignments or lineup combinations. Research only; no score adjustment.</p></details>':'';
}
function collegeRotations(p,g){
 const r=p.rotationEvidence,at=ts(r?.observedAt),captured=ts(p.capturedAt);
 if(g.scope!=='ncaab'||r?.version!=='ncaab-cbbd-rotations-v1'||r.productionChanged!==false||r.gameId!==String(g.gameId)||ts(r.kickoff)!==ts(g.kickoff)||!finite(at)||at>captured||captured-at>48*3600000)return '';
 const html=['away','home'].map(side=>{
  const t=g.sides.find(x=>x.side===side),v=r.sides?.[side];if(!t||v?.teamId!==t.id||!Number.isInteger(v.games)||v.games<1||v.games>5)return '';
  const lineups=(v.lineups||[]).filter(x=>x.players?.length===5&&x.players.every(y=>typeof y.name==='string')&&finite(x.seconds)&&x.seconds>0).slice(0,5).map(x=>'<div class="tactical-compact-row"><b>'+esc(x.players.map(y=>y.name).join(' · '))+'</b><span>'+fmt(x.seconds/60)+' total MIN · '+fmt(x.possessions)+' possessions · '+(finite(x.netRating)?fmt(x.netRating)+' net rating':'efficiency sample insufficient')+'</span><small>'+esc(x.games)+' historical games</small></div>').join('');
  const players=(v.players||[]).filter(x=>typeof x.name==='string'&&finite(x.meanMinutes)&&x.meanMinutes>0&&finite(x.meanStints)).slice(0,12).map(x=>'<div class="tactical-compact-row"><b>'+esc(x.name)+'</b><span>'+fmt(x.meanMinutes)+' observed MIN · '+fmt(x.meanStints)+' stints per appearance</span><small>'+esc(x.games)+' games</small></div>').join('');
  return '<h3>'+esc(t.name)+' · '+v.games+' games</h3>'+lineups+players;
 }).join('');
 return html?'<details class="prediction-fold"><summary>Historical lineup combinations & substitution rotations</summary>'+html+'<p class="muted">CollegeBasketballData · observed historical samples, not confirmed starters, projected minutes or individual defensive assignments. Net rating requires multiple games and at least 20 possessions on each side. No production score adjustment.</p></details>':'';
}
function basketballDefense(p,g){
 const d=p.basketballDefense,at=ts(d?.observedAt),capture=ts(p.capturedAt);
 if(!['nba','ncaab'].includes(g.scope)||d?.version!=='basketball-defense-v1'||d.scope!==g.scope||d.productionChanged!==false||d.gameId!==String(g.gameId)||ts(d.kickoff)!==ts(g.kickoff)||!finite(at)||at>capture)return '';
 const labels={pointsAllowedPer100:'Points allowed / 100 estimated possessions',effectiveFgAllowed:'Opponent effective FG',threePointPctAllowed:'Opponent 3-point percentage',offensiveReboundsAllowed:'Opponent offensive rebounds',freeThrowAttemptsAllowed:'Opponent free throw attempts',opponentTurnovers:'Opponent turnovers'};
 const html=['away','home'].map(side=>{
  const t=g.sides.find(x=>x.side===side),v=d.sides?.[side];if(!t||v?.teamId!==t.id)return '';
  const team=Object.entries(v.team||{}).filter(([k,x])=>labels[k]&&finite(x.value)&&x.games>=3).map(([k,x])=>'<div class="tactical-compact-row"><b>'+esc(labels[k])+'</b><span>'+fmt(k==='effectiveFgAllowed'?100*x.value:x.value)+(k==='effectiveFgAllowed'||k==='threePointPctAllowed'?'%':'')+'</span><small>'+esc(x.games)+' historical games</small></div>').join('');
  const pos=(v.positionGroups||[]).filter(x=>['G','F','C'].includes(x.position)&&x.games>=3&&finite(x.pointsAllowedPerGame)&&finite(x.pointsAllowedPer40Minutes)).map(x=>'<div class="tactical-compact-row"><b>'+esc({G:'Guards',F:'Forwards',C:'Centers'}[x.position])+'</b><span>'+fmt(x.pointsAllowedPerGame)+' PTS allowed/game · '+fmt(x.pointsAllowedPer40Minutes)+' PTS / 40 combined player minutes</span><small>'+esc(x.games)+' games · '+fmt(x.opponentMinutes)+' opponent player minutes</small></div>').join('');
  const units=(v.lineups||[]).filter(x=>x.players?.length===5&&x.games>=2&&x.possessions>=20&&finite(x.defensiveRating)).map(x=>'<div class="tactical-compact-row"><b>'+esc(x.players.map(y=>y.name).join(' · '))+'</b><span>'+fmt(x.defensiveRating)+' points allowed / 100 opponent possessions</span><small>'+esc(x.games)+' games · '+fmt(x.possessions)+' opponent possessions</small></div>').join('');
  return team||pos||units?'<h3>'+esc(t.name)+'</h3>'+team+(pos?'<h4>Opponent position groups</h4>'+pos:'<p class="muted">Insufficient reconciled position-group data.</p>')+(units?'<h4>Historical defensive lineups</h4>'+units:''):'';
 }).join('');
 return html?'<details class="prediction-fold"><summary>Basketball defensive intelligence</summary>'+html+'<p class="muted">Historical ESPN team and player box scores; NCAA lineup samples from CollegeBasketballData when available. Position groups describe opponents’ aggregate scoring, not individual defender assignments, shot locations or defensive causation. No score adjustment.</p></details>':'';
}
function basketballShooting(p,g){
 const d=p.basketballShooting,at=ts(d?.observedAt),capture=ts(p.capturedAt);
 if(!['nba','ncaab'].includes(g.scope)||d?.version!=='basketball-shooting-v1'||d.scope!==g.scope||d.productionChanged!==false||d.gameId!==String(g.gameId)||ts(d.kickoff)!==ts(g.kickoff)||!finite(at)||at>capture)return '';
 const labels={rim:'At rim / layups and dunks',short:'5–9 ft',mid:'10–22 ft',three:'Three-point attempts',unknown:'Unclassified distance'};
 const html=['away','home'].map(side=>{
  const t=g.sides.find(x=>x.side===side),v=d.sides?.[side];if(!t||v?.teamId!==t.id||v.games<3)return '';
  const rows=Object.keys(labels).map(z=>{
   const a=v.offense?.zones?.[z],b=v.allowed?.zones?.[z];
   if(!a||!b||![a.attempts,b.attempts,a.share,b.share].every(finite))return '';
   const format=x=>fmt(x.attempts)+' attempts · '+fmt(100*x.share)+'% of shots'+(finite(x.fgPct)?' · '+fmt(100*x.fgPct)+'% FG':' · insufficient FG sample');
   return '<div class="tactical-compact-row"><b>'+esc(labels[z])+'</b><span>Offense: '+format(a)+'</span><small>Opponents: '+format(b)+'</small></div>';
  }).join('');
  return '<h3>'+esc(t.name)+' · '+esc(v.games)+' verified games</h3>'+rows;
 }).join('');
 return html?'<details class="prediction-fold"><summary>Shot profile & opponent shooting efficiency</summary>'+html+'<p class="muted">ESPN play-by-play reconciled to box-score field goals. Distance uses explicit shot text or stated layup/dunk/tip-in type. Unlabeled three-point totals are reconciled only in aggregate; explicit missed heaves are omitted only when required by exact ESPN box totals. No inferred coordinates or individual defensive assignments. FG percentages require 15 attempts. No production score adjustment.</p></details>':'';
}
function basketballCoaching(p,g){
 const d=p.basketballCoaching,at=ts(d?.observedAt),capture=ts(p.capturedAt);
 if(!['nba','ncaab'].includes(g.scope)||d?.version!=='basketball-coaching-v1'||d.scope!==g.scope||d.productionChanged!==false||d.gameId!==String(g.gameId)||ts(d.kickoff)!==ts(g.kickoff)||!finite(at)||at>capture)return '';
 const labels={participants:'Players used per game',topFiveMinuteShare:'Top five share of player minutes',outsideReportedStarterMinutes:'Minutes outside five reported starters',entries:'Recorded substitution entries/game',firstEntryMinute:'First recorded entry (elapsed minutes)',lateRegulationEntries:'Entries in final five regulation minutes',overtimeEntries:'Recorded overtime entries',recordedTeamTimeouts:'Recorded team timeouts'};
 const html=['away','home'].map(side=>{
  const t=g.sides.find(x=>x.side===side),v=d.sides?.[side];if(!t||v?.teamId!==t.id)return '';
  const rows=Object.entries(v.metrics||{}).filter(([k,x])=>labels[k]&&finite(x.value)&&x.games>=3).map(([k,x])=>'<div class="tactical-compact-row"><b>'+esc(labels[k])+'</b><span>'+fmt(k==='topFiveMinuteShare'?100*x.value:x.value)+(k==='topFiveMinuteShare'?'%':'')+'</span><small>'+esc(x.games)+' verified historical games</small></div>').join('');
  return rows?'<h3>'+esc(t.name)+'</h3>'+rows:'';
 }).join('');
 return html?'<details class="prediction-fold"><summary>Historical team rotation & bench tendencies</summary>'+html+'<p class="muted">Completed-game player minutes and reconciled play-by-play events. Counts describe observed team substitutions and timeouts, not verified current coach decisions or future lineups. No production score adjustment.</p></details>':'';
}
function renderPacket(p,g,now=Date.now()){if(!T.valid(p,g,now))return '<section class="panel"><h2>Tactical intelligence</h2><p class="muted">No identity-verified pregame tactical record yet.</p></section>';const a=p.sides.find(x=>x.side==='away'),h=p.sides.find(x=>x.side==='home'),name=id=>p.sides.find(x=>x.id===id)?.name||'Draw',f=p.baseline,chall=p.challenger;
 const header='<section class="panel"><h2>Tactical intelligence</h2><p class="muted">Pregame snapshot · '+esc(new Date(p.capturedAt).toLocaleString('en-US',{timeZone:'America/Los_Angeles'}))+' PT</p><div class="prediction-mini-row"><b>'+esc(f?.winner||'Unavailable')+'</b><span>Published model</span></div>'+(g.scope==='nfl'?'<p class="muted">Verified matchup evidence · the single tactical winner approach is evaluated in the shared four-way competition.</p>':'<div class="prediction-mini-row"><b>'+esc(chall?name(chall.winnerId):'Insufficient evidence')+'</b><span>Tactical challenger</span></div><p class="muted">Research-only challenger · '+(chall?chall.domains+' distinct tactical domains':'no qualified independent lean')+' · no production change.</p>')+'</section>';
 const rows=(p.metrics||[]).map(x=>{const side=x.edge===null?'Style / activity':Math.abs(x.edge||0)<.00001?'Even':x.edge>0?a.name:h.name,links=[...new Set((x.sources||[]).filter(u=>/^https:\/\/site\.api\.espn\.com\//.test(u)))];const value=(team,which,j)=>'<span><small>'+esc(team.name)+'</small>'+fmt(x[which])+(finite(x[which+'Against'])?' · allowed '+fmt(x[which+'Against']):'')+(Array.isArray(x.sample)&&finite(x.sample[j])?'<small>'+x.sample[j]+' games</small>':'')+'</span>';return '<div class="tactical-compact-row"><b>'+esc(x.label)+'</b>'+(x.mode==='native'?'<p>Native model feature · '+fmt(x.edge)+'</p>':'<div class="tactical-values">'+value(a,'away',0)+value(h,'home',1)+'</div>')+'<small>'+esc(side)+' · '+esc(x.status)+'</small>'+(links.length?'<details class="prediction-fold"><summary>Sources</summary>'+links.map((u,j)=>'<p><a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">ESPN source '+(j+1)+'</a></p>').join('')+'</details>':'')+'</div>'}).join('');
 const people=['away','home'].map(side=>{const v=p.personnel?.sides?.[side],team=side==='away'?a:h;if(!v)return '<p>'+esc(team.name)+' · personnel not available</p>';return '<h3>'+esc(team.name)+'</h3><p>'+esc(v.injuryReportPresent?(v.injuries?.length||0)+' reported injury entries':'Injury report unavailable')+' · '+esc(v.reportedStarters?.length||0)+' reported starters</p>'+'<small>See Injuries for individual reports.</small>'}).join('');
 const qb=Object.entries(p.reportedQb||{}).map(([side,x])=>'<p><b>'+esc(side==='away'?a.name:h.name)+'</b> · '+esc(x.name)+' · reported QB1'+(finite(x.ypa)?' · '+fmt(x.ypa)+' yards/attempt ('+x.n+' games)':'')+(x.availabilityConcern?' · availability concern':'')+'</p>').join('');
 const xi=Object.entries(p.sourceLineups||{}).map(([side,x])=>'<p><b>'+esc(side==='away'?a.name:h.name)+'</b> · '+esc(x.formation||'Formation not supplied')+' · '+x.players.length+' source-reported starters</p>').join('');
 const coach=(p.coaching?.coach||[]).map(x=>'<p><b>'+esc(x.side==='away'?a.name:h.name)+'</b> · '+esc(x.games)+' coach games · '+esc(x.coverage?.currentSeason?'current-season team coverage context':'historical or unavailable coverage context')+'</p>').join('');
 const player=(p.players?.legs||[]).map(x=>'<div class="tactical-compact-row"><b>'+esc(x.name)+' · '+esc(x.metric)+' '+esc(x.direction)+' '+esc(x.line)+'</b><small>'+esc(x.lineup)+(x.defenderStatus?' · '+esc(x.defenderStatus):'')+'</small>'+ (x.defenderCandidates?.length?'<span>Projected candidates: '+esc(x.defenderCandidates.map(d=>d.name+' ('+d.slot+')').join(', '))+'</span>':'')+'</div>').join('');
 const market=p.market?'<details class="prediction-fold"><summary>Archived Kalshi comparison</summary><p>'+esc(Object.entries(p.market.normalized).map(([k,v])=>k+' '+(v*100).toFixed(1)+'%').join(' · '))+'</p><small>Observed '+esc(p.market.observedAt)+' · separate market snapshot, not a model probability.</small></details>':'';
 return header+'<details class="prediction-fold"><summary>Detailed matchup statistics</summary>'+(rows||'<p>No qualifying paired tactical samples.</p>')+'</details><details class="prediction-fold"><summary>Personnel & coaching</summary>'+people+qb+xi+coach+'<p class="muted">Reported personnel is not independently confirmed. Historical coach context is not an individual coverage assignment.</p></details>'+(player?'<details class="prediction-fold"><summary>Recorded player matchup context</summary>'+player+'</details>':'')+collegeWorkload(p,g)+collegeRotations(p,g)+basketballDefense(p,g)+basketballShooting(p,g)+basketballCoaching(p,g)+market+'<details class="prediction-fold"><summary>Missing evidence ('+(p.missing||[]).length+')</summary><p>'+esc((p.missing||[]).join(' · ')||'No missing configured metric')+'</p></details>';
}
function disclosure(){return '<details class="prediction-fold tactical-hidden" data-pred-fold="archived-tactical"><summary>Advanced tactical evidence</summary><div class="tactical-body" data-tactical-body></div></details>'}
async function request(key,now=Date.now(),fetcher=fetch){if(!T.scopes.includes(key.scope)||!T.sides(key))return null;const k=key.scope+'|'+key.gameId+'|'+key.kickoff,old=cache.get(k);if(old&&(old.pending||now-old.at<120000))return old.promise;
 const entry={at:now,pending:true,promise:null};cache.set(k,entry);entry.promise=(async()=>{try{const r=await fetcher('./research-ledger/tactical-intelligence/fixtures/'+key.scope.replace(':','-')+'/'+T.safeId(key.gameId)+'.json',{cache:'no-cache',signal:AbortSignal.timeout(6000)});return latest(r.ok?await r.json():[],key,Date.now())}catch(_){return null}finally{entry.pending=false}})();return entry.promise}
function mount(view,sp,g,league,fetcher){const details=view.querySelector('details[data-pred-fold="archived-tactical"]');if(!details)return;const body=details.querySelector('[data-tactical-body]'),key=fixture(sp,g,league);if(!body)return;
 let loaded=false,busy=false;async function show(){if(!details.open||loaded||busy)return;busy=true;body.textContent='Loading archived evidence…';const p=await request(key,Date.now(),fetcher);busy=false;if(!details.isConnected||!details.open)return;loaded=!!p;body.innerHTML=p?renderPacket(p,key):'<p class="muted">No verified pregame tactical snapshot is available.</p>'}
 details.addEventListener('toggle',show);if(details.open)show()}
const api={fixture,latest,renderPacket,disclosure,mount,request};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyTacticalUI=api;
})(typeof window!=='undefined'?window:globalThis);
