/* V5.3.3: independent, sports-only fixture observations.
 * An observation is not a forecast, grade, or learning example. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs');
const P=require('../ai-core/production-forecast.js');
const ROOT=path.join(A.root,'..','game-capture'),DAY=86400000;
const ROUTES={nfl:'football/nfl',nba:'basketball/nba',ncaa:'football/college-football',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb',ufc:'mma/ufc','tennis:atp':'tennis/atp','tennis:wta':'tennis/wta'};
const validRoute=r=>Object.values(ROUTES).includes(r)||/^soccer\/[a-z0-9]+(?:_[a-z0-9]+)*(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)*$/.test(r)&&r!=='soccer/all';
const scopeFor=r=>Object.keys(ROUTES).find(k=>ROUTES[k]===r)||(validRoute(r)&&r.startsWith('soccer/')?'soccer:'+r.slice(7):null);
const routeFor=s=>ROUTES[s]||(s.startsWith('soccer:')?'soccer/'+s.slice(7):null);
const stamp=x=>typeof x==='number'?x:Date.parse(x),iso=x=>new Date(x).toISOString();
const number=x=>{const v=typeof x==='object'&&x!==null?x.value??x.displayValue:x;return v!==null&&v!==undefined&&v!==''&&typeof v!=='boolean'&&Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):null};
function identity(scope,g){
 const kickoff=stamp(g?.date),cs=g?.competitors||[];
 if(!Number.isFinite(kickoff)||!g?.id||!P.identity(g))return null;
 const sides=cs.map(c=>({id:String(c.team?.id||''),side:c.homeAway,name:String(c.team?.displayName||'')}));
 if(sides.some(s=>!s.id||!s.name||/^(tbd|tba|unknown|to be determined)$/i.test(s.name.trim())||!['away','home'].includes(s.side))||sides[0].id===sides[1].id||sides[0].side===sides[1].side)return null;
 sides.sort((a,b)=>a.side.localeCompare(b.side));
 return {id:JSON.stringify([String(g.id),kickoff,...sides.map(s=>s.id)]),scope,gameId:String(g.id),eventId:String(g.sourceEventId||g.id),kickoff:iso(kickoff),sides};
}
const exceptional=s=>/cancel|abandon|withdraw|walkover|retir|postpon|suspend|no.contest|default|disqualif|forfeit/i.test(s);
function observation(scope,g,now,reason){
 const i=identity(scope,g);if(!i)return null;
 const desc=[g.statusName,g.status,g.statusDetail].filter(Boolean).join(' '),done=g.completed===true&&stamp(g.date)<=now;
 const state=exceptional(desc)?'exceptional':done?'final-observed':g.statusState==='in'?'live':stamp(g.date)<=now?'awaiting-final':'scheduled';
 const scores=done?Object.fromEntries(g.competitors.map(c=>[String(c.team.id),number(c.score)])):null;
 return {...i,firstObserved:iso(now),observedAt:iso(now),sourcePath:routeFor(scope),state,sourceStatus:desc.slice(0,180),scores:scores&&Object.values(scores).every(x=>x!==null)?scores:null,reason:reason||null};
}
function mergeRow(old,row){
 if(!old)return row;
 const latest=stamp(row.observedAt)>=stamp(old.observedAt)?row:old,other=latest===row?old:row;
 // A stale scheduled observation must not erase a previously observed final.
 const best=other.state==='final-observed'&&latest.state!=='final-observed'&&latest.state!=='exceptional'?other:latest;
 const reason=[old,row].filter(x=>x.reason).sort((a,b)=>stamp(b.observedAt)-stamp(a.observedAt))[0]?.reason||null;
 return {...best,firstObserved:stamp(old.firstObserved)<stamp(row.firstObserved)?old.firstObserved:row.firstObserved,reason};
}
function save(scope,games,now=Date.now(),{root=ROOT,reason=null,partial=null,day=null}={}){
 if(!validRoute(routeFor(scope)))return;
 const grouped=new Map();if(day&&/^\d{8}$/.test(day))grouped.set(day,[]);
 for(const game of games||[]){
  const row=observation(scope,game,now,typeof reason==='function'?reason(game):reason);if(!row)continue;
  const key=A.dateKey(row.kickoff);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(row);
 }
 for(const [key,rows] of grouped){
  const file=path.join(root,A.scopePath(scope),key+'.json'),old=A.read(file,{fixtures:[]}),by=new Map((old.fixtures||[]).map(x=>[x.id,x]));
  for(const row of rows)by.set(row.id,mergeRow(by.get(row.id),row));
  A.write(file,{schemaVersion:1,scope,day:key,observedAt:iso(now),partial:partial==null?!!old.partial:!!partial,fixtures:[...by.values()].sort((a,b)=>a.kickoff.localeCompare(b.kickoff)||a.id.localeCompare(b.id))});
 }
}
function scoreboardGames(route,boards,day){
 if(!validRoute(route))return [];
 const individual=/^(tennis|mma)\//.test(route),out=new Map();
 for(const {data} of boards)for(const e of (Array.isArray(data?.events)?data.events:[])){
  const comps=individual?[...(e.competitions||[]),...(e.groupings||[]).flatMap(g=>g.competitions||[])]:[e.competitions?.[0]];
  for(const c of comps){
   if(!c||!e.id||individual&&!c.id)continue;
   const date=c.date||c.startDate||e.date;if(!Number.isFinite(stamp(date))||A.dateKey(date)!==day)continue;
   const st=c.status?.type||(!individual?e.status?.type:null)||{};
   const competitors=(c.competitors||[]).map((x,i)=>{const t=x.team||x.athlete||{};return {homeAway:individual?(i?'home':'away'):x.homeAway,team:{id:t.id||x.id,displayName:t.displayName||t.fullName},score:x.score}});
   const g={id:individual?route+':'+c.id:String(e.id),sourceEventId:String(e.id),date,competitors,completed:st.completed===true,statusState:st.state,statusName:st.name,status:st.description,statusDetail:st.detail};
   const k=identity(scopeFor(route),g)?.id;if(k){const old=out.get(k);if(!old||g.completed||!old.completed)out.set(k,g);}
  }
 }
 return [...out.values()];
}
function coverageGroups(now=Date.now(),root=ROOT){
 const days=[A.dateKey(now),A.dateKey(now-DAY)],keys=new Set();
 for(const route of Object.values(ROUTES))for(const day of days)keys.add(route+'|'+day);
 if(fs.existsSync(root))for(const dir of fs.readdirSync(root,{withFileTypes:true})){
  if(!dir.isDirectory()||!dir.name.startsWith('soccer-'))continue;
  const scope='soccer:'+dir.name.slice(7),route=routeFor(scope);if(!validRoute(route))continue;
  for(const day of days){const b=A.read(path.join(root,dir.name,day+'.json'),null);if(b?.fixtures?.length)keys.add(route+'|'+day);}
 }
 return [...keys];
}
function selectGroups(groups,attempts,now=Date.now(),extra=[],limit=48){
 const order=(a,b)=>(stamp(attempts[a]?.at)||0)-(stamp(attempts[b]?.at)||0)||a.localeCompare(b);
 const today=A.dateKey(now),recent=A.dateKey(now-DAY);
 const pending=[...groups.keys()],current=pending.filter(k=>[today,recent].includes(k.split('|')[1])).sort(order),historical=pending.filter(k=>!current.includes(k)).sort(order);
 const coverage=extra.filter(k=>!groups.has(k)).sort(order);
 const list=[...current.slice(0,24),...historical.slice(0,16),...coverage.slice(0,8)];
 for(const k of [...current,...historical,...coverage].sort(order))if(list.length<limit&&!list.includes(k))list.push(k);
 return list.slice(0,limit).map(k=>[k,groups.get(k)||[]]);
}
function frozenBoardRecords(scope,board,now){
 if(!Array.isArray(board?.entries)||!Number.isFinite(stamp(board.observedAt))||stamp(board.observedAt)>now)return [];
 const day=typeof board.day==='number'?new Date(board.day).toISOString().slice(0,10).replace(/-/g,''):board.day||board.weekKey;
 if(!day||board.scope&&board.scope!==scope)return [];
 return board.entries.map((e,i)=>{
  const kick=stamp(e.game?.date),at=stamp(e.capturedAt);
  if(!Number.isFinite(at)||!Number.isFinite(kick)||at>stamp(board.observedAt)||stamp(board.observedAt)>=kick||String(e.id)!==String(e.game?.id)||stamp(e.date)!==kick)return null;
  return A.makeRecord(scope,e.game,e.forecast,at,'top',i+1,day);
 }).filter(Boolean);
}
function recoverFrozenBoards(now=Date.now(),ledger=path.join(A.root,'..')){
 const days=[A.dateKey(now),A.dateKey(now-DAY)],daily=path.join(ledger,'daily'),recovered=[];
 if(fs.existsSync(daily))for(const dir of fs.readdirSync(daily,{withFileTypes:true})){
  if(!dir.isDirectory())continue;
  const scope=dir.name.startsWith('soccer-')?'soccer:'+dir.name.slice(7):dir.name;
  if(!validRoute(routeFor(scope)))continue;
  for(const day of days)recovered.push(...frozenBoardRecords(scope,A.read(path.join(daily,dir.name,day+'.json'),null),now));
 }
 const nfl=path.join(ledger,'weekly','nfl');
 if(fs.existsSync(nfl))for(const file of fs.readdirSync(nfl).filter(n=>n.endsWith('.json')).sort().slice(-2))recovered.push(...frozenBoardRecords('nfl',A.read(path.join(nfl,file),null),now));
 recovered.push(...frozenBoardRecords('ncaa',A.read(path.join(ledger,'ncaa','daily-top.json'),null),now));
 return recovered.filter(p=>days.includes(A.dateKey(p.kickoff)));
}
function matches(row,p,now){
 return p&&['matchup','top'].includes(p.kind)&&(p.scope===row.scope||row.scope.startsWith('tennis:')&&p.scope==='tennis'&&p.sourcePath===row.sourcePath)&&
  String(p.gameId)===row.gameId&&stamp(p.kickoff)===stamp(row.kickoff)&&Number.isFinite(stamp(p.capturedAt))&&stamp(p.capturedAt)<stamp(row.kickoff)&&stamp(p.capturedAt)<=now&&
  p.sides?.length===2&&row.sides.every(s=>p.sides.some(x=>String(x.id)===s.id&&x.side===s.side))&&
  (row.sides.some(s=>s.id===String(p.winnerId))||row.scope.startsWith('soccer:')&&p.winnerId==='draw');
}
function summarize(fixtures,predictions,results,now){
 const resultMap=new Map(results.map(x=>[x.id,x])),byGame=new Map();
 for(const p of predictions){const list=byGame.get(String(p.gameId))||[];list.push(p);byGame.set(String(p.gameId),list);}
 const tally={observed:fixtures.length,finalObserved:0,archivedPregame:0,settled:0,hit:0,miss:0,void:0,finalPending:0,finalWithoutPregame:0};
 for(const row of fixtures){
  const final=row.state==='final-observed';if(final)tally.finalObserved++;
  const p=(byGame.get(row.gameId)||[]).filter(x=>matches(row,x,now)).sort((a,b)=>(a.kind==='matchup'?0:1)-(b.kind==='matchup'?0:1)||stamp(a.capturedAt)-stamp(b.capturedAt))[0];
  if(!p){if(final)tally.finalWithoutPregame++;continue;}
  tally.archivedPregame++;
  const r=resultMap.get(p.id);
  if(r&&['hit','miss','void'].includes(r.status)&&Number.isFinite(stamp(r.observedAt))&&stamp(r.observedAt)>=stamp(row.kickoff)&&stamp(r.observedAt)<=now){tally.settled++;tally[r.status]++;}
  else if(final)tally.finalPending++;
 }
 return tally;
}
function writeCoverage(predictions,results,now=Date.now(),root=ROOT){
 const days=[A.dateKey(now),A.dateKey(now-DAY)],scopes={};
 if(fs.existsSync(root))for(const dir of fs.readdirSync(root,{withFileTypes:true})){
  if(!dir.isDirectory())continue;
  for(const day of days){const b=A.read(path.join(root,dir.name,day+'.json'),null);if(!b||!Array.isArray(b.fixtures))continue;
   (scopes[b.scope]||={})[day]={...summarize(b.fixtures,predictions,results,now),partial:b.partial,observedAt:b.observedAt};
  }
 }
 A.write(path.join(root,'coverage.json'),{schemaVersion:1,generatedAt:iso(now),days,scopes,coverageVerifiedComplete:false,note:'Observed fixtures only; no hindsight grades or automatic learning. Official settlement and Postgame AI retain their original eligibility gates.'});
}
module.exports={ROOT,ROUTES,scopeFor,routeFor,identity,observation,mergeRow,save,scoreboardGames,coverageGroups,selectGroups,matches,summarize,writeCoverage,frozenBoardRecords,recoverFrozenBoards};
