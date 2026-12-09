/* Shared prediction boards. Never manufacture market prices or upset picks. */
window.CurrentscyUpsetUI=(()=>{
const cache=new Map(),requests=new Map();let shown=[];
function context(){const sport=state.sport,kind=state.sportTab==='Top Upsets'?'upsets':'daily',scope=sport==='soccer'?(soccerGlobal?'soccer:all':'soccer:'+soccerLeague):sport,key=sport==='nfl'?window.CurrentscyWeeklyPicks.cohort(scheduleCache.nfl||[],Date.now()).weekKey:pacificDay(Date.now());return {sport,kind,scope,key,id:kind+'|'+scope+'|'+key}}
function active(){return state.page==='sport'&&(state.sportTab==='Top Upsets'||state.sport==='soccer'&&soccerGlobal&&state.sportTab==='Top Winners')}
function validate(b,scope,key,kind){return b&&b.scope===scope&&(kind==='upsets'?b.key:b.day)===key&&Array.isArray(b.entries)&&b.entries.length<=5&&b.entries.every(e=>e.game&&String(e.id)===String(e.game.id)&&e.date===e.game.date&&Number.isFinite(Date.parse(e.capturedAt))&&Date.parse(e.capturedAt)<Date.parse(e.date)&&Date.parse(e.capturedAt)<=Date.now()&&Number.isFinite(kind==='upsets'?e.rankScore:e.forecast?.rankScore))}
async function read(kind,scope,key){const b=await evidenceJSON('./research-ledger/'+kind+'/'+scope.replace(':','-')+'/'+key+'.json?minute='+Math.floor(Date.now()/60000));if(!validate(b,scope,key,kind))throw Error('Invalid board');return b}
async function load(){if(!active())return;const c=context(),now=Date.now();if(!c.key||now<(requests.get(c.id)||0))return;requests.set(c.id,now+120000);
 try{let b;if(c.scope==='soccer:all'){try{b=await read(c.kind,c.scope,c.key)}catch(_){}if(!b){const rows=await Promise.all(soccerLeagues.map(async ([league])=>{try{return {league,board:await read(c.kind,'soccer:'+league,c.key)}}catch(_){return null}}));const available=rows.filter(Boolean);b={scope:c.scope,key:c.key,status:available.length===rows.length?'provisional':'partial',coverage:available.length,total:rows.length,marketUnavailable:c.kind==='upsets'?available.filter(x=>x.board.status==='market-unavailable').length:0,entries:available.flatMap(({league,board})=>board.entries.filter(e=>Date.parse(e.date)>Date.now()).map(e=>({...e,league}))).sort((a,b)=>(c.kind==='upsets'?b.rankScore-a.rankScore:b.forecast.rankScore-a.forecast.rankScore)||a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).slice(0,5)}}}
 else b=await read(c.kind,c.scope,c.key);
 if(c.kind==='upsets'&&b.entries.length){const scopes=[...new Set(b.entries.map(e=>c.scope==='soccer:all'?'soccer:'+e.league:c.scope))],revisions=await Promise.all(scopes.map(async scope=>{try{const a=await evidenceJSON('./research-ledger/upset-revisions/'+scope.replace(':','-')+'/'+c.key+'.json?minute='+Math.floor(Date.now()/60000));return Array.isArray(a)?a:[]}catch(_){return []}}));b={...b,entries:b.entries.map(e=>{const rows=revisions[scopes.indexOf(c.scope==='soccer:all'?'soccer:'+e.league:c.scope)]||[],r=rows.filter(r=>String(r.gameId)===String(e.id)&&r.kickoff===e.date&&Date.parse(r.observedAt)>=Date.parse(e.sourceCapturedAt||e.capturedAt)&&Date.parse(r.observedAt)<Date.parse(e.date)&&Date.parse(r.observedAt)<=Date.now()).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt))[0];return r?{...e,revision:r}:e})}}cache.set(c.id,b);
 }catch(_){if(!cache.has(c.id))cache.set(c.id,{status:'unavailable',entries:[]})}
 if(active()&&context().id===c.id)render()
}
function chooser(){return '<div class="soccer-league-picker"><label for="soccer-league-select">Competition</label><select id="soccer-league-select"><option value="all"'+(soccerGlobal?' selected':'')+'>All Leagues</option>'+soccerLeagues.map(([id,label])=>'<option value="'+esc(id)+'"'+(!soccerGlobal&&soccerLeague===id?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></div>'}
function page(){const sp=getSport(),c=context(),b=cache.get(c.id);shown=b?.entries||[];const upset=c.kind==='upsets',label=upset?'Top 5 Potential Upsets':'Top 5 Game Winners',weekly=c.sport==='nfl',tabs=['All Games','Top Winners','Top Upsets',...(['ufc','tennis','ncaa','ncaab','soccer'].includes(sp.id)?[]:['Player Picks'])];
 const top='<nav class="nav"><button data-home>⌂ Home</button>'+sports.map(x=>'<button data-sport="'+x.id+'" class="'+(x.id===sp.id?'active':'')+'">'+leagueMark(x)+' '+esc(x.name)+'</button>').join('')+'</nav><section class="hero" style="--accent:'+sp.color+'"><strong>'+leagueMark(sp)+' '+esc(sp.name)+'</strong></section>'+(sp.id==='soccer'?chooser():'')+'<div class="tabs">'+tabs.map(t=>'<button data-stab="'+t+'" class="'+(state.sportTab===t?'active':'')+'">'+esc(t==='Top Upsets'?'Top 5 Upsets':t==='Top Winners'?'Top 5 Winners':t)+'</button>').join('')+'</div><h2 class="section-title">'+label+'</h2><p class="subtitle" id="status">'+(weekly?'Weekly · official NFL week':'Daily · midnight Pacific')+(b?.coverage!=null?' · '+b.coverage+'/'+b.total+' league boards available':'')+'</p>';
 const cards=shown.map((e,i)=>{if(upset)return window.CurrentscyUpsetExplanation.card(e,i,c.sport,e.league?(soccerLeagues.find(x=>x[0]===e.league)?.[1]||e.league):'');const p=e.forecast||{},g=e.game,chosen=upset?e.underdog:p.winner,opponent=upset?e.favorite:g.competitors?.find(x=>x.team?.displayName!==chosen)?.team?.displayName||'',t=g.competitors?.find(x=>x.team?.displayName===chosen)?.team,rank=upset?e.rankScore:p.rankScore,date=new Date(e.date).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' PT',source=e.league?(soccerLeagues.find(x=>x[0]===e.league)?.[1]||e.league):'';
 return '<button class="game-row upset-card" data-game="'+esc(e.id)+'" data-upset-entry="'+i+'"><div class="upset-rank"><span class="rank">'+(i+1)+'</span><small>'+esc(source||sp.name)+'</small></div><div class="upset-team">'+(t?.logo?'<img loading="lazy" src="'+esc(t.logo)+'" alt="">':'')+'<strong>'+esc(chosen)+'</strong></div><div class="date">vs '+esc(opponent)+'</div><div class="date">'+esc(date)+'</div><div class="upset-metric"><span>Model rank</span><b>'+Math.round(rank*100)+'/100</b></div>'+(upset?'<div class="upset-metric"><span>Kalshi midpoint</span><b>'+Math.round(e.marketProbability*100)+'%</b></div>'+(Number.isFinite(e.gap)?'<div class="upset-metric"><span>Estimate gap*</span><b>'+ (e.gap>=0?'+':'')+(e.gap*100).toFixed(1)+' pp</b></div>':''):'')+'<p class="upset-reason">'+esc(upset?e.reason:p.reason||'Model-qualified winner')+'</p>'+(upset&&e.revision?'<p class="upset-reason" style="color:#e7bd63">Pregame update: '+esc(e.revision.status==='supported'?'Still supported':'No longer qualifies')+' · original pick retained</p>':'')+'</button>'}).join('');
 const message=!b?'Loading shared pregame board…':b.status==='market-unavailable'?'No verified pregame Kalshi winner markets matched yet.':b.status==='no-upcoming'?'No upcoming matchups in this period when the board was collected.':b.status==='unavailable'?'Shared pregame board not available yet. Retrying automatically.':b.status==='partial'?'Some league boards are unavailable; no complete global ranking yet.':'No qualified picks for this period.';
 const report=pickAuditReport?.scopes?.[c.scope],a=report?.upsets;
 return top+(cards?'<div class="'+(upset?'upset-full-list':'upset-grid')+'">'+cards+'</div>':'<section class="panel">'+esc(message)+'</section>')+(b?.status==='partial'&&cards?'<p class="note">Partial global ranking · missing leagues may change the order.</p>':b?.status==='provisional'?'<p class="note">Provisional global ranking · awaiting shared publication.</p>':'')+(b?.marketUnavailable?'<p class="note">'+b.marketUnavailable+' league board(s) have no verified winner-market matches.</p>':'')+(upset?'<p class="note">Market-defined underdogs only · rank is not a calibrated win probability. *Raw model estimate minus normalized midpoint, not verified value.</p>':'<p class="note">Global rankings use qualified league predictions; rank is not a calibrated probability.</p>')+(a&&upset?'<details class="prediction-disclosure"><summary>Upset prediction history</summary><p>'+a.hits+'/'+a.graded+' graded · '+a.pending+' pending</p>'+ (report.recentUpsets||[]).slice(0,10).map(x=>'<p><b>'+esc(x.winner)+' · '+esc(x.status)+'</b><br>'+esc(x.review||x.reason||'')+'</p>').join('')+'</details>':'')
}
function activate(button){if(button.dataset.upsetEntry==null)return;const e=shown[Number(button.dataset.upsetEntry)];if(!e||String(e.id)!==button.dataset.game)return;const sport=state.sport;if(sport==='soccer'&&e.league&&e.league!==soccerLeague){soccerLeague=e.league;adapters.soccer='soccer/'+e.league;soccerLoadToken++;delete scheduleCache.soccer;delete predictionCache.soccer;}const list=scheduleCache[sport]||=[];if(!list.some(g=>String(g.id)===String(e.id)))list.push(e.game);(predictionCache[sport]||={})[e.id]??=e.forecast}
const warningCache=new Map();async function warnings(view){if(state.page!=='sport'||state.sportTab!=='Top Winners')return;const c=context();if(!c.key)return;const scope=c.scope,key=c.key,token=scope+'|'+key;let b=warningCache.get(token);if(!b||Date.now()-b.at>120000){const pending={at:Date.now(),board:null};warningCache.set(token,pending);try{pending.board=await read('upsets',scope,key)}catch(_){}b=pending}if(state.page!=='sport'||state.sportTab!=='Top Winners'||context().scope!==scope||context().key!==key)return;for(const e of b.board?.entries||[]){if(!Number.isFinite(e.modelEstimate)||e.modelEstimate<(c.sport==='soccer'?.30:.40))continue;for(const btn of view.querySelectorAll('[data-game]')){if(btn.dataset.game!==String(e.id)||btn.querySelector('.upset-risk-note'))continue;const forecast=btn.dataset.upsetEntry!=null?shown[Number(btn.dataset.upsetEntry)]?.forecast:predictionCache[c.sport]?.[e.id];if(forecast?.winner!==e.favorite)continue;const note=document.createElement('small');note.className='upset-risk-note';note.style.cssText='display:block;color:#e7bd63;font-size:11px;margin-top:5px';note.textContent='Upset watch: '+e.underdog;btn.append(note)}}}

/* One read-only pregame market display for all sports. Use existing strict matchers;
   no market quote enters the saved prediction, learning, or weekly ranking. */
const marketCatalogs=new Map(),marketTTL=60000;
function seriesFor(sp,league){return sp==='nfl'?['KXNFLGAME']:sp==='soccer'?window.CurrentscySoccerEvidence?.SERIES?.[league]||[]:window.CurrentscyUpsets?.SERIES?.[sp]||[]}
function marketCatalog(series){
 const now=Date.now(),old=marketCatalogs.get(series);if(old&&(old.pending||now-old.requestedAt<marketTTL))return old;
 const entry={requestedAt:now,pending:true,events:[],observedAt:null};marketCatalogs.set(series,entry);
 (async()=>{const events=[],cursors=new Set();let cursor='';
  for(let page=0;page<4;page++){const u=new URL('https://external-api.kalshi.com/trade-api/v2/events');
   for(const [k,v] of Object.entries({series_ticker:series,status:'open',with_nested_markets:'true',limit:'200'}))u.searchParams.set(k,v);
   if(cursor)u.searchParams.set('cursor',cursor);const r=await fetch(u,{cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Market catalog unavailable');
   const j=await r.json();if(!Array.isArray(j.events))throw Error('Invalid market catalog');events.push(...j.events);cursor=j.cursor;
   if(!cursor){entry.events=events;entry.observedAt=new Date(entry.requestedAt).toISOString();return}
   if(typeof cursor!=='string'||cursors.has(cursor))throw Error('Invalid market pagination');cursors.add(cursor);
  }throw Error('Incomplete market catalog');
 })().catch(()=>{entry.events=[];entry.observedAt=null}).finally(()=>{entry.pending=false;paintMarkets(document.getElementById('view'))});return entry;
}
function modelForMarket(sp,g,boardEntry){
 if(boardEntry?.forecast)return boardEntry.forecast;
 if(sp==='tennis'){const m=tennisModels[g.id]?.model;return m&&Number.isInteger(m.winner)&&m.target?.ids?.[m.winner]!=null?{winnerId:String(m.target.ids[m.winner])}:null}
 if(sp==='ufc')return ufcProjection(g);
 const saved=sp==='nfl'?[...sharedNFLBoards.values()].flatMap(b=>b.entries||[]).find(x=>String(x.id)===String(g.id)&&Date.parse(x.date)===Date.parse(g.date)):null;
 const archived=archivedGameForecasts.get(archivedForecastKey(sp,g));
 return archived?.forecast?.scorePilot?archived.forecast:saved?.forecast||archived?.forecast||predictionCache[sp]?.[g.id]||null;
}
// A single archived prediction file per sport/league/day, shared by all visible games.
const archiveMarketCache=new Map();
function archivedMarketModel(sp,g,league){
 if(!['nfl','nba','ncaa','ncaab','nhl','mlb','soccer'].includes(sp))return null;
 const scope=sp==='soccer'?'soccer:'+league:sp,day=pacificDay(g.date),key=scope+'|'+day,now=Date.now();let entry=archiveMarketCache.get(key);
 if(!entry||(!entry.pending&&now-entry.at>120000)){
  entry={pending:true,at:now,rows:[]};archiveMarketCache.set(key,entry);if(archiveMarketCache.size>24)archiveMarketCache.delete(archiveMarketCache.keys().next().value);
  evidenceJSON('./research-ledger/pick-audit/predictions/'+scope.replace(':','-')+'/'+day+'.json?minute='+Math.floor(now/60000)).then(rows=>{if(Array.isArray(rows))entry.rows=rows}).catch(()=>{}).finally(()=>{entry.pending=false;paintMarkets(document.getElementById('view'))});
 }
 return archivedForecastFromRows(sp,g,scope,entry.rows,now);
}
const observedMarket=new Map();
function marketKey(sp,g,league){return [sp,league||'',g.id,g.date,...(g.competitors||[]).map(c=>String(c.team?.id))].join('|')}
function paintMarkets(view){
 if(!view)return;const sp=state.sport,U=window.CurrentscyUpsets,F=window.CurrentscyMarketFavorite;
 for(const n of view.querySelectorAll('.cp-market-observation'))n.remove();
 if(!U||!F||document.hidden||!['sport','game'].includes(state.page))return;
 if(state.page==='sport'&&!['All Games','Top Winners','Top Upsets'].includes(state.sportTab))return;
 const detail=state.page==='game',nodes=detail?[view.querySelector('.game-banner')||view.querySelector('.game-layout .game-back')].filter(Boolean):[...view.querySelectorAll('button[data-game]')];
 const now=Date.now();
 for(const node of nodes){
  const boardEntry=!detail&&node.dataset.upsetEntry!=null?shown[Number(node.dataset.upsetEntry)]:null,id=detail?state.game:node.dataset.game;
  const games=scheduleCache[sp]||[],g=boardEntry&&String(boardEntry.id)===String(id)?boardEntry.game:games.find(x=>String(x.id)===String(id));
  if(!U.sides(g)||!Number.isFinite(Date.parse(g.date))||/cancel|postpon|abandon|suspend/i.test(g.status||''))continue;
  const league=sp==='soccer'?(boardEntry?.league||soccerLeague):null,kick=Date.parse(g.date),started=now>=kick,series=seriesFor(sp,league),key=marketKey(sp,g,league);
  let p=started?archivedMarketModel(sp,g,league):modelForMarket(sp,g,boardEntry),d=null;
  if(started){
   const saved=observedMarket.get(key);
   if(p&&saved&&saved.observedAt<kick&&kick-saved.observedAt<=86400000)d=F.disagreement(g,p,sp,{...saved,archived:true});
   if(!d&&p)d=F.archivedKalshi(g,p,sp,now);
   if(!d&&p)d=F.disagreement(g,p,sp,F.sportsbook(g,sp,now));
  }else if(U.eligible(g,now)){
   const sameLeague=sp==='soccer'&&boardEntry?.league&&boardEntry.league!==soccerLeague?shown.filter(e=>e.league===league).map(e=>e.game):games;
   if(series.length&&U.uniqueDailyFixture(g,sameLeague.some(x=>String(x.id)===String(g.id))?sameLeague:[...sameLeague,g])){
    const catalogs=series.map(marketCatalog);
    if(catalogs.every(c=>c.observedAt&&now-Date.parse(c.observedAt)<=90000)){
     const at=new Date(Math.min(...catalogs.map(c=>Date.parse(c.observedAt)))).toISOString(),events=catalogs.flatMap(c=>c.events);
     const m=sp==='nfl'?window.NFLWinnerEvidence?.marketFor(g,events,at):sp==='soccer'?window.CurrentscySoccerEvidence?.marketFor(g,league,events,at):U.marketFor(g,sp,events,at);
     const quote=U.marketDisagreement(g,p,m,sp,now);if(quote)d={...quote,source:'Kalshi'};
    }
   }
   if(!d)d=F.disagreement(g,p,sp,F.sportsbook(g,sp,now));
   if(d?.favorite){const prior=observedMarket.get(key);if(!prior||d.source==='Kalshi'||prior.source!=='Kalshi')observedMarket.set(key,d);if(observedMarket.size>300)observedMarket.delete(observedMarket.keys().next().value)}
  }
  if(!d)continue;
  const sides=U.sides(g),name=k=>k==='draw'?'Draw':sides[k]?.abbreviation||sides[k]?.shortDisplayName||sides[k]?.displayName||k;
  const panel=document.createElement('span');panel.className='cp-market-observation';panel.style.cssText='display:block;text-align:left;margin:8px 0 2px;padding:7px 9px;border:1px solid #554a32;border-radius:9px;font-size:12px;color:#d6dbe4;line-height:1.4;white-space:normal';
  const label=document.createElement('span');label.style.cssText='display:block;font-weight:700;color:#eac16d';
  label.textContent=(d.disagreement?'★ Model–market disagreement · ':'')+d.source+(d.closing?' · reported closing odds':d.archived?' · saved pregame':' · current market');panel.append(label);
  const rates=document.createElement('span');rates.style.display='block';rates.textContent=Object.keys(d.values).map(k=>name(k)+' '+Math.round(d.values[k]*100)+'%').join(' · ');panel.append(rates);
  const info=document.createElement('small');info.style.cssText='display:block;opacity:.85';info.textContent=(d.disagreement?'Model: '+name(d.chosen)+' · Market: '+name(d.favorite)+' · ':'')+(d.source==='Kalshi'?'Market midpoint estimates':'Normalized sportsbook implied probabilities')+' · checked '+new Date(d.observedAt).toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'})+' PT';panel.append(info);
  if(detail)node.after(panel);else node.append(panel);
 }
}

setInterval(()=>{if(!document.hidden)paintMarkets(document.getElementById('view'))},15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)paintMarkets(document.getElementById('view'))});

function decorate(view){queueMicrotask(()=>paintMarkets(view));if(state.page!=='sport')return;const tabs=view.querySelector('.tabs');if(tabs&&!tabs.querySelector('[data-stab="Top Upsets"]')){const b=document.createElement('button');b.dataset.stab='Top Upsets';b.textContent='Top 5 Upsets';const winner=tabs.querySelector('[data-stab="Top Winners"]');if(winner)winner.after(b);else tabs.append(b)}const picker=view.querySelector('#soccer-league-select');if(picker&&!picker.querySelector('option[value="all"]')){const o=document.createElement('option');o.value='all';o.textContent='All Leagues';picker.prepend(o)}if(state.sportTab==='Top Winners')queueMicrotask(()=>warnings(view));if(active()){queueMicrotask(load);if(state.sportTab==='Top Upsets')queueMicrotask(loadPickAudit)}}
return {active,page,decorate,activate,load};
})();
