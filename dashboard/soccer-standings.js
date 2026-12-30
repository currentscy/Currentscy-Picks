/* v6.3 • descriptive match context. Never imported into prediction/ranking/learning. */
(function(root){'use strict';
const VERSION='soccer-standings-v6.3', BASE='https://site.api.espn.com/apis/v2/sports/soccer/', TTL=15*60000;
const finite=Number.isFinite, ts=Date.parse, integer=Number.isInteger;
const slug=x=>typeof x==='string'&&/^[a-z0-9]+(?:[._][a-z0-9]+)*$/.test(x);
const id=x=>typeof x==='string'||typeof x==='number'?String(x):'';
const label=x=>typeof x==='string'?x.trim().slice(0,160):'';
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const n=x=>x!==null&&x!==undefined&&x!==''&&typeof x!=='boolean'&&finite(Number(x))?Number(x):null;
function sides(g,league){
 if(!slug(league)||g?.sourcePath&&g.sourcePath!=='soccer/'+league||!g?.id||!finite(ts(g.date)))return null;
 const cs=g.competitors||[],a=cs.filter(x=>x.homeAway==='away'),h=cs.filter(x=>x.homeAway==='home');
 const away=id(a[0]?.team?.id),home=id(h[0]?.team?.id);
 return cs.length===2&&a.length===1&&h.length===1&&away&&home&&away!==home?{away,home}:null;
}
function stat(stats,aliases){
 const keys=new Set(aliases.map(norm)),found=stats.filter(s=>[s?.name,s?.type,s?.abbreviation].some(x=>keys.has(norm(x))));
 if(!found.length)return null;
 const values=found.map(x=>n(x.value??x.displayValue));
 return values.every(x=>x!==null&&x===values[0])?values[0]:null;
}
const opts={rank:['rank','position'],played:['gamesPlayed','matchesPlayed','played','GP','MP'],points:['points','competitionPoints','PTS'],wins:['wins','W'],draws:['ties','draws','D'],losses:['losses','L'],gf:['pointsFor','goalsFor','goalsScored','GF'],ga:['pointsAgainst','goalsAgainst','goalsConceded','GA'],gd:['pointDifferential','goalDifference','goalsDifference','GD'],deductions:['deductions','pointsDeducted'],xg:['expectedGoals','xG'],xga:['expectedGoalsAgainst','xGA'],xpts:['expectedPoints','xPTS']};
function row(x){
 const teamId=id(x?.team?.id),name=label(x?.team?.displayName||x?.team?.name);
 if(!teamId||!name||!Array.isArray(x.stats))return null;
 const r=Object.fromEntries(Object.entries(opts).map(([k,v])=>[k,stat(x.stats,v)]));
 if(!integer(r.played)||r.played<0||!integer(r.points))return null;
 for(const k of ['rank','wins','draws','losses','gf','ga','deductions'])if(r[k]!==null&&(!integer(r[k])||r[k]<0))r[k]=null;
 if(r.rank===0)r.rank=null;
 if(['wins','draws','losses'].every(k=>integer(r[k]))&&r.wins+r.draws+r.losses!==r.played)return null;
 if(r.gf!==null&&r.ga!==null){if(r.gd!==null&&r.gd!==r.gf-r.ga)return null;r.gd=r.gf-r.ga;}
 if(r.gd!==null&&!integer(r.gd))r.gd=null;
 for(const k of ['xg','xga','xpts'])if(r[k]!==null&&(!finite(r[k])||r[k]<0))r[k]=null;
 return {teamId,name,...r};
}
function parse(payload,league,observedAt){
 if(!slug(league)||!payload||!finite(ts(observedAt)))return null;
 // Route is already league-qualified; reject explicit conflicting provider slug.
 if(typeof payload.slug==='string'&&payload.slug!==league)return null;
 const groups=[],seen=new Set();
 function walk(node,depth){
  if(!node||depth>5)return;
  const table=node.standings;
  if(Array.isArray(table?.entries)&&table.entries.length>1&&table.entries.length<=100){
   const rows=table.entries.map(row),valid=rows.filter(Boolean);
   // Incomplete/duplicate table cannot give verified positions or games-in-hand.
   if(valid.length===rows.length&&new Set(valid.map(x=>x.teamId)).size===valid.length&&valid.every(x=>x.rank===null||x.rank<=valid.length)){
    const groupName=label(node.name||table.name||payload.name)||league,groupId=id(node.id)||groupName;
    const key=groupId+'|'+valid.map(x=>x.teamId).sort().join(',');
    if(!seen.has(key)){seen.add(key);groups.push({groupId,groupName,season:label(table.seasonDisplayName||node.seasonDisplayName||payload.seasonDisplayName||payload.season?.displayName)||null,rows:valid});}
   }
  }
  if(Array.isArray(node.children))for(const child of node.children)walk(child,depth+1);
 }
 walk(payload,0);
 return groups.length?{version:VERSION,league,observedAt,competition:label(payload.name)||league,groups}:null;
}
function resolve(table,g,league){
 const s=sides(g,league);if(!s||table?.version!==VERSION||table.league!==league||!Array.isArray(table.groups))return null;
 // A rank is local to its table. Multiple groups containing a team are ambiguous.
 const found=Object.fromEntries(['away','home'].map(k=>[k,table.groups.filter(q=>q.rows.some(r=>r.teamId===s[k]))]));
 // Prefer exactly one shared group (e.g. the league phase rather than unrelated tables).
 const shared=found.away.filter(x=>found.home.includes(x));
 let by;
 if(shared.length===1)by={away:shared[0],home:shared[0]};
 else if(shared.length===0&&found.away.length===1&&found.home.length===1)by={away:found.away[0],home:found.home[0]};
 else return null;
 const pair=Object.fromEntries(['away','home'].map(k=>{const t=by[k],r=t.rows.find(x=>x.teamId===s[k]),max=Math.max(...t.rows.map(x=>x.played)),total=t.rows.reduce((a,x)=>a+x.played,0),tableMean=total&&t.rows.every(x=>x.gf!==null)?t.rows.reduce((a,x)=>a+x.gf,0)/total:null;return [k,{...r,tableMean,groupId:t.groupId,groupName:t.groupName,season:t.season,tableSize:t.rows.length,gamesBehindSchedule:max-r.played}]}));
 return {version:VERSION,gameId:String(g.id),kickoff:g.date,league,competition:table.competition,observedAt:table.observedAt,awayId:s.away,homeId:s.home,pair,sharedTable:by.away===by.home};
}
function validSnapshot(g,league,c,now=Date.now()){
 const s=sides(g,league),at=ts(c?.observedAt),kick=ts(g?.date);
 return !!(s&&c?.version===VERSION&&c.league===league&&String(c.gameId)===String(g.id)&&ts(c.kickoff)===kick&&c.awayId===s.away&&c.homeId===s.home&&finite(at)&&at<=now&&at<kick&&['away','home'].every(k=>{const r=c.pair?.[k];return r?.teamId===s[k]&&integer(r.played)&&r.played>=0&&integer(r.points)&&integer(r.tableSize)&&r.tableSize>1&&(r.rank===null||integer(r.rank)&&r.rank>0&&r.rank<=r.tableSize);}));
}
async function fetchTable(league,request=root.fetch,clock=Date.now){
 if(!slug(league)||typeof request!=='function')return null;
 try{const response=await request(BASE+encodeURIComponent(league)+'/standings',{signal:AbortSignal.timeout(8000),credentials:'omit',headers:{Accept:'application/json'}});
  if(!response.ok)return null;
  return parse(await response.json(),league,new Date(clock()).toISOString());
 }catch(_){return null;}
}
const cache=new Map();
function getTable(league,request=root.fetch,clock=Date.now){
 const now=clock(),old=cache.get(league);if(old&&now-old.at<TTL)return old.promise;
 const promise=fetchTable(league,request,clock);cache.set(league,{at:now,promise});promise.then(t=>{if(!t&&cache.get(league)?.promise===promise)cache.get(league).at=now-TTL+2*60000;});return promise;
}
function xPoints(x,y){
 if(![x,y].every(v=>finite(v)&&v>=0&&v<=30))return null;
 const poisson=u=>{let p=Math.exp(-u),a=[p];for(let k=1;k<=100;k++){p=p*u/k;a.push(p);}return a;};
 const a=poisson(x),b=poisson(y);let w=0,d=0,mass=0,cum=0;
 for(let i=0;i<a.length;i++){w+=a[i]*cum;d+=a[i]*b[i];cum+=b[i];mass+=a[i];}
 return 3*w/(mass*cum)+d/(mass*cum);
}
function recent(rows,cut){
 const by=new Map(),bad=new Set();
 for(const r of rows||[]){
  const key=id(r?.gameId),t=ts(r?.date);if(!key||!finite(t)||t>=cut)continue;
  const sig=JSON.stringify([r.date,r.stats?.xg,r.against?.xg,r.scoreState,r.verifiedScore,r.venue]),old=by.get(key);
  if(old&&old.sig!==sig)bad.add(key);else by.set(key,{r,sig});
 }
 const games=[...by].filter(([k])=>!bad.has(k)).map(([,v])=>v.r).sort((a,b)=>ts(b.date)-ts(a.date)).slice(0,8);
 const scored=r=>{const s=r.scoreState,v=r.verifiedScore,valid=v&&[v.gf,v.ga].every(x=>integer(x)&&x>=0),halves=s&&[s.firstFor,s.firstAgainst,s.secondFor,s.secondAgainst].every(x=>integer(x)&&x>=0)?{gf:s.firstFor+s.secondFor,ga:s.firstAgainst+s.secondAgainst}:null;return halves&&valid&&(halves.gf!==v.gf||halves.ga!==v.ga)?null:halves||(valid?v:null);};
 const summary=rs=>{const q=rs.map(scored).filter(Boolean);if(!q.length)return null;return {n:q.length,gf:q.reduce((v,r)=>v+r.gf,0),ga:q.reduce((v,r)=>v+r.ga,0),points:q.reduce((v,r)=>v+(r.gf>r.ga?3:r.gf===r.ga?1:0),0)};};
 const five=games.slice(0,5),matched=five.flatMap(r=>{const x=r.stats?.xg,y=r.against?.xg,p=xPoints(x,y),s=scored(r);return p!==null&&s?[{x,y,p,actual:s.gf>s.ga?3:s.gf===s.ga?1:0,gf:s.gf,ga:s.ga}]:[];});
 const shots=five.filter(r=>[r.stats?.xg,r.against?.xg].every(x=>finite(x)&&x>=0&&x<=30));
 const sum=(q,k)=>q.reduce((s,r)=>s+r[k],0);
 return {recent:summary(five),home:summary(games.filter(r=>r.venue==='home')),away:summary(games.filter(r=>r.venue==='away')),
  xg:shots.length>=3?{n:shots.length,for:shots.reduce((s,r)=>s+r.stats.xg,0)/shots.length,against:shots.reduce((s,r)=>s+r.against.xg,0)/shots.length}:null,
  matched:matched.length>=3?{n:matched.length,xpts:sum(matched,'p'),points:sum(matched,'actual'),gf:sum(matched,'gf'),ga:sum(matched,'ga'),xgf:sum(matched,'x'),xga:sum(matched,'y')}:null};
}
function capturePerformance(g,league,rows,observedAt){
 const s=sides(g,league),at=ts(observedAt);if(!s||!finite(at)||at>=ts(g.date))return null;
 return {version:VERSION,gameId:String(g.id),league,kickoff:g.date,observedAt,awayId:s.away,homeId:s.home,away:recent(rows.away,at),home:recent(rows.home,at)};
}
// On-demand descriptive sample from already loaded, competition-bound regulation results.
// No new schedule scans and at most ten summary requests per selected fixture.
const summaryCache=new Map(),performanceCache=new Map();
function provenRows(rows,g,league,now,teamId){
 const seen=new Map(),bad=new Set();
 for(const r of rows||[]){const key=id(r?.gameId),date=ts(r?.date),op=id(r?.opponentId);
  if(!key||key===String(g.id)||!op||op===teamId||r.sourcePath!=='soccer/'+league||r.regulationVerified!==true||r.extraTime===true||!['away','home'].includes(r.venue)||!integer(r.scored)||!integer(r.allowed)||r.scored<0||r.allowed<0||!finite(date)||date>=Math.min(now,ts(g.date))||date<now-120*864e5)continue;
  const old=seen.get(key),sig=x=>JSON.stringify([x.date,x.opponentId,x.venue,x.scored,x.allowed]);if(old&&sig(old)!==sig(r))bad.add(key);else seen.set(key,r);
 }
 return [...seen].filter(([k])=>!bad.has(k)).map(([,r])=>r).sort((a,b)=>ts(b.date)-ts(a.date)).slice(0,8);
}
function historicalSummary(league,key,request,clock){
 const k=league+'|'+key,old=summaryCache.get(k),now=clock();if(old&&now-old.at<TTL)return old.promise;
 const promise=(async()=>{try{const r=await request('https://site.api.espn.com/apis/site/v2/sports/soccer/'+encodeURIComponent(league)+'/summary?event='+encodeURIComponent(key),{signal:AbortSignal.timeout(8000),credentials:'omit'});return r.ok?await r.json():null;}catch(_){return null;}})();
 summaryCache.set(k,{at:now,promise});if(summaryCache.size>200)summaryCache.delete(summaryCache.keys().next().value);return promise;
}
function performanceFromRecords(g,league,records,request=root.fetch,clock=Date.now,E=root.CurrentscySoccerEvidence){
 const s=sides(g,league),now=clock();if(!s||!records?.get||now>=ts(g.date)||!E?.historical)return Promise.resolve(null);
 const input=Object.fromEntries(['away','home'].map(k=>[k,provenRows(records.get(s[k]),g,league,now,s[k])]));
 if(!input.away.length&&!input.home.length)return Promise.resolve(null);
 const key=league+'|'+g.id+'|'+g.date+'|'+JSON.stringify(['away','home'].map(k=>input[k].map(r=>[r.gameId,r.date,r.opponentId,r.venue,r.scored,r.allowed]))),cached=performanceCache.get(key);
 if(cached&&now-cached.at<TTL)return cached.promise;
 const promise=(async()=>{const rows={away:[],home:[]};
  const tasks=['away','home'].flatMap(k=>input[k].map((r,i)=>({k,r,i})));
  for(let i=0;i<tasks.length;i+=4)await Promise.all(tasks.slice(i,i+4).map(async ({k,r,i:index})=>{
   const teamId=s[k],base={gameId:r.gameId,date:r.date,venue:r.venue,verifiedScore:{gf:r.scored,ga:r.allowed}};
   if(index>=5){rows[k].push(base);return;}
   const summary=await historicalSummary(league,r.gameId,request,clock),other=r.venue==='home'?'away':'home';
   const historic={id:r.gameId,date:r.date,competitors:[{homeAway:r.venue,team:{id:teamId}},{homeAway:other,team:{id:r.opponentId}}]};
   const at=clock(),e=E.historical(summary,historic,teamId,new Date(at).toISOString(),g.date);
   // Match the observed summary result to the known scoreboard before admitting xG.
   const cs=summary?.header?.competitions?.[0]?.competitors||[],own=cs.find(c=>id(c.team?.id||c.id)===teamId),opp=cs.find(c=>id(c.team?.id||c.id)===id(r.opponentId)),score=c=>n(typeof c?.score==='object'?c.score?.value??c.score?.displayValue:c?.score);
   if(e&&score(own)===r.scored&&score(opp)===r.allowed)rows[k].push({...base,stats:e.stats,against:e.against});else rows[k].push(base);
  }));
  const at=clock();return at<ts(g.date)?capturePerformance(g,league,rows,new Date(at).toISOString()):null;
 })();performanceCache.set(key,{at:now,promise});if(performanceCache.size>50)performanceCache.delete(performanceCache.keys().next().value);return promise;
}
function validPerformance(g,league,c,now){
 const s=sides(g,league),at=ts(c?.observedAt);
 return !!(s&&c?.version===VERSION&&c.gameId===String(g.id)&&c.league===league&&ts(c.kickoff)===ts(g.date)&&c.awayId===s.away&&c.homeId===s.home&&finite(at)&&at<=now&&at<ts(g.date));
}
const fmt=(v,d=0)=>finite(v)?v.toFixed(d):'—',signed=(v,d=0)=>finite(v)?(v>0?'+':'')+v.toFixed(d):'—';
const compareRow=(key,a,h)=>'<div class="compare-row v63-row"><strong>'+esc(a)+'</strong><span>'+esc(key)+'</span><strong>'+esc(h)+'</strong></div>';
const time=x=>finite(ts(x))?new Date(ts(x)).toLocaleString():'Unknown';
function section(g,league,ctx,performance,mode,table,ev){
 const s=sides(g,league);if(!s)return '<p class="muted">Fixture identity unavailable.</p>';
 const names=['away','home'].map(k=>g.competitors.find(c=>c.homeAway===k).team.displayName||'Team');
 const row=(key,fn)=>compareRow(key,fn('away'),fn('home'));
 let html='<div class="compare-row v63-team-head"><strong>'+esc(names[0])+'</strong><span>Competition</span><strong>'+esc(names[1])+'</strong></div>';
 if(ctx){
  const get=k=>ctx.pair[k];
  html+='<p class="note">'+esc(ctx.competition)+' · '+(mode==='pregame'?'Saved pregame standings':'Current provider standings')+' · ESPN · retrieved '+esc(time(ctx.observedAt))+'</p>';
  html+=row('Table / group',k=>get(k).groupName)+row('League position',k=>get(k).rank===null?'—':get(k).rank+' / '+get(k).tableSize)+row('Matches played',k=>fmt(get(k).played))+row('Points',k=>fmt(get(k).points))+row('Wins / draws / losses',k=>[get(k).wins,get(k).draws,get(k).losses].map(v=>fmt(v)).join(' / '))+row('Goals scored',k=>fmt(get(k).gf))+row('Goals conceded',k=>fmt(get(k).ga))+row('Goal difference',k=>signed(get(k).gd))+row('Points / match',k=>get(k).played?fmt(get(k).points/get(k).played,2):'—')+row('Goals scored / match',k=>get(k).played&&get(k).gf!==null?fmt(get(k).gf/get(k).played,2):'—')+row('Goals conceded / match',k=>get(k).played&&get(k).ga!==null?fmt(get(k).ga/get(k).played,2):'—')+row('Fewer games than table max',k=>fmt(get(k).gamesBehindSchedule));
  html+=row('Table avg goals / team-match',k=>fmt(get(k).tableMean,2))+row('Scoring vs table average',k=>get(k).played&&get(k).gf!==null&&finite(get(k).tableMean)?signed(get(k).gf/get(k).played-get(k).tableMean,2):'—');
  if(['away','home'].some(k=>['xg','xga','xpts'].some(f=>finite(get(k)[f])))){html+=row('Season xG (provider)',k=>fmt(get(k).xg,2))+row('Season xGA (provider)',k=>fmt(get(k).xga,2))+row('Season xPTS (provider)',k=>fmt(get(k).xpts,2))+row('Actual − expected season points',k=>finite(get(k).xpts)?signed(get(k).points-get(k).xpts,2):'—');}
  else html+='<p class="note">Season xG / xGA / xPTS are not supplied by this table. Recent verified samples are reported separately below.</p>';
  if(!ctx.sharedTable)html+='<p class="note">Different groups: their ranks are not on the same table.</p>';
  const seasons=[...new Set(['away','home'].map(k=>get(k).season).filter(Boolean))];if(seasons.length)html+='<p class="note">Provider season: '+esc(seasons.join(' / '))+'</p>';
  if(table){
   const groups=table.groups.filter(q=>['away','home'].some(k=>q.groupId===get(k).groupId&&q.groupName===get(k).groupName));
   for(const group of groups){
    html+='<details class="prediction-fold" data-pred-fold="v63-table-'+esc(league+'-'+group.groupId)+'"><summary>'+esc(group.groupName)+' · full table</summary><div class="v63-table-scroll"><table class="v63-table"><thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">MP</th><th scope="col">GD</th><th scope="col">Pts</th></tr></thead><tbody>'+group.rows.slice().sort((a,b)=>(a.rank??999)-(b.rank??999)).map(r=>'<tr'+([s.away,s.home].includes(r.teamId)?' class="v63-selected"':'')+'><td>'+esc(fmt(r.rank))+'</td><th scope="row">'+esc(r.name)+'</th><td>'+esc(fmt(r.played))+'</td><td>'+esc(signed(r.gd))+'</td><td>'+esc(fmt(r.points))+'</td></tr>').join('')+'</tbody></table></div></details>';
   }
  }
 }else html+='<p class="muted">'+(mode==='closed'?'No verified pregame table was saved for this fixture. Current standings are not substituted for historical ones.':'Competition table unavailable. Knockout games and unsupported or ambiguous tables may not have league standings.')+'</p>';
 const p=k=>performance?.[k],hx=k=>p(k)?.xg||ev?.history?.[k]?.xg;
 const metric=(r,field,d=0)=>r?fmt(r[field],d):'—',sample=r=>r?String(r.n):'—';
 html+='<h3>Recent competition performance</h3>'+row('Shot-quality sample (matches)',k=>sample(hx(k)))+row('xG / match',k=>metric(hx(k),'for',2))+row('xGA / match',k=>metric(hx(k),'against',2));
 if(performance){
  html+=row('Recent matches with scores',k=>sample(p(k)?.recent))+row('Recent points',k=>metric(p(k)?.recent,'points'))+row('Home points / matches',k=>p(k)?.home?p(k).home.points+' / '+p(k).home.n:'—')+row('Away points / matches',k=>p(k)?.away?p(k).away.points+' / '+p(k).away.n:'—');
  html+=row('Matched xG + score sample',k=>sample(p(k)?.matched))+row('Actual points (sample)',k=>metric(p(k)?.matched,'points'))+row('Expected points (sample)',k=>metric(p(k)?.matched,'xpts',2))+row('Actual − expected points',k=>{const m=p(k)?.matched;return m?signed(m.points-m.xpts,2):'—';});
 }
 html+='<p class="note">Recent xG uses available completed matches in this competition (up to five).  Expected points are a descriptive independent-Poisson estimate on the same verified score/xG sample, not a season xPTS table. Venue samples use up to eight recent matches. Missing data stays unavailable. These figures do not alter published forecasts.</p>';
 return html;
}
function shell(){return '<section class="panel v63-standings" data-v63-standings aria-label="Standings and team performance"><h2>Standings &amp; Team Performance</h2><div data-v63-content aria-live="polite"><p class="muted">Checking competition standings…</p></div></section>';}
function mount(view,g,league,ev,request=root.fetch,clock=Date.now,opened=[],records=null){
 const el=view.querySelector('[data-v63-content]'),s=sides(g,league);if(!el||!s)return;
 const now=clock(),closed=ts(g.date)<=now||g.completed===true||g.statusState==='post'||g.statusState==='in';
 const validEv=ev&&String(ev.gameId)===String(g.id)&&ts(ev.kickoff)===ts(g.date)&&ev.awayId===s.away&&ev.homeId===s.home&&finite(ts(ev.observedAt))&&ts(ev.observedAt)<ts(g.date)&&ts(ev.observedAt)<=now?ev:null;
 const saved=validSnapshot(g,league,validEv?.standingsContext,now)?validEv.standingsContext:null,perf=validPerformance(g,league,validEv?.performanceContext,now)?validEv.performanceContext:null;
 let shownPerf=perf;
 const paint=(c,mode,t)=>{if(!el.isConnected)return;const active=new Set([...opened,...Array.from(el.querySelectorAll?.('details[open]')||[]).map(d=>d.dataset.predFold)]);el.innerHTML=section(g,league,c,shownPerf,mode,t,validEv);for(const d of el.querySelectorAll?.('details[data-pred-fold]')||[])if(active.has(d.dataset.predFold))d.open=true;};
 if(closed){paint(saved,saved?'pregame':'closed',null);return;}
 if(saved)paint(saved,'pregame',null);
 let current=null,currentTable=null,tableReady=false,mode=saved?'pregame':'unavailable';
 const tablePromise=getTable(league,request,clock).then(t=>{
  const at=clock();if(!el.isConnected||at>=ts(g.date)){if(el.isConnected){shownPerf=perf;paint(saved,saved?'pregame':'closed',null);}return;}
  const ctx=t&&ts(t.observedAt)<=at&&ts(t.observedAt)<ts(g.date)?resolve(t,g,league):null;
  current=ctx||saved;currentTable=ctx?t:null;tableReady=true;mode=ctx?'current':saved?'pregame':'unavailable';paint(current,mode,currentTable);
 });
 // Published pregame data is preferred; this view-only fallback uses already loaded same-competition rows.
 const perfPromise=(!perf?.away?.xg||!perf?.home?.xg)&&records?performanceFromRecords(g,league,records,request,clock).then(next=>{
  if(!el.isConnected||clock()>=ts(g.date)||!validPerformance(g,league,next,clock()))return;
  shownPerf=next;
  if(tableReady||saved)paint(current||saved,mode,currentTable);
 }):Promise.resolve();
 return Promise.all([tablePromise,perfPromise]);
}
const api={VERSION,parse,resolve,validSnapshot,fetchTable,getTable,xPoints,recent,capturePerformance,validPerformance,performanceFromRecords,section,shell,mount};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CurrentscySoccerStandings=api;
})(typeof window!=='undefined'?window:globalThis);
