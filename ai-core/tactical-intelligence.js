/* V4.3.0 shared tactical evidence and prospective advisory challenger. */
(function(root){'use strict';
const VERSION='tactical-v4.3.0',BASE='https://site.api.espn.com/apis/site/v2/sports/',DAY=86400000,finite=Number.isFinite,ts=Date.parse,norm=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,''),clamp=x=>Math.max(-1,Math.min(1,x));
const leagues=['eng.1','esp.1','ita.1','ger.1','fra.1','uefa.champions','uefa.europa','usa.1','mex.1'];
const routes={nfl:'football/nfl',ncaa:'football/college-football',nba:'basketball/nba',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb',ufc:'mma/ufc',...Object.fromEntries(leagues.map(x=>['soccer:'+x,'soccer/'+x]))};
const scopes=[...Object.keys(routes),'tennis:atp','tennis:wta'];
const football=[
 ['pass','Passing yards/attempt',['yardsPerPass','yardsPerPassAttempt','yards per pass'],'passing','high'],
 ['rush','Rushing yards/attempt',['yardsPerRushAttempt','yardsPerRush','yards per rush'],'rushing','high'],
 ['yp','Yards/play',['yardsPerPlay','yards per play'],'efficiency','high'],
 ['third','Third-down conversion',['thirdDownEff','third down efficiency'],'situational','high','ratio'],
 ['red','Red-zone conversion',['redZoneAttempts','redZoneEff','red zone (made-att)'],'situational','high','ratio'],
 ['sacks','Sacks suffered',['sacksYardsLost','sacks','sacks-yards lost'],'protection','low','sacks'],
 ['turnovers','Turnovers committed',['turnovers'],'execution','low']];
const basketball=[
 ['efg','Effective field-goal rate',[],'shooting','high'],['ortg','Points per 100 estimated possessions',[],'efficiency','high'],
 ['pace','Estimated possessions/game',[],'tempo','neutral'],
 ['three','Three-point percentage',['threePointFieldGoalPct','threePointPct','3-point field goal %'],'shooting','high'],
 ['orb','Offensive rebounds',['offensiveRebounds','offensive rebounds'],'rebounding','high'],
 ['to','Turnovers committed',['turnovers','totalTurnovers'],'execution','low'],
 ['ft','Free throw attempts',[],'free throws','neutral']];
const defs={nfl:football,ncaa:football,nba:basketball,ncaab:basketball,
 nhl:[['shots','Shots on goal',['shotsTotal','shotsOnGoal','shots'],'shot generation','high'],['pp','Power-play conversion',['powerPlayGoalsAttempts','powerPlayGoals','powerPlay'],'special teams','high','ratio'],['fo','Faceoff percentage',['faceoffWinPct','faceoffPercentage'],'possession','neutral'],['give','Giveaways',['giveaways'],'execution','low'],['blocks','Blocked shots',['blockedShots','blocked'],'defensive activity','neutral']],
 mlb:[['hits','Hits',['hits'],'contact','high'],['walks','Walks drawn',['walks','baseOnBalls'],'plate discipline','high'],['hr','Home runs',['homeRuns'],'power','high'],['errors','Fielding errors',['errors'],'fielding','low'],['runs','Runs',['runs'],'scoring','high']],
 soccer:[['xg','Expected goals',['expectedGoals','xg'],'chance quality','high'],['sot','Shots on target',['shotsOnTarget','shots on target'],'chance creation','high'],['shots','Total shots',['totalShots','shotsTotal'],'chance creation','high'],['corners','Corners',['wonCorners','cornerKicks','corners'],'set-piece opportunity','neutral'],['poss','Possession',['possessionPct','possession'],'possession','neutral'],['ppda','PPDA',['ppda'],'pressing','neutral'],['counter','Counterattack shots',['counterAttackShots','counterShots'],'transitions','high'],['setxg','Set-piece xG',['setPieceXg'],'set pieces','high']]};
const sportOf=s=>String(s).split(':')[0];
function route(scope){
 if(typeof scope!=='string')return null;
 if(Object.hasOwn(routes,scope))return routes[scope];
 if(/^tennis:(atp|wta)$/.test(scope))return 'tennis/'+scope.slice(7);
 if(/^soccer:[a-z0-9]+(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)+$/.test(scope))return 'soccer/'+scope.slice(7);
 return null;
}
function scopeOf(p){return p?.scope==='tennis'&&/^tennis\/(atp|wta)$/.test(p.sourcePath||'')?'tennis:'+p.sourcePath.split('/')[1]:p?.scope}
function sides(g){const a=g?.sides?.find(x=>x.side==='away'),h=g?.sides?.find(x=>x.side==='home');return a?.id&&h?.id&&a.id!==h.id&&g.sides.length===2?{away:a,home:h}:null}
const safeId=x=>String(x).replace(/[^a-z0-9_.-]/gi,'_');
function identity(g,s,final){const pair=sides(g),r=route(g.scope),special=['tennis','ufc'].includes(sportOf(g.scope));if(!pair||!r||!s)return null;
 // ESPN can serve a global event id on a different competition route.
 if(g.scope.startsWith('soccer:')&&(s.header?.league?.slug||!scopes.includes(g.scope))&&s.header?.league?.slug!==g.scope.slice(7))return null;
 const id=special?String(g.gameId).split(':').at(-1):String(g.eventId||g.gameId);
 const matches=[...(s.header?.competitions||[]),...(s.competitions||[])].filter(c=>String(c.id||(!special?s.header?.id:''))===id);
 const valid=c=>finite(ts(c.date||c.startDate))&&Math.abs(ts(c.date||c.startDate)-ts(g.kickoff))<=15*60000&&c.competitors?.length===2&&g.sides.every(t=>c.competitors.some(x=>String(x.team?.id||x.athlete?.id||x.id)===t.id&&(special||x.homeAway===t.side)))&&c.status?.type?.completed===final&&(final||!c.status.type.state||c.status.type.state==='pre')&&!/postpon|suspend|cancel|abandon|retir|walkover|withdraw|no.contest|forfeit|disqual/i.test([c.status?.type?.name,c.status?.type?.detail].join(' '));
 // Duplicate representations may agree; conflicting fixture/status observations never win by order.
 const score=x=>g.sides.map(t=>x.competitors.find(q=>String(q.team?.id||q.athlete?.id||q.id)===t.id)?.score);
 return matches.length&&matches.every(valid)&&matches.every(c=>ts(c.date||c.startDate)===ts(matches[0].date||matches[0].startDate))&&[0,1].every(i=>new Set(matches.map(c=>score(c)[i]).filter(v=>v!=null).map(String)).size<=1)?matches[0]:null
}
function raw(t,names){const keys=new Set(names.map(norm));return (t?.statistics||[]).filter(x=>[x.name,x.label,x.abbreviation,x.displayName].some(k=>keys.has(norm(k)))).map(row=>row.displayValue??row.value??null)}
function num(x){if(x===null||x===undefined||x===''||typeof x==='boolean'||!/^[-+]?\d+(?:\.\d+)?%?$/.test(String(x).trim()))return null;const v=Number(String(x).replace('%',''));return finite(v)&&v>=0?v:null}
function matchedValue(xs,parse){const rows=xs.map(parse);return rows.length&&rows.every(x=>x!==null&&JSON.stringify(x)===JSON.stringify(rows[0]))?rows[0]:null}
function value(t,names,kind){return matchedValue(raw(t,names),x=>{if(kind==='ratio'){const m=String(x).match(/^(\d+)\s*[-/]\s*(\d+)$/);return m&&+m[2]>0&&+m[1]<=+m[2]?+m[1]/+m[2]:null}if(kind==='sacks'){const m=String(x).match(/^(\d+)(?:-\d+)?$/);return m?+m[1]:null}return num(x)})}
function made(t,names){return matchedValue(raw(t,names),x=>{const m=String(x).match(/^(\d+)\s*[-/]\s*(\d+)$/);return m&&+m[2]>=+m[1]?[+m[1],+m[2]]:null})}
function stats(scope,t,score){const sp=sportOf(scope),out={};for(const [key,,aliases,,,kind] of defs[sp]||[]){const v=value(t,aliases,kind);if(finite(v)&&(!['three','fo','poss'].includes(key)||v<=100))out[key]=v}
 if(['nba','ncaab'].includes(sp)){const fg=made(t,['fieldGoalsMade-fieldGoalsAttempted','fieldGoalsMadeFieldGoalsAttempted','FG','field goals']),three=made(t,['threePointFieldGoalsMade-threePointFieldGoalsAttempted','threePointFieldGoalsMadeThreePointFieldGoalsAttempted','3PT','three point field goals']),ft=made(t,['freeThrowsMade-freeThrowsAttempted','freeThrowsMadeFreeThrowsAttempted','FT','free throws']);if(fg&&three&&fg[1]>0&&three[0]<=fg[0]&&three[1]<=fg[1])out.efg=(fg[0]+.5*three[0])/fg[1];if(ft)out.ft=ft[1];if(fg&&ft&&finite(out.orb)&&finite(out.to)){const possessions=fg[1]+.44*ft[1]-out.orb+out.to;if(possessions>0){out.pace=possessions;if(finite(score))out.ortg=100*score/possessions}}}
 return out
}
// Checkpoint scores are actual cumulative observations, not estimated halves.
const flowSpec={nfl:{first:1,checkpoint:2,reg:4,band:7},ncaa:{first:1,checkpoint:2,reg:4,band:7},nba:{first:1,checkpoint:2,reg:4,band:10},ncaab:{first:1,checkpoint:1,reg:2,band:8},nhl:{first:1,checkpoint:2,reg:3,band:2},mlb:{first:2,checkpoint:5,reg:9,band:3},soccer:{first:1,checkpoint:1,reg:2,band:1}};
const flowStates=['trailing','competitive','leading'];
function scoreState(scope,margin){const s=flowSpec[sportOf(scope)];return s&&finite(margin)?margin>=s.band?'leading':margin<=-s.band?'trailing':'competitive':null}
function scoreFlow(scope,c,plays=null){
 const sp=sportOf(scope),spec=flowSpec[sp],a=c?.competitors?.find(x=>x.homeAway==='away'),h=c?.competitors?.find(x=>x.homeAway==='home');if(!spec||!a?.team?.id||!h?.team?.id||String(a.team.id)===String(h.team.id)||c.competitors.length!==2||c.status?.type?.completed!==true||/cancel|postpon|abandon|forfeit|shootout|penalt|suspend|extra.time|final_et|final_pk|\bSO\b/i.test([c.status.type.name,c.status.type.detail,c.status.type.description].join(' ')))return null;
 const integer=x=>typeof x!=='boolean'&&/^\d+$/.test(String(x??''))&&Number.isSafeInteger(Number(x))?Number(x):null;
 const lines=x=>Array.isArray(x.linescores)?x.linescores.map((q,i)=>q?.period!=null&&Number(q.period)!==i+1?null:integer(q?.value??q?.score??q?.displayValue)):[],aa=lines(a),hh=lines(h),af=integer(a.score),hf=integer(h.score),sum=x=>x.reduce((n,v)=>n+v,0);
 if([af,hf].some(x=>x===null)||af===hf&&!["nfl","soccer"].includes(sp))return null;
 // Only if period scores were not provided: reconcile actual end-of-period plays with the official final.
 if(!aa.length&&!hh.length&&Array.isArray(plays)&&['nfl','ncaa','nba','ncaab','nhl'].includes(sp)){
  const ends=new Map(),bad=new Set();
  for(const p of plays){const period=Number(p.period?.number),clock=String(p.clock?.displayValue??''),x=integer(p.awayScore),y=integer(p.homeScore);if(!Number.isInteger(period)||period<1||period>spec.reg+10||!/^0(?::00)?(?:\.0+)?$/.test(clock)||x===null||y===null||!/end of|end quarter|end period|end half|end game|final/i.test([p.type?.text,p.text].join(' ')))continue;const old=ends.get(period);if(old&&(old[0]!==x||old[1]!==y))bad.add(period);else ends.set(period,[x,y])}
  const last=Math.max(0,...ends.keys()),first=ends.get(spec.first),checkpoint=ends.get(spec.checkpoint),final=ends.get(last);
  if(!bad.size&&last>=spec.reg&&first&&checkpoint&&final&&final[0]===af&&final[1]===hf&&[0,1].every(i=>first[i]<=checkpoint[i]&&checkpoint[i]<=final[i]))return {policy:'verified-score-flow-v1',checkpoint:spec.checkpoint,awayId:String(a.team.id),homeId:String(h.team.id),firstMargin:first[0]-first[1],checkpointMargin:checkpoint[0]-checkpoint[1],finalMargin:af-hf};
 }
 if([aa,hh].some(x=>x.length<spec.reg-(sp==='mlb'?1:0)||x.length>25||x.some(v=>v===null))||sum(aa)!==af||sum(hh)!==hf||aa.length!==hh.length&&!(sp==='mlb'&&aa.length===hh.length+1&&hf>af)||sp==='soccer'&&(aa.length!==2||hh.length!==2)||sp==='mlb'&&aa.length<9)return null;
 const first=sum(aa.slice(0,spec.first))-sum(hh.slice(0,spec.first)),checkpoint=sum(aa.slice(0,spec.checkpoint))-sum(hh.slice(0,spec.checkpoint)),final=af-hf;
 return {policy:'verified-score-flow-v1',checkpoint:spec.checkpoint,awayId:String(a.team.id),homeId:String(h.team.id),firstMargin:first,checkpointMargin:checkpoint,finalMargin:final}
}
function flowFor(scope,flow,id){
 const spec=flowSpec[sportOf(scope)];if(!spec||flow?.policy!=='verified-score-flow-v1'||flow.checkpoint!==spec.checkpoint||flow.awayId===flow.homeId||!flow.awayId||!flow.homeId||![flow.awayId,flow.homeId].includes(String(id))||![flow.firstMargin,flow.checkpointMargin,flow.finalMargin].every(Number.isSafeInteger))return null;
 const sign=String(id)===flow.awayId?1:-1;return {early:scoreState(scope,sign*flow.firstMargin),state:scoreState(scope,sign*flow.checkpointMargin),checkpointMargin:sign*flow.checkpointMargin,finalMargin:sign*flow.finalMargin,lateSwing:sign*(flow.finalMargin-flow.checkpointMargin)}
}
// Consume the existing matchup-history cache without allocating a new provider request.
function sharedFlowRows(g,data,now){
 const pair=sides(g),at=ts(data?.generatedAt),kick=ts(g.kickoff);
 if(!pair||!['nba','nfl'].includes(g.scope)||data?.schemaVersion!==1||data.sport!==g.scope||String(data.gameId)!==String(g.gameId)||ts(data.kickoff)!==kick||data.awayId!==pair.away.id||data.homeId!==pair.home.id||!finite(at)||at>now||at>=kick||!Array.isArray(data.teams)||data.teams.length!==2||!pair.away.id||!pair.home.id||![pair.away.id,pair.home.id].every(id=>data.teams.filter(t=>String(t.id)===id).length===1))return [];
 return data.teams.flatMap(t=>(t.games||[]).flatMap(r=>{
  const id=String(t.id),event=String(r.gameId||''),flow=r.flow,stamp=ts(r.observedAt),d=ts(r.date);
  if(!event||r.scope!==g.scope||r.teamId!==id||r.opponentId===id||!r.opponentId||!flowFor(g.scope,flow,id)||![flow.awayId,flow.homeId].includes(r.opponentId)||r.source!==BASE+route(g.scope)+'/summary?event='+encodeURIComponent(event)||!(d<stamp&&stamp<=at&&stamp<kick))return [];
  return [{id:event,scope:g.scope,kickoff:new Date(d).toISOString(),observedAt:r.observedAt,ids:[flow.awayId,flow.homeId],source:r.source,flow}];
 }));
}
// 3/5/10-game windows; team response, never individual coaching attribution.
function scoreboardFlow(scope,e,source,now){
 const r=route(scope),c=e?.competitions?.[0],start=ts(e?.date),id=String(e?.id||'');
 if(!r||!id||!finite(start)||start>=now||e.status?.type?.completed!==true||e.competitions?.length!==1||c.id!=null&&String(c.id)!==id||c.date&&ts(c.date)!==start||source!==BASE+r+'/scoreboard'||/cancel|postpon|abandon|forfeit|suspend/i.test([e.status.type.name,e.status.type.description].join(' ')))return null;
 const flow=scoreFlow(scope,{...c,status:c.status||e.status});return flow?{id,scope,kickoff:new Date(start).toISOString(),observedAt:new Date(now).toISOString(),ids:[flow.awayId,flow.homeId],source,flow}:null;
}
function flowProfile(g,history,now){
 const pair=sides(g);if(!pair||!flowSpec[sportOf(g.scope)])return null;
 const map=new Map(),bad=new Set();for(const r of history||[]){const at=ts(r.observedAt),start=ts(r.kickoff);if(!r.id||r.id===String(g.gameId)||r.scope!==g.scope||![BASE+route(g.scope)+'/summary?event='+encodeURIComponent(r.id),BASE+route(g.scope)+'/scoreboard'].includes(r.source)||!(start<at&&at<=now&&at<ts(g.kickoff))||!r.flow||!Array.isArray(r.ids)||r.ids.length!==2||r.ids[0]!==r.flow.awayId||r.ids[1]!==r.flow.homeId)continue;const prior=map.get(r.id);if(prior&&(ts(prior.kickoff)!==ts(r.kickoff)||JSON.stringify(prior.flow)!==JSON.stringify(r.flow)))bad.add(r.id);else if(!prior)map.set(r.id,r)}
 const out={},sideRows={};for(const side of ['away','home']){const id=pair[side].id,list=[...map.values()].filter(r=>!bad.has(r.id)&&r.ids.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).flatMap(r=>{const f=flowFor(g.scope,r.flow,id);return f?[{id:r.id,...f}]:[]}).slice(0,10);
  sideRows[side]=list;const windows={};for(const n of [3,5,10])if(list.length>=n){const rows=list.slice(0,n),counts=Object.fromEntries(flowStates.map(s=>[s,rows.filter(x=>x.state===s).length])),lead=rows.filter(x=>x.checkpointMargin>0),trail=rows.filter(x=>x.checkpointMargin<0);windows[n]={sample:n,events:rows.map(x=>x.id),checkpointCounts:counts,earlyCounts:Object.fromEntries(flowStates.map(s=>[s,rows.filter(x=>x.early===s).length])),averageLateSwing:rows.reduce((a,x)=>a+x.lateSwing,0)/n,leadProtection:lead.length?{n:lead.length,wins:lead.filter(x=>x.finalMargin>0).length}:null,deficitRecovery:trail.length?{n:trail.length,wins:trail.filter(x=>x.finalMargin>0).length}:null}}
  if(Object.keys(windows).length)out[side]={teamId:id,windows}
 }
 const own=sideRows.away||[],opposed=(sideRows.home||[]).filter(x=>!own.some(y=>y.id===x.id)),scenarioProbabilities=own.length>=5&&opposed.length>=5?{policy:'observed-checkpoint-frequency-v1',perspective:'away',states:flowStates.map(state=>({state,probability:(own.filter(x=>x.state===state).length/own.length+opposed.filter(x=>x.state===(state==='leading'?'trailing':state==='trailing'?'leading':state)).length/opposed.length)/2})),samples:[own.length,opposed.length],events:[own.map(x=>x.id),opposed.map(x=>x.id)],calibrated:false}:null;
 return Object.keys(out).length?{policy:'observed-team-score-response-v1',scope:g.scope,gameId:String(g.gameId),kickoff:g.kickoff,sides:out,scenarioProbabilities,coachIdentityVerified:false}:null
}
function soccerEvidence(){return root.CurrentscySoccerEvidence||(typeof require==='function'?require('../dashboard/soccer-evidence.js'):null)}
function checkedValues(scope,values,ids){
 if(!scope.startsWith('soccer:')||!values||ids?.length!==2)return values;
 const e=soccerEvidence(),a=ids[0],b=ids[1];if(!e?.validatePair)return {};
 const p=e.validatePair(values[a],values[b]);
 const finiteOnly=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>finite(v)));
 return {[a]:finiteOnly(p.own),[b]:finiteOnly(p.opp)}
}
function historical(g,summary,now){const c=identity(g,summary,true),r=route(g.scope),sp=sportOf(g.scope);if(!c||!defs[sp]||ts(g.kickoff)>=now||!finite(now))return null;
 const pair=sides(g),teams=summary.boxscore?.teams||[],values={};for(const side of ['away','home']){const id=pair[side].id,groups=teams.filter(t=>String(t.team?.id)===id),group=groups.length===1?groups[0]:null,entity=c.competitors.find(t=>String(t.team?.id||t.id)===id),score=num(entity?.score);if(!group||!finite(score))return null;values[id]=stats(g.scope,group,score)}
 return {id:String(g.eventId||g.gameId),scope:g.scope,kickoff:g.kickoff,ids:[pair.away.id,pair.home.id],values:checkedValues(g.scope,values,[pair.away.id,pair.home.id]),...(scoreFlow(g.scope,c,summary.plays)?{flow:scoreFlow(g.scope,c,summary.plays)}:{}),source:BASE+r+'/summary?event='+encodeURIComponent(g.eventId||g.gameId),observedAt:new Date(now).toISOString()}
}
function aggregate(g,history,now){const pair=sides(g),out={away:{},home:{}};if(!pair||!finite(now)||!finite(ts(g.kickoff)))return out;
 const byId=new Map(),bad=new Set(),same=(a,b)=>a.ids.join('|')===b.ids.join('|')&&ts(a.kickoff)===ts(b.kickoff)&&Object.keys(a.values||{}).length===Object.keys(b.values||{}).length&&a.ids.every(id=>{const x=a.values?.[id]||{},y=b.values?.[id]||{};return Object.keys(x).length===Object.keys(y).length&&Object.entries(x).every(([k,v])=>v===y[k])});
 for(const x of history||[]){if(!x?.id||String(x.id)===String(g.eventId||g.gameId)||x.scope!==g.scope||x.source!==BASE+route(g.scope)+'/summary?event='+encodeURIComponent(x.id)||!finite(ts(x.kickoff))||!finite(ts(x.observedAt))||ts(x.kickoff)>=ts(x.observedAt)||ts(x.observedAt)>now||ts(x.observedAt)>=ts(g.kickoff)||x.ids?.length!==2||!x.ids.every(Boolean)||x.ids[0]===x.ids[1])continue;
  const key=String(x.id),old=byId.get(key);if(old&&!same(old,x))bad.add(key);else if(!old)byId.set(key,x);
 }
 const clean=[...byId].filter(([id])=>!bad.has(id)).map(([,x])=>g.scope.startsWith('soccer:')?{...x,values:checkedValues(g.scope,x.values,x.ids)}:x).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)||String(a.id).localeCompare(String(b.id)));
 for(const side of ['away','home']){const id=pair[side].id,list=clean.filter(x=>x.ids.includes(id)).slice(0,5);for(const [key] of defs[sportOf(g.scope)]||[]){const rows=list.filter(x=>finite(x.values?.[id]?.[key])&&finite(x.values?.[x.ids.find(i=>i!==id)]?.[key]));if(rows.length>=3)out[side][key]={for:rows.reduce((n,x)=>n+x.values[id][key],0)/rows.length,against:rows.reduce((n,x)=>n+x.values[x.ids.find(i=>i!==id)][key],0)/rows.length,n:rows.length,events:rows.map(x=>x.id),sources:rows.map(x=>x.source)}}}return out
}
function compare(g,history,now){const a=aggregate(g,history,now),rows=[];for(const [key,label,,domain,mode] of defs[sportOf(g.scope)]||[]){const l=a.away[key],r=a.home[key];if(!l||!r)continue;const av=(l.for+r.against)/2,hv=(r.for+l.against)/2,den=Math.abs(av)+Math.abs(hv),edge=mode==='neutral'?null:den>0?clamp((av-hv)/den*(mode==='low'?-1:1)):0;
 rows.push({key,label,domain,mode,away:l.for,home:r.for,awayAgainst:l.against,homeAgainst:r.against,awayMatchup:av,homeMatchup:hv,edge,sample:[l.n,r.n],sources:[...new Set([...l.sources,...r.sources])],status:'identity-checked historical ESPN summaries',usage:'advisory'})}return rows}
