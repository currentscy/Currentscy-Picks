/* Shared prediction boards. Never manufacture market prices or upset picks. */
window.CurrentscyUpsetUI=(()=>{
const cache=new Map(),requests=new Map();let shown=[];
function context(){const sport=state.sport,kind=state.sportTab==='Top Upsets'?'upsets':'daily',scope=sport==='soccer'?(soccerGlobal?'soccer:all':'soccer:'+soccerLeague):sport,key=sport==='nfl'?window.CurrentscyWeeklyPicks.cohort(scheduleCache.nfl||[],Date.now()).weekKey:pacificDay(Date.now());return {sport,kind,scope,key,id:kind+'|'+scope+'|'+key}}
function globalGamesActive(){return state.page==='sport'&&state.sport==='soccer'&&soccerGlobal&&state.sportTab==='All Games'}
function active(){return globalGamesActive()||state.page==='sport'&&(state.sportTab==='Top Upsets'||state.sport==='soccer'&&soccerGlobal&&state.sportTab==='Top Winners')}
function validate(b,scope,key,kind){return b&&b.scope===scope&&(kind==='upsets'?b.key:b.day)===key&&Array.isArray(b.entries)&&b.entries.length<=5&&b.entries.every(e=>e.game&&String(e.id)===String(e.game.id)&&e.date===e.game.date&&Number.isFinite(Date.parse(e.capturedAt))&&Date.parse(e.capturedAt)<Date.parse(e.date)&&Date.parse(e.capturedAt)<=Date.now()&&Number.isFinite(kind==='upsets'?e.rankScore:e.forecast?.rankScore))}
async function read(kind,scope,key){const file='research-ledger/'+kind+'/'+scope.replace(':','-')+'/'+key+'.json';const b=typeof latestLedgerJSON==='function'?await latestLedgerJSON(file,x=>validate(x,scope,key,kind)&&Number.isFinite(Date.parse(x.observedAt))&&Date.parse(x.observedAt)<=Date.now()+60000):await evidenceJSON('./'+file+'?minute='+Math.floor(Date.now()/60000));if(!validate(b,scope,key,kind))throw Error('Invalid board');return b}
async function load(){if(state.sportTab==='Top Upsets')return;if(globalGamesActive())return loadGlobalGames();if(!active())return;const c=context(),now=Date.now();if(!c.key||now<(requests.get(c.id)||0))return;requests.set(c.id,now+120000);
 try{let b;if(c.scope==='soccer:all'){try{b=await read(c.kind,c.scope,c.key)}catch(_){}if(!b){const rows=await Promise.all(todayLeagues().map(async ([league])=>{try{return {league,board:await read(c.kind,'soccer:'+league,c.key)}}catch(_){return null}}));const available=rows.filter(Boolean);b={scope:c.scope,key:c.key,status:available.length===rows.length?'provisional':'partial',coverage:available.length,total:rows.length,marketUnavailable:c.kind==='upsets'?available.filter(x=>x.board.status==='market-unavailable').length:0,entries:available.flatMap(({league,board})=>board.entries.filter(e=>Date.parse(e.date)>Date.now()).map(e=>({...e,league}))).sort((a,b)=>(c.kind==='upsets'?b.rankScore-a.rankScore:b.forecast.rankScore-a.forecast.rankScore)||a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).slice(0,5)}}}
 else b=await read(c.kind,c.scope,c.key);
 if(c.kind==='upsets'&&b.entries.length){const scopes=[...new Set(b.entries.map(e=>c.scope==='soccer:all'?'soccer:'+e.league:c.scope))],revisions=await Promise.all(scopes.map(async scope=>{try{const a=await evidenceJSON('./research-ledger/upset-revisions/'+scope.replace(':','-')+'/'+c.key+'.json?minute='+Math.floor(Date.now()/60000));return Array.isArray(a)?a:[]}catch(_){return []}}));b={...b,entries:b.entries.map(e=>{const rows=revisions[scopes.indexOf(c.scope==='soccer:all'?'soccer:'+e.league:c.scope)]||[],r=rows.filter(r=>String(r.gameId)===String(e.id)&&r.kickoff===e.date&&Date.parse(r.observedAt)>=Date.parse(e.sourceCapturedAt||e.capturedAt)&&Date.parse(r.observedAt)<Date.parse(e.date)&&Date.parse(r.observedAt)<=Date.now()).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt))[0];return r?{...e,revision:r}:e})}}cache.set(c.id,b);
 }catch(_){if(!cache.has(c.id))cache.set(c.id,{status:'unavailable',entries:[]})}
 if(active()&&context().id===c.id)render()
}

