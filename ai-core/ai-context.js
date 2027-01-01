/* Exact fixture-scoped, sports-only context shared by browser and Worker.
 * The archive is source-reported, not independent confirmation or a calibrated score weight. */
(function(root){'use strict';
const VERSION='ai-tactical-context-v1',ts=Date.parse,finite=Number.isFinite;
const football={pass:[0,25],rush:[0,15],yp:[0,20],third:[0,1],red:[0,1],sacks:[0,20],turnovers:[0,12],epaPlay:[-2,2],epaDropback:[-2,2],epaRush:[-2,2],secondHalfEpa:[-2,2],successRate:[0,1],qbHitRate:[0,1],pressureRate:[0,1],rpoRate:[0,1],blitzRate:[0,1],motionRate:[0,1],playActionRate:[0,1],neutralPassRate:[0,1]};
const basketball={efg:[0,1.5],ortg:[0,200],pace:[30,180],three:[0,100],orb:[0,40],to:[0,40],ft:[0,80]};
const ranges={nfl:football,ncaa:football,nba:basketball,ncaab:basketball,nhl:{shots:[0,80],pp:[0,1],fo:[0,100],give:[0,80],blocks:[0,80]},mlb:{hits:[0,40],walks:[0,30],hr:[0,15],errors:[0,15],runs:[0,40]},soccer:{xg:[0,10],sot:[0,30],shots:[0,60],corners:[0,30],poss:[0,100],ppda:[0,100],counter:[0,30],counterShots:[0,30],setxg:[0,10],setPieceXg:[0,10],pressures:[0,300]}};
const vals=['away','home','awayAgainst','homeAgainst'],sides=['away','home'],id=x=>/^\d{1,15}$/.test(String(x??''))?String(x):null;
const within=(x,r)=>finite(x)&&x>=r[0]&&x<=r[1],integer=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b,round=x=>Math.round(x*10000)/10000;
const name=x=>typeof x==='string'&&x.trim().length&&x.length<=80&&!/[<>{}\[\]\u0000-\u001f]/.test(x)?x.trim():null;
const distinct=(rows,key)=>rows.filter(x=>rows.filter(y=>y?.[key]===x?.[key]).length===1);
function scopeValid(scope,sport){return sport==='soccer'?typeof scope==='string'&&/^soccer:[a-z0-9]+(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)+$/.test(scope):scope===sport&&Object.hasOwn(ranges,sport)}
function validContext(c,e,now=Date.now()){
 const sport=e?.sport,scope=e?.scope||sport,away=id(e?.teams?.away?.id),home=id(e?.teams?.home?.id),kick=ts(e?.kickoff),at=ts(c?.capturedAt);
 if(!c||c.version!==VERSION||!scopeValid(scope,sport)||c.scope!==scope||!id(c.gameId)||String(c.gameId)!==String(e.gameId)||!away||!home||away===home||c.awayId!==away||c.homeId!==home||!finite(kick)||kick<=now||ts(c.kickoff)!==kick||!finite(at)||at>now||at>=kick||now-at>72*3600000)return null;
 const result={version:VERSION,scope,gameId:String(c.gameId),kickoff:new Date(kick).toISOString(),capturedAt:new Date(at).toISOString(),awayId:away,homeId:home,metrics:[]};
 const rows=Array.isArray(c.metrics)?c.metrics.slice(0,64):[];
 result.metrics=distinct(rows,'key').flatMap(x=>{
  const r=Object.hasOwn(ranges[sport],x?.key)?ranges[sport][x.key]:null;
  if(!r||!vals.every(k=>within(x[k],r))||!Array.isArray(x.sample)||x.sample.length!==2||!x.sample.every(n=>integer(n,3,40)))return [];
  return [{key:x.key,...Object.fromEntries(vals.map(k=>[k,round(x[k])])),sample:x.sample}];
 });
 const stamp=(v,hours)=>finite(ts(v))&&ts(v)<=at&&now-ts(v)<=hours*3600000;
 const person=c.personnel;
 if(person&&stamp(person.observedAt,36)){
  const p={observedAt:person.observedAt,status:'source-reported; not independently confirmed'};
  for(const side of sides){
   const x=person[side],team=side==='away'?away:home;if(!x||x.teamId!==team)continue;
   const injuryRows=Array.isArray(x.injuries)?x.injuries.slice(0,30):[];
   const injuries=distinct(injuryRows,'id').flatMap(y=>id(y?.id)&&name(y.name)&&/^(out|inactive|injured reserve|questionable|doubtful|limited|probable|day.to.day)$/i.test(y.status)?[{id:id(y.id),name:name(y.name),status:y.status.toLowerCase()}]:[]).slice(0,8);
   if(x.injuryReportPresent===true&&injuries.length)p[side]={teamId:team,injuryReportPresent:true,injuries};
  }
  if(p.away||p.home)result.personnel=p;
 }
 if(sport==='nfl'&&c.reportedQb){const q={};for(const side of sides){const x=c.reportedQb[side];if(x&&id(x.id)&&name(x.name)&&stamp(x.observedAt,48)&&x.depthStatus==='reported QB1; not confirmed starter')q[side]={id:id(x.id),name:name(x.name),observedAt:x.observedAt,depthStatus:x.depthStatus,availabilityConcern:x.availabilityConcern===true,...(integer(x.n,3,40)&&within(x.ypa,[0,25])?{n:x.n,ypa:round(x.ypa)}:{})}}if(q.away||q.home)result.reportedQb=q}
 if(sport==='soccer'&&c.lineups){const l={};for(const side of sides){const x=c.lineups[side];if(!x||!stamp(x.observedAt,36)||x.status!=='source-reported XI'||!Array.isArray(x.players)||x.players.length!==11||!x.players.every(p=>id(p?.id)&&name(p.name))||new Set(x.players.map(p=>id(p.id))).size!==11)continue;l[side]={observedAt:x.observedAt,status:x.status,formation:/^\d(?:-\d){2,4}$/.test(x.formation||'')?x.formation:null,players:x.players.map(p=>({id:id(p.id),name:name(p.name)}))}}
  if(l.away&&l.home&&!l.away.players.some(p=>l.home.players.some(q=>q.id===p.id)))result.lineups=l}
 if(sport==='nba'&&c.shotZones&&stamp(c.shotZones.observedAt,72)){
  const z={observedAt:c.shotZones.observedAt};for(const side of sides){const x=c.shotZones[side],team=side==='away'?away:home,opp=side==='away'?home:away;if(!x||x.teamId!==team||x.opponentId!==opp)continue;
   const zones=distinct(Array.isArray(x.shotMatchups)?x.shotMatchups.slice(0,12):[],'zone').flatMap(y=>['rim','short','mid','three'].includes(y?.zone)&&['ownFgPct','opponentAllowedFgPct','ownAttemptShare'].every(k=>within(y[k],[0,1]))&&['ownAttempts','opponentAttempts'].every(k=>integer(y[k],15,4000))&&['ownGames','opponentGames'].every(k=>integer(y[k],3,40))?[{zone:y.zone,ownFgPct:round(y.ownFgPct),opponentAllowedFgPct:round(y.opponentAllowedFgPct),ownAttemptShare:round(y.ownAttemptShare),ownAttempts:y.ownAttempts,opponentAttempts:y.opponentAttempts,ownGames:y.ownGames,opponentGames:y.opponentGames}]:[]);
   if(zones.length)z[side]={teamId:team,opponentId:opp,shotMatchups:zones};
  }if(z.away||z.home)result.shotZones=z;
 }
 return result.metrics.length||result.personnel||result.reportedQb||result.lineups||result.shotZones?result:null;
}
function fromPacket(p,e,now=Date.now()){
 if(!p||p.schemaVersion!==1||!/^tactical-v4\.3\.0$/.test(p.version)||p.productionChanged!==false||p.sides?.length!==2)return null;
 const a=p.sides.find(x=>x.side==='away'),h=p.sides.find(x=>x.side==='home'),b=p.basketballLineupContext;
 const zones=b?.version==='basketball-lineup-context-v1'&&b.productionChanged===false&&b.scope===p.scope&&String(b.gameId)===String(p.gameId)&&ts(b.kickoff)===ts(p.kickoff)?{observedAt:b.observedAt,...b.sides}:null;
 const personnel=p.personnel&&{observedAt:p.personnel.observedAt,...p.personnel.sides};
 return validContext({version:VERSION,scope:p.scope,gameId:p.gameId,kickoff:p.kickoff,capturedAt:p.capturedAt,awayId:id(a?.id),homeId:id(h?.id),metrics:p.metrics,personnel,reportedQb:p.reportedQb,lineups:p.sourceLineups,shotZones:zones},e,now);
}
function signature(v){return JSON.stringify(v,(k,x)=>k==='capturedAt'||k==='observedAt'?undefined:x)}
const api={VERSION,fromPacket,validContext,signature};root.CurrentscyAIContext=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