function native(g,p,now){const x=p?.tacticalInputs,sp=sportOf(g.scope),pair=sides(g);if(!x||!pair||!['tennis','ufc'].includes(sp)||p.scope!==(sp==='tennis'?'tennis':'ufc')||!finite(ts(p.capturedAt))||ts(p.capturedAt)>now||ts(p.capturedAt)>=ts(g.kickoff)||x.ids?.join('|')!==[pair.away.id,pair.home.id].join('|')||!Array.isArray(x.factors))return [];
 if(!['Archived ESPN tennis model inputs','ESPN tennis historical model','Archived MMA career model inputs','Archived UFC statistics model inputs'].includes(x.source))return [];
 const valid=x.factors.filter(f=>typeof f.label==='string'&&!/kalshi|market|odds|price|implied|exchange|betting/i.test(f.label)&&finite(f.value)&&Math.abs(f.value)<=1&&finite(f.weight)&&f.weight>0);
 return valid.filter(f=>valid.filter(q=>norm(q.label)===norm(f.label)).length===1).map(f=>({key:norm(f.label),label:f.label,domain:f.label,edge:f.value,weight:f.weight,mode:'native',sample:x.samples||null,sources:[x.source],status:'archived native model feature',usage:'existing model / advisory comparison'}))
}
function archivedContext(g,p,now){const x=p?.nflEvidence||p?.soccerEvidence,at=ts(x?.observedAt),out={coach:[],coverage:[],source:null};if(!x||!finite(at)||at>ts(p.capturedAt)||at>now||at>=ts(g.kickoff))return out;out.source={source:'Archived sport-specific evidence',observedAt:x.observedAt};out.coverage=(x.coverage?.available||[]).filter(k=>typeof k==='string');if(g.scope==='nfl'){const advanced=x.advanced,t=ts(advanced?.observedAt);if(finite(t)&&t<=ts(p.capturedAt)&&t<=now&&t<ts(g.kickoff)&&now-t<=72*3600000)for(const side of ['away','home']){const d=advanced.playerTactics?.[side],c=d?.coverage;if(d?.coachGames>=3)out.coach.push({side,games:d.coachGames,tendencies:d.offensiveTendencies||{},coverage:c?{season:c.season,currentSeason:c.currentSeason===true,coach:c.coach||null,shells:c.shells||null,status:'team/coordinator context; not individual assignments'}:null})}}
 return out}
