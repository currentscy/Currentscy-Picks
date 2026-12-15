'use strict';
// Evidence-only shared shot profiles. Never infer court coordinates or defensive assignments.
const T=require('../ai-core/tactical-intelligence.js');
const VERSION='basketball-shooting-v1',ts=Date.parse,finite=Number.isFinite,scopes=['nba','ncaab'];
const zones=['rim','short','mid','three','unknown'];
const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function pair(team,aliases){
 const rows=(team?.statistics||[]).filter(x=>[x.name,x.label,x.abbreviation,x.displayName].some(v=>aliases.includes(norm(v))));
 const values=rows.map(x=>String(x.displayValue??x.value??'').match(/^(\d+)\s*[-/]\s*(\d+)$/)).filter(Boolean).map(x=>[+x[1],+x[2]]);
 return values.length&&values.every(x=>x[0]<=x[1]&&x[1]<=200&&x.join()===values[0].join())?values[0]:null
}
function shot(p){
 if(p?.shootingPlay!==true||typeof p.scoringPlay!=='boolean')return null;
 const text=String(p.text||''),type=String(p.type?.text||''),s=type+' '+text;
 if(/free[ -]?throw/i.test(s))return null;
 const point=Number.isInteger(p.pointValue)&&[2,3].includes(p.pointValue)?p.pointValue:null,shotValue=Number.isInteger(p.shotValue)&&[2,3].includes(p.shotValue)?p.shotValue:null,scoreValue=Number.isInteger(p.scoreValue)&&[2,3].includes(p.scoreValue)?p.scoreValue:null;
 const isThree=/\b(?:3|three)[ -]?(?:point|pt)\b|\b(?:three|3)[ -]?pointer\b/i.test(s)||/threepoint/i.test(type);
 const isTwo=/\b(?:2|two)[ -]?point/i.test(s)||/layup|lay-up|dunk|tip[ -]?in|hook shot/i.test(s);
 const explicit=isThree?3:isTwo?2:null;
 // NBA generic pointValue can describe a default two-point event even when text identifies a three. Prefer explicit shot text or source shot/score value, and reject conflicts between those stronger fields.
 const known=[explicit,shotValue,scoreValue].filter(v=>v!==null);if(new Set(known).size>1)return null;
 const m=text.match(/\b(\d{1,2})(?:\s*-\s*|\s+)(?:foot|feet|ft)\b/i),distance=m&&+m[1]<=94?+m[1]:null;
 // A reported distance of at most 20 feet is inside the three-point line in both leagues. Longer unlabeled attempts remain ambiguous.
 const value=known[0]??point??(distance!==null&&distance<=20?2:null);
 const zone=value===3?'three':value===2&&distance!==null?(distance<=4?'rim':distance<=9?'short':distance<=22?'mid':'unknown'):value===2&&/layup|lay-up|dunk|tip[ -]?in/i.test(s)?'rim':'unknown';
 return {made:p.scoringPlay,value,zone,missedHeave:!p.scoringPlay&&/\bheave\b/i.test(s)}
}
// Reconcile the aggregate residual only. Do not claim an unlabeled individual miss was a three.
// If ESPN's box omits explicitly labeled missed heaves, exclude them only when ALL of the excess is explained.
function reconcile(list,fg,three,scope){
 const excess=list.length-fg[1],heaves=list.filter(x=>x.missedHeave===true);
 if(excess<0)return null;
 if(excess>0){if(scope!=='nba'||heaves.length!==excess)return null;list=list.filter(x=>!x.missedHeave)}
 if(list.length!==fg[1]||list.filter(x=>x.made).length!==fg[0])return null;
 const knownThree=list.filter(x=>x.value===3),knownTwo=list.filter(x=>x.value===2),ambiguous=list.filter(x=>x.value===null);
 const threeMade=knownThree.filter(x=>x.made).length,twoMade=knownTwo.filter(x=>x.made).length,unknownMade=ambiguous.filter(x=>x.made).length;
 const residualAttempts=three[1]-knownThree.length,residualMade=three[0]-threeMade;
 if(knownTwo.length>fg[1]-three[1]||twoMade>fg[0]-three[0]||residualAttempts<0||residualMade<0||residualMade>residualAttempts||residualMade>unknownMade||residualAttempts-residualMade>ambiguous.length-unknownMade)return null;
 const counts=Object.fromEntries(zones.map(z=>[z,{attempts:0,made:0}]));
 for(const x of list){counts[x.zone].attempts++;counts[x.zone].made+=Number(x.made)}
 counts.three.attempts+=residualAttempts;counts.three.made+=residualMade;
 counts.unknown.attempts-=residualAttempts;counts.unknown.made-=residualMade;
 if(zones.some(z=>counts[z].made<0||counts[z].attempts<counts[z].made)||counts.three.attempts!==three[1]||counts.three.made!==three[0])return null;
 return {fgAttempts:fg[1],fgMade:fg[0],threeAttempts:three[1],threeMade:three[0],zones:counts,aggregateOnlyThreeAttempts:residualAttempts,excludedExplicitMissedHeaves:excess};
}
function historical(g,summary,now,diagnostic){
 const reject=(reason,details={})=>{if(typeof diagnostic==='function')diagnostic(reason,details);return null};
 if(!scopes.includes(g.scope)||!finite(now)||ts(g.kickoff)>=now||!T.identity(g,summary,true)||!Array.isArray(summary?.plays))return reject('missing-final-play-feed');
 const ids=[T.sides(g).away.id,T.sides(g).home.id],by=new Map(),bad=new Set();
 for(const p of summary.plays){
  const v=shot(p);if(!v)continue;
  const id=String(p.id??''),team=String(p.team?.id??'');if(!id||!ids.includes(team))continue;
  const row={team,...v},prev=by.get(id);if(prev&&JSON.stringify(prev)!==JSON.stringify(row))bad.add(id);else if(!prev)by.set(id,row)
 }
 if(bad.size)return reject('conflicting-play-ids',{conflicts:bad.size});
 const teams={};
 for(const id of ids){
  const box=(summary.boxscore?.teams||[]).find(t=>String(t.team?.id)===id),fg=pair(box,['fieldgoalsmadefieldgoalsattempted','fg','fieldgoals']),three=pair(box,['threepointfieldgoalsmadethreepointfieldgoalsattempted','3pt','threepointfieldgoals']);
  if(!fg||!three||!fg[1]||three[1]>fg[1]||three[0]>fg[0])return reject('invalid-box-shooting-totals',{fg,three});
  const list=[...by.values()].filter(x=>x.team===id),threes=list.filter(x=>x.value===3),makes=list.filter(x=>x.made).length,threeMakes=threes.filter(x=>x.made).length;
  const reconciled=reconcile(list,fg,three,g.scope);
  if(!reconciled)return reject('play-box-mismatch',{expected:{attempts:fg[1],made:fg[0],threeAttempts:three[1],threeMade:three[0]},observed:{attempts:list.length,made:makes,threeAttempts:threes.length,threeMade:threeMakes,ambiguous:list.filter(x=>x.value===null).length,missedHeaves:list.filter(x=>x.missedHeave).length},plays:summary.plays.length,examples:summary.plays.filter(p=>String(p.team?.id)===id&&p.shootingPlay===true&&!/free[ -]?throw/i.test(String(p.text||''))).filter(p=>{const v=shot(p);return !v||v.value===null||v.missedHeave}).slice(0,8).map(p=>({type:p.type?.text,text:String(p.text||'').slice(0,180),pointValue:p.pointValue,scoreValue:p.scoreValue,shotValue:p.shotValue,scoringPlay:p.scoringPlay}))});
  teams[id]=reconciled;
 }
 return {id:String(g.eventId||g.gameId),scope:g.scope,kickoff:g.kickoff,observedAt:new Date(now).toISOString(),ids,version:VERSION,source:T.BASE+T.route(g.scope)+'/summary?event='+encodeURIComponent(g.eventId||g.gameId),teams};
}
function validTeam(t){
 return t&&Number.isInteger(t.fgAttempts)&&t.fgAttempts>0&&t.fgAttempts<=200&&Number.isInteger(t.fgMade)&&t.fgMade>=0&&t.fgMade<=t.fgAttempts&&zones.every(z=>Number.isInteger(t.zones?.[z]?.attempts)&&Number.isInteger(t.zones[z].made)&&t.zones[z].made>=0&&t.zones[z].attempts>=t.zones[z].made)&&zones.reduce((n,z)=>n+t.zones[z].attempts,0)===t.fgAttempts&&zones.reduce((n,z)=>n+t.zones[z].made,0)===t.fgMade&&t.zones.three.attempts===t.threeAttempts&&t.zones.three.made===t.threeMade
}
function build(g,history,now=Date.now()){
 const pair=T.sides(g),kick=ts(g.kickoff);if(!scopes.includes(g.scope)||!pair||!finite(kick)||now>=kick)return null;
 const unique=new Map(),bad=new Set();
 for(const r of history||[]){
  const start=ts(r.kickoff),at=ts(r.observedAt);
  if(r.version!==VERSION||r.scope!==g.scope||r.id===String(g.gameId)||!finite(start)||!finite(at)||start>=at||at>now||start>=kick||now-start>45*86400000||r.ids?.length!==2||r.ids[0]===r.ids[1]||r.source!==T.BASE+T.route(g.scope)+'/summary?event='+encodeURIComponent(r.id)||!r.ids.every(id=>validTeam(r.teams?.[id])))continue;
  const prev=unique.get(r.id);if(prev&&(prev.ids.join()!==r.ids.join()||ts(prev.kickoff)!==start||JSON.stringify(prev.teams)!==JSON.stringify(r.teams)))bad.add(r.id);else if(!prev)unique.set(r.id,r)
 }
 const sides={};
 for(const side of ['away','home']){
  const id=pair[side].id,rows=[...unique.values()].filter(r=>!bad.has(r.id)&&r.ids.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,5);
  if(rows.length<3)continue;
  const sum=which=>{
   const teams=rows.map(r=>r.teams[which==='for'?id:r.ids.find(x=>x!==id)]),attempts=teams.reduce((n,t)=>n+t.fgAttempts,0),out={};
   for(const z of zones){const a=teams.reduce((n,t)=>n+t.zones[z].attempts,0),m=teams.reduce((n,t)=>n+t.zones[z].made,0);out[z]={attempts:a,made:m,share:a/attempts,fgPct:a>=15?m/a:null}}
   return {attempts,classifiedShare:1-out.unknown.share,zones:out}
  };
  sides[side]={teamId:id,games:rows.length,gameIds:rows.map(r=>r.id),offense:sum('for'),allowed:sum('against')};
 }
 return Object.keys(sides).length?{version:VERSION,scope:g.scope,gameId:String(g.gameId),kickoff:g.kickoff,observedAt:new Date(now).toISOString(),sides,productionChanged:false,locationMethod:'explicit shot distance/type; residual three-point totals reconciled only in aggregate against ESPN box scores; no individual location inference'}:null
}
module.exports={VERSION,shot,reconcile,historical,build};
