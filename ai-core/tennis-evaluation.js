/* Identical receipt checks for tennis list and details. No retrospective forecasting. */
(function(root){
'use strict';
const node=typeof module!=='undefined'&&module.exports;
const M=node?require('./tennis.js'):root.CurrentscyTennis;
const D=node?require('./tennis-daily.js'):root.CurrentscyTennisDaily;
const ts=Date.parse,finite=Number.isFinite;
function receipt(g,forecasts,outcomes,now=Date.now()){
 const cs=g?.competitors||[],ids=cs.map(c=>String(c.team?.id||'')),stamp=ts(g?.date);
 if(!finite(stamp)||stamp>now||!/^tennis\/(atp|wta):\d+$/.test(g?.id)||ids.length!==2||!ids.every(Boolean)||ids[0]===ids[1]||g.sourcePath&&g.sourcePath!==g.id.split(':')[0])return null;
 const candidates=(forecasts||[]).filter(p=>p?.forecastId&&!p.competitionShadow&&!p.shadowOnly&&!p.analysisOnly&&!p.researchOnly&&p.productionEligible!==false&&[0,1].includes(p.winner)&&p.matchId===g.id&&p.target?.id===g.id&&p.target.ids?.length===2&&ids.every(id=>p.target.ids.includes(id))&&ts(p.asOf)<Math.min(stamp,p.target.stamp)&&ts(p.asOf)<=now);
 const verified=[];
 for(const p of candidates){
  const rows=(outcomes||[]).filter(o=>M.settlementMatch(p,o,now));
  if(!rows.some(o=>o.stamp===stamp))continue;
  const grade=D.settlement(p,rows,now);
  const actual=rows[0].actualWinner,pick=p.target.ids[p.winner];
  if(grade.status==='unverified'||cs.filter(c=>c.winner===true).length>1||grade.status!=='void'&&cs.some(c=>c.winner===true&&String(c.team.id)!==actual))return {status:'unverified',label:'Conflicting tennis results'};
  verified.push({status:grade.status,label:grade.label,pick:p.target.names[p.winner],pickId:pick,actual:grade.actual,actualId:actual,forecast:p,sharedSettled:true,receipt:stamp!==p.target.stamp?'Settled · start time changed':'Shared result settled'});
 }
 if(new Set(verified.map(x=>[x.status,x.pickId,x.actualId].join('|'))).size>1)return {status:'unverified',label:'Conflicting tennis records'};
 return verified.sort((a,b)=>ts(a.forecast.asOf)-ts(b.forecast.asOf))[0]||null;
}
// Sensitivity of the recorded weighted evidence, with one factor omitted at a time.
// This diagnostic never changes the pre-match selection or the learning record.
function risk(p){
 const rows=(p?.features||[]).filter(x=>finite(x.value)&&Math.abs(x.value)<=1&&finite(x.weight)&&x.weight>0);
 if(rows.length<2||![0,1].includes(p.winner)||!finite(p.coverage))return null;
 const direction=p.winner===0?1:-1,base=M.featureScore(rows)*direction;
 const removed=rows.map((_,i)=>M.featureScore(rows.filter((x,j)=>i!==j))*direction);
 const core=rows.filter(x=>!x.provisional);
 return {coverage:Math.round(p.coverage),factors:rows.length,opposing:rows.filter(x=>x.value*direction<0).length,
  stable:removed.filter(x=>x>0).length,weakest:Math.round(Math.min(...removed)*1000)/1000,aligned:base>0,
  surface:core.some(x=>x.label==='Court surface'),serve:core.some(x=>x.label==='Serve and return'),
  form:core.some(x=>x.label==='Opponent-adjusted form'),rankOpposes:rows.some(x=>x.label==='Official ranking'&&x.value*direction<0)};
}
function reason(c,started){
 if(!c)return started?'No pre-match evaluation record found.':'Waiting for the next tennis evaluation.';
 const labels={'insufficient-player-history':'fewer than 10 verified matches','coverage-below-50':'less than 50% evidence coverage','missing-surface-or-serve':'missing surface or serve data','insufficient-model-edge':'small model edge'};
 switch(c.state){
 case 'awaiting-independent-identity-anchors':return 'Player identities verified '+c.linkedPlayers+'/2. Each needs results against two distinct opponents confirmed across sources.';
 case 'insufficient-model-evidence':return 'Evaluated · pick withheld. '+(c.blockers||[]).map(x=>labels[x]||'limited evidence').join(' · ');
 case 'identity-conflict':case 'frozen-fixture-changed':return 'Player or schedule conflict. Forecast withheld.';
 case 'production-forecast-frozen':return 'Pre-match record awaiting verification.';
 case 'shadow-forecast-frozen':return 'Research only. No published pick.';
 case 'closed':return 'No pre-match evaluation was recorded before the listed start.';
 case 'source-unavailable':return 'History unavailable during the evaluation cycle.';
 default:return started?'No verified pre-match pick.':'Waiting for verified player evidence.';
 }
}
const api={receipt,risk,reason};
if(node)module.exports=api;
root.CurrentscyTennisEvaluation=api;
})(typeof window!=='undefined'?window:globalThis);
