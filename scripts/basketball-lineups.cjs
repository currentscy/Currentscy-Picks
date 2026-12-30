'use strict';
// Historical NBA units reconstructed from explicit ESPN starters, substitution text and score chronology.
// No possession estimates or future lineup claims.
const T=require('../ai-core/tactical-intelligence.js'),B=require('../dashboard/basketball-picks.js'),C=require('./basketball-coaching.cjs');
const VERSION='nba-lineups-v1',ts=Date.parse,finite=Number.isFinite;
const score=x=>(typeof x==='number'&&Number.isInteger(x)||typeof x==='string'&&/^\d+$/.test(x))&&+x>=0&&+x<=250?+x:null;
const norm=x=>String(x||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
function historical(g,summary,now,diagnostic){
 const reject=(reason,details)=>{if(typeof diagnostic==='function')diagnostic(reason,details);return null};
 if(g.scope!=='nba'||!finite(now)||!finite(ts(g.kickoff))||ts(g.kickoff)>=now)return reject('invalid-time');
 const c=T.identity(g,summary,true),pair=T.sides(g);if(!c||!pair||!Array.isArray(summary?.plays))return reject('missing-final');
 const ids=[pair.away.id,pair.home.id],finals=ids.map(id=>score(c.competitors.find(x=>String(x.team?.id||x.id)===id)?.score));
 if(finals.some(x=>x===null)||finals[0]===finals[1])return reject('invalid-final-score');
 const groups=ids.map(id=>(summary.boxscore?.players||[]).filter(x=>String(x.team?.id)===id).flatMap(x=>x.statistics||[]));
 // Use the existing basketball box parser for final minutes and independently preserve explicit starter flags.
 // Generic roster active status is not proof of whether a player played in a completed game.
 const roster=ids.map((id,i)=>{
  const flags=new Map(),conflicts=new Set();
  for(const q of groups[i])for(const p of q.athletes||[]){const key=String(p.athlete?.id||'');if(!key||typeof p.starter!=='boolean')continue;if(flags.has(key)&&flags.get(key)!==p.starter)conflicts.add(key);else flags.set(key,p.starter)}
  return B.parseBox(summary,id).filter(p=>finite(p.stats?.minutes)&&p.stats.minutes>0).map(p=>({id:p.id,name:p.name,starter:conflicts.has(p.id)?null:flags.get(p.id)??null,metrics:{minutes:p.stats.minutes}}));
 });
 // Explicit provider starter-group labels are acceptable; array order or five highest minutes are not.
 const active=roster.map((rows,i)=>{
  const flags=new Set(rows.filter(p=>p.starter===true).map(p=>p.id)),labeled=new Set(groups[i].filter(q=>[q.name,q.type,q.displayName].some(k=>/^(starters|starting five|starting lineup|starting 5)$/i.test(String(k||'').trim()))).flatMap(q=>(q.athletes||[]).map(p=>String(p.athlete?.id||''))).filter(Boolean));
  if(labeled.size===5&&[...labeled].every(id=>rows.some(p=>p.id===id&&p.starter!==false))&&[...flags].every(id=>labeled.has(id)))return labeled;
  return flags
 });
 if(active.some(x=>x.size!==5)||roster.some(rows=>rows.length<5||rows.length>20||new Set(rows.map(p=>p.id)).size!==rows.length))return reject('missing-starters',{counts:active.map(x=>x.size),groups:groups.map(a=>a.map(q=>({name:q.name,type:q.type,displayName:q.displayName,athletes:q.athletes?.length,explicitStarters:(q.athletes||[]).filter(p=>p.starter===true).length,explicitBench:(q.athletes||[]).filter(p=>p.starter===false).length}))) });
 const names=roster.map(rows=>{const m=new Map();for(const p of rows){const k=norm(p.name);if(!k)continue;if(m.has(k))m.set(k,null);else m.set(k,p.id)}return m});
 const units=ids.map(()=>new Map()),minutes=ids.map(()=>new Map()),stints=active.map(a=>new Map([...a].map(id=>[id,1]))),seen=new Map(),periods=new Set();
 let elapsed=0,prior=[0,0],last=null;
 const unit=i=>{const key=[...active[i]].sort().join('|');if(!units[i].has(key))units[i].set(key,{players:[...active[i]].sort().map(id=>({id,name:roster[i].find(p=>p.id===id).name})),seconds:0,points:0,oppPoints:0});return units[i].get(key)};
 for(const p of summary.plays){
  const k=String(p.id??''),clock=C.clock(p,'nba');if(!clock)continue;
  if(!k)return reject('missing-play-id');
  const signature=JSON.stringify([p.period?.number,p.clock?.displayValue,p.team?.id,p.type?.text,p.text,p.awayScore,p.homeScore]);
  if(seen.has(k)){if(seen.get(k)!==signature)return reject('conflicting-play-id');continue}seen.set(k,signature);
  const current=[score(p.awayScore),score(p.homeScore)];
  if(current.some(x=>x===null)||clock.elapsed<elapsed)return reject('invalid-score-clock');
  const delta=current.map((x,i)=>x-prior[i]);if(delta.some(x=>x<0||x>4)||delta[0]>0&&delta[1]>0)return reject('score-discontinuity');
  const dt=clock.elapsed-elapsed;
  for(let i=0;i<2;i++){const u=unit(i);u.seconds+=dt;u.points+=delta[i];u.oppPoints+=delta[1-i];for(const id of active[i])minutes[i].set(id,(minutes[i].get(id)||0)+dt)}
  const type=String(p.type?.text||''),text=String(p.text||'');
  if(/substitution/i.test(type)){
   const i=ids.indexOf(String(p.team?.id??'')),m=text.match(/^(.+?)\s+(?:enters the game for|enters for|checks in for|substitutes for|comes in for)\s+(.+?)\.?$/i);
   if(i<0||!m||delta.some(x=>x!==0))return reject('unresolved-substitution');
   const incoming=names[i].get(norm(m[1])),outgoing=names[i].get(norm(m[2]));
   if(!incoming||!outgoing||incoming===outgoing||active[i].has(incoming)||!active[i].has(outgoing))return reject('substitution-state-conflict');
   active[i].delete(outgoing);active[i].add(incoming);stints[i].set(incoming,(stints[i].get(incoming)||0)+1);
  }
  elapsed=clock.elapsed;prior=current;periods.add(clock.period);last=clock;
 }
 if(!last||last.period<4||last.remaining!==0||prior.join()!==finals.join()||!Array.from({length:last.period},(_,i)=>i+1).every(i=>periods.has(i)))return reject('incomplete-final');
 const teams={};
 for(let i=0;i<2;i++){
  // ESPN often rounds individual box minutes to whole minutes; tolerate up to one minute per player.
  if(roster[i].some(p=>!finite(p.metrics?.minutes)||Math.abs((minutes[i].get(p.id)||0)/60-p.metrics.minutes)>1))return reject('player-minute-mismatch');
  const rows=[...units[i].values()];
  if(rows.some(x=>x.seconds===0&&(x.points||x.oppPoints))||Math.abs(rows.reduce((n,x)=>n+x.seconds,0)-elapsed)>1e-6||rows.reduce((n,x)=>n+x.points,0)!==finals[i]||rows.reduce((n,x)=>n+x.oppPoints,0)!==finals[1-i])return reject('unit-total-mismatch');
  teams[ids[i]]={durationSeconds:elapsed,units:rows.filter(x=>x.seconds>0),players:roster[i].map(p=>({id:p.id,name:p.name,seconds:minutes[i].get(p.id)||0,stints:stints[i].get(p.id)||0})).filter(p=>p.seconds>0)}
 }
 return {version:VERSION,id:String(g.eventId||g.gameId),scope:'nba',kickoff:g.kickoff,observedAt:new Date(now).toISOString(),ids,source:T.BASE+T.route('nba')+'/summary?event='+encodeURIComponent(g.eventId||g.gameId),teams};
}
function build(g,history,now=Date.now()){
 const pair=T.sides(g),kick=ts(g.kickoff);if(g.scope!=='nba'||!pair||!finite(kick)||!finite(now)||now>=kick)return null;
 const unique=new Map(),bad=new Set();
 for(const r of history||[]){
  const start=ts(r.kickoff),at=ts(r.observedAt);if(r.version!==VERSION||r.scope!=='nba'||r.id===String(g.gameId)||!finite(start)||!finite(at)||start>=at||at>now||start>=kick||now-start>45*86400000||r.ids?.length!==2||r.ids[0]===r.ids[1]||r.source!==T.BASE+T.route('nba')+'/summary?event='+encodeURIComponent(r.id))continue;
  const prev=unique.get(r.id);if(prev&&JSON.stringify(prev.teams)!==JSON.stringify(r.teams))bad.add(r.id);else if(!prev)unique.set(r.id,r);
 }
 const sides={};
 for(const side of ['away','home']){
  const id=pair[side].id,rows=[...unique.values()].filter(r=>!bad.has(r.id)&&r.ids.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,5),units=new Map(),players=new Map(),used=[];
  for(const r of rows){const t=r.teams?.[id];if(!t||!finite(t.durationSeconds)||t.durationSeconds<2880||t.durationSeconds>5880||!Array.isArray(t.units))continue;
   const keys=new Set(),valid=t.units.every(x=>{const k=x.players?.map(p=>p.id).sort().join('|');if(!k||x.players.length!==5||new Set(x.players.map(p=>p.id)).size!==5||x.players.some(p=>!p.id||typeof p.name!=='string')||keys.has(k)||!finite(x.seconds)||x.seconds<=0||!Number.isInteger(x.points)||x.points<0||!Number.isInteger(x.oppPoints)||x.oppPoints<0)return false;keys.add(k);return true});
   if(!valid||Math.abs(t.units.reduce((n,x)=>n+x.seconds,0)-t.durationSeconds)>1e-6)continue;
   used.push(r.id);for(const p of t.players||[]){if(!p.id||typeof p.name!=='string'||!finite(p.seconds)||p.seconds<=0||p.seconds>t.durationSeconds||!Number.isInteger(p.stints)||p.stints<1)continue;const total=t.units.filter(x=>x.players.some(y=>y.id===p.id)).reduce((n,x)=>n+x.seconds,0);if(Math.abs(total-p.seconds)>1e-6)continue;const v=players.get(p.id)||{id:p.id,name:p.name,games:0,seconds:0,stints:0};v.games++;v.seconds+=p.seconds;v.stints+=p.stints;players.set(p.id,v)}for(const x of t.units){const key=x.players.map(p=>p.id).sort().join('|'),u=units.get(key)||{players:x.players,games:0,seconds:0,points:0,oppPoints:0};u.games++;u.seconds+=x.seconds;u.points+=x.points;u.oppPoints+=x.oppPoints;units.set(key,u)}
  }
  const lineups=[...units.values()].filter(x=>x.games>=2&&x.seconds>=600).sort((a,b)=>b.seconds-a.seconds).slice(0,5).map(u=>({...u,pointsPer48:2880*u.points/u.seconds,allowedPer48:2880*u.oppPoints/u.seconds,netPer48:2880*(u.points-u.oppPoints)/u.seconds}));
  if(used.length)sides[side]={teamId:id,games:used.length,gameIds:used,lineups,players:[...players.values()].sort((a,b)=>b.seconds/b.games-a.seconds/a.games).slice(0,12).map(p=>({...p,meanMinutes:p.seconds/p.games/60,meanStints:p.stints/p.games}))};
 }
 return Object.keys(sides).length?{version:VERSION,scope:'nba',gameId:String(g.gameId),kickoff:g.kickoff,observedAt:new Date(now).toISOString(),sides,productionChanged:false}:null
}
module.exports={VERSION,historical,build};
