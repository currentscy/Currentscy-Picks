/* Fixture-specific team schedule evidence; independent of forecasts. */
(function(root){'use strict';
const ts=Date.parse,finite=Number.isFinite,DAY=86400000,BASE='https://site.api.espn.com/apis/site/v2/sports/',routes={nfl:'football/nfl',ncaa:'football/college-football',nba:'basketball/nba',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb'};
const soccerSlug=/^[a-z0-9]+(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)+$/;
function route(sp,g,league){return sp==='soccer'?(String(g.sourcePath||'').startsWith('soccer/')&&soccerSlug.test(g.sourcePath.slice(7))?g.sourcePath:soccerSlug.test(league||'')?'soccer/'+league:null):routes[sp]||null}
function score(x){const v=typeof x==='object'&&x!==null?x.value??x.displayValue:x;return v!==null&&v!==undefined&&v!==''&&typeof v!=='boolean'&&/^\d+(?:\.\d+)?$/.test(String(v))?+v:null}
function normalize(data,id,g,now){const cut=Math.min(now,ts(g.date)),rows=[];if(!finite(cut))return rows;for(const e of data?.events||[]){const c=e.competitions?.[0],st=c?.status?.type||e.status?.type,t=ts(c?.date||e.date),cs=c?.competitors||[],own=cs.find(x=>String(x.team?.id)===id),opp=cs.find(x=>x!==own);if(!e.id||st?.completed!==true||/cancel|abandon|postpon|suspend|forfeit|walkover/i.test([st.name,st.detail,st.description].join(' '))||!finite(t)||t>=cut||cs.length!==2||!own||!opp?.team?.id||String(opp.team.id)===id||!['away','home'].includes(own.homeAway)||!['away','home'].includes(opp.homeAway)||own.homeAway===opp.homeAway)continue;const a=score(own.score),b=score(opp.score);if(finite(a)&&finite(b))rows.push({date:new Date(t).toISOString(),gameId:String(e.id),scored:a,allowed:b,venue:c.neutralSite===true?'neutral':own.homeAway})}return clean(rows,g,now)}
function clean(rows,g,now){const cut=Math.min(now,ts(g.date)),by=new Map(),bad=new Set();if(!finite(cut))return [];for(const x of rows||[]){const t=ts(x.date),id=String(x.gameId||'');if(!id||[String(g.id),String(g.sourceEventId||g.id)].includes(id)||!finite(t)||t>=cut||!finite(x.scored)||!finite(x.allowed)||x.scored<0||x.allowed<0)continue;const old=by.get(id);if(old&&(Math.abs(ts(old.date)-t)>15*60000||old.scored!==x.scored||old.allowed!==x.allowed))bad.add(id);else if(!old||!old.sourcePath&&x.sourcePath)by.set(id,x)}return [...by].filter(([k])=>!bad.has(k)).map(([,v])=>v).sort((a,b)=>ts(b.date)-ts(a.date))}
function comparison(sp,g,records,now=Date.now()){const out={};for(const side of ['away','home']){const id=String(g.competitors?.find(x=>x.homeAway===side)?.team?.id||''),r=clean(records.get(id)||[],g,now).slice(0,5);if(!r.length)continue;const avg=k=>r.reduce((n,x)=>n+x[k],0)/r.length;out[side+'Scored']=avg('scored');out[side+'Allowed']=avg('allowed');out[side+'VenueGames']=r.filter(x=>x.venue===side).length;out[side+'Rest']=Math.floor((ts(g.date)-ts(r[0].date))/DAY);out[side+'Sample']=r.length}return out}
// Cross-competition schedule evidence; raw feeds cached independently of fixture cutoff.
const soccerRoutes=['eng.1','esp.1','ita.1','ger.1','fra.1','uefa.champions','uefa.europa','uefa.europa.conf','usa.1','mex.1'].map(x=>'soccer/'+x);
const soccerScheduleCache=new Map();
const cupRoutes={'eng.1':['eng.fa','eng.league_cup'],'esp.1':['esp.copa_del_rey'],'ita.1':['ita.coppa_italia'],'ger.1':['ger.dfb_pokal'],'fra.1':['fra.coupe_de_france'],'usa.1':['usa.open','concacaf.champions'],'mex.1':['concacaf.champions']};
// A team schedule can contain matches from multiple competitions. The URL alone is not proof of the event's competition.
const nationalRoutes=['fifa.friendly','fifa.world','fifa.wwc','uefa.euro','uefa.nations','conmebol.america','concacaf.gold','concacaf.nations.league','caf.nations','afc.asian.cup','fifa.worldq.uefa','fifa.worldq.conmebol','fifa.worldq.concacaf','fifa.worldq.caf','fifa.worldq.afc','fifa.worldq.ofc','fifa.friendly.w'];
const nationalPath=p=>nationalRoutes.includes(String(p||'').replace(/^soccer\//,''));
function workloadRoutes(league){
 const registry=root.CurrentscySoccerRegistry||(typeof require==='function'?require('./soccer-competition-registry.js'):null),ids=(registry?.candidates||[]).map(x=>x.id),country=league.split('.')[0],national=nationalPath(league);
 if(national)return [...new Set([league,...nationalRoutes])].map(x=>'soccer/'+x);
 const domestic=ids.filter(x=>x.startsWith(country+'.')&&!nationalPath(x)&&!/^\w+\.w\./.test(x)),cups=['uefa.champions','uefa.europa','uefa.europa.conf','uefa.wchampions','conmebol.libertadores','conmebol.sudamericana','concacaf.champions','fifa.cwc','fifa.intercontinental','afc.champions','caf.champions'];
 const continental=/^(uefa|conmebol|concacaf|fifa|afc|caf)\./.test(league),domesticRoutes=continental?soccerRoutes.filter(x=>/^soccer\/[a-z]{3}\.\d+$/.test(x)).map(x=>x.slice(7)):domestic;
 return [...new Set([league,'club.friendly',...(cupRoutes[league]||[]),...cups,...domesticRoutes])].slice(0,24).map(x=>'soccer/'+x);
}
// Only completed, uniquely identified team matches. A mixed team schedule
// can explicitly identify a different competition; use that for workload
// without admitting its goals to the target league's scoring baseline.
function workload(g,records,now=Date.now(),league){
 const cut=Math.min(now,ts(g.date)),kick=ts(g.date),out={method:'verified cross-competition elapsed recovery',shadow:true};
 if(!finite(cut)||!finite(kick))return null;
 for(const side of ['away','home']){
  const id=String(g.competitors?.find(x=>x.homeAway===side)?.team?.id||''),rs=clean(records.get(id)||[],g,now).filter(x=>x.workloadPath&&nationalPath(x.workloadPath)===nationalPath(league)&&ts(x.date)>=cut-21*DAY);
  if(!rs.length)return null;
  const latest=rs[0],hours=Math.max(0,(kick-ts(latest.date))/3600000-(latest.extraTime===true?2.5:2));
  out[side+'Rest']=hours/24;out[side+'RestHours']=hours;out[side+'Latest']=latest.date;out[side+'Competition']=latest.workloadPath;out[side+'Matches8d']=rs.filter(x=>ts(x.date)>=kick-8*DAY).length;out[side+'ExtraTime8d']=rs.filter(x=>ts(x.date)>=kick-8*DAY&&x.extraTime===true).length;
 }
 return out;
}
// Individual international duty is separate from club fixtures. Only
// actual minutes for a reported upcoming XI can shorten effective rest.
// Missing international data remains explicitly unknown, not proof of rest.
function playerDuty(g,league,rest,ev,snapshot,now=Date.now()){
 const at=ts(snapshot?.observedAt),kick=ts(g.date),cut=Math.min(kick,now);
 if(!rest||nationalPath(league)||snapshot?.schemaVersion!==1||!finite(at)||at>cut||cut-at>24*3600000||!Array.isArray(snapshot.events)||!finite(kick)||!ev?.lineups||String(ev.gameId)!==String(g.id)||ts(ev.kickoff)!==kick||!finite(ts(ev.observedAt))||ts(ev.observedAt)>cut)return rest;
 const result={...rest,internationalDuty:{observedAt:snapshot.observedAt,partial:snapshot.partial!==false}};
 for(const side of ['away','home']){
  const id=String(g.competitors?.find(x=>x.homeAway===side)?.team?.id||''),xi=ev.lineups?.[side]?.players,latest=ts(rest[side+'Latest']);
  if(String(ev[side+'Id'])!==id||!Array.isArray(xi)||xi.length!==11||xi.some(x=>!x.id)||new Set(xi.map(x=>String(x.id))).size!==11||!finite(latest))continue;
  const minutes=new Map(),recent=new Map(),bad=new Set();
  for(const e of snapshot.events){const t=ts(e.date);if(!e.id||!nationalPath(e.league)||!finite(t)||t>=cut||t<cut-8*DAY||!Array.isArray(e.players))continue;
   for(const row of e.players){if(!Array.isArray(row)||!row[0]||!finite(row[1])||row[1]<=0||row[1]>120)continue;const key=String(e.id)+'|'+String(row[0]),old=minutes.get(key);if(old&&(old.t!==t||old.m!==row[1]))bad.add(key);else if(!old)minutes.set(key,{id:String(row[0]),t,m:row[1]});}
  }
  for(const [k,x] of minutes)if(!bad.has(k)){const rs=recent.get(x.id)||[];rs.push(x);recent.set(x.id,rs)}
  let lost=0,players=0,totalMinutes=0;
  for(const x of xi){const rs=recent.get(String(x.id))||[],later=rs.filter(z=>z.t>latest);if(!rs.length)continue;players++;totalMinutes+=rs.reduce((s,z)=>s+z.m,0);const last=later.sort((a,b)=>b.t-a.t)[0];if(last){const hours=Math.max(0,(kick-last.t)/3600000-(last.m>90?2.5:2));lost+=Math.max(0,rest[side+'RestHours']-hours)*Math.min(1,last.m/90)}}
  result[side+'RestHours']=Math.max(0,rest[side+'RestHours']-lost/11);result[side+'Rest']=result[side+'RestHours']/24;
  result.internationalDuty[side]={matchedPlayers:players,minutes:totalMinutes,recoveryHoursReduced:lost/11,reportedXI:11};
 }
 return result;
}
function soccerContextRows(data,rows,id,path){
 const events=new Map((data?.events||[]).map(e=>[String(e.id),e]));
 const leagueSlug=v=>typeof v?.slug==='string'?v.slug:null;
 return rows.map(r=>{const e=events.get(r.gameId),c=e?.competitions?.[0],opp=(c?.competitors||[]).find(x=>String(x.team?.id)!==id);
 const slugs=[leagueSlug(e?.league),leagueSlug(c?.league),...(Array.isArray(e?.leagues)?e.leagues.map(leagueSlug):[])].filter(Boolean),distinct=[...new Set(slugs)];
 const explicit=distinct.length===1&&soccerSlug.test(distinct[0])?'soccer/'+distinct[0]:null;
 const status=c?.status?.type||e?.status?.type||{},description=[status.name,status.detail,status.shortDetail,status.description].filter(Boolean).join(' '),extra=/extra.time|after.extra|penalt|shootout|aet|status_final_(et|pk)|\b(?:ET|PK|PSO)\b/i.test(description)||(c?.competitors||[]).some(x=>Number(x.shootoutScore)>0);return {...r,opponentId:opp?.team?.id?String(opp.team.id):null,sourcePath:explicit===path?explicit:null,workloadPath:explicit,extraTime:extra,regulationVerified:status.completed===true&&!extra&&Number.isInteger(r.scored)&&Number.isInteger(r.allowed)};
 });
}
async function soccerFeed(path,id,fetcher){
 const key=path+'|'+id,old=soccerScheduleCache.get(key),now=Date.now();
 if(old&&now-old.at<(old.ok?1200000:120000))return old.promise;
 const entry={at:now,ok:false};
 entry.promise=(async()=>{try{const r=await fetcher(BASE+path+'/teams/'+encodeURIComponent(id)+'/schedule',typeof AbortSignal!=='undefined'&&AbortSignal.timeout?{signal:AbortSignal.timeout(9000)}:undefined);if(!r.ok)return null;const data=await r.json();if(!Array.isArray(data.events))return null;entry.ok=true;return data}catch{return null}})();
 soccerScheduleCache.set(key,entry);if(soccerScheduleCache.size>400)soccerScheduleCache.delete(soccerScheduleCache.keys().next().value);return entry.promise;
}
// Recover only missing same-competition regulation finals from the existing
// team-schedule cache. No raw feed is persisted and no cross-league results
// are allowed to enter the league scoring baseline.
function regulationEvent(e,now=Date.now()){
 const c=e?.competitions?.[0],s=c?.status?.type||e?.status?.type,at=ts(c?.date||e?.date),cs=c?.competitors;
 if(!e?.id||!finite(now)||!finite(at)||at>=now||s?.completed!==true||!Array.isArray(cs)||cs.length!==2||c.neutralSite===true)return null;
 const detail=[s.name,s.description,s.detail,s.shortDetail].filter(Boolean).join(' ');
 if(/cancel|abandon|postpon|suspend|forfeit|walkover|extra.time|after.extra|penalt|shootout|aet|status_final_(et|pk)|\b(?:ET|PK|PSO)\b/i.test(detail)||cs.some(x=>Number(x.shootoutScore)>0))return null;
 const a=cs.find(x=>x.homeAway==='away'),h=cs.find(x=>x.homeAway==='home');
 if(!a?.team?.id||!h?.team?.id||String(a.team.id)===String(h.team.id)||![a,h].every(x=>Number.isInteger(score(x.score))&&score(x.score)>=0))return null;
 return {id:String(e.id),date:new Date(at).toISOString(),status:{type:s},competitions:[{...c,competitors:[a,h].map(x=>({...x,score:score(x.score)}))}]};
}
async function recoverSoccerHistory(league,games,records,now=Date.now(),fetcher=fetch){
 const path=route('soccer',{},league),result={events:[],requested:0,successful:0,conflicts:0};
 if(!path||!finite(now))return result;
 const ids=[...new Set((games||[]).filter(g=>ts(g.date)>now).flatMap(g=>(g.competitors||[]).map(c=>String(c.team?.id||''))).filter(id=>id&&(records.get(id)||[]).filter(x=>finite(ts(x.date))&&ts(x.date)<now&&ts(x.date)>=now-120*DAY).length<5))].slice(0,24);
 result.requested=ids.length;
 const known=new Map(),bad=new Set(),signature=e=>JSON.stringify([e.date,...e.competitions[0].competitors.map(c=>[String(c.team.id),c.score])]);
 for(let i=0;i<ids.length;i+=4)await Promise.all(ids.slice(i,i+4).map(async id=>{
  const data=await soccerFeed(path,id,fetcher);if(!data)return;result.successful++;
  for(const e of data.events){const q=regulationEvent(e,now);if(!q||ts(q.date)<now-120*DAY||!q.competitions[0].competitors.some(c=>String(c.team.id)===id))continue;
   const c=e.competitions[0],slugs=[e.league?.slug,c.league?.slug,...(Array.isArray(e.leagues)?e.leagues.map(x=>x?.slug):[])].filter(Boolean);
   if(new Set(slugs).size!==1||slugs[0]!==league)continue;
   const old=known.get(q.id);if(old&&signature(old)!==signature(q))bad.add(q.id);else if(!old)known.set(q.id,q);
  }
 }));
 result.events=[...known].filter(([k])=>!bad.has(k)).map(([,v])=>v);result.conflicts=bad.size;return result;
}
async function singleCompetitionLoad(sp,g,league,now=Date.now(),fetcher=fetch){const path=route(sp,g,league),out=new Map(),ids=(g.competitors||[]).map(x=>String(x.team?.id||''));if(!path||ids.length!==2||ids.some(x=>!x)||new Set(ids).size!==2)return out;await Promise.all(ids.map(async id=>{try{const r=await fetcher(BASE+path+'/teams/'+encodeURIComponent(id)+'/schedule',{signal:AbortSignal.timeout(9000)});if(r.ok)out.set(id,normalize(await r.json(),id,g,now))}catch{}}));return out}
async function load(sp,g,league,now=Date.now(),fetcher=fetch){
 if(sp!=='soccer')return singleCompetitionLoad(sp,g,league,now,fetcher);
 const path=route(sp,g,league),out=new Map(),ids=(g.competitors||[]).map(x=>String(x.team?.id||''));
 if(!path||ids.length!==2||ids.some(x=>!x)||new Set(ids).size!==2)return out;
 const paths=workloadRoutes(path.slice(7)),coverage=new Map(),jobs=ids.flatMap(id=>paths.map(p=>({id,p}))),rows=new Map(ids.map(id=>[id,[]]));
 for(let i=0;i<jobs.length;i+=4)await Promise.all(jobs.slice(i,i+4).map(async ({id,p})=>{const data=await soccerFeed(p,id,fetcher);if(!data)return;const normalized=normalize(data,id,g,now);if(!normalized.length)return;const sources=coverage.get(id)||new Set();sources.add(p);coverage.set(id,sources);rows.get(id).push(...soccerContextRows(data,normalized,id,p))}));
 for(const id of ids){const cleanRows=clean(rows.get(id),g,now);if(cleanRows.length)out.set(id,cleanRows)}
 out.coverage=coverage;out.workload=workload(g,out,now,path.slice(7));return out;
}
function crossCompetitionCandidate(g,records,now=Date.now()){
 const a=comparison('soccer',g,records,now);
 if(a.awaySample!==5||a.homeSample!==5||!records.coverage||![...records.coverage.values()].some(x=>x.size>=2))return null;
 return {awayGoals:(a.awayScored+a.homeAllowed)/2,homeGoals:(a.homeScored+a.awayAllowed)/2,awayRest:a.awayRest,homeRest:a.homeRest,method:'cross-competition last-five offense-defense baseline',shadow:true};
}
const api={route,score,normalize,clean,comparison,load,crossCompetitionCandidate,soccerContextRows,regulationEvent,recoverSoccerHistory,workload,workloadRoutes,nationalPath,nationalRoutes,playerDuty};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyMatchupRecent=api;
})(typeof window!=='undefined'?window:globalThis);
