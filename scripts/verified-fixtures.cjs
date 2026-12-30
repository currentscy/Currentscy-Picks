/* Additional schedule evidence for the tactical and workload collectors.
 * A listing never creates a prediction. Use the same fixture identity in both jobs. */
'use strict';
const T=require('../ai-core/tactical-intelligence.js');
const Registry=require('../dashboard/soccer-competition-registry.js');
const R=require('./stabilize-learning.cjs');
const M=require('../ai-core/tennis.js');
const ts=Date.parse,DAY=86400000;
function activeScopes(rows){
 const scopes=new Set(T.scopes);
 for(const row of rows){
  const s=row?.g?.scope??row?.scope;
  if(T.route(s))scopes.add(s);
 }
 return [...scopes];
}
function soccerGames(snapshot,now){
 if(!Registry.validSnapshot(snapshot,now))return [];
 const games=[];
 for(const c of snapshot.competitions){
  const scope='soccer:'+c.id;
  if(!T.route(scope))continue;
  for(const e of c.games){
   const g=e.game;
   if(!Registry.visibleFixture(e,now)||ts(e.date)<=now||ts(e.date)>now+2*DAY||
      g.statusState!=='pre'||!/^\d+$/.test(String(g.id))||!Array.isArray(g.competitors))continue;
   const sides=g.competitors.map(x=>({id:String(x?.team?.id||''),side:x?.homeAway,name:x?.team?.displayName}));
   if(!T.sides({sides})||sides.some(x=>!/^\d+$/.test(x.id)||!x.name))continue;
   games.push({scope,gameId:String(g.id),eventId:String(g.id),kickoff:g.date,sides});
  }
 }
 return games;
}
function tennisGames(tour,feed,now){
 const at=ts(feed?.observedAt);
 if(!['atp','wta'].includes(tour)||!(at<=now&&now-at<24*3600000)||!Array.isArray(feed.rows))return [];
 return feed.rows.flatMap(x=>{
  if(!x||x.tourVerified!==tour||!new RegExp('^tennis/'+tour+':\\d+$').test(x.id)||
     typeof x.source!=='string'||!x.source.startsWith(T.BASE+'tennis/'+tour+'/scoreboard?')||!x.eventId||
     x.status!=='scheduled'||x.completed!==false||x.exceptional!==false||x.schedulePending||
     !(x.stamp>now&&x.stamp<=now+2*DAY)||!Number.isFinite(x.stamp)||
     !M.confirmedPair(x.ids,x.names)||
     !x.ids.every(id=>typeof id==='string'&&/^\d+$/.test(id)))return [];
  return [{scope:'tennis:'+tour,gameId:x.id,eventId:String(x.eventId),kickoff:new Date(x.stamp).toISOString(),
   sides:x.ids.map((id,i)=>({id,side:i?'home':'away',name:x.names[i]}))}];
 });
}
function scheduled(read,now){
 return [...soccerGames(read('soccer-registry/latest.json',null),now),
   ...['atp','wta'].flatMap(t=>tennisGames(t,read('tennis/history-'+t+'.json',null),now))];
}
const same=(g,x)=>ts(g.kickoff)===ts(x.kickoff)&&g.sides.every(a=>x.sides.some(b=>a.id===b.id&&a.side===b.side));
function merge(items,games,predictions,now){
 const key=g=>g.scope+'|'+g.gameId;
 const listed=new Map(),conflicts=new Set();
 for(const g of games){
  const old=listed.get(key(g));
  if(old&&!same(g,old))conflicts.add(key(g));
  else listed.set(key(g),g);
 }
 const out=items.filter(x=>!listed.has(key(x.g))),matched=new Map();
 for(const p of predictions){
  if(p.kind!=='matchup'||!T.sides(p)||!(ts(p.capturedAt)<=now&&ts(p.capturedAt)<ts(p.kickoff)))continue;
  const k=T.scopeOf(p)+'|'+p.gameId,g=listed.get(k);
  if(g&&same(g,p)&&(!matched.has(k)||ts(p.capturedAt)<ts(matched.get(k).capturedAt)))matched.set(k,p);
 }
 for(const [k,g] of listed)if(!conflicts.has(k))out.push({g,p:matched.get(k)||null});
 return out;
}
// The recent-games section also contains other tournaments. Its entries
// identify summaries to check, never proof of a result or a lineup.
function recentSoccer(g,summary,now){
 if(!g.scope.startsWith('soccer:')||!T.identity(g,summary,false)||
    summary.header?.league?.slug!==g.scope.slice(7)||!Array.isArray(summary.lastFiveGames))return [];
 const rows=new Map(),conflicts=new Set();
 const league=summary.header.league;
 const names=new Set([league.name,league.abbreviation,league.shortName].filter(Boolean));
 for(const group of summary.lastFiveGames){
  const team=String(group.team?.id||'');
  if(!g.sides.some(x=>x.id===team)||!Array.isArray(group.events))continue;
  for(const e of group.events.slice(0,5)){
   // Avoid spending the summary budget on known cross-competition games.
   if(names.size&&e?.leagueName&&!names.has(e.leagueName)&&!names.has(e.leagueAbbreviation))continue;
   const id=String(e?.id||''),away=String(e?.awayTeamId||''),home=String(e?.homeTeamId||'');
   if(![id,away,home].every(k=>/^\d+$/.test(k))||id===g.gameId||away===home||
      ![away,home].includes(team)||String(e.opponent?.id)!==(team===away?home:away)||
      !(ts(e.gameDate)<Math.min(now,ts(g.kickoff))))continue;
   const row={scope:g.scope,gameId:id,eventId:id,kickoff:e.gameDate,sides:[{id:away,side:'away'},{id:home,side:'home'}]};
   if(rows.has(id)&&!same(row,rows.get(id)))conflicts.add(id);
   else rows.set(id,row);
  }
 }
 return [...rows.values()].filter(x=>!conflicts.has(x.gameId));
}
// Old result rows omit observedAt. Recover it only from the matching
// completed scoreboard request, never from the current job's clock.
function tennisEvidence(rows,tour,report,now){
 if(!['atp','wta'].includes(tour))return [];
 const proofs=new Map();
 if(report?.schemaVersion===1&&ts(report.generatedAt)<=now){
  for(const [range,x] of Object.entries(report.tours?.[tour]||{})){
   if(!/^\d{8}-\d{8}$/.test(range)||x?.state!=='nonempty'||!(x.records>0)||
      x.source!==T.BASE+'tennis/'+tour+'/scoreboard?dates='+range+'&limit=500'||
      !(ts(x.observedAt)<=ts(report.generatedAt)))continue;
   proofs.set(x.source,x.observedAt);
  }
 }
 return rows.flatMap(row=>{
  if(row?.sport!=='tennis-'+tour||!R.valid(row,now)||!['0','1'].includes(row.outcome))return [];
  const at=row.observedAt??proofs.get(row.source);
  return row.start<ts(at)&&ts(at)<now?[{...row,observedAt:at}]:[];
 });
}
// Only for a tour with due fixtures. Never backdate a new observation.
async function recentTennis(tour,now,get,players=[],clock=Date.now){
 if(!['atp','wta'].includes(tour))return [];
 const path='tennis/'+tour;
 const rows=[];
 async function week(i){
  const end=now-(7*i+2)*DAY,range=R.code(end-6*DAY)+'-'+R.code(end);
  const source=T.BASE+path+'/scoreboard?dates='+range+'&limit=500';
  const board=await get(source),at=clock();
  if(!Array.isArray(board?.events)||board.leagues?.some(l=>l.slug&&l.slug!==tour))return;
  for(const m of M.normalize(board,path,source)){
   if(m.tourVerified!==tour||m.status!=='completed'||m.schedulePending||m.stamp<now-72*DAY)continue;
   const row=R.tennisRow(m,'tennis-'+tour,now);
   if(row&&row.start<at)rows.push({...row,observedAt:new Date(at).toISOString()});
  }
 }
 for(let i=0;i<10;i+=2){
  await Promise.allSettled([week(i),week(i+1)]);
  if(i>=4&&players.every(id=>rows.some(x=>x.ids.includes(id))))break;
 }
 return R.dedupe(rows,now);
}
module.exports={activeScopes,scheduled,soccerGames,tennisGames,merge,recentSoccer,tennisEvidence,recentTennis};
