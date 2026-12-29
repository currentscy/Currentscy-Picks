'use strict';
// Historical team rotation and bench-event tendencies, not individual coach attribution.
const T=require('../ai-core/tactical-intelligence.js'),W=require('../ai-core/workload-standard.js');
const VERSION='basketball-coaching-v1',ts=Date.parse,finite=Number.isFinite,scopes=['nba','ncaab'];
function clock(p,scope){
 const period=p?.period?.number,m=String(p?.clock?.displayValue??'').match(/^(?:(\d{1,2}):)?(\d{1,2}(?:\.\d+)?)$/);
 const regulation=scope==='nba'?4:2,length=scope==='nba'?720:1200;
 if(!Number.isInteger(period)||period<1||period>regulation+10||!m)return null;
 const max=period<=regulation?length:300,remaining=(m[1]?+m[1]*60:0)+ +m[2];
 if(!finite(remaining)||remaining<0||remaining>max||(m[1]&&+m[2]>=60))return null;
 const elapsed=period<=regulation?(period-1)*length+length-remaining:regulation*length+(period-regulation)*300-remaining;
 return {period,remaining,elapsed,regulationEnd:regulation*length}
}
function score(v){return (typeof v==='string'&&/^\d+$/.test(v)||typeof v==='number'&&Number.isInteger(v))&&+v>=0&&+v<=250?+v:null}
function historical(g,summary,now){
 if(!scopes.includes(g.scope)||!finite(now)||ts(g.kickoff)>=now)return null;
 const c=T.identity(g,summary,true),pair=T.sides(g);if(!c||!pair)return null;
 const ids=[pair.away.id,pair.home.id],reg=g.scope==='nba'?4:2,regMinutes=g.scope==='nba'?48:40;
 const finals=['away','home'].map(side=>score(c.competitors.find(x=>x.homeAway===side)?.score));
 if(finals.some(x=>x===null)||finals[0]===finals[1])return null;
 const rows=Array.isArray(summary.plays)?summary.plays:[];
 const last=rows.map(p=>({p,c:clock(p,g.scope)})).filter(x=>x.c).at(-1);
 const lastPeriod=last?.c?.period,finalEnd=last&&last.c.remaining===0&&lastPeriod>=reg&&score(last.p.awayScore)===finals[0]&&score(last.p.homeScore)===finals[1];
 const periods=new Set(rows.map(p=>clock(p,g.scope)?.period).filter(Boolean));
 const complete=!!finalEnd&&Array.from({length:lastPeriod||0},(_,i)=>i+1).every(i=>periods.has(i));
 const teams={};
 for(const id of ids){
  const players=W.players(g.scope,summary,id).filter(x=>finite(x.metrics?.minutes)&&x.metrics.minutes>0);
  const minutes=players.reduce((n,x)=>n+x.metrics.minutes,0),expected=5*(regMinutes+5*Math.max(0,(lastPeriod||reg)-reg));
  const rotation=players.length>=5&&players.length<=20&&new Set(players.map(x=>x.id)).size===players.length&&Math.abs(minutes-expected)<=8&&players.every(x=>x.metrics.minutes<=expected/5+1)?{
   participants:players.length,totalPlayerMinutes:minutes,topFiveMinuteShare:players.slice().sort((a,b)=>b.metrics.minutes-a.metrics.minutes).slice(0,5).reduce((n,x)=>n+x.metrics.minutes,0)/minutes,
   outsideReportedStarterMinutes:players.filter(x=>x.starter===true).length===5?players.filter(x=>x.starter!==true).reduce((n,x)=>n+x.metrics.minutes,0):null
  }:null;
  if(rotation)teams[id]={rotation,bench:null}
 }
 if(complete){
  const unique=new Map(),bad=new Set();
  for(const p of rows){
   const team=String(p.team?.id??''),id=String(p.id??''),c=clock(p,g.scope),type=String(p.type?.text||''),text=String(p.text||'');
   if(!ids.includes(team)||!id||!c)continue;
   const sub=/substitution/i.test(type)&&/enters|subbing in|substitutes for|checks in|comes in|in for/i.test(text);
   const timeout=/timeout|time out/i.test(type)&&!/official|media|mandatory|television|tv timeout/i.test(type+' '+text);
   if(!sub&&!timeout)continue;
   const a=score(p.awayScore),h=score(p.homeScore),own=team===ids[0]?a:h,other=team===ids[0]?h:a;
   const v={team,kind:sub?'entry':'timeout',elapsed:c.elapsed,regulationEnd:c.regulationEnd,state:own===null||other===null?null:own>other?'ahead':own<other?'behind':'tied'};
   if(unique.has(id)&&JSON.stringify(unique.get(id))!==JSON.stringify(v))bad.add(id);else if(!unique.has(id))unique.set(id,v);
  }
  if(!bad.size)for(const id of ids){
   const events=[...unique.values()].filter(x=>x.team===id),entries=events.filter(x=>x.kind==='entry'),timeouts=events.filter(x=>x.kind==='timeout');
   if(entries.length<5||entries.length>150)continue;
   const regulation=entries.filter(x=>x.elapsed<=x.regulationEnd),late=regulation.filter(x=>x.elapsed>=x.regulationEnd-300);
   const bench={entries:entries.length,firstEntryMinute:Math.min(...entries.map(x=>x.elapsed))/60,lateRegulationEntries:late.length,overtimeEntries:entries.length-regulation.length,recordedTeamTimeouts:timeouts.length,entryScoreStates:Object.fromEntries(['ahead','behind','tied'].map(s=>[s,entries.filter(x=>x.state===s).length]))};
   teams[id]={...(teams[id]||{rotation:null}),bench}
  }
 }
 return Object.keys(teams).length?{id:String(g.eventId||g.gameId),scope:g.scope,kickoff:g.kickoff,observedAt:new Date(now).toISOString(),ids,version:VERSION,source:T.BASE+T.route(g.scope)+'/summary?event='+encodeURIComponent(g.eventId||g.gameId),teams}:null
}
const bounded=(x,a,b)=>finite(x)&&x>=a&&x<=b;
function build(g,history,now=Date.now()){
 const pair=T.sides(g),kick=ts(g.kickoff);if(!scopes.includes(g.scope)||!pair||!finite(kick)||!finite(now)||now>=kick)return null;
 const unique=new Map(),bad=new Set();
 for(const x of history||[]){
  const start=ts(x.kickoff),at=ts(x.observedAt);
  if(x.version!==VERSION||x.scope!==g.scope||x.id===String(g.gameId)||!finite(start)||!finite(at)||start>=at||at>now||start>=kick||now-start>45*86400000||x.ids?.length!==2||x.ids[0]===x.ids[1]||x.source!==T.BASE+T.route(g.scope)+'/summary?event='+encodeURIComponent(x.id))continue;
  const old=unique.get(x.id);if(old&&(old.ids.join()!==x.ids.join()||ts(old.kickoff)!==start||JSON.stringify(old.teams)!==JSON.stringify(x.teams)))bad.add(x.id);else if(!old)unique.set(x.id,x)
 }
 const sides={};
 for(const side of ['away','home']){
  const id=pair[side].id,rows=[...unique.values()].filter(x=>!bad.has(x.id)&&x.ids.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,10);
  const out={},windows={};
  const metrics=[['rotation','participants',5,20],['rotation','topFiveMinuteShare',0,1],['rotation','outsideReportedStarterMinutes',0,390],['bench','entries',5,150],['bench','firstEntryMinute',0,80],['bench','lateRegulationEntries',0,150],['bench','overtimeEntries',0,150],['bench','recordedTeamTimeouts',0,30]];
  for(const [kind,key,min,max] of metrics){const qualified=rows.slice(0,5).filter(r=>bounded(r.teams?.[id]?.[kind]?.[key],min,max));if(qualified.length>=3)out[key]={value:qualified.reduce((n,r)=>n+r.teams[id][kind][key],0)/qualified.length,games:qualified.length,eventIds:qualified.map(r=>r.id)}}
  for(const n of [3,5,10]){const m={};if(rows.length<n)continue;for(const [kind,key,min,max] of metrics){const q=rows.slice(0,n).filter(r=>bounded(r.teams?.[id]?.[kind]?.[key],min,max));if(q.length===n)m[key]={value:q.reduce((a,r)=>a+r.teams[id][kind][key],0)/n,games:n,eventIds:q.map(r=>r.id)}}if(Object.keys(m).length)windows[n]=m}
  if(Object.keys(out).length)sides[side]={teamId:id,metrics:out,windows};
 }
 return Object.keys(sides).length?{version:VERSION,scope:g.scope,gameId:String(g.gameId),kickoff:g.kickoff,observedAt:new Date(now).toISOString(),sides,coachIdentityVerified:false,productionChanged:false}:null
}
module.exports={VERSION,clock,historical,build};
