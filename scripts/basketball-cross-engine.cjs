'use strict';
// Prospective fixed challengers, joined to immutable board selections without reranking them.
const T=require('../ai-core/tactical-intelligence.js'),I=require('./basketball-lineup-context.cjs'),A=require('./basketball-accuracy.cjs');
const VERSION='basketball-cross-engine-v1',ts=Date.parse,finite=Number.isFinite,scopes=['nba','ncaab'],kinds=['matchup','top','upset'];
const sign=x=>x>0?1:x<0?-1:0;
const ROTATION_VERSION='basketball-cross-engine-v2',ROTATION_POLICY='rotation-reliability-v2';
// League-specific exposure, unique five-player units and conservative
// shrinkage toward zero. Historical rotation performance, not a claim
// that these lineups are confirmed for the upcoming game.
function rotationResidual(g,p,context){
 const src=g.scope==='nba'?p.nbaLineups:p.rotationEvidence,basis=g.scope==='nba'?'per48':'per100';
 const summarize=side=>{
  const v=context.sides[side],raw=src?.sides?.[side];
  if(!v||!raw||!Number.isInteger(raw.games)||raw.games<3||raw.games>5||!Array.isArray(raw.gameIds)||raw.gameIds.length!==raw.games||new Set(raw.gameIds.map(String)).size!==raw.games||raw.gameIds.map(String).includes(String(g.gameId)))return null;
  const keys=new Set(),rows=v.lineups||[];
  if(!rows.length||rows.some(x=>{const k=x.players.map(y=>String(y.id)).sort().join('|');if(keys.has(k)||x.games>raw.games||x.basis!==basis)return true;keys.add(k);return false}))return null;
  const seconds=rows.reduce((n,x)=>n+x.seconds,0);
  if(seconds<1200||seconds>raw.games*(g.scope==='nba'?5880:5400))return null;
  let net,exposure;
  if(g.scope==='nba'){
   net=rows.reduce((n,x)=>n+x.net*x.seconds,0)/seconds;exposure=seconds/2880;
  }else{
   const poss=rows.reduce((n,x)=>n+x.possessions,0),opp=rows.reduce((n,x)=>n+x.oppPossessions,0);
   if(!finite(poss)||!finite(opp)||Math.min(poss,opp)<50)return null;
   net=rows.reduce((n,x)=>n+x.offense*x.possessions,0)/poss-rows.reduce((n,x)=>n+x.defense*x.oppPossessions,0)/opp;exposure=Math.min(poss,opp)/70;
  }
  if(!finite(net)||Math.abs(net)>100||!finite(exposure)||exposure<=0)return null;
  const reliability=exposure/(exposure+2)*raw.games/(raw.games+3);
  return {net,adjustedNet:net*reliability,reliability,exposure,seconds,games:raw.games,units:rows.length};
 };
 const away=summarize('away'),home=summarize('home');
 return away&&home?{edge:away.adjustedNet-home.adjustedNet,away,home,basis}:null;
}
function capture(g,p,now,revision=ROTATION_VERSION){
 if(!scopes.includes(g.scope)||!T.valid(p,g,now)||now!==ts(p.capturedAt)||now>=ts(g.kickoff))return null;
 const context=I.build(g,p,now),pair=T.sides(g),a=context?.sides.away,h=context?.sides.home;if(!a||!h)return null;
 const variants=[],add=(policy,edge,threshold,details)=>{if(!finite(edge)||Math.abs(edge)<threshold)return;const side=edge>0?'away':'home';variants.push({policy,edge,side,winnerId:pair[side].id,details})};
 const shot=A.candidate(g,p,now);if(shot)add('shooting-v1',shot.edge,.025,{commonZones:shot.commonZones});
 const unit=v=>{const rows=v.lineups.filter(x=>x.basis===(g.scope==='nba'?'per48':'per100')&&finite(x.net)&&finite(x.seconds)&&x.seconds>0&&x.games>=2);const seconds=rows.reduce((n,x)=>n+x.seconds,0);return seconds>=1200&&rows.length?{net:rows.reduce((n,x)=>n+x.net*x.seconds,0)/seconds,seconds,units:rows.length}:null};
 const au=unit(a),hu=unit(h);
 if(au&&hu)add('historical-lineup-net-v1',au.net-hu.net,3,{away:au,home:hu,basis:g.scope==='nba'?'per48':'per100'});
 if(a.opponentDefense?.games>=3&&h.opponentDefense?.games>=3)add('team-defense-v1',a.opponentDefense.value-h.opponentDefense.value,3,{awayAllowed:h.opponentDefense.value,homeAllowed:a.opponentDefense.value});
 // Fixed agreement rule, no fitting on the evaluated outcomes or cross-league scale blending.
 if(variants.length>=2&&variants.every(x=>sign(x.edge)===sign(variants[0].edge)))add('tactical-agreement-v1',sign(variants[0].edge),1,{policies:variants.map(x=>x.policy)});
 // Keep the original four-way cohort reproducible; the new candidate
 // has its own policy and must accumulate independent selection-time evidence.
 const rotation=revision===ROTATION_VERSION?rotationResidual(g,p,context):null;
 if(rotation)add(ROTATION_POLICY,rotation.edge,2,{away:rotation.away,home:rotation.home,basis:rotation.basis});
 if(!variants.length)return null;
 return {version:variants.some(x=>x.policy===ROTATION_POLICY)?ROTATION_VERSION:VERSION,scope:g.scope,gameId:String(g.gameId),kickoff:g.kickoff,capturedAt:p.capturedAt,variants,rotationContext:{away:a.coverage.bench&&a.coverage.workload,home:h.coverage.bench&&h.coverage.workload},productionChanged:false,calibrated:false};
}
const fixtureKey=x=>[x.scope,String(x.gameId),ts(x.kickoff)].join('|');
function report(packets,predictions,results,now){
 const by=new Map(),conflicts=new Set(),rs=new Map();
 for(const r of results||[]){const old=rs.get(r.id);if(old&&(old.status!==r.status||old.actualWinnerId!==r.actualWinnerId||old.actualOutcome!==r.actualOutcome))conflicts.add(r.id);else if(!old)rs.set(r.id,r)}
 for(const p of predictions||[]){if(!scopes.includes(p.scope)||!kinds.includes(p.kind)||!p.id||!p.modelVersion||!finite(ts(p.capturedAt))||!finite(ts(p.kickoff))||ts(p.capturedAt)>=ts(p.kickoff)||ts(p.capturedAt)>now)continue;const key=fixtureKey(p);if(!by.has(key))by.set(key,[]);by.get(key).push(p)}
 const groups={},seen=new Set(),rowsByGroup=new Map(),linkedByGroup=new Map(),linkedSeen=new Set(),coverage=Object.fromEntries(scopes.map(s=>[s,{fixtures:0,matchup:0,top:0,upset:0}])),seenCoverage=new Set();
 let invalidCaptures=0;
 for(const p of [...packets].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)))){
  if(!p.basketballCrossEngine)continue;
  const at=ts(p.capturedAt),g={scope:p.scope,gameId:p.gameId,kickoff:p.kickoff,sides:p.sides};
  const c=finite(at)&&at<=now?capture(g,p,at,p.basketballCrossEngine.version):null;
  if(!c||JSON.stringify(c)!==JSON.stringify(p.basketballCrossEngine)){invalidCaptures++;continue}
  const key=fixtureKey(p),board=by.get(key)||[],pair=T.sides(g);
  if(!seenCoverage.has(key)){coverage[p.scope].fixtures++;seenCoverage.add(key)}
  for(const b of [...board].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)))){
   if(!T.valid(p,b,now)||!b.sides.some(x=>x.id===b.winnerId))continue;
   const ck=key+'|'+b.kind;if(!seenCoverage.has(ck)){coverage[p.scope][b.kind]++;seenCoverage.add(ck)}
   for(const v of c.variants){
    const id=[p.scope,b.kind,b.modelVersion,v.policy].join('|'),dedup=id+'|'+key;
    // Explicit packet references establish the separate pre-forecast cohort. Never replace legacy comparisons.
    const ref=b.basketballPreselection,m=p.basketballPreselection;
    if(m?.version==='basketball-preselection-v1'&&m.stage==='before_headless_forecast'&&m.productionChanged===false&&ref?.version===m.version&&ref.productionChanged===false&&ref.packetId===p.id&&ref.scope===p.scope&&ref.gameId===String(p.gameId)&&ts(ref.kickoff)===ts(p.kickoff)&&ts(ref.capturedAt)===at&&at<=ts(b.capturedAt)&&ts(b.capturedAt)-at<=120*60000&&ref.policies?.includes(v.policy)&&m.policies?.includes(v.policy)&&!linkedSeen.has(dedup)){
     linkedSeen.add(dedup);const link=linkedByGroup.get(id)||{captured:0,rows:[]};link.captured++;
     const result=rs.get(b.id),actual=result?.actualWinnerId,observed=ts(result?.observedAt);
     if(result&&!conflicts.has(b.id)&&['hit','miss'].includes(result.status)&&finite(observed)&&observed>=ts(b.kickoff)&&observed<=now&&String(result.source||'').startsWith(T.BASE+T.route(p.scope)+'/')&&[pair.away.id,pair.home.id].includes(actual)&&(actual===b.winnerId)===(result.status==='hit'))link.rows.push({fixtureKey:key,kickoff:b.kickoff,capturedAt:b.capturedAt,observedAt:result.observedAt,edge:v.edge,baseline:Number(actual===b.winnerId),candidate:Number(actual===v.winnerId),changed:b.winnerId!==v.winnerId});
     linkedByGroup.set(id,link)
    }
    if(seen.has(dedup))continue;seen.add(dedup);
    const s=groups[id]||={scope:p.scope,kind:b.kind,modelVersion:b.modelVersion,policy:v.policy,captured:0,pending:0,ungraded:0,settled:0,baselineHits:0,candidateHits:0,changed:0,changedWins:0,changedLosses:0,evidenceAtOrBeforeSelection:0,productionEligible:false};
    s.captured++;s.evidenceAtOrBeforeSelection+=Number(at<=ts(b.capturedAt));
    const r=rs.get(b.id),actual=r?.actualWinnerId,observed=ts(r?.observedAt);
    if(!r||conflicts.has(b.id)||!['hit','miss'].includes(r.status)||!finite(observed)||observed<ts(b.kickoff)||observed>now||!String(r.source||'').startsWith(T.BASE+T.route(p.scope)+'/')||![pair.away.id,pair.home.id].includes(actual)||(actual===b.winnerId)!==(r.status==='hit')){s[ts(b.kickoff)>now?'pending':'ungraded']++;continue}
    const row={kickoff:b.kickoff,baseline:Number(actual===b.winnerId),candidate:Number(actual===v.winnerId),changed:b.winnerId!==v.winnerId,selectionTimeEligible:at<=ts(b.capturedAt)};s.settled++;s.baselineHits+=row.baseline;s.candidateHits+=row.candidate;s.changed+=Number(row.changed);s.changedWins+=Number(row.changed&&row.candidate);s.changedLosses+=Number(row.changed&&row.baseline);
    if(!rowsByGroup.has(id))rowsByGroup.set(id,[]);rowsByGroup.get(id).push(row)
   }
  }
 }
 for(const [id,s] of Object.entries(groups)){
  const rows=(rowsByGroup.get(id)||[]).sort((a,b)=>ts(a.kickoff)-ts(b.kickoff)),cut=rows[60]?.kickoff.slice(0,10);
  const early=rows.filter(x=>!cut||x.kickoff.slice(0,10)<cut),later=cut?rows.filter(x=>x.kickoff.slice(0,10)>=cut):[];
  const stats=x=>({n:x.length,baselineHits:x.reduce((n,y)=>n+y.baseline,0),candidateHits:x.reduce((n,y)=>n+y.candidate,0),changed:x.filter(y=>y.changed).length});
  s.baselineAccuracy=s.settled?s.baselineHits/s.settled:null;s.candidateAccuracy=s.settled?s.candidateHits/s.settled:null;s.early=stats(early);s.later=stats(later);
  const comparable=rows.filter(x=>x.selectionTimeEligible),boundary=comparable[60]?.kickoff.slice(0,10),train=comparable.filter(x=>!boundary||x.kickoff.slice(0,10)<boundary),holdout=boundary?comparable.filter(x=>x.kickoff.slice(0,10)>=boundary):[];
  s.selectionTime={settled:comparable.length,training:stats(train),holdout:stats(holdout)};
  const linked=linkedByGroup.get(id)||{captured:0,rows:[]},lr=linked.rows.sort((a,b)=>ts(a.kickoff)-ts(b.kickoff)),lc=lr[60]?.kickoff.slice(0,10);
  s.linkedSelectionTime={captured:linked.captured,settled:lr.length,training:stats(lr.filter(x=>!lc||x.kickoff.slice(0,10)<lc)),holdout:stats(lc?lr.filter(x=>x.kickoff.slice(0,10)>=lc):[])};
  s.calibration=require('./basketball-calibration.cjs').evaluate(s.policy,lr);
  s.state=!s.settled?'awaiting_verified_outcomes':s.linkedSelectionTime.training.n<60||s.linkedSelectionTime.holdout.n<30?'insufficient_selection_time_samples':'review_required';
 }
 return {version:VERSION,generatedAt:new Date(now).toISOString(),coverage,groups,invalidCaptures,conflictingResults:conflicts.size,productionChanged:false,activation:'shadow-only',limitations:['Same-fixture winner comparisons only; later pregame evidence is not a replay of an earlier board publication','No re-ranking of Top Winners or Top Upsets; confidence calibration is research-only, not a market or production probability','Rotation depth and workload are context only; no directional coefficient is inferred','Chronological 60/30 minimum is a review threshold, never automatic activation']};
}
module.exports={VERSION,ROTATION_VERSION,ROTATION_POLICY,rotationResidual,capture,report};