// Basketball personnel: preserve provider uncertainty, never infer starters from roster order.
function basketballPersonnel(g,summary,now){
 const pair=sides(g),c=identity(g,summary,false),kick=ts(g.kickoff);
 if(!pair||!c||!finite(now)||!finite(kick)||now>=kick||ts(c.date||c.startDate)!==kick||/in.progress|halftime|end.period|final/i.test(String(c.status?.type?.name||''))||c.status?.type?.state==='in')return {status:'unavailable',sides:{},source:null};
 const clean=x=>typeof x==='string'?x.trim().slice(0,160):'',out={};
 for(const side of ['away','home']){
  const id=pair[side].id,inj=(Array.isArray(summary.injuries)?summary.injuries:[]).filter(x=>String(x.team?.id)===id),entries=new Map(),conflicts=new Set();
  let malformed=false;
  for(const group of inj){
   if(!Array.isArray(group.injuries)){malformed=true;continue}
   for(const x of group.injuries){
    const pid=String(x.athlete?.id||''),status=clean(typeof x.status==='string'?x.status:x.status?.name||x.status?.description),name=clean(x.athlete?.displayName||x.athlete?.fullName);
    if(!pid||!status){malformed=true;continue}
    const v={id:pid,name:name||pid,status},old=entries.get(pid);
    if(old&&old.status.toLowerCase()!==status.toLowerCase())conflicts.add(pid);else if(!old)entries.set(pid,v);
   }
  }
  for(const pid of conflicts)entries.delete(pid);
  const channels=[],flags=new Map(),flagConflict=new Set(),add=(rows,label,explicitGroup=false)=>{
   const ids=new Map();
   for(const x of rows){const pid=String(x.athlete?.id||''),name=clean(x.athlete?.displayName||x.athlete?.fullName);if(!pid)continue;
    if(typeof x.starter==='boolean'){if(flags.has(pid)&&flags.get(pid)!==x.starter)flagConflict.add(pid);else flags.set(pid,x.starter)}
    if(x.starter===true||(explicitGroup&&x.starter!==false))ids.set(pid,{id:pid,name:name||pid});
   }
   if(ids.size)channels.push({label,players:[...ids.values()]});
  };
  const groups=(summary.boxscore?.players||[]).filter(x=>String(x.team?.id)===id).flatMap(x=>x.statistics||[]);
  add(groups.flatMap(x=>x.athletes||[]),'box-score starter flags');
  for(const q of groups)if([q.name,q.type,q.displayName].some(x=>/^(starters|starting five|starting lineup|starting 5)$/i.test(String(x||'').trim())))add(q.athletes||[],'explicit starter group',true);
  for(const x of (summary.rosters||[]).filter(x=>String(x.team?.id)===id))add(x.roster||[],'roster starter flags');
  const union=new Map(channels.flatMap(x=>x.players.map(p=>[p.id,p]))),sets=channels.filter(x=>x.players.length===5);
  const conflict=flagConflict.size>0||union.size>5||sets.some(x=>x.players.some(p=>flags.get(p.id)===false))||[...union.keys()].some(pid=>/^(out|inactive|suspended|ruled out)$/i.test(entries.get(pid)?.status||''));
  const complete=!conflict&&sets.length>0&&union.size===5;
  out[side]={teamId:id,injuryReportPresent:inj.length>0&&!malformed&&!conflicts.size,injuryReportStatus:!inj.length?'unavailable':malformed||conflicts.size?'incomplete_or_conflicting':entries.size?'reported_entries':'empty_report_not_clearance',injuries:[...entries.values()].slice(0,30),injuryConflicts:conflicts.size,reportedStarters:conflict?[]:[...union.values()].slice(0,5),starterStatus:conflict?'conflicting':complete?'source_reported_five':union.size?'partial':'unavailable',starterSources:channels.map(x=>x.label),independentlyConfirmed:false,formation:null};
 }
 return {status:'source-reported; not independently corroborated',sides:out,source:BASE+route(g.scope)+'/summary?event='+encodeURIComponent(g.eventId||g.gameId),observedAt:new Date(now).toISOString(),version:'basketball-personnel-v1'};
}
function readPersonnel(g,summary,now){if(['nba','ncaab'].includes(g.scope))return basketballPersonnel(g,summary,now);const c=identity(g,summary,false),pair=sides(g);if(!c||!pair||now>=ts(g.kickoff))return {status:'unavailable',sides:{},source:null};
 const out={};for(const side of ['away','home']){const id=pair[side].id,inj=(summary.injuries||[]).find(x=>String(x.team?.id)===id),players=(inj?.injuries||[]).filter(x=>x.athlete?.id&&typeof x.status==='string').map(x=>({id:String(x.athlete.id),name:x.athlete.displayName||'',status:x.status})),groups=(summary.boxscore?.players||[]).filter(x=>String(x.team?.id)===id),starters=[...new Map(groups.flatMap(x=>(x.statistics||[]).flatMap(y=>y.athletes||[])).filter(x=>x.starter===true&&x.athlete?.id).map(x=>[String(x.athlete.id),{id:String(x.athlete.id),name:x.athlete.displayName||''}])).values()];
 const rosters=(summary.rosters||[]).filter(x=>String(x.team?.id)===id),lineup=rosters[0],xi=(lineup?.roster||[]).filter(x=>x.starter===true&&x.athlete?.id).map(x=>({id:String(x.athlete.id),name:x.athlete.displayName||''}));
 const listed=xi.length?xi:starters;
 const conflict=rosters.length>1||new Set(listed.map(x=>x.id)).size!==listed.length||
  (g.scope.startsWith('soccer:')&&listed.length>11)||listed.some(x=>players.some(p=>p.id===x.id&&/^(out|inactive|suspended|ruled out)$/i.test(p.status)));
 out[side]={teamId:id,injuryReportPresent:!!inj&&Array.isArray(inj.injuries)&&players.length===inj.injuries.length,injuries:players.slice(0,30),reportedStarters:conflict?[]:listed.slice(0,30),...(conflict?{starterStatus:'conflicting'}:{}),formation:!conflict&&typeof lineup?.formation==='string'?lineup.formation:null}}
 return {status:'source-reported; not independently corroborated',sides:out,source:BASE+route(g.scope)+'/summary?event='+encodeURIComponent(g.eventId||g.gameId),observedAt:new Date(now).toISOString()}
}
function personnel(g,summary,now){
 const result=readPersonnel(g,summary,now),{away,home}=result.sides;
 if(away&&home&&away.reportedStarters.some(x=>home.reportedStarters.some(y=>x.id===y.id))){
  for(const side of [away,home]){side.reportedStarters=[];side.starterStatus='conflicting';side.formation=null}
 }
 return result;
}
function playerContext(g,b,now){if(!['nfl','nba'].includes(g.scope)||!b||!Array.isArray(b.legs)||b.sport!==g.scope||String(b.gameId)!==String(g.gameId)||ts(b.kickoff)!==ts(g.kickoff)||!finite(ts(b.capturedAt))||ts(b.capturedAt)>now||ts(b.capturedAt)>=ts(g.kickoff)||!sides(g)||String(b.awayId)!==sides(g).away.id||String(b.homeId)!==sides(g).home.id)return null;
 const legs=b.legs.filter(x=>x?.playerId&&g.sides.some(t=>t.id===String(x.teamId))&&
  (x.gameId==null||String(x.gameId)===String(g.gameId))&&(x.date==null||ts(x.date)===ts(g.kickoff))&&
  !b.legs.some(y=>y&&String(y.playerId)===String(x.playerId)&&String(y.teamId)!==String(x.teamId)));
 if(!legs.length)return null;
 return {observedAt:b.capturedAt,personnelVerified:b.personnelVerified===true&&legs.length===b.legs.length,legs:legs.slice(0,10).map(x=>({teamId:String(x.teamId),playerId:String(x.playerId),name:x.name,metric:x.metric,line:x.line,direction:x.direction,workload:x.workloadExpectation||null,lineup:x.lineupStatus||'not confirmed',defenderStatus:x.defenderMatchup?.status||null,defenderCandidates:(x.defenderMatchup?.candidates||[]).slice(0,3).map(d=>({name:d.name,slot:d.slot})),source:'archived player board'})),source:'research-ledger/matchup-decisions/predictions/'+g.scope+'/'+g.gameId+'.json'}
}
function challenger(rows){const groups=new Map();for(const x of rows){if(!finite(x.edge))continue;const a=groups.get(x.domain)||[];a.push(x.edge);groups.set(x.domain,a)}const values=[...groups.values()].map(a=>a.reduce((n,x)=>n+x,0)/a.length);if(values.length<2)return null;const edge=values.reduce((n,x)=>n+x,0)/values.length;if(Math.abs(edge)<.025)return null;return {side:edge>0?'away':'home',edge,domains:values.length,policy:'equal-domain-advisory-v1',active:false,calibrated:false}}
function extra(g,e,now){const pair=sides(g),at=ts(e?.observedAt),rows=[];if(!pair||!e||(g.scope.startsWith('soccer:')&&e.league&&'soccer:'+e.league!==g.scope)||String(e.gameId)!==String(g.gameId)||ts(e.kickoff)!==ts(g.kickoff)||e.awayId!==pair.away.id||e.homeId!==pair.home.id||!finite(at)||at>now||at>=ts(g.kickoff)||now-at>72*3600000)return {rows,context:null,market:null,lineups:null};
 const a=e.advanced,advanced=g.scope==='nfl'&&finite(ts(a?.observedAt))&&ts(a.observedAt)<=now&&ts(a.observedAt)<ts(g.kickoff)&&now-ts(a.observedAt)<=72*3600000?a:null;
 const maps=g.scope==='nfl'?[['epaPlay','EPA/play','efficiency','high'],['successRate','Success rate','efficiency','high'],['cpoe','Completion above expectation','passing','high'],['epaDropback','EPA/dropback','passing','high'],['qbHitRate','QB hit rate','pressure','neutral'],['pressureRate','Pressure rate','pressure','neutral'],['rpoRate','RPO rate','scheme','neutral'],['blitzRate','Blitz rate','scheme','neutral'],['motionRate','Motion rate','scheme','neutral'],['playActionRate','Play-action rate','scheme','neutral'],['neutralPassRate','Neutral pass rate','scheme','neutral'],['secondHalfEpa','Second-half EPA','situational','high']]:g.scope.startsWith('soccer:')?[['xg','Expected goals','chance quality','high'],['sot','Shots on target','chance creation','high'],['counterShots','Counterattack shots','transitions','high'],['setPieceXg','Set-piece xG','set pieces','high'],['ppda','PPDA','pressing','neutral'],['pressures','Pressures','pressing','neutral']]:[];
 const h=g.scope.startsWith('soccer:')?soccerEvidence()?.cleanHistory?.(e.history):advanced?.metrics||e.history;for(const [key,label,domain,mode] of maps){const l=h?.away?.[key],r=h?.home?.[key];if(!l||!r||![l.for,r.for,l.against,r.against,l.n,r.n].every(finite)||Math.min(l.n,r.n)<3)continue;const av=(l.for+r.against)/2,hv=(r.for+l.against)/2,den=Math.abs(av)+Math.abs(hv);rows.push({key,label,domain,mode,away:l.for,home:r.for,awayAgainst:l.against,homeAgainst:r.against,awayMatchup:av,homeMatchup:hv,edge:mode==='neutral'?null:den?clamp((av-hv)/den):0,sample:[l.n,r.n],sources:[advanced?'Archived NFL play-by-play tactical feed':'Archived ESPN soccer evidence'],status:'fixture-matched sport evidence',usage:'advisory'})}
 const context=archivedContext(g,{capturedAt:new Date(now).toISOString(),nflEvidence:g.scope==='nfl'?e:null,soccerEvidence:g.scope.startsWith('soccer:')?e:null},now);
 const m=e.market,q=m?.normalized,mt=ts(m?.observedAt),keys=g.scope.startsWith('soccer:')?['away','home','draw']:['away','home'],market=q&&m.eventTicker&&finite(mt)&&mt<=now&&mt<ts(g.kickoff)&&now-mt<=30*60000&&keys.every(k=>finite(q[k])&&q[k]>=0&&q[k]<=1)&&Math.abs(keys.reduce((n,k)=>n+q[k],0)-1)<.01?{source:'Kalshi archived market snapshot',eventTicker:m.eventTicker,observedAt:m.observedAt,normalized:Object.fromEntries(keys.map(k=>[k,q[k]]))}:null;
 const lineups={};if(g.scope.startsWith('soccer:'))for(const side of ['away','home']){const x=e.lineups?.[side];if(Array.isArray(x?.players)&&x.players.length===11&&x.players.every(p=>p?.id&&p.name)&&new Set(x.players.map(p=>String(p.id))).size===11)lineups[side]={formation:x.formation||null,players:x.players.map(p=>({id:p.id,name:p.name,position:p.position||null})),observedAt:e.observedAt,status:'source-reported XI'}}
 if(lineups.away&&lineups.home&&lineups.away.players.some(p=>lineups.home.players.some(q=>String(p.id)===String(q.id)))){delete lineups.away;delete lineups.home}
 const qb={};if(g.scope==='nfl')for(const side of ['away','home']){const x=e.personnel?.[side],hist=e.history?.[side]?.qb,at=ts(x?.observedAt);if(x?.depthVerified&&x.qb1?.id&&finite(at)&&at<=now&&at<ts(g.kickoff)&&now-at<=48*3600000)qb[side]={name:x.qb1.name,id:x.qb1.id,availabilityConcern:!!x.qb1.flag,depthStatus:'reported QB1; not confirmed starter',n:hist?.id===x.qb1.id?hist.n:null,ypa:hist?.id===x.qb1.id&&hist.n>=3&&finite(hist.ypa)?hist.ypa:null,observedAt:x.observedAt}}
 return {rows,context,market,lineups:Object.keys(lineups).length?lineups:null,qb:Object.keys(qb).length?qb:null}
}
function build(g,p,history,summary,playerBoard,now=Date.now(),sportEvidence=null,sharedHistory=null){const pair=sides(g),r=route(g.scope);if(!pair||!r||!finite(ts(g.kickoff))||now>=ts(g.kickoff)||!finite(now))return null;
 const validP=p&&p.kind==='matchup'&&scopeOf(p)===g.scope&&p.gameId===g.gameId&&ts(p.kickoff)===ts(g.kickoff)&&finite(ts(p.capturedAt))&&ts(p.capturedAt)<=now&&ts(p.capturedAt)<ts(g.kickoff)&&p.sides?.length===2&&g.sides.every(t=>p.sides.some(x=>t.id===x.id&&t.side===x.side))&&[pair.away.id,pair.home.id,...(g.scope.startsWith('soccer:')?['draw']:[])].includes(p.winnerId)?p:null;
 const rows=defs[sportOf(g.scope)]?compare(g,history,now):native(g,validP,now),ext=extra(g,sportEvidence,now);for(const x of ext.rows)if(!rows.some(r=>r.label===x.label))rows.push(x);const pers=personnel(g,summary,now);
 if(g.scope.startsWith('soccer:')&&Object.values(pers.sides).some(x=>x.starterStatus==='conflicting'))ext.lineups=null;
 const ctx=ext.context||archivedContext(g,validP,now),players=playerContext(g,playerBoard,now),q=g.scope==='nfl'?null:challenger(rows),expected=defs[sportOf(g.scope)]?.map(x=>x[1])|| (g.scope==='ufc'?['Striking','Wrestling','Recent form','Opponent quality','Late-round performance','Finishing and durability','Inactivity']:['Serve and return','Court surface','Opponent-adjusted form','Comparable opponent strength','Historical strength','Rest interval','Deciding-set record']);
 const missing=expected.filter(k=>!rows.some(x=>x.label===k));if(pers.status==='unavailable'||Object.values(pers.sides).some(x=>!x.injuryReportPresent))missing.push('Complete injury reports');const minimum={nfl:22,ncaa:22,nba:5,ncaab:5,soccer:11,nhl:6,mlb:9}[sportOf(g.scope)];if(minimum&&(!ext.lineups||Object.keys(ext.lineups).length!==2)&&(Object.values(pers.sides).length!==2||Object.values(pers.sides).some(x=>x.reportedStarters.length<minimum||x.starterStatus==='partial')))missing.push('Complete source-reported starting personnel');if(g.scope==='nfl')missing.push('Exact future coverage assignments');if(g.scope.startsWith('soccer:'))missing.push('Exact future individual marking assignments');if(g.scope==='mlb')missing.push('Verified starting pitcher matchup');if(g.scope==='nhl')missing.push('Verified starting goalie matchup');
 return {schemaVersion:1,version:VERSION,id:[VERSION,g.scope,g.gameId,g.kickoff,new Date(now).toISOString()].join('|'),scope:g.scope,gameId:g.gameId,eventId:g.eventId||g.gameId,kickoff:g.kickoff,sides:g.sides,capturedAt:new Date(now).toISOString(),baseline:validP?{id:validP.id,winnerId:validP.winnerId,winner:validP.winner,modelVersion:validP.modelVersion,rankScore:validP.rankScore,capturedAt:validP.capturedAt,projected:validP.projected||null}:null,metrics:rows,personnel:pers,coaching:ctx,scoreResponse:flowProfile(g,[...(history||[]),...sharedFlowRows(g,sharedHistory,now)],now),players,market:ext.market,sourceLineups:ext.lineups,reportedQb:ext.qb||null,missing,challenger:q&&validP?{...q,winnerId:pair[q.side].id}:null,productionChanged:false,calibrated:false};
}
function validSoccerPacketMetrics(packet){
 if(!packet?.scope?.startsWith('soccer:')||!Array.isArray(packet.metrics))return true;
 const evidence=soccerEvidence();if(!evidence?.validatePair)return false;
 for(const side of ['away','home']){
  const a={},b={};for(const r of packet.metrics)if(r?.mode!=='native'&&finite(r?.[side])&&finite(r?.[side+'Against'])){a[r.key]=r[side];b[r.key]=r[side+'Against']}
  const pair=evidence.validatePair(a,b);
  if(Object.keys(a).some(k=>!finite(pair.own[k])||!finite(pair.opp[k])))return false;
 }
 return true;
}
function valid(packet,g,now=Date.now()){return validSoccerPacketMetrics(packet)&&packet?.version===VERSION&&packet.schemaVersion===1&&packet.scope===g.scope&&String(packet.gameId)===String(g.gameId)&&ts(packet.kickoff)===ts(g.kickoff)&&finite(ts(packet.capturedAt))&&ts(packet.capturedAt)<ts(g.kickoff)&&ts(packet.capturedAt)<=now&&g.sides?.length===2&&packet.sides?.length===2&&sides(packet)&&sides(g)&&g.sides.every(t=>packet.sides.some(x=>x.id===t.id&&x.side===t.side))&&packet.productionChanged===false}
function grade(packet,p,r,now){if(!p||!valid(packet,{...p,scope:scopeOf(p)},now)||packet.baseline?.id!==p.id||packet.baseline.winnerId!==p.winnerId||packet.baseline.modelVersion!==p.modelVersion||!packet.challenger||!r||r.id!==p.id||!['hit','miss'].includes(r.status)||!finite(ts(r.observedAt))||ts(r.observedAt)<ts(packet.kickoff)||ts(r.observedAt)>now||!String(r.source||'').startsWith(BASE+route(packet.scope)+'/')||packet.scope.startsWith('soccer:')&&r.regulationVerified!==true)return null;
 const q=challenger(packet.metrics),pair=sides(packet);if(!q||q.side!==packet.challenger.side||q.edge!==packet.challenger.edge||pair[q.side].id!==packet.challenger.winnerId)return null;const actual=r.actualOutcome==='draw'?'draw':r.actualWinnerId;if(![pair.away.id,pair.home.id,...(packet.scope.startsWith('soccer:')?['draw']:[])].includes(actual)||(actual===p.winnerId)!==(r.status==='hit'))return null;
 return {id:packet.id,scope:packet.scope,baselineHit:Number(actual===p.winnerId),challengerHit:Number(actual===packet.challenger.winnerId),changed:p.winnerId!==packet.challenger.winnerId}
}
const api={VERSION,BASE,scopes,route,scopeOf,sides,safeId,identity,stats,scoreFlow,scoreState,flowFor,scoreboardFlow,flowProfile,sharedFlowRows,historical,aggregate,compare,native,personnel,playerContext,challenger,build,valid,grade};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyTacticalIntelligence=api;
})(typeof window!=='undefined'?window:globalThis);
