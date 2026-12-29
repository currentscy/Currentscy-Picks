/* Shared pregame history, not forecasts or prices. Exact fixture and source identity. */
(function(root){'use strict';
const finite=Number.isFinite,ts=Date.parse,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
const basketball=s=>s==='nba'||s==='ncaab';
const basketballSource=(sport,id)=>'https://site.api.espn.com/apis/site/v2/sports/basketball/'+(sport==='nba'?'nba':'mens-college-basketball')+'/summary?event='+encodeURIComponent(id);
const exceptional=s=>/cancel|abandon|postpon|suspend|forfeit|walkover|retir|disqual|no.contest/i.test([s?.name,s?.detail,s?.description].join(' '));
function sides(g){const cs=g?.competitors||g?.competitions?.[0]?.competitors||[],a=cs.filter(c=>c.homeAway==='away'),h=cs.filter(c=>c.homeAway==='home');return cs.length===2&&a.length===1&&h.length===1&&a[0].team?.id&&h[0].team?.id&&String(a[0].team.id)!==String(h[0].team.id)?{away:a[0].team,home:h[0].team}:null}
function position(p){const k=String(p||'').toUpperCase().replace(/[^A-Z]/g,'');return ['PG','SG','G','POINTGUARD','SHOOTINGGUARD','GUARD'].includes(k)?'G':['SF','PF','F','SMALLFORWARD','POWERFORWARD','FORWARD'].includes(k)?'F':['C','CENTER'].includes(k)?'C':null}
function footballPos(p){const x=String(p||'').toUpperCase().replace(/[^A-Z]/g,'');return ({QUARTERBACK:'QB',RUNNINGBACK:'RB',HB:'RB',WIDERECEIVER:'WR',TIGHTEND:'TE',FULLBACK:'FB'})[x]||(['QB','RB','WR','TE','FB'].includes(x)?x:null)}
function allowed(players,sport){const out={},missing=new Set(),metrics=basketball(sport)?['pts','reb','ast','threes','pra']:['recYds','receptions','targets','rushYds','rushAtt','passYds','passAtt','passCmp'];for(const p of players||[]){const pos=basketball(sport)?position(p.position):footballPos(p.pos),stats={...(p.stats||{})};if(basketball(sport)&&['pts','reb','ast'].every(k=>finite(stats[k])))stats.pra=stats.pts+stats.reb+stats.ast;
 for(const metric of metrics){const v=stats[metric];if(!finite(v))continue;if(!pos){if(v!==0)missing.add(metric);continue}const key=pos+':'+metric;out[key]=(out[key]||0)+v}}
 for(const k of Object.keys(out))if(missing.has(k.split(':')[1]))delete out[k];return out}
function valid(data,sport,g,now=Date.now()){const s=sides(g),at=ts(data?.generatedAt),kick=ts(g?.date);if(!s||data?.schemaVersion!==1||data.sport!==sport||String(data.gameId)!==String(g.id)||ts(data.kickoff)!==kick||!finite(at)||at>now||at>=kick||now-at>8*3600000||now>=kick||data.awayId!==String(s.away.id)||data.homeId!==String(s.home.id)||!Array.isArray(data.teams)||data.teams.length!==2)return false;
 return [s.away,s.home].every(t=>{const x=data.teams.find(z=>String(z.id)===String(t.id));return x&&Array.isArray(x.games)&&x.games.length>=7&&x.games.length<=12&&new Set(x.games.map(r=>String(r.gameId))).size===x.games.length&&x.games.every(r=>r.gameId&&String(r.gameId)!==String(g.id)&&(!r.teamId||r.teamId===String(t.id))&&finite(ts(r.date))&&ts(r.date)<at&&ts(r.date)<kick&&Array.isArray(r.players)&&r.players.length&&r.allowed&&typeof r.allowed==='object')})}
// Full rotations and actual opportunity denominators; missing statistics stay missing.
function completeRotation(players,sport){
 const minutes=players.map(p=>p.stats?.minutes),reg=sport==='nba'?240:200,total=minutes.reduce((a,b)=>a+b,0);
 return players.length>=8&&new Set(players.map(p=>String(p.id))).size===players.length&&minutes.every(x=>finite(x)&&x>=0&&x<=75)&&total>=reg-2&&Math.abs(total-reg-25*Math.round((total-reg)/25))<=2;
}
function opportunity(stats,metric){
 const v=stats?.[metric];if(!finite(v)||v<0)return null;
 let exposure=metric==='pts'&&[stats.fga,stats.fta].every(x=>finite(x)&&x>=0)?stats.fga+.44*stats.fta:metric==='threes'?stats.threeAtt:['reb','ast'].includes(metric)?stats.minutes:null;
 return finite(exposure)&&exposure>=0&&(exposure>0||v===0)&&(metric!=='threes'||v<=exposure)?{value:v,exposure}:null;
}
function defenseRates(players,sport){
 if(!completeRotation(players,sport))return {};
 const rows=players.filter(p=>p.stats.minutes>0);if(rows.some(p=>!position(p.position)))return {};
 const result={};
 for(const group of ['G','F','C'])for(const metric of ['pts','threes','reb','ast']){
  const athletes=rows.filter(p=>position(p.position)===group),rates=athletes.map(p=>opportunity(p.stats,metric));
  if(!rates.length||rates.some(r=>!r))continue;
  const exposure=rates.reduce((a,r)=>a+r.exposure,0);if(exposure>0)result[group+':'+metric]={value:rates.reduce((a,r)=>a+r.value,0),exposure};
 }return result;
}
function historyRecord(sport,event,summary,teamId,parse,now,kick){
 const s=sides(event),matches=(summary?.header?.competitions||[]).filter(c=>String(c.id||summary.header?.id)===String(event.id)),d=ts(event?.date);
 if(!s||matches.length!==1||!finite(d)||d>=now||d>=kick||event.status?.type?.completed===false||event.competitions?.[0]?.status?.type?.completed===false||exceptional(event.status?.type)||exceptional(event.competitions?.[0]?.status?.type))return null;
 const c=matches[0],v=sides(c);if(!v||!finite(ts(c.date))||Math.abs(ts(c.date)-d)>15*60000||c.status?.type?.completed!==true||exceptional(c.status.type)||String(v.away.id)!==String(s.away.id)||String(v.home.id)!==String(s.home.id))return null;
 const other=String(s.away.id)===String(teamId)?s.home:String(s.home.id)===String(teamId)?s.away:null;if(!other)return null;
 const groups=summary.boxscore?.players;if(Array.isArray(groups)&&[teamId,other.id].some(id=>groups.filter(x=>String(x.team?.id)===String(id)).length!==1))return null;
 const players=parse(summary,String(teamId)),opp=parse(summary,String(other.id));if(!players?.length||!opp?.length)return null;
 const identity=xs=>xs.every(p=>p.id)&&new Set(xs.map(p=>String(p.id))).size===xs.length;
 if(!identity(players)||!identity(opp)||players.some(p=>opp.some(q=>String(q.id)===String(p.id))))return null;
 const record={date:event.date,gameId:String(event.id),opponentId:String(other.id),players,allowed:allowed(opp,sport)};
 if(basketball(sport)){
  const score=id=>{const x=c.competitors.find(q=>String(q.team?.id)===String(id))?.score;return typeof x!=='boolean'&&/^\d+$/.test(String(x??''))?Number(x):null},a=score(teamId),b=score(other.id);
  Object.assign(record,{teamId:String(teamId),scope:sport,source:basketballSource(sport,event.id),observedAt:new Date(now).toISOString(),defenseRates:defenseRates(opp,sport),completeRotation:completeRotation(players,sport),...(finite(a)&&finite(b)&&a!==b?{scoreFor:a,scoreAgainst:b}:{})});
 }return record
}
function verifiedRows(history,teamId,fixture,now){
 const list=history.get(String(teamId))||[],seen=new Set(),bad=new Set();
 for(const r of list){if(seen.has(String(r.gameId)))bad.add(String(r.gameId));seen.add(String(r.gameId))}
 return list.filter(r=>r.scope==='nba'&&r.gameId&&r.source===basketballSource('nba',r.gameId)&&r.teamId===String(teamId)&&r.opponentId&&r.opponentId!==r.teamId&&r.gameId!==String(fixture.id)&&!bad.has(String(r.gameId))&&finite(ts(r.date))&&ts(r.date)<ts(r.observedAt)&&ts(r.observedAt)<=now&&ts(r.observedAt)<ts(fixture.date));
}
function matchedRate(rows,minGames=5,minExposure=20){
 const usable=rows.filter(r=>r.id&&finite(r.value)&&r.value>=0&&finite(r.exposure)&&r.exposure>0),unique=new Map();
 for(const r of usable){const old=unique.get(r.id);if(old===null)continue;if(old&&(old.value!==r.value||old.exposure!==r.exposure))unique.set(r.id,null);else if(!old)unique.set(r.id,r)}
 const a=[...unique.values()].filter(Boolean),exposure=a.reduce((n,r)=>n+r.exposure,0);
 return a.length>=minGames&&exposure>=minExposure?{rate:a.reduce((n,r)=>n+r.value,0)/exposure,exposure,events:a.map(r=>r.id)}:null
}
function basketballTactical(fixture,side,p,metric,history,now,injuries=[],injuryVerified=false){
 const group=position(p.position),key=group+':'+metric,kick=ts(fixture.date);
 if(!group||!['pts','threes','reb','ast'].includes(metric)||!finite(now)||now>=kick||!injuryVerified)return null;
 const own=verifiedRows(history,side.id,fixture,now),opp=verifiedRows(history,side.opponentId,fixture,now),minimum=metric==='threes'?20:metric==='pts'?40:100;
 const rows=rs=>rs.flatMap(r=>{const x=r.defenseRates?.[key];return x?[{id:String(r.gameId),...x}]:[]});
 const current=matchedRate(rows(opp),5,minimum);
 // Use only the other side's verified defensive group rate: identical in daily
 // and individual fixture paths, with no league-wide average claim.
 const reference=matchedRate(rows(own),5,minimum);
 const athlete=r=>r.players.filter(x=>String(x.id)===String(p.id));
 const participation=own.flatMap(r=>{const xs=athlete(r),m=xs[0]?.stats?.minutes;return xs.length===1&&finite(m)&&m>0?[{r,stats:xs[0].stats,m}]:[]});
 const ownRates=rs=>rs.flatMap(({r,stats})=>{const x=opportunity(stats,metric);return x?[{id:String(r.gameId),...x}]:[]});
 const versus=matchedRate(ownRates(participation.filter(({r})=>r.opponentId===String(side.opponentId))),3,metric==='threes'?6:metric==='pts'?12:30);
 const others=matchedRate(ownRates(participation.filter(({r})=>r.opponentId!==String(side.opponentId))),5,metric==='threes'?10:metric==='pts'?20:50);
 const comparable=current&&reference&&reference.rate>0?{current,reference}:null,individual=versus&&others&&others.rate>0?{versus,others}:null;
 // A single exactly identified, reported-out regular opponent only. Compare
 // observed allowed rates in complete rotations; never infer a defender assignment.
 const exact=injuries.filter(x=>x.id&&String(x.teamId)===String(side.opponentId)),ids=[...new Set(exact.map(x=>String(x.id)))],rotation=opp.filter(r=>r.completeRotation===true);
 const regular=ids.filter(id=>{
  const status=exact.filter(x=>String(x.id)===id),mins=rotation.flatMap(r=>r.players.filter(q=>String(q.id)===id).map(q=>q.stats.minutes)).filter(x=>finite(x)&&x>0);
  return status.every(x=>/^(out|inactive|suspended|ruled out|not active)$/i.test(String(x.status||'').trim()))&&mins.length>=5&&mean(mins)>=20;
 });
 let absence=null;if(regular.length===1&&comparable){
  const id=regular[0],withPlayer=matchedRate(rows(rotation.filter(r=>r.players.some(q=>String(q.id)===id&&q.stats.minutes>0))),3,minimum/2),withoutPlayer=matchedRate(rows(rotation.filter(r=>!r.players.some(q=>String(q.id)===id&&q.stats.minutes>0))),3,minimum/2);
  if(withPlayer&&withoutPlayer&&withPlayer.rate>0)absence={id,withPlayer,withoutPlayer};
 }
 const scored=participation.filter(({r})=>r.completeRotation===true&&finite(r.scoreFor)&&finite(r.scoreAgainst)&&r.scoreFor!==r.scoreAgainst);
 const wide=scored.filter(({r})=>Math.abs(r.scoreFor-r.scoreAgainst)>=10),close=scored.filter(({r})=>Math.abs(r.scoreFor-r.scoreAgainst)<10);
 const scenario=wide.length>=3&&close.length>=3?{wideMinutes:mean(wide.map(x=>x.m)),baselineMinutes:mean(scored.map(x=>x.m)),wideEvents:wide.map(x=>String(x.r.gameId)),closeEvents:close.map(x=>String(x.r.gameId))}:null;
 if(!comparable&&!individual&&!scenario)return null;
 return {policy:'nba-observed-matchup-v1',gameId:String(fixture.id),kickoff:fixture.date,playerId:String(p.id),teamId:String(side.id),opponentId:String(side.opponentId),metric,group,observedAt:new Date(now).toISOString(),comparable,individual,absence,scenario};
}
function basketballAdjustments(e,p,now,margin){
 if(!e||e.policy!=='nba-observed-matchup-v1'||e.gameId!==String(p.gameId)||e.kickoff!==p.date||e.playerId!==String(p.playerId)||e.teamId!==String(p.teamId)||e.opponentId!==String(p.opponentId)||e.metric!==p.metric||e.group!==position(p.position)||!finite(ts(e.observedAt))||ts(e.observedAt)>now||now-ts(e.observedAt)>8*3600000||now>=ts(p.date)||p.roleEvidence?.stable!==true)return null;
 const check=(r,n)=>r&&finite(r.rate)&&r.rate>=0&&finite(r.exposure)&&r.exposure>0&&Array.isArray(r.events)&&r.events.length>=n&&new Set(r.events).size===r.events.length&&!r.events.includes(String(p.gameId));
 const effect=(a,b)=>clamp((a.rate/b.rate-1)*.35*Math.min(a.events.length,b.events.length)/(Math.min(a.events.length,b.events.length)+5),-.10,.10);
 let opponent=null,script=0,used=[];
 if(check(e.comparable?.current,5)&&check(e.comparable?.reference,5)&&e.comparable.reference.rate>0){opponent=effect(e.comparable.current,e.comparable.reference);used.push('position opportunity rate')}
 if(check(e.individual?.versus,3)&&check(e.individual?.others,5)&&e.individual.others.rate>0&&!e.individual.versus.events.some(id=>e.individual.others.events.includes(id))){const x=effect(e.individual.versus,e.individual.others);opponent=opponent===null?x:.65*opponent+.35*x;used.push('player versus opponent per opportunity')}
 if(opponent!==null&&e.absence?.id&&check(e.absence.withPlayer,3)&&check(e.absence.withoutPlayer,3)&&e.absence.withPlayer.rate>0&&!e.absence.withPlayer.events.some(id=>e.absence.withoutPlayer.events.includes(id))&&check(e.comparable?.current,5)&&e.comparable.current.rate>0){
  const x=clamp(effect(e.absence.withoutPlayer,e.comparable.current),-.025,.025);opponent=clamp(opponent*.75+x*.25,-.10,.10);used.push('observed opponent rotation contrast');
 }
 const s=e.scenario;if(finite(margin)&&Math.abs(margin)>=10&&s&&finite(s.wideMinutes)&&s.wideMinutes>0&&finite(s.baselineMinutes)&&s.baselineMinutes>0&&[s.wideEvents,s.closeEvents].every(a=>Array.isArray(a)&&a.length>=3&&new Set(a).size===a.length&&!a.includes(String(p.gameId)))&&!s.wideEvents.some(id=>s.closeEvents.includes(id))){
  script=clamp((s.wideMinutes/s.baselineMinutes-1)*.35*s.wideEvents.length/(s.wideEvents.length+5),-.05,.05);used.push('observed wide-margin minutes');
 }
 return used.length?{opponent,script,used,evidence:e}:null
}
const api={sides,position,allowed,valid,historyRecord,basketballTactical,basketballAdjustments};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyMatchupHistory=api;
})(typeof window!=='undefined'?window:globalThis);