'use strict';
// One frozen, sports-only observation per physical fixture/metric/direction/band.
// Use the existing chronological and prospective calibrator; never select a row
// after observing the final, nor promote a compact ladder to an intelligence star.
const C=require('../ai-core/probability-calibration.js'),I=require('../ai-core/player-intelligence-v647.js'),S=require('../ai-core/sharp-money-v2.js'),V=require('../dashboard/matchup-board.js'),A=require('../dashboard/market-access.js'),G=require('./matchup-grade-reconcile.cjs');
const ts=Date.parse,finite=Number.isFinite,source='https://site.api.espn.com/apis/site/v2/sports/',routes={nfl:'football/nfl',nba:'basketball/nba'},VERSION='script-ladder-calibration-v1';
const band=p=>p>=.95?'conservative':p>=.85&&p<=.90?'moderate':p>=.8&&p<.85?'aggressive':null;
function distinct(rows){const m=new Map(),bad=new Set();for(const r of rows||[]){if(!r?.id)continue;if(m.has(r.id)&&JSON.stringify(m.get(r.id))!==JSON.stringify(r))bad.add(r.id);else m.set(r.id,r)}for(const id of bad)m.delete(id);return m;}
function frozenRows(b){const t=b.scriptTiers,teams=new Map(),rows=new Map(),bad=new Set();
 const identityRows=[...(t.evaluatedGroups||[]),...t.tiers.flatMap(tier=>[...tier.legs,...(tier.reserves||[])].map(p=>[p.teamId,p.playerId,p.metric]))];
 for(const [team,id,metric] of identityRows){const k=JSON.stringify([id,metric]);if(!teams.has(k))teams.set(k,new Set());teams.get(k).add(team);}
 for(const [,playerId,metric,encoded] of t.displayLadder||[]){const ids=teams.get(JSON.stringify([playerId,metric]));if(ids?.size!==1)continue;const teamId=[...ids][0];
  for(const entry of encoded.split('~')){const [line,d,p]=entry.split('.').map(v=>parseInt(v,36)),probability=p/10000,tier=band(probability),direction=d===1?'under':'over';
   if(!tier||probability<=0||probability>=1||!Number.isSafeInteger(line)||line<1||!I.METRICS[b.sport]?.[metric])continue;
   const key=[b.gameId,playerId,metric,line,direction].join(':'),row={key,teamId,playerId,metric,line,direction,p:probability,tier};
   if(rows.has(key)&&JSON.stringify(rows.get(key))!==JSON.stringify(row))bad.add(key);else rows.set(key,row);
  }
 }
 return [...rows].filter(([k])=>!bad.has(k)).map(([,r])=>r);
}
function validFrozen(b,now){
 const at=ts(b?.capturedAt),kick=ts(b?.kickoff),t=b?.scriptTiers,g={id:b?.gameId,date:b?.kickoff,competitors:['away','home'].map(homeAway=>({homeAway,team:{id:b?.[homeAway+'Id']}}))};
 return !!(routes[b?.sport]&&b.sportsOnly===true&&b.personnelVerified===true&&b.intelligenceVersion===I.VERSION&&A.eligibleForLearning(b)&&finite(at)&&finite(kick)&&at<kick&&at<=now&&ts(t?.capturedAt)===at&&V.valid(b,b.sport,g,at)&&S.validScriptTiers(t,b.scriptContext,at)&&t.policy===S.RANKED_SCRIPT_POLICY);
}
function selections(boards,now){const first=new Map(),bad=new Set();
 for(const b of distinct(boards).values()){if(!validFrozen(b,now))continue;const at=ts(b.capturedAt),kick=ts(b.kickoff),t=b.scriptTiers;
  const game=[b.sport,b.gameId,kick].join('|'),within=new Map();
  // Selection is deterministic across all players, chosen without grades or market.
  for(const p of frozenRows(b).sort((x,y)=>x.key.localeCompare(y.key))){const group=[b.sport,b.modelVersion,b.intelligenceVersion,t.policy,p.metric,p.direction,p.tier].join('|');if(!within.has(group))within.set(group,p);}
  for(const [group,p] of within){const k=game+'|'+group,old=first.get(k);if(!old||at<old.captured){first.set(k,{b,p,game,group,captured:at,kickoff:kick});bad.delete(k)}else if(at===old.captured&&(b.id!==old.b.id||JSON.stringify(old.p)!==JSON.stringify(p)))bad.add(k);}
 }
 return [...first].filter(([k])=>!bad.has(k)).map(([,r])=>r);
}
function grade(s,r,now){const {b,p,kickoff}=s,end=ts(r?.observedAt);if(!r||r.id!==b.id||r.sport!==b.sport||r.gameId!==b.gameId||r.source!==source+routes[b.sport]+'/summary?event='+b.gameId||!A.eligibleForLearning(r)||!finite(end)||end<=kickoff||end>now)return null;
 const eligible=G.scriptGradeRows(b).filter(q=>q.playerId===p.playerId&&q.teamId===p.teamId&&q.metric===p.metric),values=[];
 for(const row of eligible){const grades=(r.scriptTierResults||[]).filter(q=>q.key===row.key);if(grades.length>1)return null;if(!grades.length)continue;const q=grades[0],obs=ts(q.observedAt);
  if(!G.resolved(q))continue;if(!A.eligibleForLearning(q)||!I.validValue(p.metric,q.actual)||obs<=kickoff||obs>end||q.status!==((row.direction==='under'?q.actual<row.line:q.actual>=row.line)?'hit':'miss'))return null;
  values.push({actual:q.actual,observed:obs});
 }
 if(!values.length||new Set(values.map(q=>q.actual)).size!==1)return null;
 return {id:s.game+'|'+s.group,game:s.game,kickoff,captured:s.captured,observed:Math.max(...values.map(q=>q.observed)),p:p.p,raw:p.p,x:p.p,y:Number(p.direction==='under'?values[0].actual<p.line:values[0].actual>=p.line)};
}
// Grade the actual frozen model-only 10/5/3 tiers, not hypothetical ladder
// alternatives or the later authorized-odds display. Descriptive only.
function tierBoardScores(boards,rs,now){
 const first=new Map(),bad=new Set(),groups={};
 for(const b of [...distinct(boards).values()].filter(b=>validFrozen(b,now)).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||a.id.localeCompare(b.id))){
  const k=[b.sport,b.gameId,ts(b.kickoff),b.modelVersion,b.scriptTiers.policy].join('|'),old=first.get(k);
  if(!old)first.set(k,b);else if(ts(old.capturedAt)===ts(b.capturedAt)&&JSON.stringify(old.scriptTiers.tiers)!==JSON.stringify(b.scriptTiers.tiers))bad.add(k);
 }
 for(const [k,b] of first){if(bad.has(k))continue;
  const kick=ts(b.kickoff),r=rs.get(b.id),end=ts(r?.observedAt),verified=r&&r.sport===b.sport&&r.gameId===b.gameId&&r.source===source+routes[b.sport]+'/summary?event='+b.gameId&&A.eligibleForLearning(r)&&finite(end)&&end>kick&&end<=now;
  for(const tier of b.scriptTiers.tiers){
   const legs=tier.legs,group=[b.sport,b.modelVersion,b.scriptTiers.policy,tier.id,legs.length].join('|'),x=groups[group]??={sport:b.sport,tier:tier.id,target:tier.target,legCount:legs.length,boards:0,gradedLegs:0,hitLegs:0,settledBoards:0,perfectBoards:0,pendingBoards:0,emptyBoards:0};
   x.boards++;if(!legs.length){x.emptyBoards++;continue;}
   let graded=0,hits=0;
   for(const p of legs){const matches=verified?(r.scriptTierResults||[]).filter(q=>q.key===p.key):[],q=matches[0],at=ts(q?.observedAt);
    if(matches.length!==1||!G.resolved(q)||!A.eligibleForLearning(q)||!I.validValue(p.metric,q.actual)||!finite(at)||at<=kick||at>end||q.status!==((p.direction==='under'?q.actual<p.line:q.actual>=p.line)?'hit':'miss'))continue;
    graded++;hits+=Number(q.status==='hit');
   }
   x.gradedLegs+=graded;x.hitLegs+=hits;if(graded===legs.length){x.settledBoards++;x.perfectBoards+=Number(hits===legs.length);}else x.pendingBoards++;
  }
 }
 for(const x of Object.values(groups)){x.legHitRate=x.gradedLegs?x.hitLegs/x.gradedLegs:null;x.allLegHitRate=x.settledBoards?x.perfectBoards/x.settledBoards:null;}
 return {scope:'Actual first frozen sports-only model tiers, not later authorized-price display or reconstructed alternatives; no joint probability claim.',groups};
}
function build(boards,results,now,prior){const rs=distinct(results),chosen=selections(boards,now),groups=new Map();for(const s of chosen){if(!groups.has(s.group))groups.set(s.group,{captures:0,rows:[]});const g=groups.get(s.group);g.captures++;const r=grade(s,rs.get(s.b.id),now);if(r)g.rows.push(r);}
 const report={};for(const [key,g] of groups){const rows=g.rows.sort((a,b)=>a.kickoff-b.kickoff||a.id.localeCompare(b.id)).slice(-500),last=prior?.version===VERSION?prior.groups?.[key]?.calibration:undefined;
  report[key]={captures:g.captures,settled:g.rows.length,raw:C.metrics(rows),calibration:C.step(key,rows,last,now)};
 }
 return {version:VERSION,generatedAt:new Date(now).toISOString(),scope:'Frozen sports-only compact ladder; one pregame-selected sample per fixture, metric, direction and band; independent forward validation, no change to published probabilities',captures:chosen.length,settled:[...groups.values()].reduce((n,g)=>n+g.rows.length,0),tierBoardScores:tierBoardScores(boards,rs,now),groups:report};}
module.exports={VERSION,band,frozenRows,selections,grade,tierBoardScores,build};
