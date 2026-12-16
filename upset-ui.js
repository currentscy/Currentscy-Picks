/* Shared prediction boards. Never manufacture market prices or upset picks. */
window.CurrentscyUpsetUI=(()=>{
const cache=new Map(),requests=new Map();let shown=[];
function context(){const sport=state.sport,kind=state.sportTab==='Top Upsets'?'upsets':'daily',scope=sport==='soccer'?(soccerGlobal?'soccer:all':'soccer:'+soccerLeague):sport,key=sport==='nfl'?window.CurrentscyWeeklyPicks.cohort(scheduleCache.nfl||[],Date.now()).weekKey:pacificDay(Date.now());return {sport,kind,scope,key,id:kind+'|'+scope+'|'+key}}
function globalGamesActive(){return state.page==='sport'&&state.sport==='soccer'&&soccerGlobal&&state.sportTab==='All Games'}
function active(){return globalGamesActive()||state.page==='sport'&&(state.sportTab==='Top Upsets'||state.sport==='soccer'&&soccerGlobal&&state.sportTab==='Top Winners')}
function validate(b,scope,key,kind){return b&&b.scope===scope&&(kind==='upsets'?b.key:b.day)===key&&Array.isArray(b.entries)&&b.entries.length<=5&&b.entries.every(e=>e.game&&String(e.id)===String(e.game.id)&&e.date===e.game.date&&Number.isFinite(Date.parse(e.capturedAt))&&Date.parse(e.capturedAt)<Date.parse(e.date)&&Date.parse(e.capturedAt)<=Date.now()&&Number.isFinite(kind==='upsets'?e.rankScore:e.forecast?.rankScore))}
async function read(kind,scope,key){const file='research-ledger/'+kind+'/'+scope.replace(':','-')+'/'+key+'.json';const b=typeof latestLedgerJSON==='function'?await latestLedgerJSON(file,x=>validate(x,scope,key,kind)&&Number.isFinite(Date.parse(x.observedAt))&&Date.parse(x.observedAt)<=Date.now()+60000):await evidenceJSON('./'+file+'?minute='+Math.floor(Date.now()/60000));if(!validate(b,scope,key,kind))throw Error('Invalid board');return b}
async function load(){if(globalGamesActive())return loadGlobalGames();if(!active())return;const c=context(),now=Date.now();if(!c.key||now<(requests.get(c.id)||0))return;requests.set(c.id,now+120000);
 try{let b;if(c.scope==='soccer:all'){try{b=await read(c.kind,c.scope,c.key)}catch(_){}if(!b){const rows=await Promise.all(soccerLeagues.map(async ([league])=>{try{return {league,board:await read(c.kind,'soccer:'+league,c.key)}}catch(_){return null}}));const available=rows.filter(Boolean);b={scope:c.scope,key:c.key,status:available.length===rows.length?'provisional':'partial',coverage:available.length,total:rows.length,marketUnavailable:c.kind==='upsets'?available.filter(x=>x.board.status==='market-unavailable').length:0,entries:available.flatMap(({league,board})=>board.entries.filter(e=>Date.parse(e.date)>Date.now()).map(e=>({...e,league}))).sort((a,b)=>(c.kind==='upsets'?b.rankScore-a.rankScore:b.forecast.rankScore-a.forecast.rankScore)||a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).slice(0,5)}}}
 else b=await read(c.kind,c.scope,c.key);
 if(c.kind==='upsets'&&b.entries.length){const scopes=[...new Set(b.entries.map(e=>c.scope==='soccer:all'?'soccer:'+e.league:c.scope))],revisions=await Promise.all(scopes.map(async scope=>{try{const a=await evidenceJSON('./research-ledger/upset-revisions/'+scope.replace(':','-')+'/'+c.key+'.json?minute='+Math.floor(Date.now()/60000));return Array.isArray(a)?a:[]}catch(_){return []}}));b={...b,entries:b.entries.map(e=>{const rows=revisions[scopes.indexOf(c.scope==='soccer:all'?'soccer:'+e.league:c.scope)]||[],r=rows.filter(r=>String(r.gameId)===String(e.id)&&r.kickoff===e.date&&Date.parse(r.observedAt)>=Date.parse(e.sourceCapturedAt||e.capturedAt)&&Date.parse(r.observedAt)<Date.parse(e.date)&&Date.parse(r.observedAt)<=Date.now()).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt))[0];return r?{...e,revision:r}:e})}}cache.set(c.id,b);
 }catch(_){if(!cache.has(c.id))cache.set(c.id,{status:'unavailable',entries:[]})}
 if(active()&&context().id===c.id)render()
}

