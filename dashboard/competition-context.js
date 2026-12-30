/* v6.4: fixture-scoped competition and rivalry context. No forecast, market, or learning inputs. */
(function(root){'use strict';
const VERSION='competition-context-v6.4',BASE='https://site.api.espn.com/apis/',TTL=15*60000,DAY=864e5;
const routes={nfl:'football/nfl',nba:'basketball/nba',ncaa:'football/college-football',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb'};
const st=Date.parse,finite=Number.isFinite,integer=Number.isInteger;
const id=x=>typeof x==='string'||typeof x==='number'?String(x):'';
const n=x=>x!==null&&x!==undefined&&x!==''&&typeof x!=='boolean'&&finite(Number(x))?Number(x):null;
const norm=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label=x=>typeof x==='string'?x.trim().slice(0,180):'';
const fmt=(x,d=0)=>finite(x)?x.toFixed(d):'—';
function route(sp,g,league){if(routes[sp])return routes[sp];if(sp==='soccer'){const p=g?.sourcePath||'soccer/'+league;return /^soccer\/[a-z0-9]+(?:[._][a-z0-9]+)*$/.test(p)?p:null;}if(sp==='tennis')return ['tennis/atp','tennis/wta'].includes(g?.sourcePath)?g.sourcePath:null;if(sp==='ufc')return 'mma/ufc';return null;}
function sides(g){const cs=g?.competitors||[],a=cs.filter(c=>c.homeAway==='away'),h=cs.filter(c=>c.homeAway==='home');return g?.id&&finite(st(g.date))&&cs.length===2&&a.length===1&&h.length===1&&id(a[0].team?.id)&&id(h[0].team?.id)&&id(a[0].team.id)!==id(h[0].team.id)?{away:a[0],home:h[0]}:null;}
function closed(g,now){return st(g.date)<=now||g.completed===true||['in','post'].includes(g.statusState)||/cancel|postpon|abandon|suspend/i.test(String(g.status||''));}
const aliases={rank:['rank','position','standingRank'],gp:['gamesPlayed','GP','played'],wins:['wins','W'],losses:['losses','L'],ties:['ties','T','draws'],otl:['otLosses','overtimeLosses','OTL'],points:['points','PTS','standingPoints'],pct:['winPercent','winPercentage','PCT'],pf:['pointsFor','goalsFor','goalsScored','runsFor','runsScored','PF','GF','RF'],pa:['pointsAgainst','goalsAgainst','goalsConceded','runsAgainst','runsAllowed','PA','GA','RA'],diff:['pointDifferential','pointsDifferential','goalDifference','runDifferential','DIFF'],gb:['gamesBehind','GB']};
function stat(stats,k){const keys=new Set(aliases[k].map(norm)),hits=stats.filter(x=>[x.name,x.type,x.abbreviation].some(v=>keys.has(norm(v))));if(!hits.length)return null;const vs=hits.map(x=>n(x.value??x.displayValue));return vs.every(x=>x!==null&&x===vs[0])?vs[0]:null;}
function row(e,index,sp){
 const key=id(e?.team?.id),name=label(e?.team?.displayName||e?.team?.name);if(!key||!name||!Array.isArray(e.stats))return null;
 const r=Object.fromEntries(Object.keys(aliases).map(k=>[k,stat(e.stats,k)]));
 for(const k of ['rank','gp','wins','losses','ties','otl','points','pf','pa'])if(r[k]!==null&&(!integer(r[k])||r[k]<0))r[k]=null;
 if(r.rank===0)r.rank=null;
 const record=(keys)=>{const found=e.stats.filter(x=>[x.name,x.type,x.abbreviation].some(v=>keys.includes(norm(v)))).map(x=>String(x.summary||x.displayValue||'').trim()).filter(x=>/^\d+-\d+(?:-\d+)?$/.test(x));return found.length&&found.every(x=>x===found[0])?found[0]:null;};
 const overall=record(['overall','overallrecord','total','totalrecord']),conference=record(['conference','conferencerecord','conf']),division=record(['division','divisionrecord','div']);
 if(overall){const [w,l,t]=overall.split('-').map(Number);if(r.wins!==null&&r.wins!==w||r.losses!==null&&r.losses!==l)return null;r.wins=w;r.losses=l;if(t!==undefined&&['nfl','ncaa'].includes(sp)&&r.ties===null)r.ties=t;}
 if(r.wins===null||r.losses===null)return null;
 // Only derive games played when every possible outcome category for this sport is known.
 const extra=sp==='nfl'||sp==='ncaa'?r.ties:sp==='nhl'?r.otl:0;
 if(r.gp===null&&extra!==null)r.gp=r.wins+r.losses+extra;
 if(r.gp!==null&&(r.gp<r.wins+r.losses||(extra!==null&&r.gp!==r.wins+r.losses+extra)))return null;
 if(r.pct!==null&&!(r.pct>=0&&r.pct<=1))r.pct=null;
 if(r.diff===null&&r.pf!==null&&r.pa!==null)r.diff=r.pf-r.pa;
 return {id:key,name,listed:index+1,conference,division,...r};
}
// Provider array order is not necessarily standings order. Create a separately
// labeled record-order comparison when an official rank is absent, not a tiebreaker.
function performanceOrder(rows,sp){
 const basis=sp==='nhl'?'standings points':['ncaa','ncaab'].includes(sp)?'conference record':'win percentage';
 const metric=r=>{
  if(sp==='nhl')return r.points;
  if(['ncaa','ncaab'].includes(sp)){
   const parts=r.conference?.split('-').map(Number);if(!parts||parts.length<2)return null;
   const [w,l,t=0]=parts;return w+l+t?(w+t/2)/(w+l+t):null;
  }
  if(finite(r.pct))return r.pct;
  const ties=sp==='nfl'?r.ties:0;return finite(ties)&&r.wins+r.losses+ties?(r.wins+ties/2)/(r.wins+r.losses+ties):null;
 };
 const scored=rows.map(r=>({r,m:metric(r)}));
 if(scored.some(x=>!finite(x.m)))return rows.map(r=>({...r,orderRank:null,orderBasis:null}));
 return scored.map(({r,m})=>({...r,orderRank:1+scored.filter(x=>x.m>m).length,orderBasis:basis}));
}
function parseTable(payload,sp,at){
 if(!routes[sp]||!finite(at)||!payload)return null;
 const expected=routes[sp].split('/')[1];if(typeof payload.slug==='string'&&payload.slug!==expected&&!(sp==='ncaab'&&payload.slug==='mens-college-basketball'))return null;
 const groups=[],seen=new Set();
 function walk(node,depth,parent){
  if(!node||depth>6)return;
  const name=label(node.name||node.standings?.name)||parent||expected,group=parent&&name!==parent?parent+' / '+name:name;
  const es=node.standings?.entries;
  if(Array.isArray(es)&&es.length>1&&es.length<=500){
   const rows=es.map((e,i)=>row(e,i,sp));
   if(rows.every(Boolean)&&new Set(rows.map(r=>r.id)).size===rows.length){
    for(const r of rows)if(r.rank!==null&&r.rank>rows.length)r.rank=null;
    const key=id(node.id)+'|'+group+'|'+rows.map(r=>r.id).sort().join(',');
    if(!seen.has(key)){seen.add(key);groups.push({key,name:group,season:label(node.standings.seasonDisplayName||node.seasonDisplayName||payload.seasonDisplayName||payload.season?.displayName)||null,rows:performanceOrder(rows,sp)});}
   }
  }
  for(const child of Array.isArray(node.children)?node.children:[])walk(child,depth+1,group);
 }
 walk(payload,0,'');return groups.length?{version:VERSION,sport:sp,at,groups}:null;
}
function resolve(table,sp,g){
 const s=sides(g);if(!s||table?.sport!==sp||table.version!==VERSION)return null;
 // Prefer one most-specific table for each club. Do not compare different divisions as one league.
 const select=k=>{const found=table.groups.filter(q=>q.rows.some(r=>r.id===id(s[k].team.id))).sort((a,b)=>a.rows.length-b.rows.length);return found.length&&(!found[1]||found[0].rows.length<found[1].rows.length)?found[0]:null;};
 const a=select('away'),h=select('home');
 if(!a&&!h)return null;
 const pair=Object.fromEntries([['away',a],['home',h]].map(([k,q])=>[k,q?{...q.rows.find(r=>r.id===id(s[k].team.id)),group:q.name,groupKey:q.key,size:q.rows.length,season:q.season}:null]));
 return {version:VERSION,sport:sp,gameId:id(g.id),kickoff:g.date,at:table.at,awayId:id(s.away.team.id),homeId:id(s.home.team.id),pair,groups:[...new Set([a,h].filter(Boolean))]};
}
const named=[
 ['nfl',['Baltimore Ravens'],['Pittsburgh Steelers'],'Ravens–Steelers rivalry','https://www.nfl.com/news/steve-smith-ravens-steelers-professional-hatred-0ap3000000761326'],
 ['nfl',['Green Bay Packers'],['Chicago Bears'],'Packers–Bears rivalry','https://www.nfl.com/videos/packers-vs-bears-christmas-rivalry-game-the-nfl-report'],
 ['nba',['Los Angeles Lakers','LA Lakers'],['Boston Celtics'],'Lakers–Celtics rivalry','https://www.nba.com/news/the-lakers-celtics-lebron-james-and-the-number-18'],
 ['nhl',['Boston Bruins'],['Montreal Canadiens'],'Bruins–Canadiens rivalry','https://www.nhl.com/bruins/news/return-of-a-champion-top-10-moments-from-2001-present'],
 ['mlb',['New York Yankees'],['Boston Red Sox'],'Yankees–Red Sox rivalry','https://www.mlb.com/amp/news/biggest-mlb-rivalries.html'],
 ['mlb',['Los Angeles Dodgers'],['San Francisco Giants'],'Dodgers–Giants rivalry','https://www.mlb.com/amp/news/biggest-mlb-rivalries.html'],
 ['mlb',['Chicago Cubs'],['St. Louis Cardinals','Saint Louis Cardinals'],'Cubs–Cardinals rivalry','https://www.mlb.com/amp/news/biggest-mlb-rivalries.html'],
 ['ncaa',['Ohio State Buckeyes'],['Michigan Wolverines'],'The Game','https://www.ncaa.com/news/football/article/2026-11-25/looking-19-biggest-games-college-footballs-rivalry-week'],
 ['ncaab',['Duke Blue Devils'],['North Carolina Tar Heels'],'Duke–UNC series','https://goduke.com/sports/mbball/opponent-history/north-carolina/354'],
 ['soccer',['Manchester City'],['Manchester United'],'Manchester derby','https://www.premierleague.com/en/news/4713566'],
 ['soccer',['Arsenal'],['Tottenham Hotspur'],'North London derby','https://www.premierleague.com/en/news/4114942/ten-memorable-moments-from-the-north-london-derby/'],
 ['soccer',['Real Madrid'],['Barcelona','FC Barcelona'],'El Clásico','https://www.laliga.com/en-GB/news/laliga-rolls-out-red-carpet-to-celebrate-elclasico-showpiece-around-the-world'],
 ['soccer',['Bayern Munich','Bayern München'],['Borussia Dortmund'],'Der Klassiker','https://www.bundesliga.com/en/bundesliga/news/what-is-der-klassiker-why-bayern-munich-vs-borussia-dortmund-is-important-7942'],
 ['soccer',['AC Milan'],['Internazionale','Inter Milan','Inter'],'Milan derby','https://en.legaseriea.it/serie-a/news/ac-milan-vs-inter-takes-centre-stage-on-matchday-10']
];
function rivalry(sp,g){const s=sides(g);if(!s)return null;const a=norm(s.away.team.displayName),h=norm(s.home.team.displayName);
 const found=named.find(([sport,x,y])=>sport===sp&&((x.map(norm).includes(a)&&y.map(norm).includes(h))||(x.map(norm).includes(h)&&y.map(norm).includes(a))));
 return found?{name:found[3],source:found[4]}:null;
}
function score(v){const z=n(typeof v==='object'?v?.value??v?.displayValue:v);return integer(z)&&z>=0?z:null;}
function dedup(rows){const map=new Map(),bad=new Set();for(const r of rows){const old=map.get(r.id);if(old&&(Math.abs(old.at-r.at)>15*60000||old.a!==r.a||old.h!==r.h||old.winner!==r.winner))bad.add(r.id);else if(!old)map.set(r.id,r);}return [...map].filter(([k])=>!bad.has(k)).map(([,r])=>r).sort((a,b)=>b.at-a.at).slice(0,5);}
function meetings(data,g,sp,now){
 const s=sides(g);if(!s||!Array.isArray(data?.events))return [];
 const aId=id(s.away.team.id),hId=id(s.home.team.id),cut=Math.min(now,st(g.date)),out=[];
 for(const e of data.events){const c=e.competitions?.[0],status=c?.status?.type||e.status?.type,at=st(c?.date||e.date),cs=c?.competitors||[],a=cs.find(x=>id(x.team?.id)===aId),h=cs.find(x=>id(x.team?.id)===hId);
  if(!e.id||[id(g.id),id(g.sourceEventId)].includes(id(e.id))||!finite(at)||at>=cut||status?.completed!==true||/cancel|postpon|abandon|suspend|forfeit|walkover/i.test([status.name,status.description,status.detail].join(' '))||cs.length!==2||!a||!h||a===h||!['away','home'].includes(a.homeAway)||!['away','home'].includes(h.homeAway)||a.homeAway===h.homeAway||(['nfl','nba','nhl','mlb'].includes(sp)&&Number(e.season?.type)===1))continue;
  const x=score(a.score),y=score(h.score);if(x===null||y===null||(['nba','ncaab','nhl','mlb','ncaa'].includes(sp)&&x===y))continue;
  // Soccer shootouts / extra time are deliberately omitted rather than mislabeled as regulation.
  if(sp==='soccer'&&(/extra.time|penalt|shootout|aet|status_final_(et|pk)|\b(?:ET|PK|PSO)\b/i.test([status.name,status.description,status.detail].join(' '))||cs.some(z=>Number(z.shootoutScore)>0)))continue;
  const competition=label(e.league?.name||c.league?.name||e.leagues?.[0]?.name)||null;
  out.push({id:id(e.id),at,a:x,h:y,winner:x>y?'away':x<y?'home':'draw',venue:c.neutralSite===true?'Neutral':a.homeAway==='home'?'Away team hosted':'Home team hosted',competition});
 }
 return out;
}
function tennisMeetings(rows,g,now){const s=sides(g);if(!s)return [];const ai=id(s.away.team.id),hi=id(s.home.team.id),cut=Math.min(now,st(g.date));return dedup((rows||[]).filter(x=>x.id&&id(x.id)!==id(g.id)&&x.completed===true&&!x.exceptional&&finite(x.stamp)&&x.stamp<cut&&x.ids?.length===2&&new Set(x.ids.map(id)).size===2&&x.ids.map(id).includes(ai)&&x.ids.map(id).includes(hi)&&[0,1].includes(x.winner)).map(x=>({id:id(x.id),at:x.stamp,a:null,h:null,winner:id(x.ids[x.winner])===ai?'away':'home',competition:label(x.tournament)||null,venue:label(x.surface)||null}))); }
function mmaMeetings(careers,g,now){const s=sides(g);if(!s||!careers?.away?.fighterId||!careers?.home?.fighterId||careers.away.fighterId===careers.home.fighterId)return [];
 const cut=Math.min(now,st(g.date)),out=[];for(const k of ['away','home'])for(const b of careers[k].recentBouts||[]){const other=k==='away'?'home':'away',at=st(b.date),r=String(b.result||'').toUpperCase();if(b.opponentId!==careers[other].fighterId||!finite(at)||at>=cut||!/^(W|L|D|WIN|LOSS|DRAW)$/.test(r))continue;out.push({id:new Date(at).toISOString().slice(0,10),at,a:null,h:null,winner:r[0]==='D'?'draw':r[0]==='W'?k:other,competition:label(b.promotion)||null,venue:label(b.method)||null});}
 return dedup(out);
}
const cache=new Map();
function cached(url,request,clock){const now=clock(),old=cache.get(url);if(old&&now-old.at<(old.ok?TTL:120000))return old.promise;const entry={at:now,ok:false};entry.promise=(async()=>{try{const r=await request(url,{signal:AbortSignal.timeout(9000),credentials:'omit'});if(!r.ok)return null;const j=await r.json();entry.ok=!!j;entry.observedAt=clock();return j;}catch{return null;}})();cache.set(url,entry);if(cache.size>128)cache.delete(cache.keys().next().value);return entry.promise;}
async function currentTable(sp,g,request,clock){if(!routes[sp]||closed(g,clock()))return null;const url=BASE+'v2/sports/'+routes[sp]+'/standings'+(sp==='ncaa'?'?group=80':sp==='ncaab'?'?group=50':['nfl','nhl','mlb'].includes(sp)?'?type=2':sp==='nba'?'?type=1':'');const data=await cached(url,request,clock);const at=cache.get(url)?.observedAt??clock();if(!data||closed(g,clock())||at>=st(g.date))return null;return resolve(parseTable(data,sp,at),sp,g);}
async function previousMeetings(sp,g,league,request,clock){const s=sides(g),p=route(sp,g,league);if(!s||!p||!routes[sp]&&sp!=='soccer')return null;
 const base=BASE+'site/v2/sports/'+p+'/teams/'+encodeURIComponent(id(s.away.team.id))+'/schedule';
 const first=await cached(base,request,clock),year=n(first?.season?.year);
 const second=integer(year)&&year>1900&&year<2100?await cached(base+'?season='+(year-1),request,clock):null;
 if(!Array.isArray(first?.events)&&!Array.isArray(second?.events))return null;
 return {rows:dedup([...meetings(first,g,sp,clock()),...meetings(second,g,sp,clock())]),feeds:[first,second].filter(x=>Array.isArray(x?.events)).length};
}
const STORE='currentscy-competition-context-v64';
function key(sp,g){const s=sides(g);return s?[sp,g.id,g.date,s.away.team.id,s.home.team.id].join('|'):null;}
function readSaved(sp,g,now,storage){try{const x=JSON.parse(storage?.getItem(STORE)||'{}')[key(sp,g)],s=sides(g);if(!s||x?.version!==VERSION||x.sport!==sp||x.gameId!==id(g.id)||st(x.kickoff)!==st(g.date)||x.awayId!==id(s.away.team.id)||x.homeId!==id(s.home.team.id)||!finite(x.at)||x.at>=st(g.date)||x.at>now||!x.pair)return null;return x;}catch{return null;}}
function save(sp,g,x,now,storage){if(!x||closed(g,now)||!finite(x.at)||x.at>=st(g.date)||x.at>now)return;try{const all=JSON.parse(storage?.getItem(STORE)||'{}');if(readSaved(sp,g,now,storage))return;all[key(sp,g)]={...x,groups:undefined};const recent=Object.entries(all).sort((a,b)=>b[1].at-a[1].at).slice(0,100);storage?.setItem(STORE,JSON.stringify(Object.fromEntries(recent)));}catch{}}
const compare=(k,a,h)=>'<div class="v63-row"><strong>'+esc(a)+'</strong><span>'+esc(k)+'</span><strong>'+esc(h)+'</strong></div>';
function tableHTML(g,sp,x,mode){
 const s=sides(g);if(!s)return '';
 let html='<div class="v63-team-head"><strong>'+esc(s.away.team.displayName)+'</strong><span>Competition</span><strong>'+esc(s.home.team.displayName)+'</strong></div>';
 if(!x)return html+'<p class="muted">'+(mode==='closed'?'No pregame standings saved on this device. Current standings are not substituted.':'Standings unavailable for this competition or season.')+'</p>';
 const row=(name,f)=>compare(name,...['away','home'].map(k=>x.pair[k]?f(x.pair[k]):'—'));
 const unit=sp==='nhl'?'Goals':sp==='mlb'?'Runs':'Points';
 html+='<p class="note">'+(mode==='saved'?'Saved pregame standings on this device':'Current provider standings')+' · ESPN · '+esc(new Date(x.at).toLocaleString())+'</p>'+row('Division / conference',r=>r.group)+row('Provider season',r=>r.season||'—')+row('Position in table',r=>finite(r.rank)?r.rank+' / '+r.size:finite(r.orderRank)?r.orderRank+' / '+r.size+' (record order)':'—')+row('Games played',r=>fmt(r.gp))+row(sp==='nhl'?'W–L–OTL':['nfl','ncaa'].includes(sp)?'W–L–T':'W–L',r=>[r.wins,r.losses,...(sp==='nhl'?[r.otl]:['nfl','ncaa'].includes(sp)?[r.ties]:[])].map(v=>fmt(v)).join('–'))+row('Win percentage',r=>finite(r.pct)?fmt(r.pct*100,1)+'%':'—');
 if(sp==='nhl')html+=row('Standings points',r=>fmt(r.points));
 if(['ncaa','ncaab'].includes(sp))html+=row('Conference record',r=>r.conference||'—');
 if(['nfl','nba','nhl','mlb'].includes(sp))html+=row('Division record',r=>r.division||'—');
 html+=row(unit+' for',r=>fmt(r.pf))+row(unit+' against',r=>fmt(r.pa))+row(unit+' differential',r=>fmt(r.diff))+row(unit+' scored / game',r=>r.gp&&finite(r.pf)?fmt(r.pf/r.gp,2):'—')+row(unit+' allowed / game',r=>r.gp&&finite(r.pa)?fmt(r.pa/r.gp,2):'—');
 if(['nba','mlb','nhl'].includes(sp))html+=row('Games behind',r=>fmt(r.gb,1));
 if(x.pair.away&&x.pair.home)html+='<p class="note">'+(x.pair.away.groupKey===x.pair.home.groupKey?'Same standings group.':'Different standings groups; positions are not directly comparable.')+' When no explicit rank is supplied, record order uses win percentage, conference record or standings points within the displayed group. Equal records share a position; official tiebreakers are not inferred.</p>';
 for(const q of x.groups||[])html+='<details class="prediction-fold" data-pred-fold="v64-'+esc(q.key)+'"><summary>'+esc(q.name)+' · full table</summary><div class="v63-table-scroll"><table class="v63-table"><thead><tr><th scope="col">Pos</th><th scope="col">Team</th><th scope="col">W</th><th scope="col">L</th><th scope="col">'+(sp==='nhl'?'Pts':'Win %')+'</th></tr></thead><tbody>'+q.rows.slice().sort((a,b)=>(a.rank??a.orderRank??999)-(b.rank??b.orderRank??999)).map(r=>'<tr'+([x.awayId,x.homeId].includes(r.id)?' class="v63-selected"':'')+'><td>'+esc(r.rank??r.orderRank??'—')+'</td><th scope="row">'+esc(r.name)+'</th><td>'+esc(r.wins)+'</td><td>'+esc(r.losses)+'</td><td>'+esc(sp==='nhl'?fmt(r.points):finite(r.pct)?fmt(r.pct*100,1)+'%':'—')+'</td></tr>').join('')+'</tbody></table></div></details>';
 return html;
}
function individualHTML(sp,g,now,careers){const s=sides(g);if(!s)return '';let html='<div class="v63-team-head"><strong>'+esc(s.away.team.displayName)+'</strong><span>'+(sp==='tennis'?'Tour':'Division')+'</span><strong>'+esc(s.home.team.displayName)+'</strong></div>';
 // Schedule seed is not an official player/fighter ranking. Only explicit ranks are shown.
 const ranks=['away','home'].map(k=>{const c=s[k],value=n(c.team?.rank?.current??c.team?.rank);return !closed(g,now)&&integer(value)&&value>0?value:'—';});
 html+=compare(sp==='tennis'?'Provider player rank':'Provider fighter rank',...ranks);
 if(sp==='tennis'){const seed=['away','home'].map(k=>{const v=n(s[k].seed);return integer(v)&&v>0?v:'—';});if(seed.some(x=>x!=='—'))html+=compare('Tournament seed',...seed);
 html+='<p class="note">Tournament seeds are not tour rankings. Official tour rank is unavailable unless explicitly supplied by the fixture provider. <a href="'+(g.sourcePath==='tennis/wta'?'https://www.wtatennis.com/rankings/singles':'https://www.atptour.com/en/rankings/singles')+'" target="_blank" rel="noopener">Official singles rankings</a>.</p>';
 }else{html+='<p class="note">UFC rankings are weight-class specific; absent a verified division ranking, no rank is inferred. <a href="https://www.ufc.com/rankings" target="_blank" rel="noopener">Official UFC rankings</a>.</p>';if(!closed(g,now)&&careers)html+=compare('Observed professional W–L–D',...['away','home'].map(k=>{const r=careers[k]?.record;return r&&[r.wins,r.losses,r.draws].every(integer)?[r.wins,r.losses,r.draws].join('–'):'—';}));}
 return html;
}
function historyHTML(sp,g,ctx,result){const s=sides(g);if(!s)return '';const named=rivalry(sp,g);let html='<h3>Rivalry &amp; head-to-head</h3>';
 if(named)html+='<p><strong>'+esc(named.name)+'</strong> · <a href="'+esc(named.source)+'" target="_blank" rel="noopener">Source</a></p>';
 else if(ctx?.pair?.away&&ctx.pair?.home&&ctx.pair.away.groupKey===ctx.pair.home.groupKey)html+='<p class="note">Same provider standings group. Shared group is competitive context, not proof of a historic rivalry.</p>';
 else html+='<p class="note">No named rivalry verified in the current registry. Prior meetings are shown independently.</p>';
 const rows=result?.rows||[];
 if(!rows.length)return html+'<p class="muted">'+(result?'No verified prior meetings found in the available sample. This does not mean they have never met.':'Prior meeting data unavailable or not yet loaded.')+'</p>';
 html+=compare('Wins in sampled meetings',rows.filter(r=>r.winner==='away').length,rows.filter(r=>r.winner==='home').length);
 html+='<p class="note">'+rows.length+' prior meeting'+(rows.length===1?'':'s')+' · '+rows.filter(r=>r.winner==='draw').length+' draws · newest first · '+(result.feeds?result.feeds+' available season schedule feed'+(result.feeds===1?'':'s'):'available individual history')+' · not an all-time record.</p>';
 for(const r of rows){const resultText=r.a!==null&&r.h!==null?r.a+' – '+r.h:r.winner==='draw'?'Draw':(r.winner==='away'?s.away.team.displayName:s.home.team.displayName)+' won';html+='<div class="v64-meeting"><b>'+esc(new Date(r.at).toISOString().slice(0,10))+'</b><span>'+esc(resultText)+'</span><small>'+esc([r.competition,r.venue].filter(Boolean).join(' · '))+'</small></div>';}
 return html;
}
function shell(sp){return '<section class="panel v63-standings v64-context" data-v64-context aria-label="Competition and rivalry context"><h2>'+ (sp==='soccer'?'Rivalry &amp; competition context':['tennis','ufc'].includes(sp)?'Rankings &amp; rivalry':'Standings &amp; team performance')+'</h2><div data-v64-content aria-live="polite"><p class="muted">Checking competition context…</p></div></section>';}
async function mount(view,sp,g,league,extra={},request=root.fetch,clock=Date.now,opened=[],storage=root.localStorage){
 const el=view.querySelector('[data-v64-content]'),s=sides(g);if(!el||!s||!route(sp,g,league))return;const individual=['tennis','ufc'].includes(sp);
 let ctx=routes[sp]?readSaved(sp,g,clock(),storage):null,mode=ctx?'saved':closed(g,clock())?'closed':'current',result=individual?{rows:sp==='tennis'?tennisMeetings(extra.tennisRows,g,clock()):mmaMeetings(extra.careers,g,clock())}:null;
 const paint=()=>{if(!el.isConnected)return;const active=new Set([...opened,...Array.from(el.querySelectorAll?.('details[open]')||[]).map(d=>d.dataset.predFold)]);el.innerHTML=(sp==='soccer'?'':individual?individualHTML(sp,g,clock(),extra.careers):tableHTML(g,sp,ctx,mode))+historyHTML(sp,g,ctx,result)+'<p class="note">Context only · no automatic forecast or historical learning changes.</p>';for(const d of el.querySelectorAll?.('details[data-pred-fold]')||[])if(active.has(d.dataset.predFold))d.open=true;};
 paint();
 const work=[];
 if(routes[sp]&&!closed(g,clock()))work.push(currentTable(sp,g,request,clock).then(x=>{if(x&&!closed(g,clock())){ctx=x;mode='current';save(sp,g,x,clock(),storage);}else if(!ctx)mode=closed(g,clock())?'closed':'unavailable';paint();}));
 if(!individual)work.push(previousMeetings(sp,g,league,request,clock).then(x=>{result=x;paint();}));
 await Promise.all(work);
}
const api={VERSION,route,sides,performanceOrder,parseTable,resolve,rivalry,meetings,tennisMeetings,mmaMeetings,tableHTML,historyHTML,individualHTML,currentTable,previousMeetings,readSaved,save,shell,mount};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CurrentscyCompetitionContext=api;
})(typeof window!=='undefined'?window:globalThis);
