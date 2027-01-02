'use strict';
// Numeric, prospective sports-research comparison. No odds, thresholds, model
// promotion or extra provider requests. Only compact paired forecasts/outcomes.
const VERSION='nfl-zero-opportunity-mean-v1',PAIR='same-verified-history-window-v1',ts=Date.parse,finite=Number.isFinite;
const metrics=['rushYds','recYds','receptions'];
const validValue=(metric,v)=>Number.isSafeInteger(v)&&(metric!=='receptions'||v>=0);
const key=(teamId,playerId,metric)=>JSON.stringify([String(teamId),String(playerId),metric]);
function rows(b){
 const r=b?.rosterCoverage,kick=ts(b?.kickoff),at=ts(b?.capturedAt);
 if(b?.sport!=='nfl'||b.sportsOnly!==true||b.personnelVerified!==true||!b.id||!b.gameId||!finite(at)||!finite(kick)||at>=kick||!b.awayId||!b.homeId||String(b.awayId)===String(b.homeId)||r?.policy!=='full-team-roster-coverage-v1'||r.sport!==b.sport||String(r.gameId)!==String(b.gameId)||r.capturedAt!==b.capturedAt||ts(r.kickoff)!==kick||!Array.isArray(r.teams)||r.teams.length!==2)return [];
 const sides=[String(b.awayId),String(b.homeId)],out=[];
 if(sides.some(id=>!id||r.teams.filter(t=>String(t.teamId)===id).length!==1))return [];
 for(const t of r.teams){if(t.rosterVerified!==true||!Array.isArray(t.players))continue;const counts=new Map();for(const p of t.players)counts.set(String(p.id),(counts.get(String(p.id))||0)+1);
  for(const p of t.players){if(!p.id||counts.get(String(p.id))!==1||p.rosterStatus!=='active'||p.status==='availability concern')continue;
   for(const metric of metrics){const m=p.verifiedOpportunityHistory?.[metric],v=m?.pairedMean;
    if(v?.policy!==PAIR||!Number.isSafeInteger(m.n)||m.n<8||m.n>10||!Number.isSafeInteger(m.verifiedZeros)||m.verifiedZeros<1||!Number.isSafeInteger(v.explicitN)||v.explicitN<5||v.explicitN+m.verifiedZeros!==m.n||![v.explicit,v.complete,m.mean].every(finite)||Math.abs(v.complete-v.explicit*v.explicitN/m.n)>1e-8||Math.round(v.complete*10)/10!==m.mean)continue;
    if(!validValue(metric,Math.round(v.explicit*v.explicitN))||Math.abs(v.explicit*v.explicitN-Math.round(v.explicit*v.explicitN))>1e-8)continue;
    out.push({key:key(t.teamId,p.id,metric),teamId:String(t.teamId),playerId:String(p.id),metric,n:m.n,observedN:v.explicitN,verifiedZeros:m.verifiedZeros,baseline:v.explicit,challenger:v.complete});
   }
  }
 }
 return out;
}
function grade(b,summary,parsed,now){
 const trials=rows(b),c=summary?.header?.competitions,kick=ts(b?.kickoff);
 if(!trials.length||!finite(now)||now<=kick||!Array.isArray(c)||c.length!==1||String(c[0].id)!==String(b.gameId)||ts(c[0].date)!==kick||c[0].status?.type?.completed!==true||!/^STATUS_FINAL(?:_|$)/.test(c[0].status?.type?.name||'')||!Array.isArray(parsed)||parsed.length!==2)return [];
 const teams=[{homeAway:'away',id:String(b.awayId)},{homeAway:'home',id:String(b.homeId)}];if(c[0].competitors?.length!==2||!teams.every(t=>c[0].competitors.filter(s=>s.homeAway===t.homeAway&&String(s.team?.id)===t.id).length===1&&parsed.filter(s=>String(s.teamId)===t.id).length===1))return [];
 return trials.map(t=>{const people=parsed.find(s=>String(s.teamId)===t.teamId)?.players||[],matches=people.filter(p=>String(p.id)===t.playerId),p=matches[0],actual=p?.stats?.[t.metric],at=new Date(now).toISOString();
  if(matches.length!==1)return {key:t.key,status:'unverified',observedAt:at};
  if(validValue(t.metric,actual))return {key:t.key,status:'observed',actual,source:'official-box-stat',observedAt:at};
  const section=t.metric==='rushYds'?'rushing':'receiving',z=p?.zeroOpportunityEvidence?.[section],fields=section==='rushing'?['rushAtt','rushYds']:['targets','receptions','recYds'],positive=v=>Number.isSafeInteger(v)&&v>0,active=section==='rushing'?positive(p.stats?.targets)||positive(p.stats?.passAtt):positive(p.stats?.rushAtt)||positive(p.stats?.passAtt);
  if(actual===undefined&&active&&z?.policy==='official-complete-section-v1'&&Array.isArray(z.fields)&&z.fields.length===fields.length&&fields.every(k=>z.fields.includes(k)&&!Object.hasOwn(p.stats||{},k)))return {key:t.key,status:'observed',actual:0,source:'official-complete-section-v1',observedAt:at};
  return {key:t.key,status:'unverified',observedAt:at};
 });
}
const resolved=x=>x?.status==='observed'&&finite(x.actual)&&['official-box-stat','official-complete-section-v1'].includes(x.source)&&finite(ts(x.observedAt));
function merge(old=[],next=[]){const out=old.slice();for(const x of next){if(!x?.key||next.filter(y=>y.key===x.key).length!==1)continue;const i=out.findIndex(y=>y.key===x.key);if(i<0)out.push(x);else if(!resolved(out[i])&&resolved(x))out[i]=x;}return out;}
function report(boards,results,now){
 const unique=a=>{const m=new Map(),bad=new Set();for(const x of a||[]){if(!x?.id)continue;if(m.has(x.id)&&JSON.stringify(m.get(x.id))!==JSON.stringify(x))bad.add(x.id);else m.set(x.id,x)}for(const k of bad)m.delete(k);return m;};
 const first=new Map(),bad=new Set(),rs=unique(results),groups={},coverage={captured:0,graded:0,verifiedZeroOutcomes:0};
 for(const b of unique(boards).values()){const at=ts(b.capturedAt),kick=ts(b.kickoff);if(at>now)continue;for(const t of rows(b)){const id=JSON.stringify([b.gameId,kick,t.key]),old=first.get(id);if(!old||at<old.at){first.set(id,{b,t,at,kick});bad.delete(id)}else if(at===old.at&&JSON.stringify(t)!==JSON.stringify(old.t))bad.add(id)}}
 for(const [id,{b,t,kick}] of first){if(bad.has(id))continue;coverage.captured++;const r=rs.get(b.id),at=ts(r?.observedAt),q=(r?.zeroOpportunityResults||[]).filter(x=>x.key===t.key),v=q[0],seen=ts(v?.observedAt);
  if(r?.sport!=='nfl'||String(r.gameId)!==String(b.gameId)||r.source!==`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${b.gameId}`||q.length!==1||!resolved(v)||!validValue(t.metric,v.actual)||!(kick<seen&&seen<=at&&at<=now)||v.source==='official-complete-section-v1'&&v.actual!==0)continue;
  coverage.graded++;if(v.source==='official-complete-section-v1')coverage.verifiedZeroOutcomes++;
  const games=groups[t.metric]??=new Map(),g=games.get(b.gameId)||{id:b.gameId,kickoff:kick,errors:[]};g.errors.push({baseline:Math.abs(v.actual-t.baseline),challenger:Math.abs(v.actual-t.challenger)});games.set(b.gameId,g);
 }
 const summary={};for(const [metric,games] of Object.entries(groups)){const a=[...games.values()].sort((x,y)=>x.kickoff-y.kickoff),avg=(x,k)=>x.reduce((n,g)=>n+g.errors.reduce((s,e)=>s+e[k],0)/g.errors.length,0)/x.length,stats=x=>({fixtures:x.length,observations:x.reduce((n,g)=>n+g.errors.length,0),baselineMAE:x.length?avg(x,'baseline'):null,challengerMAE:x.length?avg(x,'challenger'):null});const boundary=a[Math.floor(a.length*.6)]?.kickoff;summary[metric]={all:stats(a),earlier:stats(a.filter(g=>g.kickoff<boundary)),later:stats(a.filter(g=>g.kickoff>=boundary)),state:'research-only'};}
 return {version:VERSION,generatedAt:new Date(now).toISOString(),coverage,metrics:summary,productionChanged:false};
}
module.exports={VERSION,rows,grade,report,merge};