/* All Leagues fixtures are separate from ranking boards and per-league model caches. */
let globalGames={day:null,at:0,pending:false,rows:[],coverage:0,failed:[]};
async function globalLeagueGames(league,start){
 const date=n=>new Date(start+n*86400000).toISOString().slice(0,10).replace(/-/g,'');
 const path='/apis/site/v2/sports/soccer/'+league+'/scoreboard?dates=';
 async function read(host,dates){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
  try{
   const response=await fetch('https://'+host+path+dates+'&limit=500',{signal:controller.signal});
   if(!response.ok)throw Error('Schedule HTTP '+response.status);
   const json=await response.json();
   if(!Array.isArray(json.events)||json.events.length>=500)throw Error('Invalid or truncated schedule');
   return json.events;
  }finally{clearTimeout(timer)}
 }
 let events,partial=false;
 try{events=await read('site.api.espn.com',date(0)+'-'+date(14))}
 catch(_){
  try{events=await read('site.web.api.espn.com',date(0)+'-'+date(14))}
  catch(_){
   // Match the existing single-competition date strategy when range requests fail.
   const dates=Array.from({length:15},(_,i)=>date(i));events=[];let success=0;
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
  if(e.id==null||!Number.isFinite(ms)||!Number.isFinite(day)||day<start||day>=start+14*86400000||!Array.isArray(cs)||cs.length!==2)continue;
  const id=String(e.id),game={id,name:e.name,date:e.date,status:e.status?.type?.description||'Scheduled',statusState:e.status?.type?.state||null,completed:!!e.status?.type?.completed,competitors:cs,sportsbookOdds:Array.isArray(e.competitions?.[0]?.odds)?e.competitions[0].odds:[],sportsbookObservedAt:new Date().toISOString()};
  unique.set(id,{id,date:game.date,league,game});
 }
 return {rows:[...unique.values()],partial};
}
async function loadGlobalGames(force=false){
 const now=Date.now(),day=pacificDay(now),start=window.CurrentscyWeeklyPicks.pacificDate(now);
 if(!Number.isFinite(start))return;
 if(globalGames.day===day&&(globalGames.pending||!force&&now-globalGames.at<120000))return;
 const previous=globalGames.day===day?globalGames.rows:[];
 const current={day,at:now,pending:true,rows:previous,coverage:globalGames.day===day?globalGames.coverage:0,failed:globalGames.day===day?globalGames.failed:[]};
 globalGames=current;
 // One shared published catalog supplies every verified competition without per-browser fan-out.
 try{
  const registry=window.CurrentscySoccerRegistry;
  const snapshot=typeof latestLedgerJSON==='function'?await latestLedgerJSON('research-ledger/soccer-registry/latest.json',x=>x.day===day&&registry?.validSnapshot(x,now)):await evidenceJSON('./research-ledger/soccer-registry/latest.json?minute='+Math.floor(now/60000));
  if(!registry?.validSnapshot(snapshot,now)||snapshot.day!==day)throw Error('Stale competition registry');
  if(globalGames!==current||pacificDay(Date.now())!==day)return;
  window.CurrentscySoccerEvidence?.applyRegistry(snapshot);
  const labels=new Map([...soccerLeagues,...snapshot.competitions.map(c=>[c.id,c.label])]);
  soccerLeagues.splice(0,soccerLeagues.length,...labels);
  current.rows=snapshot.competitions.flatMap(c=>c.games).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)||a.league.localeCompare(b.league)||a.id.localeCompare(b.id));
  const fullWindow=c=>!c.coverage||c.coverage==='14-day'||c.coverage==='visibility-window'&&c.windowDays>=registry.visibilityDays(c.id);current.coverage=snapshot.competitions.filter(fullWindow).length;current.limited=snapshot.competitions.filter(c=>!fullWindow(c)).map(c=>c.id);current.failed=[...new Set([...(snapshot.failed||[]).map(c=>c.id),...current.limited])];current.pending=false;
  if(state.page==='sport'&&state.sport==='soccer'){
   if(!soccerGlobal&&!visibleSoccerLeagues().some(([id])=>id===soccerLeague)){soccerGlobal=true;soccerLoadToken++}
   render();
  }
  return;
 }catch(_){}
 const results=[];
 const legacy=new Set(window.CurrentscySoccerRegistry?.legacy||soccerLeagues.map(([id])=>id));
 const fallbackLeagues=soccerLeagues.filter(([id])=>legacy.has(id));
 for(let i=0;i<fallbackLeagues.length;i+=3){
  results.push(...await Promise.allSettled(fallbackLeagues.slice(i,i+3).map(([league])=>globalLeagueGames(league,start))));
  if(globalGames!==current||pacificDay(Date.now())!==day)return;
 }
 if(globalGames!==current||pacificDay(Date.now())!==day)return;
 const rows=new Map(),failed=[];
 results.forEach((result,i)=>{
  const league=fallbackLeagues[i][0];
  const incomplete=result.status==='rejected'||result.value.partial;
  if(incomplete)failed.push(league);
  const entries=result.status==='fulfilled'?[...(incomplete?previous.filter(e=>e.league===league):[]),...result.value.rows]:previous.filter(e=>e.league===league);
  for(const e of entries)rows.set(e.league+'|'+e.id,e);
 });
 current.rows=[...rows.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)||a.league.localeCompare(b.league)||a.id.localeCompare(b.id));
 current.coverage=results.length-failed.length;current.failed=failed;current.pending=false;
 if(state.page==='sport'&&state.sport==='soccer'){
  if(!soccerGlobal&&!visibleSoccerLeagues().some(([id])=>id===soccerLeague)){soccerGlobal=true;soccerLoadToken++;}
  render();
 }
}
function globalGamesPage(){
 const sp=getSport(),day=pacificDay(Date.now()),b=globalGames.day===day?globalGames:null;
 shown=b?.rows||[];
 const label=league=>soccerLeagues.find(x=>x[0]===league)?.[1]||league;
 const date=g=>new Date(g.date).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' PT';
 const card=(e,i)=>{const g=e.game,done=isCompletedGame(g),score=c=>c?.score!=null&&c.score!==''&&Number.isFinite(Number(c.score))?String(c.score):'—',away=g.competitors.find(c=>c.homeAway==='away'),home=g.competitors.find(c=>c.homeAway==='home');
 return window.CurrentscyGameCard.row({id:e.id,entry:i,team:'<small class="muted">'+esc(label(e.league))+'</small>'+matchupTeams(g)+'<div class="date">'+esc(date(g)+' · '+g.status)+'</div>',summary:done?esc(score(away)+'–'+score(home)):'View →'})};
 const upcoming=[],completed=[];
 shown.forEach((e,i)=>{if(isCompletedGame(e.game)){if(pacificDay(e.date)===day&&!/cancel|postpon|abandon|suspend/i.test(e.game.status))completed.push(card(e,i))}else if(visibleSoccerFixture(e))upcoming.push(card(e,i))});
 const tabs=['All Games','Top Winners','Top Upsets'];
 const status=!b||b.pending&&!shown.length?'Loading all league schedules…':b.coverage+'/'+soccerLeagues.length+' complete display-window schedules'+(b.limited?.length?' · '+b.limited.length+' incomplete':'')+' · '+upcoming.length+' upcoming or in progress';
 return '<nav class="nav"><button data-home>⌂ Home</button>'+sports.map(x=>'<button data-sport="'+x.id+'" class="'+(x.id===sp.id?'active':'')+'">'+leagueMark(x)+' '+esc(x.name)+'</button>').join('')+'</nav><section class="hero" style="--accent:'+sp.color+'"><strong>'+leagueMark(sp)+' '+esc(sp.name)+'</strong></section>'+chooser()+'<div class="tabs">'+tabs.map(t=>'<button data-stab="'+t+'" class="'+(state.sportTab===t?'active':'')+'">'+esc(t==='Top Winners'?'Top 5 Winners':t==='Top Upsets'?'Top 5 Upsets':t)+'</button>').join('')+'</div><h2 class="section-title">Soccer · All Games</h2><p class="subtitle" id="status">Major leagues: next 7 days · Smaller leagues: next 48 hours · Pacific time · '+esc(status)+'</p>'+(b?.failed.length?'<p class="note">Incomplete coverage: '+esc(b.failed.map(label).join(', '))+'. Previously loaded fixtures may be shown. <button type="button" data-global-soccer-retry>Retry</button></p>':'')+(completed.length?'<details class="prediction-disclosure"><summary>Completed games · '+completed.length+' today</summary>'+completed.join('')+'</details>':'')+(upcoming.length?upcoming.join(''):'<section class="panel">'+esc(!b||b.pending?'Loading matchups…':b.failed.length?'No matchups available from the loaded schedules.':'No upcoming or in-progress games found.')+'</section>');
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
 const now=Date.now(),options=visibleSoccerLeagues(now),chosen=soccerGlobal?'all':soccerLeague;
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
 const cards=shown.map((e,i)=>{if(upset){const card=window.CurrentscyUpsetExplanation.card(e,i,c.sport,e.league?(soccerLeagues.find(x=>x[0]===e.league)?.[1]||e.league):'');const result=window.CurrentscyV4814.grade(pickAuditReport,c.scope,e.game,e.underdog,'upset',e.capturedAt)||window.CurrentscyV4814.pending?.(e.game,e.capturedAt);return card.replace('</button>',window.CurrentscyV4814.panel(result,e.game,['tennis','ufc'].includes(c.sport)?null:e.forecast)+'</button>')}const p=e.forecast||{},g=e.game,chosen=upset?e.underdog:p.winner,opponent=upset?e.favorite:g.competitors?.find(x=>x.team?.displayName!==chosen)?.team?.displayName||'',t=g.competitors?.find(x=>x.team?.displayName===chosen)?.team,rank=upset?e.rankScore:p.rankScore,date=new Date(e.date).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' PT',source=e.league?(soccerLeagues.find(x=>x[0]===e.league)?.[1]||e.league):'';
 return window.CurrentscyGameCard.shell({id:e.id,entry:i,variant:'globalWinner',body:'<div class="upset-rank"><span class="rank">'+(i+1)+'</span><small>'+esc(source||sp.name)+'</small></div><div class="upset-team">'+(t?.logo?'<img loading="lazy" src="'+esc(t.logo)+'" alt="">':'')+'<strong>'+esc(chosen)+'</strong></div><div class="date">vs '+esc(opponent)+'</div><div class="date">'+esc(date)+'</div><div class="upset-metric"><span>Model rank</span><b>'+Math.round(rank*100)+'/100</b></div>'+(upset?'<div class="upset-metric"><span>Kalshi midpoint</span><b>'+Math.round(e.marketProbability*100)+'%</b></div>'+(Number.isFinite(e.gap)?'<div class="upset-metric"><span>Estimate gap*</span><b>'+ (e.gap>=0?'+':'')+(e.gap*100).toFixed(1)+' pp</b></div>':''):'')+'<p class="upset-reason">'+esc(upset?e.reason:p.reason||'Model-qualified winner')+'</p>'+(upset&&e.revision?'<p class="upset-reason" style="color:#e7bd63">Pregame update: '+esc(e.revision.status==='supported'?'Still supported':'No longer qualifies')+' · original pick retained</p>':'')+(c.kind==='daily'?window.CurrentscyV4814.panel(window.CurrentscyV4814.grade(pickAuditReport,c.scope,g,p.winner,'top',e.capturedAt)||window.CurrentscyV4814.pending?.(g,e.capturedAt),g,p):'')})}).join('');
 const tennisScheduled=c.sport==='tennis'?(scheduleCache.tennis||[]).filter(g=>!g.completed&&Date.parse(g.date)>Date.now()&&pacificDay(g.date)===c.key&&!/cancel|postpon|retir|walkover|withdraw|suspend|abandon/i.test(g.status||'')).length:0;
 const message=!b?'Loading shared pregame board…':c.sport==='tennis'&&b.status==='no-upcoming'&&tennisScheduled?'Upcoming matches found; waiting for the shared market and model evaluation.':b.status==='market-unavailable'?'No verified pregame Kalshi winner markets matched yet.':b.status==='no-upcoming'?'No upcoming matchups in this period when the board was collected.':b.status==='unavailable'?'Shared pregame board not available yet. Retrying automatically.':b.status==='partial'?'Some league boards are unavailable; no complete global ranking yet.':'No qualified picks for this period.';
 const report=pickAuditReport?.scopes?.[c.scope],a=report?.upsets;
 return top+(cards?'<div class="'+(upset?'upset-full-list':'upset-grid')+'">'+cards+'</div>':'<section class="panel">'+esc(message)+(c.sport==='tennis'&&b?'<p class="muted">'+Math.max(tennisScheduled,b.scheduled||0)+' upcoming fixtures · '+(b.marketMatched||0)+' verified market matches · '+(b.entries?.length||0)+' qualifying upsets</p>':'')+'</section>')+(b?.status==='partial'&&cards?'<p class="note">Partial global ranking · missing leagues may change the order.</p>':b?.status==='provisional'?'<p class="note">Provisional global ranking · awaiting shared publication.</p>':'')+(b?.insufficientEvidence?.length?'<p class="note">'+esc(b.insufficientEvidence.length)+' competitions lacked enough evidence for predictions. Their fixtures remain in All Games.</p>':'')+(b?.marketUnavailable?'<p class="note">'+b.marketUnavailable+' league board(s) have no verified winner-market matches.</p>':'')+(upset?'<p class="note">Market-defined underdogs only · rank is not a calibrated win probability. *Raw model estimate minus normalized midpoint, not verified value.</p>':'<p class="note">Global rankings use qualified league predictions; rank is not a calibrated probability.</p>')+(a&&upset?'<details class="prediction-disclosure"><summary>Upset prediction history</summary><p>'+a.hits+'/'+a.graded+' graded · '+a.pending+' pending</p>'+ (report.recentUpsets||[]).slice(0,10).map(x=>'<p><b>'+esc(x.winner)+' · '+esc(x.status)+'</b><br>'+esc(x.review||x.reason||'')+'</p>').join('')+'</details>':'')
}
function activate(button){if(button.dataset.upsetEntry==null)return;const e=shown[Number(button.dataset.upsetEntry)];if(!e||String(e.id)!==button.dataset.game)return;const sport=state.sport;if(globalGamesActive()){const changed=e.league!==soccerLeague;if(changed)delete predictionCache.soccer;soccerLeague=e.league;adapters.soccer='soccer/'+e.league;const token=++soccerLoadToken;scheduleCache.soccer=shown.filter(x=>x.league===e.league).map(x=>x.game);if(!isCompletedGame(e.game)&&Date.parse(e.date)>Date.now()&&!predictionCache.soccer?.[e.id])queueMicrotask(()=>{if(state.page==='game'&&state.sport==='soccer'&&state.game===String(e.id)&&token===soccerLoadToken)buildForecasts('soccer',[e.game],token).then(()=>{if(state.page==='game'&&state.sport==='soccer'&&state.game===String(e.id)&&token===soccerLoadToken)render()}).catch(()=>{})});return}if(sport==='soccer'&&e.league&&e.league!==soccerLeague){soccerLeague=e.league;adapters.soccer='soccer/'+e.league;soccerLoadToken++;delete scheduleCache.soccer;delete predictionCache.soccer;}const list=scheduleCache[sport]||=[];if(!list.some(g=>String(g.id)===String(e.id)))list.push(e.game);(predictionCache[sport]||={})[e.id]??=e.forecast}
const warningCache=new Map();async function warnings(view){if(state.page!=='sport'||state.sportTab!=='Top Winners')return;const c=context();if(!c.key)return;const scope=c.scope,key=c.key,token=scope+'|'+key;let b=warningCache.get(token);if(!b||Date.now()-b.at>120000){const pending={at:Date.now(),board:null};warningCache.set(token,pending);try{pending.board=await read('upsets',scope,key)}catch(_){}b=pending}if(state.page!=='sport'||state.sportTab!=='Top Winners'||context().scope!==scope||context().key!==key)return;for(const e of b.board?.entries||[]){if(!Number.isFinite(e.modelEstimate)||e.modelEstimate<(c.sport==='soccer'?.30:.40))continue;for(const btn of view.querySelectorAll('[data-game]')){if(btn.dataset.game!==String(e.id)||btn.querySelector('.upset-risk-note'))continue;const forecast=btn.dataset.upsetEntry!=null?shown[Number(btn.dataset.upsetEntry)]?.forecast:predictionCache[c.sport]?.[e.id];if(forecast?.winner!==e.favorite)continue;const note=document.createElement('small');note.className='upset-risk-note';note.style.cssText='display:block;color:#e7bd63;font-size:11px;margin-top:5px';note.textContent='Upset watch: '+e.underdog;btn.append(note)}}}