/* All Leagues fixtures are separate from ranking boards and per-league model caches. */
let globalGames={day:null,at:0,pending:false,rows:[],coverage:0,failed:[]};
let shared=null,extraLeague='';
function todayLeagues(){
 const today=pacificDay(Date.now());
 const ids=new Set(globalGames.day===today?globalGames.rows.filter(e=>pacificDay(e.date)===today).map(e=>e.league):[]);
 return soccerLeagues.filter(([id])=>ids.size?ids.has(id):window.CurrentscySoccerRegistry.legacy.includes(id));
}
function sharedPool(now,force=false){
 const day=pacificDay(now);
 if(!force&&shared?.day===day&&now-shared.at<120000)return shared.promise;
 const read=async()=>{
  const R=window.CurrentscySoccerRegistry,S=window.CurrentscySchedules,file='research-ledger/soccer-registry/latest.json';
  const data=await latestLedgerJSON(file,x=>!!S.pool(x,now,R));
  return data?S.pool(data,now,R):null;
 };
 shared={day,at:now,promise:read().catch(()=>null)};
 return shared.promise;
}
async function todayFixtures(day){
 const pool=await sharedPool(Date.now());
 return pool?.rows.filter(e=>pacificDay(e.date)===day)||[];
}
function cachedGames(league){
 if(globalGames.day!==pacificDay(Date.now())||!globalGames.observed||Date.now()-globalGames.observed>=86400000)return [];
 return globalGames.rows.filter(e=>e.league===league&&visibleSoccerFixture(e)&&Date.parse(e.date)>Date.now()).map(e=>e.game);
}
async function globalLeagueGames(league,start){
 const date=n=>new Date(start+n*86400000).toISOString().slice(0,10).replace(/-/g,'');
 const path='/apis/site/v2/sports/soccer/'+league+'/scoreboard?dates=';
 async function read(host,dates){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
  try{
   const response=await fetch('https://'+host+path+dates+'&limit=500',{signal:controller.signal});
   if(!response.ok)throw Error('Schedule HTTP '+response.status);
   const json=await response.json();
   if(!json.leagues?.some(l=>l.slug===league)||!Array.isArray(json.events)||json.events.length>=500)throw Error('Invalid or truncated schedule');
   return json.events;
  }finally{clearTimeout(timer)}
 }
 let events,partial=false;
 try{events=await read('site.api.espn.com',date(0)+'-'+date(14))}
 catch(_){
  try{events=await read('site.web.api.espn.com',date(0)+'-'+date(14))}
  catch(_){
   // Match the existing single-competition date strategy when range requests fail.
   const count=window.CurrentscySoccerRegistry.visibilityDays(league)+2;
   const dates=Array.from({length:count},(_,i)=>date(i));events=[];let success=0;
   for(let i=0;i<dates.length;i+=3){
    const results=await Promise.allSettled(dates.slice(i,i+3).map(d=>read('site.api.espn.com',d)));
    for(const r of results){if(r.status==='fulfilled'){success++;events.push(...r.value)}else partial=true}
   }
   if(!success)throw Error('All daily schedule requests failed');
  }
 }
 const unique=new Map();
 for(const e of events){
  const ms=Date.parse(e.date),day=window.CurrentscyWeeklyPicks.pacificDate(ms),cs=e.competitions?.[0]?.competitors;
  if(e.id==null||!Number.isFinite(ms)||!Number.isFinite(day)||day<start||day>=start+14*86400000||!Array.isArray(cs)||cs.length!==2||!['home','away'].every(k=>cs.some(c=>c.homeAway===k&&c.team?.id&&c.team.displayName))||String(cs[0].team.id)===String(cs[1].team.id))continue;
  const id=String(e.id),game={id,name:e.name,date:e.date,status:e.status?.type?.description||'Scheduled',statusState:e.status?.type?.state||null,completed:!!e.status?.type?.completed,competitors:cs,sportsbookOdds:Array.isArray(e.competitions?.[0]?.odds)?e.competitions[0].odds:[],sportsbookObservedAt:new Date().toISOString()};
  unique.set(id,{id,date:game.date,league,game});
 }
 return {rows:[...unique.values()],partial};
}
async function loadGlobalGames(force=false){
 const now=Date.now(),day=pacificDay(now),start=window.CurrentscyWeeklyPicks.pacificDate(now);
 if(!Number.isFinite(start))return;
 if(globalGames.day===day&&(globalGames.pending||!force&&now-globalGames.at<120000))return;
 const previous=globalGames.day===day?globalGames:null;
 const current={day,at:now,pending:true,rows:previous?.rows||[],extra:previous?.extra||[],coverage:previous?.coverage||0,failed:[]};
 globalGames=current;
 const fresh=()=>globalGames===current&&pacificDay(Date.now())===day;
 const registry=window.CurrentscySoccerRegistry;
 const pool=await sharedPool(now,force);
 if(!fresh())return;
 const covered=new Set();
 if(pool){
  Object.assign(current,pool);
  for(const [id] of pool.labels)covered.add(id);
  const labels=new Map([...soccerLeagues,...pool.labels]);
  soccerLeagues.splice(0,soccerLeagues.length,...labels);
  current.total=pool.labels.length+current.failed.filter(id=>!covered.has(id)).length;
 }else{
  // Use a bounded fallback, even if a previous visit discovered 100+ leagues.
  const results=[],fallback=soccerLeagues.filter(([id])=>registry.legacy.includes(id));
  for(let i=0;i<fallback.length;i+=3){
   results.push(...await Promise.allSettled(fallback.slice(i,i+3).map(([id])=>globalLeagueGames(id,start))));
   if(!fresh())return;
  }
  current.rows=[];current.total=fallback.length;
  results.forEach((r,i)=>{
   const id=fallback[i][0];
   if(r.status==='rejected'||r.value.partial)current.failed.push(id);
   if(r.status==='fulfilled'){
    if(!r.value.partial||r.value.rows.length)covered.add(id);
    current.rows.push(...r.value.rows);
   }
  });
  current.rows.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  current.coverage=fallback.length-current.failed.length;current.fallback=true;
 }
 current.extra=[];current.pending=false;
 function refresh(final){
  if(state.page!=='sport'||state.sport!=='soccer')return;
  if(final&&extraLeague&&!current.extra.some(e=>e.league===extraLeague))extraLeague='';
  if(!soccerGlobal&&!visibleSoccerLeagues().some(([id])=>id===soccerLeague)){soccerGlobal=true;soccerLoadToken++}
  render();
 }
 refresh(false);
 const extra=await window.CurrentscySchedules.backup(covered,now);
 if(!fresh())return;
 current.extra=extra;
 if(extra.length||extraLeague)refresh(true);
}
function chooseSchedule(value){
 extraLeague=value.startsWith('openfootball:')?value.slice(13):'';
 if(!extraLeague)return false;
 soccerGlobal=true;soccerLoadToken++;state.sportTab='All Games';render();return true;
}
function extraRows(now=Date.now()){
 return globalGames.day===pacificDay(now)?(globalGames.extra||[]).filter(e=>Date.parse(e.date)>now):[];
}
function globalGamesPage(){
 const sp=getSport(),day=pacificDay(Date.now()),b=globalGames.day===day?globalGames:null;
 shown=extraLeague?[]:b?.rows||[];
 const extra=extraRows().filter(e=>!extraLeague||e.league===extraLeague);
 const label=league=>soccerLeagues.find(x=>x[0]===league)?.[1]||league;
 const date=g=>new Date(g.date).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' PT';
 const card=(e,i)=>{const g=e.game,done=isCompletedGame(g),score=c=>c?.score!=null&&c.score!==''&&Number.isFinite(Number(c.score))?String(c.score):'—',away=g.competitors.find(c=>c.homeAway==='away'),home=g.competitors.find(c=>c.homeAway==='home');
 if(done)return window.CurrentscyGameCard.shell({id:e.id,entry:i,variant:'completed',body:'<span class="team"><small class="muted">'+esc(label(e.league))+'</small>'+matchupTeams(g)+'<div class="date">'+esc(date(g)+' · '+g.status)+'</div><span class="completed-result-footer"><b>'+esc(score(away)+'–'+score(home))+'</b><strong class="completed-grade">Checking pick…</strong></span><small class="completed-pick" hidden></small><small class="date">View result →</small></span>'});
 return window.CurrentscyGameCard.row({id:e.id,entry:i,team:'<small class="muted">'+esc(label(e.league))+'</small>'+matchupTeams(g)+'<div class="date">'+esc(date(g)+' · '+g.status)+'</div>',summary:done?esc(score(away)+'–'+score(home)):'View →'})};
 const upcoming=[],completed=[];
 shown.forEach((e,i)=>{if(isCompletedGame(e.game)){if(pacificDay(e.date)===day&&!/cancel|postpon|abandon|suspend/i.test(e.game.status))completed.push(card(e,i))}else if(visibleSoccerFixture(e))upcoming.push(card(e,i))});
 const tabs=['All Games','Top Winners','Top Upsets'];
 const backup=extra.length?'<section class="panel cp-extra"><h3>OpenFootball · Schedule only</h3><p class="muted">Kickoffs in Pacific time. Predictions need verified team and game IDs.</p>'+extra.map(e=>'<article><small>'+esc(e.label)+' · '+esc(date(e))+'</small><strong>'+esc(e.away)+' at '+esc(e.home)+'</strong></article>').join('')+'</section>':'';
 const status=!b||b.pending&&!shown.length?'Loading all league schedules…':(upcoming.length+extra.length)+' matches · '+new Set([...shown.filter(e=>visibleSoccerFixture(e)),...extra].map(e=>e.league)).size+' competitions';
 return '<nav class="nav"><button data-home>⌂ Home</button>'+sports.map(x=>'<button data-sport="'+x.id+'" class="'+(x.id===sp.id?'active':'')+'">'+leagueMark(x)+' '+esc(x.name)+'</button>').join('')+'</nav><section class="hero" style="--accent:'+sp.color+'"><strong>'+leagueMark(sp)+' '+esc(sp.name)+'</strong></section>'+chooser()+'<div class="tabs">'+tabs.map(t=>'<button data-stab="'+t+'" class="'+(state.sportTab===t?'active':'')+'">'+esc(t==='Top Winners'?'Top 5 Winners':t==='Top Upsets'?'Top 5 Upsets':t)+'</button>').join('')+'</div><h2 class="section-title">Soccer · All Games</h2><p class="subtitle" id="status">'+esc(status)+' · Pacific time<br>Major leagues up to 7 days · Others up to 48 hours'+(b?.observed?' · Updated '+esc(date({date:b.observed})):b?.fallback?' · Limited schedule':'')+'</p>'+backup+(b?.failed.length||b?.fallback?'<p class="note">'+(b.failed.length?'Incomplete schedules for '+esc(b.failed.map(label).join(', '))+'.':'The full competition list is temporarily unavailable.')+' <button type="button" data-global-soccer-retry>Retry</button></p>':'')+(completed.length?'<section class="completed-games" data-completed-key="soccer:all:'+day+'" data-expanded="false"><button type="button" class="completed-toggle" data-completed-toggle aria-expanded="false" aria-controls="completed-results-list"><span>Completed games</span><span class="completed-count">'+completed.length+' today</span></button><div class="completed-grade-summary" hidden><span class="grade-hits"></span><span class="grade-misses"></span><span class="grade-other"></span></div><div class="completed-content" id="completed-results-list" hidden><div class="completed-list">'+completed.join('')+'</div></div></section>':'')+(upcoming.length?upcoming.join(''):extra.length?'':'<section class="panel">'+esc(!b||b.pending?'Loading matchups…':b.failed.length?'No matchups available from the loaded schedules.':'No upcoming or in-progress games found.')+'</section>');
}

