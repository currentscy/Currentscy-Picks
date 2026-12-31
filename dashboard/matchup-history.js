/* Shared pregame history, not forecasts or prices. Exact fixture and source identity. */
(function(root){'use strict';
const finite=Number.isFinite,ts=Date.parse,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
const basketball=s=>s==='nba'||s==='ncaab',football=s=>s==='nfl'||s==='ncaa';
const sourceFor=(sport,id)=>'https://site.api.espn.com/apis/site/v2/sports/'+(football(sport)?'football/'+(sport==='nfl'?'nfl':'college-football'):sport==='nhl'?'hockey/nhl':'basketball/'+(sport==='nba'?'nba':'mens-college-basketball'))+'/summary?event='+encodeURIComponent(id);
const tacticalAPI=()=>root.CurrentscyTacticalIntelligence||(typeof require==='function'?require('../ai-core/tactical-intelligence.js'):null);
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
 const sched=event.competitions?.[0],sameScore=sched?.competitors?.length===2&&c.competitors.every(x=>{const y=sched.competitors.find(q=>q.homeAway===x.homeAway&&String(q.team?.id)===String(x.team?.id));return y&&/^\d+$/.test(String(x.score??''))&&String(x.score)===String(y.score)}),flow=tacticalAPI()?.scoreFlow(sport,c)||(sameScore?tacticalAPI()?.scoreFlow(sport,sched):null),record={date:event.date,gameId:String(event.id),opponentId:String(other.id),players,allowed:allowed(opp,sport),teamId:String(teamId),scope:sport,source:sourceFor(sport,event.id),observedAt:new Date(now).toISOString(),...(flow?{flow}:{}),defenseShares:opportunityShares(opp,sport)};
 
 if(basketball(sport)){
  const score=id=>{const x=c.competitors.find(q=>String(q.team?.id)===String(id))?.score;return typeof x!=='boolean'&&/^\d+$/.test(String(x??''))?Number(x):null},a=score(teamId),b=score(other.id);
  Object.assign(record,{teamId:String(teamId),scope:sport,source:sourceFor(sport,event.id),observedAt:new Date(now).toISOString(),defenseRates:defenseRates(opp,sport),completeRotation:completeRotation(players,sport),...(finite(a)&&finite(b)&&a!==b?{scoreFor:a,scoreAgainst:b}:{})});
 }return record
}
function verifiedRows(history,teamId,fixture,now,sport='nba'){
 const list=history.get(String(teamId))||[],seen=new Set(),bad=new Set();
 for(const r of list){if(seen.has(String(r.gameId)))bad.add(String(r.gameId));seen.add(String(r.gameId))}
 return list.filter(r=>r.scope===sport&&r.gameId&&r.source===sourceFor(sport,r.gameId)&&r.teamId===String(teamId)&&r.opponentId&&r.opponentId!==r.teamId&&r.gameId!==String(fixture.id)&&!bad.has(String(r.gameId))&&finite(ts(r.date))&&ts(r.date)<ts(r.observedAt)&&ts(r.observedAt)<=now&&ts(r.observedAt)<ts(fixture.date));
}
function matchedRate(rows,minGames=5,minExposure=20){
 const usable=rows.filter(r=>r.id&&finite(r.value)&&r.value>=0&&finite(r.exposure)&&r.exposure>0),unique=new Map();
 for(const r of usable){const old=unique.get(r.id);if(old===null)continue;if(old&&(old.value!==r.value||old.exposure!==r.exposure))unique.set(r.id,null);else if(!old)unique.set(r.id,r)}
 const a=[...unique.values()].filter(Boolean),exposure=a.reduce((n,r)=>n+r.exposure,0);
 return a.length>=minGames&&exposure>=minExposure?{rate:a.reduce((n,r)=>n+r.value,0)/exposure,exposure,events:a.map(r=>r.id)}:null
}
const stateNames=['trailing','competitive','leading'];
function exposureMode(sport,metric){return football(sport)?(['recYds','receptions','targets'].includes(metric)?'targets':['rushYds','rushAtt'].includes(metric)?'rushAtt':['passYds','passCmp','passAtt'].includes(metric)?'passAtt':null):basketball(sport)?(['pts','fga'].includes(metric)?'fga':['threes','threeAtt'].includes(metric)?'threeAtt':['reb','ast','pra'].includes(metric)?'minutes':null):sport==='nhl'?'iceTime':null}
function opportunityShares(players,sport,includePlayers=false){
 const modes=football(sport)?['targets']:basketball(sport)?['fga','threeAtt']:[],out={};
 const group=p=>football(sport)?footballPos(p.pos):position(p.position);
 for(const mode of modes){
  let active=players;
  if(basketball(sport)){if(!completeRotation(players,sport))continue;active=players.filter(p=>p.stats.minutes>0);if(active.some(p=>!finite(p.stats?.[mode])||p.stats[mode]<0||!group(p)))continue}
  else{
   // Reconcile receivers with actual passer completions and attempts; no inferred targets.
   const sum=k=>players.reduce((n,p)=>n+(finite(p.stats?.[k])?p.stats[k]:0),0),attempts=sum('passAtt'),cmp=sum('passCmp'),catches=sum('receptions'),targets=sum('targets');
   if(mode==='targets'&&(!(attempts>0&&cmp===catches&&targets>=cmp&&targets>=.85*attempts&&targets<=attempts)||players.some(p=>p.stats?.receptions>0&&!finite(p.stats.targets))))continue;
   // A rush opportunity is from a reported carry, not an inferred zero.
   active=players.filter(p=>finite(p.stats?.[mode]));if(active.some(p=>p.stats[mode]<0||p.stats[mode]>0&&!group(p)))continue;
  }
  const total=active.reduce((n,p)=>n+p.stats[mode],0);if(!(total>0))continue;
  const groups={},athletes={};for(const p of active){const pos=group(p);if(!pos)continue;groups[pos]=(groups[pos]||0)+p.stats[mode]/total;if(includePlayers)athletes[String(p.id)]={group:pos,share:p.stats[mode]/total,quantity:p.stats[mode]}}
  out[mode]={total,groups,...(includePlayers?{athletes}:{})};
 }return out
}
function actualValue(sport,p,metric){const s=p.stats||{};return metric==='pra'&&['pts','reb','ast'].every(k=>finite(s[k]))?s.pts+s.reb+s.ast:s[metric]}
function scenarioProfile(sport,fixture,side,p,metric,history,now,{verified=false,reports=[],depth=null}={}){
 const mode=exposureMode(sport,metric),T=tacticalAPI();if(!mode||!T||!verified||now>=ts(fixture.date))return null;
 const id=String(p.id),own=verifiedRows(history,side.id,fixture,now,sport).slice(0,10),opponent=verifiedRows(history,side.opponentId,fixture,now,sport).slice(0,10);
 const samples=own.flatMap(r=>{const player=r.players.filter(x=>String(x.id)===id),state=T.flowFor(sport,r.flow,String(side.id)),v=player[0]?.stats?.[mode];return player.length===1&&state&&finite(v)&&v>=0&&(v>0||basketball(sport)&&player[0].stats.minutes>0||football(sport)&&['targets','rushAtt','passAtt','receptions'].some(k=>player[0].stats[k]>0))&&finite(actualValue(sport,player[0],metric))?[{eventId:r.gameId,state:state.state,early:state.early,quantity:v,value:actualValue(sport,player[0],metric)}]:[]});
 const opposed=opponent.filter(r=>!samples.some(s=>String(s.eventId)===String(r.gameId))).flatMap(r=>{const flow=T.flowFor(sport,r.flow,String(side.opponentId));return flow?[{eventId:r.gameId,state:flow.state==='leading'?'trailing':flow.state==='trailing'?'leading':'competitive'}]:[]});
 let scenarios=null;
 if(samples.length>=8&&(opposed.length>=8||sport==='nhl'&&opposed.length===0)){
  const base=mean(samples.map(x=>x.quantity));if(!(base>0))return null;const states=stateNames.map(state=>{
   const group=samples.filter(r=>r.state===state),n=group.length,m=opposed.filter(r=>r.state===state).length,ratio=n>=3?1+clamp((mean(group.map(r=>r.quantity))/base-1)*n/(n+5),-.12,.12):1;
   return {state,ownCount:n,opponentCount:m,probability:opposed.length?(n/samples.length+m/opposed.length)/2:n/samples.length,opportunityMultiplier:ratio,events:group.map(r=>String(r.eventId))}
  });
  if(states.filter(s=>s.ownCount>=3).length>=2)scenarios={states,ownSample:samples.length,opponentSample:opposed.length,opponentEvents:opposed.map(x=>String(x.eventId)),baselineOpportunity:base,observedMix:states.reduce((n,s)=>n+s.ownCount/samples.length*s.opportunityMultiplier,0)};
 }
 // Conditional opportunity redistribution, not defender attention or a guaranteed injury replacement.
 let secondary=null;
 if(['fga','threeAtt','targets','rushAtt'].includes(mode)&&own.length>=8&&opponent.length>=8){
  const rotations=own.flatMap(r=>{const q=opportunityShares(r.players,sport,true)[mode];return q&&q.athletes[id]?[{r,...q}]:[]}),occ=new Map();
  for(const row of rotations)for(const [pid,a] of Object.entries(row.athletes)){if(!occ.has(pid))occ.set(pid,[]);occ.get(pid).push(a.share)}
  const leaders=[...occ].filter(([,xs])=>xs.length>=8).map(([pid,xs])=>({id:pid,share:mean(xs)})).sort((a,b)=>b.share-a.share||a.id.localeCompare(b.id)),primary=leaders[0];
  if(primary&&primary.id!==id&&primary.share>=.20&&(!leaders[1]||primary.share-leaders[1].share>=.025)&&(!depth||depth.some(d=>String(d.id)===primary.id))&&!reports.some(r=>(String(r.id||r.playerId||'')===primary.id||!r.id&&String(r.name||'').trim().toLowerCase()===rotations.find(x=>x.r.players.some(p=>String(p.id)===primary.id))?.r.players.find(p=>String(p.id)===primary.id)?.name?.trim().toLowerCase())&&/out|inactive|suspend|questionable|doubtful|limited|injured reserve|not active|will not play|\bir\b/i.test(String(r.status||'')))){
   const rows=rotations.filter(r=>r.athletes[primary.id]&&r.athletes[primary.id].quantity>0),groups=new Set(rows.map(r=>r.athletes[primary.id].group)),group=[...groups][0],low=rows.filter(r=>r.athletes[primary.id].share<.85*primary.share),typical=rows.filter(r=>r.athletes[primary.id].share>=primary.share);
   const allowed=opponent.filter(r=>!rows.some(x=>x.r.gameId===r.gameId)).flatMap(r=>{const a=r.defenseShares?.[mode];return a&&finite(a.groups?.[group])?[{id:r.gameId,share:a.groups[group]}]:[]});
   if(rows.length>=8&&groups.size===1&&low.length>=3&&typical.length>=3&&allowed.length>=5){
    const baseline=mean(rows.map(r=>r.athletes[id].quantity)),baseShare=mean(rows.map(r=>r.groups[group])),opponentShare=mean(allowed.map(x=>x.share)),lowMean=mean(low.map(r=>r.athletes[id].quantity)),typicalMean=mean(typical.map(r=>r.athletes[id].quantity));
    if(baseline>0&&baseShare>0&&opponentShare<baseShare*.90&&mean(rows.map(r=>r.athletes[id].share))>=.05)secondary={primaryId:primary.id,primaryGroup:group,primaryShare:primary.share,baseline,baseShare,opponentShare,lowMean,typicalMean,lowEvents:low.map(r=>String(r.r.gameId)),typicalEvents:typical.map(r=>String(r.r.gameId)),opponentEvents:allowed.map(x=>String(x.id))}
   }
  }
 }
 return scenarios||secondary?{policy:'verified-player-tactical-scenarios-v1',sport,gameId:String(fixture.id),kickoff:fixture.date,teamId:String(side.id),opponentId:String(side.opponentId),playerId:id,metric,mode,observedAt:new Date(now).toISOString(),scenarios,secondary}:null
}
// Central validation/reconstruction used by ranking, player replay and card compatibility.
function scenarioAdjustments(e,p,now){
 if(!e||e.policy!=='verified-player-tactical-scenarios-v1'||e.gameId!==String(p.gameId)||e.kickoff!==p.date||e.teamId!==String(p.teamId)||e.opponentId!==String(p.opponentId)||e.playerId!==String(p.playerId)||e.metric!==p.metric||p.sport&&e.sport!==p.sport||e.mode!==exposureMode(e.sport,p.metric)||!finite(ts(e.observedAt))||ts(e.observedAt)>now||now-ts(e.observedAt)>8*3600000||now>=ts(p.date)||p.roleEvidence?.stable!==true)return null;
 const ids=(a,n)=>Array.isArray(a)&&a.length>=n&&a.length<=12&&a.every(x=>typeof x==='string'&&x&&x!==String(p.gameId))&&new Set(a).size===a.length;
 let script=null,mix=null,secondary=null;
 const q=e.scenarios;if(q&&Number.isInteger(q.ownSample)&&q.ownSample>=8&&q.ownSample<=10&&(ids(q.opponentEvents,8)||e.sport==='nhl'&&ids(q.opponentEvents,0)&&q.opponentEvents.length===0)&&q.opponentEvents.length===q.opponentSample&&finite(q.baselineOpportunity)&&q.baselineOpportunity>0&&Array.isArray(q.states)&&q.states.length===3&&q.states.every((s,i)=>s.state===stateNames[i]&&Number.isInteger(s.ownCount)&&Number.isInteger(s.opponentCount)&&s.ownCount>=0&&s.opponentCount>=0&&ids(s.events,0)&&s.events.length===s.ownCount&&finite(s.opportunityMultiplier)&&s.opportunityMultiplier>=.88&&s.opportunityMultiplier<=1.12&&(s.ownCount>=3||s.opportunityMultiplier===1)&&finite(s.probability)&&Math.abs(s.probability-(q.opponentSample?(s.ownCount/q.ownSample+s.opponentCount/q.opponentSample)/2:s.ownCount/q.ownSample))<1e-9)&&q.states.reduce((n,s)=>n+s.ownCount,0)===q.ownSample&&q.states.reduce((n,s)=>n+s.opponentCount,0)===q.opponentSample&&new Set(q.states.flatMap(s=>s.events)).size===q.ownSample&&!q.states.some(s=>s.events.some(id=>q.opponentEvents.includes(id)))&&q.states.filter(s=>s.ownCount>=3).length>=2){
  const expected=q.states.reduce((n,s)=>n+s.probability*s.opportunityMultiplier,0),reference=q.states.reduce((n,s)=>n+s.ownCount/q.ownSample*s.opportunityMultiplier,0);
  script=clamp(expected/reference-1,-.05,.05);mix=q.states.map(s=>({state:s.state,probability:s.probability,multiplier:s.opportunityMultiplier/expected,ownCount:s.ownCount,opponentCount:s.opponentCount}));
 }
 const d=e.secondary;if(d&&d.primaryId&&d.primaryId!==String(p.playerId)&&ids(d.lowEvents,3)&&ids(d.typicalEvents,3)&&ids(d.opponentEvents,5)&&!d.lowEvents.some(x=>d.typicalEvents.includes(x)||d.opponentEvents.includes(x))&&!d.typicalEvents.some(x=>d.opponentEvents.includes(x))&&[d.baseline,d.baseShare,d.opponentShare,d.lowMean,d.typicalMean,d.primaryShare].every(finite)&&d.baseline>0&&d.baseShare>0&&d.baseShare<=1&&d.opponentShare>=0&&d.opponentShare<d.baseShare*.90&&d.primaryShare>=.20&&d.primaryShare<=1&&d.lowMean>=0&&d.typicalMean>=0){
  const reliability=Math.min(d.lowEvents.length,d.typicalEvents.length)/(Math.min(d.lowEvents.length,d.typicalEvents.length)+5);
  secondary=clamp((d.lowMean-d.typicalMean)/d.baseline*clamp(1-d.opponentShare/d.baseShare,0,.35)*reliability*.35,-.04,.04);
 }
 return mix||secondary!==null?{policy:'verified-player-tactical-scenarios-v1',script,mix,secondary,evidence:e}:null
}
function basketballTactical(fixture,side,p,metric,history,now,injuries=[],injuryVerified=false,sport='nba'){
 if(!basketball(sport))return null;
 const group=position(p.position),key=group+':'+metric,kick=ts(fixture.date);
 if(!group||!['pts','threes','reb','ast'].includes(metric)||!finite(now)||now>=kick||!injuryVerified)return null;
 const own=verifiedRows(history,side.id,fixture,now,sport),opp=verifiedRows(history,side.opponentId,fixture,now,sport),minimum=metric==='threes'?20:metric==='pts'?40:100;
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
 // Same-size shot-profile comparison: how the opponent defended the player's
 // position against recent offenses with a similar perimeter-attempt share.
 // No promise of zone/man coverage or an individual defender. The underlying
 // games are the same existing full box scores; any missing attempt counts
 // exclude the row instead of being imputed.
 const shotShare=x=>{const a=x?.fga?.total,b=x?.threeAtt?.total;return finite(a)&&finite(b)&&a>0&&b>=0&&b<=a?b/a:null};
 let shotStyle=null;
 if(comparable){
  const ownStyles=own.slice(0,10).flatMap(r=>{const share=shotShare(opportunityShares(r.players,sport));return share===null?[]:[{id:String(r.gameId),share}]});
  const ownIds=new Set(ownStyles.map(x=>x.id)),faced=opp.slice(0,10).flatMap(r=>{const share=shotShare(r.defenseShares);return share===null||ownIds.has(String(r.gameId))?[]:[{id:String(r.gameId),share,r}]});
  if(ownStyles.length>=5&&faced.length>=5){
   const share=mean(ownStyles.map(x=>x.share)),close=faced.filter(x=>Math.abs(x.share-share)<=.08),other=faced.filter(x=>Math.abs(x.share-share)>.08);
   const matched=matchedRate(rows(close.map(x=>x.r)),3,minimum/2);
   if(matched&&other.length>=2&&matched.events.every(id=>comparable.current.events.includes(id)))shotStyle={policy:'perimeter-shot-share-v1',share,band:.08,own:ownStyles,faced:faced.map(({id,share})=>({id,share})),matched};
  }
 }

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
 return {policy:sport+'-observed-matchup-v1',sport,gameId:String(fixture.id),kickoff:fixture.date,playerId:String(p.id),teamId:String(side.id),opponentId:String(side.opponentId),metric,group,observedAt:new Date(now).toISOString(),comparable,individual,absence,scenario,...(shotStyle?{shotStyle}:{})};
}
function basketballAdjustments(e,p,now,margin){
 const sport=p.sport||'nba';
 if(!basketball(sport)||!e||e.policy!==sport+'-observed-matchup-v1'||e.sport&&e.sport!==sport||e.gameId!==String(p.gameId)||e.kickoff!==p.date||e.playerId!==String(p.playerId)||e.teamId!==String(p.teamId)||e.opponentId!==String(p.opponentId)||e.metric!==p.metric||e.group!==position(p.position)||!finite(ts(e.observedAt))||ts(e.observedAt)>now||now-ts(e.observedAt)>8*3600000||now>=ts(p.date)||p.roleEvidence?.stable!==true)return null;
 const check=(r,n)=>r&&finite(r.rate)&&r.rate>=0&&finite(r.exposure)&&r.exposure>0&&Array.isArray(r.events)&&r.events.length>=n&&new Set(r.events).size===r.events.length&&!r.events.includes(String(p.gameId));
 const effect=(a,b)=>clamp((a.rate/b.rate-1)*.35*Math.min(a.events.length,b.events.length)/(Math.min(a.events.length,b.events.length)+5),-.10,.10);
 let opponent=null,script=0,used=[];
 if(check(e.comparable?.current,5)&&check(e.comparable?.reference,5)&&e.comparable.reference.rate>0){opponent=effect(e.comparable.current,e.comparable.reference);used.push('position opportunity rate')}
 if(check(e.individual?.versus,3)&&check(e.individual?.others,5)&&e.individual.others.rate>0&&!e.individual.versus.events.some(id=>e.individual.others.events.includes(id))){const x=effect(e.individual.versus,e.individual.others);opponent=opponent===null?x:.65*opponent+.35*x;used.push('player versus opponent per opportunity')}
 // The matching defensive rows overlap the generic positional sample.
 // Blend a small residual into the existing budget instead of adding a
 // separate factor on top of it.
 const style=e.shotStyle,styleRows=a=>Array.isArray(a)&&a.length>=5&&a.length<=10&&a.every(x=>typeof x?.id==='string'&&x.id&&x.id!==String(p.gameId)&&finite(x.share)&&x.share>=0&&x.share<=1)&&new Set(a.map(x=>x.id)).size===a.length;
 if(opponent!==null&&style?.policy==='perimeter-shot-share-v1'&&style.band===.08&&finite(style.share)&&styleRows(style.own)&&styleRows(style.faced)&&Math.abs(mean(style.own.map(x=>x.share))-style.share)<1e-9&&!style.own.some(x=>style.faced.some(y=>y.id===x.id))&&style.faced.filter(x=>Math.abs(x.share-style.share)>.08).length>=2&&check(style.matched,3)&&check(e.comparable?.current,5)&&check(e.comparable?.reference,5)&&e.comparable.reference.rate>0&&style.matched.exposure<=e.comparable.current.exposure&&style.matched.events.every(id=>e.comparable.current.events.includes(id)&&style.faced.some(x=>x.id===id&&Math.abs(x.share-style.share)<=.08))){
  const x=effect(style.matched,e.comparable.reference);opponent=clamp(.75*opponent+.25*x,-.10,.10);used.push('opponent defense versus similar perimeter shot share');
 }
 if(opponent!==null&&e.absence?.id&&check(e.absence.withPlayer,3)&&check(e.absence.withoutPlayer,3)&&e.absence.withPlayer.rate>0&&!e.absence.withPlayer.events.some(id=>e.absence.withoutPlayer.events.includes(id))&&check(e.comparable?.current,5)&&e.comparable.current.rate>0){
  const x=clamp(effect(e.absence.withoutPlayer,e.comparable.current),-.025,.025);opponent=clamp(opponent*.75+x*.25,-.10,.10);used.push('observed opponent rotation contrast');
 }
 const s=e.scenario;if(finite(margin)&&Math.abs(margin)>=10&&s&&finite(s.wideMinutes)&&s.wideMinutes>0&&finite(s.baselineMinutes)&&s.baselineMinutes>0&&[s.wideEvents,s.closeEvents].every(a=>Array.isArray(a)&&a.length>=3&&new Set(a).size===a.length&&!a.includes(String(p.gameId)))&&!s.wideEvents.some(id=>s.closeEvents.includes(id))){
  script=clamp((s.wideMinutes/s.baselineMinutes-1)*.35*s.wideEvents.length/(s.wideEvents.length+5),-.05,.05);used.push('observed wide-margin minutes');
 }
 return used.length?{opponent,script,used,evidence:e}:null
}
const api={sides,position,allowed,valid,historyRecord,basketballTactical,basketballAdjustments,scenarioProfile,scenarioAdjustments};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyMatchupHistory=api;
})(typeof window!=='undefined'?window:globalThis);