/* One read-only pregame market display for all sports. Use existing strict matchers;
   no market quote enters the saved prediction, learning, or weekly ranking. */
const marketCatalogs=new Map(),marketTTL=90000,marketQueue=[];let marketActive=0,marketPaintQueued=false,directRetryAt=0;
function seriesFor(sp,league,g){
 if(sp==='tennis'){
  const model=tennisMarketModel(g),tour=window.CurrentscyTennisMarket?.tour(model?.target);
  if(['ATP Challenger','WTA Challenger','ITF'].includes(tour))return []; // dedicated tennis saved-market adapter
  const prefix=tour==='ATP'||g?.sourcePath==='tennis/atp'?'KXATP':tour==='WTA'||g?.sourcePath==='tennis/wta'?'KXWTA':null;
  return prefix?(window.CurrentscyUpsets?.SERIES?.tennis||[]).filter(t=>t.startsWith(prefix)):[];
 }
 return sp==='nfl'?['KXNFLGAME']:sp==='soccer'?window.CurrentscySoccerEvidence?.SERIES?.[league]||[]:window.CurrentscyUpsets?.SERIES?.[sp]||[]
}
function requestMarketPaint(){if(marketPaintQueued)return;marketPaintQueued=true;queueMicrotask(()=>{marketPaintQueued=false;paintMarkets(document.getElementById('view'))})}
// A single same-origin file covers the whole slate, including global soccer.
// Keep its original collection time, even when the browser just fetched it.
let snapshotAt=0,snapshotBusy=false,snapshotData=null;
function publishedQuote(sp,g,league,series,now){
 if(!snapshotBusy&&now-snapshotAt>=120000){
  snapshotBusy=true;snapshotAt=now;
  const valid=s=>s?.schemaVersion===1&&s.series&&Date.parse(s.generatedAt)<=Date.now();
  const receive=s=>{
   if(!valid(s)||snapshotData&&Date.parse(s.generatedAt)<=Date.parse(snapshotData.generatedAt))return;
   snapshotData=s;requestMarketPaint();
  };
  const read=typeof latestLedgerJSON==='function'?latestLedgerJSON('research-ledger/winner-markets.json',valid,receive):
   fetch('./research-ledger/winner-markets.json',{cache:'no-cache',signal:AbortSignal.timeout(9000)}).then(r=>r.ok?r.json():null).then(receive);
  read.catch(()=>{}).finally(()=>{snapshotBusy=false});
 }
 const catalogs=window.CurrentscyMarketFavorite.snapshotCatalogs(snapshotData,series,now);
 return catalogs?matchedQuote(sp,g,league,catalogs):null;
}
function pumpMarketQueue(){
 while(marketActive<3&&marketQueue.length){const [series,entry]=marketQueue.shift();marketActive++;
  (async()=>{if(Date.now()<directRetryAt)throw Error('Direct feed cooling down');
   const events=[],cursors=new Set();let cursor='',firstAt=null;
   for(let page=0;page<4;page++){const u=new URL('https://external-api.kalshi.com/trade-api/v2/events');
    for(const [k,v] of Object.entries({series_ticker:series,status:'open',with_nested_markets:'true',limit:'200'}))u.searchParams.set(k,v);
    if(cursor)u.searchParams.set('cursor',cursor);
    const request=()=>fetch(u,{cache:'no-store',signal:AbortSignal.timeout(8000)});
    let r=await request().catch(()=>null);
    if(!r||[401,403,429].includes(r.status))directRetryAt=Date.now()+300000;
    if(!r)throw Error('Direct catalog inaccessible');
    if(!r.ok)throw Error('Market catalog unavailable');
    const j=await r.json(),receivedAt=new Date().toISOString();if(!Array.isArray(j.events))throw Error('Invalid market catalog');
    firstAt??=receivedAt;events.push(...j.events.map(e=>({...e,quoteObservedAt:receivedAt})));cursor=j.cursor;
    if(!cursor){entry.events=events;entry.observedAt=firstAt;entry.finishedAt=Date.now();return}
    if(typeof cursor!=='string'||cursors.has(cursor))throw Error('Invalid market pagination');cursors.add(cursor);
   }throw Error('Incomplete market catalog');
  })().catch(()=>{entry.events=[];entry.observedAt=null;entry.finishedAt=Date.now()}).finally(()=>{entry.pending=false;marketActive--;pumpMarketQueue();requestMarketPaint()});
 }
}
function marketCatalog(series){
 const now=Date.now(),old=marketCatalogs.get(series);
 if(old&&(old.pending||now-(old.finishedAt||old.requestedAt)<(old.observedAt?60000:300000)))return old;
 const entry={requestedAt:now,pending:true,events:[],observedAt:null};
 marketCatalogs.set(series,entry);
 if(marketCatalogs.size>180){const stale=[...marketCatalogs].find(([key,v])=>key!==series&&!v.pending);if(stale)marketCatalogs.delete(stale[0])}
 marketQueue.push([series,entry]);pumpMarketQueue();return entry;
}
function frozenBoardForecast(sp,g,league,boardEntry,now){
 const same=e=>e?.forecast&&e.game&&String(e.id)===String(g.id)&&Date.parse(e.date)===Date.parse(g.date)&&Date.parse(e.capturedAt)<Date.parse(g.date)&&Date.parse(e.capturedAt)<=now&&marketKey(sp,e.game,league)===marketKey(sp,g,league);
 if(same(boardEntry))return boardEntry.forecast;
 if(sp==='nfl'){const e=[...sharedNFLBoards.values()].flatMap(b=>b.entries||[]).find(same);if(e)return e.forecast}
 const scope=sp==='soccer'?'soccer:'+league:sp;
 const board=publishedDailyBoards.get(scope)||dailyWinnerSnapshots.get(scope);
 if(board?.day===pacificDay(g.date)){const e=board.entries?.find(same);if(e)return e.forecast}
 return null;
}
function tennisMarketModel(g){
 const entry=tennisDailyState.board?.entries?.find(e=>String(e.matchId)===String(g.id)&&e.stamp===Date.parse(g.date));
 const m=entry?.model||tennisModels[g.id]?.model;
 if(!m||![0,1].includes(m.winner)||m.target?.stamp!==Date.parse(g.date)||m.target.ids?.length!==2)return null;
 const sides=window.CurrentscyUpsets.sides(g);
 if(!sides||!m.target.ids.every((id,i)=>String(id)===String(sides[i?'home':'away'].id)))return null;
 return m;
}
function modelForMarket(sp,g,league,boardEntry,now){
 const frozen=frozenBoardForecast(sp,g,league,boardEntry,now);if(frozen)return frozen;
 if(sp==='tennis'){const m=tennisMarketModel(g);return m?{winnerId:String(m.target.ids[m.winner])}:null}
 const archived=archivedGameForecasts.get(archivedForecastKey(sp,g,league));
 if(archived?.forecast)return archived.forecast;
 if(sp==='soccer'&&league!==soccerLeague)return null;
 if(sp==='ufc')return ufcProjection(g);
 return predictionCache[sp]?.[g.id]||null;
}
// Reuse one archived prediction file per sport/league/day. No new model capture.
const archiveMarketCache=new Map();
function archivedMarketModel(sp,g,league){
 const now=Date.now();
 if(sp==='tennis'){const m=tennisMarketModel(g);return m&&Date.parse(m.asOf)<Date.parse(g.date)&&Date.parse(m.asOf)<=now?{winnerId:m.target.ids[m.winner]}:null}
 const scope=sp==='soccer'?'soccer:'+league:sp,day=pacificDay(g.date),key=scope+'|'+day;let entry=archiveMarketCache.get(key);
 if(!entry||(!entry.pending&&now-entry.at>120000)){
  entry={pending:true,at:now,rows:[]};archiveMarketCache.set(key,entry);if(archiveMarketCache.size>24)archiveMarketCache.delete(archiveMarketCache.keys().next().value);
  evidenceJSON('./research-ledger/pick-audit/predictions/'+scope.replace(':','-')+'/'+day+'.json?minute='+Math.floor(now/60000)).then(rows=>{if(Array.isArray(rows))entry.rows=rows}).catch(()=>{}).finally(()=>{entry.pending=false;requestMarketPaint()});
 }
 if(sp==='ufc')return window.CurrentscyUFCFactors?.archived(g,entry.rows.filter(r=>['matchup','top'].includes(r.kind)),now)||null;
 return archivedForecastFromRows(sp,g,scope,entry.rows,now);
}
const observedMarket=new Map();
function marketKey(sp,g,league){const s=window.CurrentscyUpsets.sides(g);return [sp,league||'',g.id,Date.parse(g.date),String(s?.away.id),String(s?.home.id)].join('|')}
function nearViewport(node,detail){if(detail)return true;if(node.closest('[hidden],details:not([open])'))return false;const r=node.getBoundingClientRect();return r.height>0&&r.bottom>=-300&&r.top<=window.innerHeight+300}
function matchedQuote(sp,g,league,catalogs){
 // First establish uniqueness across every catalog, then re-check the chosen
 // event against its actual response time, not the request start or another page.
 const events=catalogs.flatMap(c=>c.events),at=new Date(Math.max(...catalogs.map(c=>c.finishedAt))).toISOString();
 const match=(rows,t)=>sp==='nfl'?window.NFLWinnerEvidence?.marketFor(g,rows,t):sp==='soccer'?window.CurrentscySoccerEvidence?.marketFor(g,league,rows,t):window.CurrentscyUpsets.marketFor(g,sp,rows,t);
 const selected=match(events,at);if(!selected)return null;
 const source=events.filter(e=>e.event_ticker===selected.eventTicker);
 return source.length===1?match(source,source[0].quoteObservedAt):null;
}
function savedMarket(sp,g,p,now){
 const nfl=sp==='nfl',soccer=sp==='soccer',ev=(nfl?window.CURRENTSCY_NFL_EVIDENCE:soccer?window.CURRENTSCY_SOCCER_EVIDENCE:null)?.[String(g.id)];
 const valid=ev&&(nfl?window.NFLWinnerEvidence?.valid(g,ev):window.CurrentscySoccerEvidence?.validEvidence(g,ev));
 const F=window.CurrentscyMarketFavorite;
 return (valid&&F.fromQuotes(g,p,sp,ev.market,now,true))||F.archivedKalshi(g,p,sp,now);
}
function marketPanel(node,detail,d,status,sportsbook,name){
 const F=window.CurrentscyMarketFavorite,comparison=F.describe(d,name),fallback=F.describe(sportsbook,name);
 let panel=detail?node.parentNode.querySelector(':scope > .cp-market-observation'):node.querySelector('.cp-market-observation');
 const display=JSON.stringify({comparison,status,fallback});
 if(panel?.dataset.marketDisplay===display)return;
 if(!panel){panel=document.createElement('span');panel.className='cp-market-observation';panel.style.cssText='display:block;text-align:left;margin:8px 0 2px;padding:7px 9px;border:1px solid #554a32;border-radius:9px;font-size:12px;color:#d6dbe4;line-height:1.4;white-space:normal';if(detail)node.after(panel);else node.append(panel)}
 panel.dataset.marketDisplay=display;panel.dataset.marketStatus=d?'verified':status;panel.dataset.disagreement=String(!!comparison?.star);
 panel.replaceChildren();
 const add=(text,bold=false)=>{const child=document.createElement(bold?'strong':'span');child.style.cssText='display:block;'+(bold?'color:#eac16d;':'');child.textContent=text;panel.append(child)};
 if(comparison){add(comparison.title,true);if(d.archived&&status!=='Saved pregame price unavailable')add(status);add(comparison.rates);add(comparison.info)}else add('Kalshi · '+status,true);
 if(fallback){add(fallback.title);add(fallback.rates);add(fallback.info)}
}
function paintMarkets(view){
 if(!view)return;const sp=state.sport,U=window.CurrentscyUpsets,F=window.CurrentscyMarketFavorite;
 if(!U||!F||document.hidden||!['sport','game'].includes(state.page))return;
 if(state.page==='sport'&&!['All Games','Top Winners','Top Upsets'].includes(state.sportTab))return;
 const detail=state.page==='game',nodes=detail?[view.querySelector('.game-banner')||view.querySelector('.game-layout .game-back')].filter(Boolean):[...view.querySelectorAll('button[data-game]')],now=Date.now();
 for(const node of nodes){
  // The dedicated tennis saved-quote view already uses the same formatter.
  if((detail?view:node).querySelector('.cp-kalshi-saved[data-market-status="verified"]')){(detail?view:node).querySelector('.cp-market-observation')?.remove();continue}
  const boardEntry=!detail&&node.dataset.upsetEntry!=null?shown[Number(node.dataset.upsetEntry)]:null,id=detail?state.game:node.dataset.game;
  const games=scheduleCache[sp]||[],g=boardEntry&&String(boardEntry.id)===String(id)?boardEntry.game:games.find(x=>String(x.id)===String(id));
  const sides=U.sides(g);if(!sides||!Number.isFinite(Date.parse(g.date))||/cancel|postpon|abandon|suspend/i.test(g.status||''))continue;
  const league=sp==='soccer'?(boardEntry?.league||soccerLeague):null,kick=Date.parse(g.date),started=now>=kick||g.completed===true,series=seriesFor(sp,league,g),key=marketKey(sp,g,league),visible=nearViewport(node,detail);
  const name=k=>k==='draw'?'Draw':sides[k]?.abbreviation||sides[k]?.shortDisplayName||sides[k]?.displayName||k;
  let p=null,d=null,status='No verified market',fallback=null;
  if(started){
   const frozen=frozenBoardForecast(sp,g,league,boardEntry,now);
   p=frozen||archivedGameForecasts.get(archivedForecastKey(sp,g,league))?.forecast||(visible?archivedMarketModel(sp,g,league):null);
   const saved=observedMarket.get(key);
   if(saved&&saved.observedAt<kick&&kick-saved.observedAt<=86400000)d=F.disagreement(g,p,sp,{...saved,archived:true});
   if(!d)d=savedMarket(sp,g,p,now);
   status='Saved pregame price unavailable';
  }else if(U.eligible(g,now)){
   if(visible||observedMarket.has(key))p=modelForMarket(sp,g,league,boardEntry,now);
   const sameLeague=sp==='soccer'&&boardEntry?.league&&(globalGamesActive()||boardEntry.league!==soccerLeague)?shown.filter(e=>e.league===league).map(e=>e.game):games;
   if(!series.length)status='No verified winner-market series';
   else if(!U.uniqueDailyFixture(g,sameLeague.some(x=>String(x.id)===String(g.id))?sameLeague:[...sameLeague,g]))status='Market identity ambiguous';
   else if(visible){
    const catalogs=[...new Set(series)].map(marketCatalog);
    if(catalogs.some(c=>c.pending)){
     const recent=observedMarket.get(key);
     if(recent&&now-recent.observedAt<=marketTTL)d=F.disagreement(g,p,sp,recent);
     status='Checking verified prices…';
    }
    else if(catalogs.every(c=>c.observedAt&&now-Date.parse(c.observedAt)<=marketTTL)){
     const matched=matchedQuote(sp,g,league,catalogs);
     d=F.fromQuotes(g,p,sp,matched,now);status='No verified matching market';
    }else status='Market feed unavailable or stale';
   }else{const cached=observedMarket.get(key);if(cached&&now-cached.observedAt<=marketTTL&&cached.observedAt<kick)d=F.disagreement(g,p,sp,cached);else status='Price check when visible'}
   if(d){observedMarket.set(key,d);if(observedMarket.size>300)observedMarket.delete(observedMarket.keys().next().value)}
  }
  if(!started&&!d&&status!=='Market identity ambiguous'){
   const old=observedMarket.get(key);
   const local=old&&old.observedAt<kick&&now-old.observedAt<86400000?F.disagreement(g,p,sp,{...old,archived:true}):null;
   const market=visible&&series.length?publishedQuote(sp,g,league,series,now):null;
   const published=market?F.fromQuotes(g,p,sp,market,now,true):null;
   d=[local,published,savedMarket(sp,g,p,now)].filter(Boolean).sort((a,b)=>Number(!!b.quotes)-Number(!!a.quotes)||b.observedAt-a.observedAt)[0]||null;
   if(d?.quotes)status='Saved price · confirm the current ask before use';
  }
  // Sportsbook evidence is optional, separately named, and never earns a Kalshi star.
  if(!d&&(visible||detail))fallback=F.disagreement(g,p,sp,F.sportsbook(g,sp,now));
  marketPanel(node,detail,d,status,fallback,name);
 }
}
setInterval(()=>{if(!document.hidden){requestMarketPaint();if(state.page==='sport'&&state.sport==='soccer')loadGlobalGames()}},15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)requestMarketPaint()});
let marketScrollTimer;window.addEventListener('scroll',()=>{if(marketScrollTimer)return;marketScrollTimer=setTimeout(()=>{marketScrollTimer=null;requestMarketPaint()},200)},{passive:true});

function decorate(view){queueMicrotask(()=>paintMarkets(view));if(state.page!=='sport')return;const tabs=view.querySelector('.tabs');if(tabs&&!tabs.querySelector('[data-stab="Top Upsets"]')){const b=document.createElement('button');b.dataset.stab='Top Upsets';b.textContent='Top 5 Upsets';const winner=tabs.querySelector('[data-stab="Top Winners"]');if(winner)winner.after(b);else tabs.append(b)}const picker=view.querySelector('#soccer-league-select');if(picker&&!picker.querySelector('option[value="all"]')){const o=document.createElement('option');o.value='all';o.textContent='All Leagues';picker.prepend(o)}if(state.sport==='soccer'){filterSoccerPicker(picker);queueMicrotask(()=>loadGlobalGames())}if(globalGamesActive()){const retry=view.querySelector('[data-global-soccer-retry]');if(retry)retry.onclick=()=>loadGlobalGames(true)}if(state.sportTab==='Top Winners')queueMicrotask(()=>warnings(view));if(active()){queueMicrotask(load);if(['Top Upsets','Top Winners'].includes(state.sportTab))queueMicrotask(loadPickAudit)}}
return {active,page,decorate,activate,load};
})();