// Selector visibility is based on observed fixtures, not the competition registry.
function visibleSoccerFixture(e,now=Date.now()){
 return window.CurrentscySoccerRegistry?.visibleFixture(e,now)===true;
}
function visibleSoccerLeagues(now=Date.now()){
 const rows=globalGames.day===pacificDay(now)?globalGames.rows:[];
 const active=new Set(window.CurrentscySoccerRegistry?.visibleLeagueIds(rows,now)||[]);
 return soccerLeagues.filter(([id])=>active.has(id)).sort((a,b)=>a[1].localeCompare(b[1]));
}
function filterSoccerPicker(picker){
 if(!picker||state.sport!=='soccer')return;
 const now=Date.now(),options=visibleSoccerLeagues(now),chosen=soccerGlobal?(extraLeague&&state.sportTab==='All Games'?'openfootball:'+extraLeague:'all'):soccerLeague;
 if(state.sportTab==='All Games'){
  for(const [id,label] of new Map(extraRows(now).map(e=>[e.league,e.label])))options.push(['openfootball:'+id,label+' · schedule only']);
 }
 // Keep a selected competition during initial loading, never advertise unverified alternatives.
 const checking=globalGames.day!==pacificDay(now)||globalGames.pending;
 if(checking&&chosen!=='all'&&!options.some(([id])=>id===chosen)){
  const selected=soccerLeagues.find(([id])=>id===chosen);if(selected)options.push(selected);
 }
 const all=document.createElement('option');all.value='all';all.textContent='All Leagues';
 const nodes=[all,...options.map(([id,label])=>{const o=document.createElement('option');o.value=id;o.textContent=label;return o})];
 picker.replaceChildren(...nodes);picker.value=nodes.some(o=>o.value===chosen)?chosen:'all';
}
function chooser(){return '<div class="soccer-league-picker"><label for="soccer-league-select">Competition</label><select id="soccer-league-select"><option value="all"'+(soccerGlobal?' selected':'')+'>All Leagues</option>'+visibleSoccerLeagues().map(([id,label])=>'<option value="'+esc(id)+'"'+(!soccerGlobal&&soccerLeague===id?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></div>'}
function page(){if(globalGamesActive())return globalGamesPage();const sp=getSport(),c=context(),b=cache.get(c.id);shown=b?.entries||[];const upset=c.kind==='upsets',label=upset?'Top 5 Potential Upsets':'Top 5 Game Winners',weekly=c.sport==='nfl',tabs=['All Games','Top Winners','Top Upsets',...(['ufc','tennis','ncaa','ncaab','soccer'].includes(sp.id)?[]:['Player Picks'])];
 const top='<nav class="nav"><button data-home>⌂ Home</button>'+sports.map(x=>'<button data-sport="'+x.id+'" class="'+(x.id===sp.id?'active':'')+'">'+leagueMark(x)+' '+esc(x.name)+'</button>').join('')+'</nav><section class="hero" style="--accent:'+sp.color+'"><strong>'+leagueMark(sp)+' '+esc(sp.name)+'</strong></section>'+(sp.id==='soccer'?chooser():'')+'<div class="tabs">'+tabs.map(t=>'<button data-stab="'+t+'" class="'+(state.sportTab===t?'active':'')+'">'+esc(t==='Top Upsets'?'Top 5 Upsets':t==='Top Winners'?(sp.id==='tennis'?'Top 10 Winners':'Top 5 Winners'):t)+'</button>').join('')+'</div><h2 class="section-title">'+label+'</h2><p class="subtitle" id="status">'+(weekly?'Weekly · official NFL week':'Daily · midnight Pacific')+(b?.coverage!=null?' · '+b.coverage+'/'+b.total+' league boards available':'')+'</p>';
 if(upset)return top+'<section class="panel">Market-based upsets are paused while market-data coverage is being verified. Top Winners uses sports evidence.</section>';
 const cards=shown.map((e,i)=>{if(upset){const card=window.CurrentscyUpsetExplanation.card(e,i,c.sport,e.league?(soccerLeagues.find(x=>x[0]===e.league)?.[1]||e.league):'');const result=window.CurrentscyV4814.grade(pickAuditReport,c.scope,e.game,e.underdog,'upset',e.capturedAt)||window.CurrentscyV4814.pending?.(e.game,e.capturedAt);return card.replace('</button>',window.CurrentscyV4814.panel(result,e.game,['tennis','ufc'].includes(c.sport)?null:e.forecast)+'</button>')}const p=e.forecast||{},g=e.game,chosen=upset?e.underdog:p.winner,opponent=upset?e.favorite:g.competitors?.find(x=>x.team?.displayName!==chosen)?.team?.displayName||'',t=g.competitors?.find(x=>x.team?.displayName===chosen)?.team,rank=upset?e.rankScore:p.rankScore,date=new Date(e.date).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' PT',source=e.league?(soccerLeagues.find(x=>x[0]===e.league)?.[1]||e.league):'';
 return window.CurrentscyGameCard.shell({id:e.id,entry:i,variant:'globalWinner',body:'<div class="upset-rank"><span class="rank">'+(i+1)+'</span><small>'+esc(source||sp.name)+'</small></div><div class="upset-team">'+(t?.logo?'<img loading="lazy" src="'+esc(t.logo)+'" alt="">':'')+'<strong>'+esc(chosen)+'</strong></div><div class="date">vs '+esc(opponent)+'</div><div class="date">'+esc(date)+'</div><div class="upset-metric"><span>Model rank</span><b>'+Math.round(rank*100)+'/100</b></div>'+(upset?'<div class="upset-metric"><span>Kalshi midpoint</span><b>'+Math.round(e.marketProbability*100)+'%</b></div>'+(Number.isFinite(e.gap)?'<div class="upset-metric"><span>Estimate gap*</span><b>'+ (e.gap>=0?'+':'')+(e.gap*100).toFixed(1)+' pp</b></div>':''):'')+'<p class="upset-reason">'+esc(upset?e.reason:p.reason||'Model-qualified winner')+'</p>'+(upset&&e.revision?'<p class="upset-reason" style="color:#e7bd63">Pregame update: '+esc(e.revision.status==='supported'?'Still supported':'No longer qualifies')+' · original pick retained</p>':'')+(c.kind==='daily'?window.CurrentscyV4814.panel(window.CurrentscyV4814.grade(pickAuditReport,c.scope,g,p.winner,'top',e.capturedAt)||window.CurrentscyV4814.pending?.(g,e.capturedAt),g,p):'')})}).join('');
 const tennisScheduled=c.sport==='tennis'?(scheduleCache.tennis||[]).filter(g=>!g.completed&&Date.parse(g.date)>Date.now()&&pacificDay(g.date)===c.key&&!/cancel|postpon|retir|walkover|withdraw|suspend|abandon/i.test(g.status||'')).length:0;
 const message=!b?'Loading shared pregame board…':c.sport==='tennis'&&b.status==='no-upcoming'&&tennisScheduled?'Upcoming matches found; waiting for the shared market and model evaluation.':b.status==='market-unavailable'?'No verified pregame Kalshi winner markets matched yet.':b.status==='no-upcoming'?'No upcoming matchups in this period when the board was collected.':b.status==='unavailable'?'Shared pregame board not available yet. Retrying automatically.':b.status==='partial'?'Some league boards are unavailable; no complete global ranking yet.':'No qualified picks for this period.';
 const report=pickAuditReport?.scopes?.[c.scope],a=report?.upsets;
 return top+(cards?'<div class="'+(upset?'upset-full-list':'upset-grid')+'">'+cards+'</div>':'<section class="panel">'+esc(message)+(c.sport==='tennis'&&b?'<p class="muted">'+Math.max(tennisScheduled,b.scheduled||0)+' upcoming fixtures · '+(b.marketMatched||0)+' verified market matches · '+(b.entries?.length||0)+' qualifying upsets</p>':'')+'</section>')+(b?.status==='partial'&&cards?'<p class="note">Partial global ranking · missing leagues may change the order.</p>':b?.status==='provisional'?'<p class="note">Provisional global ranking · awaiting shared publication.</p>':'')+(b?.insufficientEvidence?.length?'<p class="note">'+esc(b.insufficientEvidence.length)+' competitions lacked enough evidence for predictions. Their fixtures remain in All Games.</p>':'')+(b?.marketUnavailable?'<p class="note">'+b.marketUnavailable+' league board(s) have no verified winner-market matches.</p>':'')+(upset?'<p class="note">Market-defined underdogs only · rank is not a calibrated win probability. *Raw model estimate minus normalized midpoint, not verified value.</p>':'<p class="note">Global rankings use qualified league predictions; rank is not a calibrated probability.</p>')+(a&&upset?'<details class="prediction-disclosure"><summary>Upset prediction history</summary><p>'+a.hits+'/'+a.graded+' graded · '+a.pending+' pending</p>'+ (report.recentUpsets||[]).slice(0,10).map(x=>'<p><b>'+esc(x.winner)+' · '+esc(x.status)+'</b><br>'+esc(x.review||x.reason||'')+'</p>').join('')+'</details>':'')
}
function activate(button,{completed=false}={}){if(button.dataset.upsetEntry==null)return false;const e=shown[Number(button.dataset.upsetEntry)];if(!e||String(e.id)!==button.dataset.game||String(e.game?.id)!==button.dataset.game)return false;const sport=state.sport;if(completed&&(!globalGamesActive()||!isCompletedGame(e.game)))return false;if(globalGamesActive()){const changed=e.league!==soccerLeague;if(changed)delete predictionCache.soccer;soccerLeague=e.league;adapters.soccer='soccer/'+e.league;const token=++soccerLoadToken;scheduleCache.soccer=shown.filter(x=>x.league===e.league).map(x=>x.game);if(!isCompletedGame(e.game)&&Date.parse(e.date)>Date.now()&&!predictionCache.soccer?.[e.id])queueMicrotask(()=>{if(state.page==='game'&&state.sport==='soccer'&&state.game===String(e.id)&&token===soccerLoadToken)buildForecasts('soccer',[e.game],token).then(()=>{if(state.page==='game'&&state.sport==='soccer'&&state.game===String(e.id)&&token===soccerLoadToken)render()}).catch(()=>{})});return true}if(sport==='soccer'&&e.league&&e.league!==soccerLeague){soccerLeague=e.league;adapters.soccer='soccer/'+e.league;soccerLoadToken++;delete scheduleCache.soccer;delete predictionCache.soccer;}const list=scheduleCache[sport]||=[];if(!list.some(g=>String(g.id)===String(e.id)))list.push(e.game);(predictionCache[sport]||={})[e.id]??=e.forecast}
const warningCache=new Map();async function warnings(view){if(state.page!=='sport'||state.sportTab!=='Top Winners')return;const c=context();if(!c.key)return;const scope=c.scope,key=c.key,token=scope+'|'+key;let b=warningCache.get(token);if(!b||Date.now()-b.at>120000){const pending={at:Date.now(),board:null};warningCache.set(token,pending);try{pending.board=await read('upsets',scope,key)}catch(_){}b=pending}if(state.page!=='sport'||state.sportTab!=='Top Winners'||context().scope!==scope||context().key!==key)return;for(const e of b.board?.entries||[]){if(!Number.isFinite(e.modelEstimate)||e.modelEstimate<(c.sport==='soccer'?.30:.40))continue;for(const btn of view.querySelectorAll('[data-game]')){if(btn.dataset.game!==String(e.id)||btn.querySelector('.upset-risk-note'))continue;const forecast=btn.dataset.upsetEntry!=null?shown[Number(btn.dataset.upsetEntry)]?.forecast:predictionCache[c.sport]?.[e.id];if(forecast?.winner!==e.favorite)continue;const note=document.createElement('small');note.className='upset-risk-note';note.style.cssText='display:block;color:#e7bd63;font-size:11px;margin-top:5px';note.textContent='Upset watch: '+e.underdog;btn.append(note)}}}

// Independent, authorized sportsbook observation for a single exact fixture.
const quoteCache=new Map(),quoteEndpoint='https://currentscy-picks-api.johnnybawmie.workers.dev/game-card-quotes';
function catalog(sp,league,g,now){
 const sport=sp==='soccer'?'soccer:'+league:sp==='ncaa'?'ncaaf':sp;
 if(!['nfl','nba','nhl','mlb','ncaaf','ncaab','soccer:eng.1','soccer:uefa.champions','soccer:usa.1'].includes(sport))return Promise.resolve(null);
 const away=g.competitors?.find(c=>c.homeAway==='away')?.team?.abbreviation,home=g.competitors?.find(c=>c.homeAway==='home')?.team?.abbreviation,kick=Date.parse(g.date);
 if(!/^[A-Z]{2,4}$/.test(away||'')||! /^[A-Z]{2,4}$/.test(home||'')||!Number.isFinite(kick)||kick<=now||kick>now+8*86400000)return Promise.resolve(null);
 const kickoff=new Date(kick).toISOString(),key=[sport,away,home,kickoff].join('|'),old=quoteCache.get(key);
 if(old&&now-old.at<600000)return old.promise;
 const url=quoteEndpoint+'?'+new URLSearchParams({sport,away,home,kickoff});
 const promise=fetch(url,{credentials:'omit',signal:AbortSignal.timeout(12000)}).then(async r=>{if(!r.ok)return null;const d=await r.json(),q=d.observation,at=Date.parse(q?.observedAt);return d.ok&&d.sport===sport&&d.away===away&&d.home===home&&d.kickoff===kickoff&&q?.source==='SportsGameOdds'&&at<=Date.now()&&at<kick&&Date.now()-at<=45*60000?q:null}).catch(()=>null);
 quoteCache.set(key,{at:now,promise});return promise;
}
function cardSpread(g,now){
 const at=Date.parse(g.sportsbookObservedAt),kick=Date.parse(g.date);if(!Number.isFinite(at)||at>now||!Number.isFinite(kick))return null;
 const sides=Object.fromEntries((g.competitors||[]).map(c=>[c.homeAway,c.team]));
 for(const row of g.sportsbookOdds||[]){
  const provider=String(row.provider?.name||'').trim();if(!provider||!sides.home||!sides.away)continue;
  const label=String(row.details||'').trim(),m=label.match(/^(.+?)\s+([+-]\d+(?:\.\d+)?)$/);
  if(now<kick&&now-at<=180000&&m&&Number(m[2])<0){
   const team=Object.values(sides).filter(t=>[t.abbreviation,t.displayName,t.shortDisplayName].some(n=>String(n||'').toUpperCase()===m[1].toUpperCase()));
   if(team.length===1)return {text:label,source:provider};
  }
  const closed=row.pointSpread?.home?.close?.line,away=row.pointSpread?.away?.close?.line;
  if(now>=kick&&typeof closed==='number'&&typeof away==='number'&&Number.isFinite(closed)&&closed===-away&&closed!==0){const team=closed<0?sides.home:sides.away;return {text:(team.abbreviation||team.displayName)+' '+(closed<0?closed:away),source:provider+' closing'};}
 }
 return null;
}
function cardForecast(sp,league,g,e,now){
 const P=window.CurrentscyProductionForecast;if(!P)return null;
 const scope=sp==='soccer'?'soccer:'+league:sp,started=Date.parse(g.date)<=now;
 const boards=sp==='nfl'?[...sharedNFLBoards.values()]:sp==='ncaa'?[ncaaDailyState.board]:[publishedDailyBoards.get(scope),dailyWinnerSnapshots.get(scope)];
 if(e?.forecast)boards.unshift({scope,entries:[e]});
 const local=sp!=='soccer'||league===soccerLeague,archive=local?archivedGameForecasts.get(archivedForecastKey(sp,g)):null,current=local?predictionCache[sp]?.[g.id]:null;
 return P.resolve(scope,g,{boards,archive:archive?.forecast,current:P.currentAnalysis(scope,g,current)||current,started});
}
function marketCardPanel(node,g,d,spread,live){
 if(!node.isConnected)return;
 if(d?.source!=='SportsGameOdds')d=null;
 const labels={away:g.competitors?.find(c=>c.homeAway==='away')?.team,home:g.competitors?.find(c=>c.homeAway==='home')?.team};
 const name=k=>k==='draw'?'Draw':labels[k]?.abbreviation||labels[k]?.displayName||k;
 const pct=v=>Number((v*100).toFixed(1))+'%';
 const lines=d?Object.keys(d.values).map(k=>name(k)+' '+pct(d.values[k])).join('  ·  '):'Verified market odds unavailable';
 const badge=d?.disagreement?'★ Model vs market favorite: '+name(d.favorite):'';
 const label=d?d.source+' · '+d.book+' · normalized market probability · '+new Date(d.observedAt).toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'})+' PT':'Market';
 const extra=d?.spread?'Spread: '+name('home')+' '+d.spread.home+' · '+d.book+(Number.isFinite(d.total)?' · Total '+d.total:''):Number.isFinite(d?.total)?'Total: '+d.total:'';
 const display=JSON.stringify([lines,badge,label,extra]);let panel=node.querySelector('.cp-market-observation');
 if(panel?.dataset.marketDisplay===display)return;
 if(!panel){panel=document.createElement('span');panel.className='cp-market-observation';panel.style.cssText='display:block;grid-column:1/-1;text-align:left;margin:7px 0 0;padding:7px 9px;border:1px solid #554a32;border-radius:9px;font-size:12px;color:#d6dbe4;line-height:1.4;white-space:normal';node.append(panel);}
 panel.dataset.marketDisplay=display;panel.dataset.marketStatus=d?'verified':'unavailable';panel.dataset.disagreement=String(!!badge);panel.replaceChildren();
 const add=(content,bold=false)=>{if(!content)return;const x=document.createElement(bold?'strong':'span');x.style.cssText='display:block;'+(bold?'color:#f4c35b;font-size:14px;':'');x.textContent=content;panel.append(x)};
 add(badge,true);add(lines,!!d);if(d)add(label);add(extra);
}
function paintMarkets(view=document.getElementById('view')){
 if(!view||document.hidden||state.page!=='sport'||!['All Games','Top Winners'].includes(state.sportTab))return;
 const sp=state.sport,now=Date.now(),F=window.CurrentscyMarketFavorite;
 if(!F)return;
 for(const node of view.querySelectorAll('[data-game]:not(.completed-game)')){
  const candidate=node.dataset.upsetEntry==null?null:shown[Number(node.dataset.upsetEntry)],e=candidate&&String(candidate.id)===node.dataset.game?candidate:null,g=e?e.game:(scheduleCache[sp]||[]).find(x=>String(x.id)===node.dataset.game);
  if(!g||isCompletedGame(g)||!g.id)continue;
  const league=sp==='soccer'?(e?.league||soccerLeague):'',live=Date.parse(g.date)<=now;
  if(live&&g.statusState!=='in'&&!/in progress|halftime|end of period|live/i.test(g.status||''))continue;
  if(live){marketCardPanel(node,g,null,null,live);continue;}
  catalog(sp,league,g,now).then(q=>{
   if(!node.isConnected||state.page!=='sport'||state.sport!==sp)return;
   const time=Date.now(),keys=sp==='soccer'?['away','home','draw']:['away','home'];
   if(!q||!keys.every(k=>Number.isFinite(q.values?.[k])&&q.values[k]>0&&q.values[k]<1)||Math.abs(keys.reduce((n,k)=>n+q.values[k],0)-1)>.001){marketCardPanel(node,g,null,null,false);return;}
   let p=null;try{p=cardForecast(sp,league,g,e,time)}catch(_){}
   const picked=F.chosen(g,p,sp),favorite=F.favorite(q.values);
   marketCardPanel(node,g,{...q,favorite,disagreement:!!picked&&!!favorite&&picked!==favorite},null,false);
  }).catch(()=>{if(node.isConnected)marketCardPanel(node,g,null,null,false)});
 }
}
let lastCardRefresh=0;
setInterval(()=>{if(!document.hidden&&state.page==='sport'){const now=Date.now();if(now-lastCardRefresh>=45000){lastCardRefresh=now;paintMarkets()}if(state.sport==='soccer')loadGlobalGames()}},15000);
function decorate(view){
 if(state.page!=='sport')return;
 if(state.sport==='soccer'){
  if(state.sportTab!=='All Games')extraLeague='';
  filterSoccerPicker(view.querySelector('#soccer-league-select'));
  const retry=view.querySelector('[data-global-soccer-retry]');
  if(retry)retry.onclick=()=>loadGlobalGames(true);
  if(!globalGamesActive())queueMicrotask(()=>loadGlobalGames());
  else {const panel=view.querySelector('[data-completed-key]'),day=pacificDay(Date.now());if(panel)paintGlobalSoccerCompleted(panel,shown.filter(e=>isCompletedGame(e.game)&&pacificDay(e.date)===day&&!/cancel|postpon|abandon|suspend/i.test(e.game.status))).catch(()=>{});}
 }
 view.querySelectorAll?.('[data-stab="Top Upsets"]').forEach(button=>button.remove());
 paintMarkets(view);
}
return {active,page,decorate,activate,load,todayFixtures,chooseSchedule,cachedGames};
})();
