/* Sport-specific, chronological outcome learning; forecasts, market quotes and
 * observed outcomes remain distinct. No past forecast is rewritten. */
(function(root){'use strict';
const VERSION='scenario-margin-v1',finite=Number.isFinite,ts=Date.parse,DAY=86400000;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const playerBuffer=(p,value=p?.projectedMean)=>finite(value)&&finite(p?.line)&&finite(p?.projectedMean)?(p.direction==='under'?p.line-value:value-p.line)/Math.max(1,Math.abs(p.projectedMean),Math.abs(p.line)):null;
function tierBufferOrder(a,b,tier){
 const x=playerBuffer(a),y=playerBuffer(b);if(!finite(x)||!finite(y))return 0;
 return tier==='aggressive'?x-y:y-x;
}
function tierBand(tier){return tier==='conservative'?[.95,1]:tier==='moderate'?[.85,.90]:[.80,.85]}
function within(p,t){const [lo,hi]=tierBand(t);return finite(p?.modelProbability)&&p.modelProbability>=lo&&p.modelProbability<=hi}
function tierMode(report,sport,tier,now){
 const a=report?.tierMargins?.groups?.[sport+'|'+tier];
 return report?.tierMargins?.version===VERSION&&finite(ts(report.generatedAt))&&ts(report.generatedAt)<=now&&now-ts(report.generatedAt)<48*3600000&&a?.active===true&&a.train?.n>=40&&a.holdout?.n>=20&&a.train?.hitDelta>=0&&a.holdout?.hitDelta>=0&&a.train?.utilityDelta>.015&&a.holdout?.utilityDelta>.015&&finite(ts(a.through))&&ts(a.through)<=ts(report.generatedAt)?'bucket':'exact';
}
function playerUtility(tier,p,actual,hit){
 if(!hit)return -1;
 const b=clamp(playerBuffer(p,actual),0,1);
 // A miss always loses to a hit. Conservative rewards a comfortable finish;
 // moderate rewards a meaningful cushion; aggressive rewards a narrow hit.
 return 1+.15*(tier==='aggressive'?1-b:tier==='moderate'?1-Math.abs(b-.25):b);
}
function tierPair(tier,p,alternatives){
 // Compare near-equal estimates within the intended band, selection uses pregame
 // inputs only. The candidate cannot displace a much more probable outcome.
 if(!within(p,tier))return null;
 const xs=alternatives.filter(x=>within(x,tier)&&Math.floor(x.modelProbability*100)===Math.floor(p.modelProbability*100)&&Math.floor(x.stressProbability*100)===Math.floor(p.stressProbability*100)&&tierBufferOrder(x,p,tier)<-1e-8);
 return xs.sort((a,b)=>tierBufferOrder(a,b,tier)||b.modelProbability-a.modelProbability||a.key.localeCompare(b.key))[0]||null;
}
function partition(rows,nTrain,nHold){
 const sorted=rows.slice().sort((a,b)=>a.kick-b.kick||a.id.localeCompare(b.id)),cut=Math.max(nTrain,Math.floor(sorted.length*.7)),hold=sorted.slice(cut),boundary=Math.min(...hold.map(x=>x.captured));
 const train=sorted.slice(0,cut).filter(x=>x.observed<boundary);
 return train.length>=nTrain&&hold.length>=nHold?{train,hold}:null;
}
function playerLearning(boards,results,now,valid){
 const by=new Map(),bad=new Set(),first=new Map();
 for(const r of results||[]){if(!r?.id)continue;if(by.has(r.id)&&JSON.stringify(by.get(r.id))!==JSON.stringify(r))bad.add(r.id);else by.set(r.id,r)}
 for(const b of boards||[]){if(!['nfl','nba'].includes(b.sport)||b.sportsOnly!==true||b.personnelVerified!==true||!(ts(b.capturedAt)<ts(b.kickoff)&&ts(b.kickoff)<now)||!valid(b.scriptTiers,b.scriptContext,ts(b.capturedAt)))continue;
  const id=[b.sport,b.gameId,ts(b.kickoff)].join('|'),old=first.get(id);if(!old||ts(b.capturedAt)<ts(old.capturedAt))first.set(id,b);
 }
 const rows={};
 for(const [id,b] of first){const r=by.get(b.id),kick=ts(b.kickoff),observed=ts(r?.observedAt),route=b.sport==='nfl'?'football/nfl':'basketball/nba';
  if(!r||bad.has(b.id)||r.gameId!==b.gameId||r.sport!==b.sport||r.source!=='https://site.api.espn.com/apis/site/v2/sports/'+route+'/summary?event='+b.gameId||!(observed>kick&&observed<=now))continue;
  const grade=p=>{const q=(r.scriptTierResults||[]).filter(x=>x.key===p.key);if(q.length!==1)return null;const x=q[0],hit=p.direction==='under'?x.actual<p.line:x.actual>=p.line;return finite(x.actual)&&x.marketSettlement===false&&['hit','miss'].includes(x.status)&&hit===(x.status==='hit')&&ts(x.observedAt)>kick&&ts(x.observedAt)<=observed?{actual:x.actual,hit}:null};
  for(const t of b.scriptTiers.tiers){const k=b.sport+'|'+t.id;let pair=null;for(const p of t.legs){const c=tierPair(t.id,p,(t.reserves||[]).filter(x=>x.replaceKeys?.includes(p.key)));if(c){pair={p,c};break}}
   if(!pair)continue;const a=grade(pair.p),c=grade(pair.c);if(!a||!c)continue;
   (rows[k]||=[]).push({id,kick,captured:ts(b.capturedAt),observed,hitDelta:Number(c.hit)-Number(a.hit),utilityDelta:playerUtility(t.id,pair.c,c.actual,c.hit)-playerUtility(t.id,pair.p,a.actual,a.hit)});
  }
 }
 const groups={};for(const [key,x] of Object.entries(rows)){const part=partition(x,40,20),metrics=a=>({n:a.length,hitDelta:mean(a.map(z=>z.hitDelta)),utilityDelta:mean(a.map(z=>z.utilityDelta))}),train=metrics(part?.train||[]),holdout=metrics(part?.hold||[]);
  groups[key]={observations:x.length,train,holdout,through:new Date(Math.max(...x.map(z=>z.observed))).toISOString(),active:!!part&&train.hitDelta>=0&&holdout.hitDelta>=0&&train.utilityDelta>.015&&holdout.utilityDelta>.015};
 }
 return {version:VERSION,groups};
}
const teamSport=s=>['nfl','nba','ncaa','ncaab','nhl','mlb','soccer'].includes(String(s).split(':')[0]);
const route=s=>({nfl:'football/nfl',nba:'basketball/nba',ncaa:'football/college-football',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb',ufc:'mma/ufc',tennis:null})[s]||(String(s).startsWith('soccer:')?'soccer/'+s.slice(7):null);
function official(p,r,now){
 const k=ts(p.kickoff),c=ts(p.capturedAt),o=ts(r?.observedAt),s=p.scope,base='https://site.api.espn.com/apis/site/v2/sports/';
 if(typeof s!=='string'||!r||!['hit','miss'].includes(r.status)||!(c<k&&k<o&&o<=now)||!p.modelVersion||!p.gameId||!Array.isArray(p.sides)||p.sides.length!==2||p.sides[0].id===p.sides[1].id||p.shadowOnly||p.researchOnly||p.marketComparison||p.kind!=='matchup'&&p.kind!=='top')return false;
 const rp=route(s),src=String(r.source||'');
 if(rp?!src.startsWith(base+rp+'/scoreboard?'):s==='tennis'?!src.startsWith(base+'tennis/')||!src.includes('/scoreboard?'):true)return false;
 if(s.startsWith('soccer:')&&r.regulationVerified!==true)return false;
 return ['hit','miss'].includes(r.status)&&(String(r.actualOutcome??r.actualWinnerId)===String(p.winnerId))===(r.status==='hit');
}
function histogram(values,symmetric=false){
 const map=new Map();for(const v of values)for(const x of symmetric?[v,-v]:[v])map.set(x,(map.get(x)||0)+1);
 return [...map].sort((a,b)=>a[0]-b[0]);
}
function tails(h,cut){
 if(!Array.isArray(h)||!h.length||!finite(cut))return null;
 let low=0,at=0,high=0,n=0;for(const [x,w] of h){if(!finite(x)||!Number.isInteger(w)||w<1)return null;n+=w;if(x<cut)low+=w;else if(x>cut)high+=w;else at+=w}
 // symmetric smoothing does not invent extreme certainty; ties explicit.
 return {lower:(low+1)/(n+3),equal:(at+1)/(n+3),higher:(high+1)/(n+3),n};
}
function brier(h,rows,key,scale){
 return mean(rows.map(r=>mean([-scale,0,scale].map(c=>{const x=tails(h,c),v=r[key];return (x.lower-Number(v<c))**2+(x.equal-Number(v===c))**2+(x.higher-Number(v>c))**2}))));
}
// Situation-specific residual distributions: a favored home side is a different
// game state from a favored visitor; high/low total forecasts imply different
// scoring environments. The split is fitted only on earlier games.
function situationValue(x,key){return key==='spread'?x.projectedSpread:x.projectedTotal}
function situationBucket(x,key,threshold){const v=situationValue(x,key);return finite(v)?(v<threshold?'low':'high'):null}
function situationLoss(h,rows,key,scale){
 return mean(rows.map(r=>{const cuts=[-scale,0,scale];if(key==='spread')cuts.push(-r.projectedSpread);
  return mean(cuts.map(c=>{const x=tails(h,c),v=r[key];return (x.lower-Number(v<c))**2+(x.equal-Number(v===c))**2+(x.higher-Number(v>c))**2}));
 }));
}
function fitSituation(train,hold,key,scale,baseline){
 // A chronological inner validation selects the conditional distribution;
 // outer validation is never used to choose a split or fit any parameters.
 const inner=partition(train,40,20);if(!inner)return null;
 const thresholdFor=rows=>{if(key==='spread')return 0;const v=rows.map(x=>x.projectedTotal).filter(finite).sort((a,b)=>a-b);let best=null,distance=Infinity;for(let i=1;i<v.length;i++)if(v[i]>v[i-1]&&Math.abs(i-v.length/2)<distance){best=(v[i]+v[i-1])/2;distance=Math.abs(i-v.length/2)}return best};
 function compare(a,b,hist,threshold){
  if(!finite(threshold))return null;const buckets={};
  for(const bucket of ['low','high']){
   const t=a.filter(x=>situationBucket(x,key,threshold)===bucket),v=b.filter(x=>situationBucket(x,key,threshold)===bucket);
   if(t.length<20||v.length<8)return null;
   const h=histogram(t.map(x=>x[key])),base=situationLoss(hist,v,key,scale),trial=situationLoss(h,v,key,scale);
   if(!(trial<=base+.002))return null;
   buckets[bucket]={histogram:h,train:t.length,holdout:v.length,baselineBrier:base,holdoutBrier:trial};
  }
  const weight=(field)=>mean(b.map(x=>buckets[situationBucket(x,key,threshold)]?.[field]));
  const base=weight('baselineBrier'),trial=weight('holdoutBrier');
  return finite(base)&&finite(trial)&&trial+.004<base?{threshold,buckets,baselineBrier:base,holdoutBrier:trial,train:a.length,holdout:b.length}:null;
 }
 const ib=histogram(inner.train.map(x=>x[key]),true),ic=histogram(inner.train.map(x=>x[key]));
 const ih=situationLoss(ic,inner.hold,key,scale)<situationLoss(ib,inner.hold,key,scale)?ic:ib;
 if(!compare(inner.train,inner.hold,ih,thresholdFor(inner.train)))return null;
 const result=compare(train,hold,baseline,thresholdFor(train));
 return result?{...result,feature:key==='spread'?'projected-favorite-side':'projected-scoring-environment'}:null;
}
function fitResidual(train,hold,key){
 const vals=train.map(x=>x[key]),scale=Math.max(1,Math.round(mean(vals.map(Math.abs))||1)),sym=histogram(vals,true),candidate=histogram(vals),base=brier(sym,hold,key,scale),trial=brier(candidate,hold,key,scale);
 // Choose asymmetric residuals only when later, untouched results improve.
 // A symmetric empirical distribution is the incumbent, not a coin-flip guess.
 const chosen=trial+.002<base?candidate:sym,situation=fitSituation(train,hold,key,scale,chosen);
 return {histogram:chosen,adjusted:trial+.002<base,holdoutBrier:Math.min(base,trial+.002<base?trial:base),baselineBrier:base,scale,...(situation?{situation}:{} )};
}
// Historical game-state response is a pregame sports feature, not a bookmaker input.
// Use the same recent window on both teams; unknown, contradictory or tied context is neutral.
function lateResponse(scope,flow,gameId,kickoff,awayId,homeId){
 const sport=String(scope).split(':')[0],limit={nfl:80,ncaa:100,nba:100,ncaab:100,nhl:15,mlb:30,soccer:12}[sport];
 if(!limit||flow?.policy!=='observed-team-score-response-v1'||flow.scope!==scope||String(flow.gameId)!==String(gameId)||ts(flow.kickoff)!==kickoff||!awayId||!homeId||String(awayId)===String(homeId)||String(flow.sides?.away?.teamId)!==String(awayId)||String(flow.sides?.home?.teamId)!==String(homeId))return null;
 for(const n of [10,5]){
  const a=flow.sides.away.windows?.[n],h=flow.sides.home.windows?.[n];
  const valid=w=>w?.sample===n&&Array.isArray(w.events)&&w.events.length===n&&new Set(w.events.map(String)).size===n&&w.events.every(x=>String(x??'').trim()&&String(x)!==String(gameId))&&finite(w.averageLateSwing)&&Math.abs(w.averageLateSwing)<=limit&&['leading','trailing','competitive'].every(k=>Number.isInteger(w.checkpointCounts?.[k])&&w.checkpointCounts[k]>=0)&&['leading','trailing','competitive'].reduce((sum,k)=>sum+w.checkpointCounts[k],0)===n;
  if(!valid(a)||!valid(h))continue;
  // A shared head-to-head fixture must not dominate both samples.
  if(a.events.filter(x=>h.events.map(String).includes(String(x))).length>n/2)continue;
  const delta=a.averageLateSwing-h.averageLateSwing;
  return delta===0?null:delta>0?'away-response':'home-response';
 }
 return null;
}
function fitResponse(train,hold,scale,baseline){
 const bins=['away-response','home-response'];
 const compare=(a,b,incumbent)=>{
  const buckets={};
  for(const bin of bins){
   const t=a.filter(x=>x.response===bin),v=b.filter(x=>x.response===bin);
   if(t.length<20||v.length<8)return null;
   const histogramFit=histogram(t.map(x=>x.spread));
   const base=mean(v.map(x=>situationLoss(incumbent.situation?.buckets?.[situationBucket(x,'spread',incumbent.situation.threshold)]?.histogram||incumbent.histogram,[x],'spread',scale)));
   const trial=situationLoss(histogramFit,v,'spread',scale);
   if(!finite(base)||!finite(trial)||trial>base+.002)return null;
   buckets[bin]={histogram:histogramFit,train:t.length,holdout:v.length,baselineBrier:base,holdoutBrier:trial};
  }
  const matched=b.filter(x=>bins.includes(x.response)),base=mean(matched.map(x=>buckets[x.response].baselineBrier)),trial=mean(matched.map(x=>buckets[x.response].holdoutBrier));
  return matched.length>=30&&a.filter(x=>bins.includes(x.response)).length>=60&&trial+.004<base?{feature:'verified-late-score-response',buckets,train:a.filter(x=>bins.includes(x.response)).length,holdout:matched.length,baselineBrier:base,holdoutBrier:trial}:null;
 };
 const inner=partition(train,60,30);if(!inner)return null;
 const innerInc=fitResidual(inner.train,inner.hold,'spread');
 if(!compare(inner.train,inner.hold,innerInc))return null;
 return compare(train,hold,baseline);
}
// Fixed sport-specific sport-data-only feature. Actual historical chance creation
// is compared with the opponent's allowance; no market fields or prices are read.
const TACTICAL_KEYS={ncaa:[['pass',25],['rush',15]],ncaab:[['efg',1]],nhl:[['shots',80]],mlb:[['hits',35]],soccer:[['sot',30]]};
function tacticalFeature(scope,packet,fixture,now=Date.now()){
 const keys=TACTICAL_KEYS[String(scope).split(':')[0]],kick=ts(fixture?.kickoff),capture=ts(packet?.capturedAt),base=packet?.baseline,at=ts(fixture?.capturedAt),a=fixture?.awayId,h=fixture?.homeId;
 const T=globalThis.CurrentscyTacticalIntelligence||(typeof require==='function'?require('./tactical-intelligence.js'):null);
 if(!keys||!a||!h||a===h||!fixture.gameId||!fixture.modelVersion||!fixture.winnerId||!finite(at)||!(at<=capture&&capture<kick&&capture<=now&&kick-capture<=72*3600000)||!base?.id||fixture.id&&String(base.id)!==String(fixture.id)||base.modelVersion!==fixture.modelVersion||base.winnerId!==fixture.winnerId||ts(base.capturedAt)!==at||![fixture.awayScore,fixture.homeScore].every(v=>Number.isSafeInteger(v)&&v>=0)||base.projected?.[a]!==fixture.awayScore||base.projected?.[h]!==fixture.homeScore||!T?.valid(packet,{scope,gameId:String(fixture.gameId),kickoff:fixture.kickoff,sides:[{id:a,side:'away'},{id:h,side:'home'}]},now))return null;
 const values=[],environments=[];
 for(const [key,limit] of keys){
  const rows=(packet.metrics||[]).filter(r=>r.key===key),r=rows[0];
  if(rows.length!==1||!['identity-checked historical ESPN summaries','fixture-matched sport evidence'].includes(r.status)||r.sample?.length!==2||!r.sample.every(n=>Number.isInteger(n)&&n>=3)||![r.away,r.home,r.awayAgainst,r.homeAgainst].every(v=>finite(v)&&v>=0&&v<=limit))return null;
  const av=r.away+r.homeAgainst,hv=r.home+r.awayAgainst;
  if(!(av+hv>0))return null;values.push((av-hv)/(av+hv));environments.push((av+hv)/(4*limit));
 }
 const edge=mean(values),environment=mean(environments);if(!finite(edge)||!finite(environment))return null;
 return {policy:'sport-opponent-tactics-v1',scope,gameId:String(fixture.gameId),kickoff:fixture.kickoff,capturedAt:packet.capturedAt,modelVersion:fixture.modelVersion,awayId:a,homeId:h,awayScore:fixture.awayScore,homeScore:fixture.homeScore,winnerId:fixture.winnerId,value:Math.abs(edge)<.05?null:edge>0?'away-tactical':'home-tactical',environment};
}
function fitTactical(train,hold,scale,baseline){
 if(train.filter(x=>x.tactical).length<60||hold.filter(x=>x.tactical).length<30)return null;
 const bins=['away-tactical','home-tactical'],existing=(fit,x)=>fit.response?.buckets?.[x.response]?.histogram||fit.situation?.buckets?.[situationBucket(x,'spread',fit.situation.threshold)]?.histogram||fit.histogram;
 const compare=(a,b,fit)=>{
  const buckets={};
  for(const bin of bins){
   const t=a.filter(x=>x.tactical===bin),v=b.filter(x=>x.tactical===bin);
   if(t.length<20||v.length<8)return null;
   const h=histogram(t.map(x=>x.spread)),base=mean(v.map(x=>situationLoss(existing(fit,x),[x],'spread',scale))),trial=situationLoss(h,v,'spread',scale);
   if(!finite(base)||!finite(trial)||trial>base+.002)return null;
   buckets[bin]={histogram:h,train:t.length,holdout:v.length,baselineBrier:base,holdoutBrier:trial};
  }
  const v=b.filter(x=>bins.includes(x.tactical)),base=mean(v.map(x=>buckets[x.tactical].baselineBrier)),trial=mean(v.map(x=>buckets[x.tactical].holdoutBrier)),n=a.filter(x=>bins.includes(x.tactical)).length;
  return n>=60&&v.length>=30&&trial+.004<base&&trial<=base*.95?{feature:'sport-opponent-tactics-v1',buckets,train:n,holdout:v.length,baselineBrier:base,holdoutBrier:trial}:null;
 };
 const inner=partition(train,60,30);if(!inner)return null;
 const incumbent=fitResidual(inner.train,inner.hold,'spread'),response=fitResponse(inner.train,inner.hold,incumbent.scale,incumbent);if(response)incumbent.response=response;
 return compare(inner.train,inner.hold,incumbent)?compare(train,hold,baseline):null;
}
// Absolute chance/efficiency environment is separate from directional edge.
// Each metric is scaled by its fixed sport-specific validity bound. The split
// is learned only from earlier exact packets, never from prices or outcomes.
function fitTacticalTotal(train,hold,scale,baseline){
 const known=x=>finite(x.environment)&&x.environment>0&&x.environment<=1;
 const bucket=(x,t)=>known(x)?(x.environment<t?'low':'high'):null;
 const compare=(a,b,fit,lossScale)=>{
  const t=a.filter(known).map(x=>x.environment).sort((x,y)=>x-y),v=b.filter(known);
  if(t.length<60||v.length<30)return null;
  let threshold=null,distance=Infinity;
  for(let i=1;i<t.length;i++)if(t[i]>t[i-1]&&Math.abs(i-t.length/2)<distance){threshold=(t[i]+t[i-1])/2;distance=Math.abs(i-t.length/2)}
  if(!finite(threshold))return null;
  const buckets={};
  for(const k of ['low','high']){
   const earlier=a.filter(x=>bucket(x,threshold)===k),later=v.filter(x=>bucket(x,threshold)===k);
   if(earlier.length<20||later.length<8)return null;
   const h=histogram(earlier.map(x=>x.total)),base=mean(later.map(x=>situationLoss(fit.situation?.buckets?.[situationBucket(x,'total',fit.situation.threshold)]?.histogram||fit.histogram,[x],'total',lossScale))),trial=situationLoss(h,later,'total',lossScale);
   if(!finite(base)||!finite(trial)||trial>base+.002)return null;
   buckets[k]={histogram:h,train:earlier.length,holdout:later.length,baselineBrier:base,holdoutBrier:trial};
  }
  const base=mean(v.map(x=>buckets[bucket(x,threshold)].baselineBrier)),trial=mean(v.map(x=>buckets[bucket(x,threshold)].holdoutBrier));
  return trial+.004<base&&trial<=base*.95?{feature:'sport-tactical-environment-v1',threshold,buckets,train:t.length,holdout:v.length,baselineBrier:base,holdoutBrier:trial}:null;
 };
 if(train.filter(known).length<60||hold.filter(known).length<30)return null;
 const inner=partition(train,60,30);if(!inner)return null;
 const inc=fitResidual(inner.train,inner.hold,'total');return compare(inner.train,inner.hold,inc,inc.scale)?compare(train,hold,baseline,scale):null;
}
function rankFit(train,hold){
 const bucket=p=>clamp(Math.floor(p*10),5,9),counts={};for(const x of train){const k=bucket(x.rank),b=counts[k]||[0,0];b[0]++;b[1]+=x.hit;counts[k]=b}
 const rates={};for(const [k,[n,h]] of Object.entries(counts))if(n>=20)rates[k]=(h+4)/(n+8);
 const h=hold.filter(x=>rates[bucket(x.rank)]!==undefined);if(h.length<30)return null;
 const base=mean(h.map(x=>(x.rank-x.hit)**2)),trial=mean(h.map(x=>(rates[bucket(x.rank)]-x.hit)**2));
 return trial+.002<base?{rates,n:h.length,baselineBrier:base,holdoutBrier:trial}:null;
}
// Conditional calibration of the published winner, not a new winner pick.
 // Compare only against an already eligible exact-model rank reliability rate.
 // Fixed confidence buckets and alignment prevent a tactical signal from being
 // counted twice or learning merely from different mixtures of model confidence.
 function winnerAlignment(tactical,side){return ['away-tactical','home-tactical'].includes(tactical)&&['away','home'].includes(side)?(tactical===side+'-tactical'?'aligned':'opposed'):null}
 function fitTacticalWinner(train,hold,baseline){
  const bin=x=>clamp(Math.floor(x.rank*10),5,9),labels=['aligned','opposed'];
  function compare(a,b,inc){
   const groups={};
   for(const [k,rate] of Object.entries(inc?.rates||{})){
    const t=a.filter(x=>bin(x)===Number(k)&&labels.includes(x.alignment)),v=b.filter(x=>bin(x)===Number(k)&&labels.includes(x.alignment));
    if(t.length<60||v.length<30)continue;
    const buckets={};let ok=true;
    for(const label of labels){
     const earlier=t.filter(x=>x.alignment===label),later=v.filter(x=>x.alignment===label);
     if(earlier.length<20||later.length<8){ok=false;break}
     // Same shrinkage as existing rank reliability, fixed before outcomes.
     const probability=(earlier.reduce((z,x)=>z+x.hit,0)+4)/(earlier.length+8);
     const base=mean(later.map(x=>(rate-x.hit)**2)),trial=mean(later.map(x=>(probability-x.hit)**2));
     if(!finite(base)||!finite(trial)||trial>base+.002){ok=false;break}
     buckets[label]={probability,train:earlier.length,holdout:later.length,baselineBrier:base,holdoutBrier:trial};
    }
    if(!ok)continue;
    const base=mean(v.map(x=>buckets[x.alignment].baselineBrier)),trial=mean(v.map(x=>buckets[x.alignment].holdoutBrier));
    if(trial+.004<base&&trial<=base*.95)groups[k]={buckets,train:t.length,holdout:v.length,baselineBrier:base,holdoutBrier:trial};
   }
   return groups;
  }
  const inner=partition(train,60,30);if(!inner)return null;
  const earlier=compare(inner.train,inner.hold,rankFit(inner.train,inner.hold)),later=compare(train,hold,baseline);
  const bins=Object.fromEntries(Object.entries(later).filter(([k])=>earlier[k]));
  return Object.keys(bins).length?{feature:'winner-tactical-alignment-v1',bins}:null;
 }
// A winner-oriented residual preserves the forecast margin instead of assigning
// a single win rate to different scorelines. Fit only on earlier observations,
// and compare at the actual winner threshold against the incumbent spread path.
function winnerResidualProbability(h,x){
 const sign=x.winnerSide==='away'?1:x.winnerSide==='home'?-1:0;
 return sign?tails(h,-sign*x.projectedSpread)?.higher:null;
}
function spreadIncumbent(fit,x){
 return fit.tactical?.buckets?.[x.tactical]?.histogram||fit.response?.buckets?.[x.response]?.histogram||fit.situation?.buckets?.[situationBucket(x,'spread',fit.situation.threshold)]?.histogram||fit.histogram;
}
// League gates are shared by the production pool and its winner challenger.
// The validation comparator sees exactly the previously eligible distribution.
function localResidualGate(train,prior,local,kind,fit){
 const baseline=brier(histogram(train.map(x=>x[kind]),true),local,kind,fit.scale),trial=brier(fit.histogram,local,kind,fit.scale),result={allowed:trial<2/3&&trial<=baseline+.002,holdoutBrier:trial,baselineBrier:baseline};
 if(fit.situation){const q=fit.situation,buckets={};for(const k of ['low','high']){
  const v=local.filter(x=>situationBucket(x,kind,q.threshold)===k),t=prior.filter(x=>situationBucket(x,kind,q.threshold)===k);
  if(v.length<3||t.length<3)continue;
  const base=situationLoss(fit.histogram,v,kind,fit.scale),trial=situationLoss(q.buckets[k].histogram,v,kind,fit.scale);
  if(trial+.004<base)buckets[k]={train:t.length,holdout:v.length,baselineBrier:base,holdoutBrier:trial};
 }if(Object.keys(buckets).length)result.situations=buckets;}
 if(kind==='spread'&&result.allowed&&fit.tactical){const buckets={};for(const k of ['away-tactical','home-tactical']){
  const v=local.filter(x=>x.tactical===k),t=prior.filter(x=>x.tactical===k);
  if(v.length<3||t.length<3)continue;
  const base=mean(v.map(x=>situationLoss(pooledSpreadIncumbent(fit,x,result),[x],'spread',fit.scale))),trial=situationLoss(fit.tactical.buckets[k].histogram,v,'spread',fit.scale);
  if(finite(base)&&finite(trial)&&trial+.004<base&&trial<=base*.95)buckets[k]={train:t.length,holdout:v.length,baselineBrier:base,holdoutBrier:trial};
 }if(Object.keys(buckets).length)result.tactics=buckets;}
 return result;
}
function pooledSpreadIncumbent(fit,x,local){
 const sk=fit.situation&&situationBucket(x,'spread',fit.situation.threshold);
 return (local?.tactics?.[x.tactical]?fit.tactical?.buckets?.[x.tactical]?.histogram:null)||(local?.situations?.[sk]?fit.situation?.buckets?.[sk]?.histogram:null)||fit.histogram;
}
function localSpreadGates(train,hold,fit){
 const result={};for(const scope of new Set(hold.map(x=>x.scope))){
  const prior=train.filter(x=>x.scope===scope),local=hold.filter(x=>x.scope===scope);
  if(prior.length>=5&&local.length>=5)result[scope]=localResidualGate(train,prior,local,'spread',fit);
 }return result;
}
function incumbentWinnerLoss(h,x){
 const p=tails(h,-x.projectedSpread);return p?(p[x.winnerSide==='away'?'higher':'lower']-x.hit)**2:Infinity;
}
function fitWinnerResidual(train,hold,baseline,pooled=false){
 const labels=['aligned','opposed'],valid=x=>labels.includes(x.alignment)&&['away','home'].includes(x.winnerSide)&&x.winnerScoreVerified===true;
 const compare=(a,b,inc)=>{
  const local=pooled?localSpreadGates(a,b,inc):null,earlier=a.filter(valid),later=b.filter(x=>valid(x)&&(!pooled||local[x.scope]?.allowed)),buckets={};
  if(earlier.length<60||later.length<30)return null;
  for(const label of labels){
   const t=earlier.filter(x=>x.alignment===label),v=later.filter(x=>x.alignment===label);
   if(t.length<20||v.length<8)return null;
   const h=histogram(t.map(x=>x.winnerSide==='away'?x.spread:-x.spread));
   const base=mean(v.map(x=>incumbentWinnerLoss(pooled?pooledSpreadIncumbent(inc,x,local[x.scope]):spreadIncumbent(inc,x),x))),
    trial=mean(v.map(x=>(winnerResidualProbability(h,x)-x.hit)**2));
   if(!finite(base)||!finite(trial)||trial>base+.002)return null;
   buckets[label]={histogram:h,train:t.length,holdout:v.length,baselineBrier:base,holdoutBrier:trial};
  }
  const base=mean(later.map(x=>buckets[x.alignment].baselineBrier)),trial=mean(later.map(x=>buckets[x.alignment].holdoutBrier));
  return trial+.004<base&&trial<=base*.95?{feature:'winner-oriented-tactical-residual-v1',buckets,train:earlier.length,holdout:later.length,baselineBrier:base,holdoutBrier:trial}:null;
 };
 const inner=partition(train,60,30);if(!inner)return null;
 const inc=fitResidual(inner.train,inner.hold,'spread'),r=!pooled&&fitResponse(inner.train,inner.hold,inc.scale,inc);if(r)inc.response=r;
 const t=fitTactical(inner.train,inner.hold,inc.scale,inc);if(t)inc.tactical=t;
 return compare(inner.train,inner.hold,inc)?compare(train,hold,baseline):null;
}
 function fixtureLearning(predictions,results,now=Date.now(),packets=[]){
 const tacticalPackets=new Map();for(const p of packets||[])if(p?.baseline?.id){const rows=tacticalPackets.get(p.baseline.id)||[];rows.push(p);tacticalPackets.set(p.baseline.id,rows)}
 const by=new Map(),conflicts=new Set(),chosen=new Map();
 for(const r of results||[]){if(!r?.id)continue;const old=by.get(r.id);if(old&&JSON.stringify([old.status,old.actualOutcome,old.actual])!==JSON.stringify([r.status,r.actualOutcome,r.actual]))conflicts.add(r.id);else by.set(r.id,r)}
 for(const p of predictions||[]){const r=by.get(p.id);if(conflicts.has(p.id)||!official(p,r,now))continue;const id=[p.scope,p.gameId,ts(p.kickoff),p.modelVersion].join('|'),old=chosen.get(id);if(!old||ts(p.capturedAt)<ts(old.p.capturedAt))chosen.set(id,{p,r})}
 const rows={},soccerRows={};for(const [id,{p,r}] of chosen){const a=p.sides.find(x=>x.side==='away')?.id,h=p.sides.find(x=>x.side==='home')?.id,score=[p.projected?.[a],p.projected?.[h],r.actual?.[a],r.actual?.[h]],x={id,kick:ts(p.kickoff),captured:ts(p.capturedAt),observed:ts(r.observedAt),rank:p.rankScore,hit:Number(r.status==='hit')};
  if(teamSport(p.scope)&&score.every(v=>finite(v)&&v>=0)){x.projectedSpread=score[0]-score[1];x.projectedTotal=score[0]+score[1];x.spread=(score[2]-score[3])-x.projectedSpread;x.total=(score[2]+score[3])-x.projectedTotal;x.response=lateResponse(p.scope,p.scoreResponse,p.gameId,x.kick,a,h);x.winnerSide=p.winnerId===a?'away':p.winnerId===h?'home':null;x.winnerScoreVerified=!!x.winnerSide&&Number(x.winnerSide==='away'?score[2]>score[3]:score[3]>score[2])===x.hit;
   const fixture={id:p.id,gameId:p.gameId,kickoff:p.kickoff,capturedAt:p.capturedAt,modelVersion:p.modelVersion,winnerId:p.winnerId,awayId:a,homeId:h,awayScore:score[0],homeScore:score[1]},eligible=(tacticalPackets.get(p.id)||[]).map(q=>tacticalFeature(p.scope,q,fixture,now)).filter(Boolean).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt));
   if(eligible.length&&eligible.filter(q=>ts(q.capturedAt)===ts(eligible[0].capturedAt)).every(q=>q.value===eligible[0].value&&q.environment===eligible[0].environment)){x.tactical=eligible[0].value;x.environment=eligible[0].environment;x.alignment=winnerAlignment(x.tactical,p.winnerId===a?'away':p.winnerId===h?'home':null);}}
  (rows[p.scope+'|'+p.modelVersion]||=[]).push(x);
  if(p.scope.startsWith('soccer:')&&p.scope!=='soccer:all'&&finite(x.spread)&&finite(x.total))(soccerRows[p.modelVersion]||=[]).push({...x,scope:p.scope,physicalId:String(p.gameId)+'|'+x.kick});
 }
 const groups={};for(const [k,data] of Object.entries(rows)){const score=partition(data.filter(x=>finite(x.spread)&&finite(x.total)),60,30),rank=partition(data.filter(x=>finite(x.rank)&&x.rank>=.5&&x.rank<=1),60,30),group={observations:data.length,responseObservations:data.filter(x=>x.response).length,tacticalObservations:data.filter(x=>x.tactical).length,environmentObservations:data.filter(x=>finite(x.environment)).length};
  if(score)group.score={train:score.train.length,holdout:score.hold.length,through:new Date(Math.max(...score.hold.map(x=>x.observed))).toISOString(),spread:fitResidual(score.train,score.hold,'spread'),total:fitResidual(score.train,score.hold,'total')};
  if(score){const coverage={train:score.train.filter(x=>x.response).length,holdout:score.hold.filter(x=>x.response).length};group.score.responseCoverage=coverage;
   const q=fitResponse(score.train,score.hold,group.score.spread.scale,group.score.spread);if(q)group.score.spread.response=q;
   group.score.tacticalCoverage={train:score.train.filter(x=>x.tactical).length,holdout:score.hold.filter(x=>x.tactical).length};const t=fitTactical(score.train,score.hold,group.score.spread.scale,group.score.spread);if(t)group.score.spread.tactical=t;group.score.environmentCoverage={train:score.train.filter(x=>finite(x.environment)).length,holdout:score.hold.filter(x=>finite(x.environment)).length};const e=fitTacticalTotal(score.train,score.hold,group.score.total.scale,group.score.total);if(e)group.score.total.environment=e;}
  if(rank){group.winnerTacticalCoverage={train:rank.train.filter(x=>x.alignment).length,holdout:rank.hold.filter(x=>x.alignment).length};const f=rankFit(rank.train,rank.hold);if(f){group.winner={...f,train:rank.train.length,through:new Date(Math.max(...rank.hold.map(x=>x.observed))).toISOString()};const t=fitTacticalWinner(rank.train,rank.hold,f);if(t)group.winner.tactical=t;}}
  if(score){group.score.winnerResidualCoverage={train:score.train.filter(x=>x.alignment&&x.winnerScoreVerified).length,holdout:score.hold.filter(x=>x.alignment&&x.winnerScoreVerified).length};if(!group.winner){const w=fitWinnerResidual(score.train,score.hold,group.score.spread);if(w)group.score.spread.winnerResidual=w;}}
  groups[k]=group
 }
 // Comparable league soccer matches using the exact same model version. Hold
 // out later physical matches globally, and require local later evidence before
 // exposing the pooled estimate. Do not mix other sports or model versions.
 const soccerPools={};for(const [version,raw] of Object.entries(soccerRows)){
  const unique=new Map(),duplicate=new Set();for(const x of raw){if(unique.has(x.physicalId))duplicate.add(x.physicalId);else unique.set(x.physicalId,x)}
  const part=partition([...unique.values()].filter(x=>!duplicate.has(x.physicalId)),90,40);if(!part)continue;
  const {train,hold}=part,spread=fitResidual(train,hold,'spread'),total=fitResidual(train,hold,'total'),through=new Date(Math.max(...hold.map(x=>x.observed))).toISOString();
  const pool={train:train.length,holdout:hold.length,through,spread,total,leagues:{},tacticalCoverage:{train:train.filter(x=>x.tactical).length,holdout:hold.filter(x=>x.tactical).length}};
  // The global split already excludes duplicate physical fixtures and mixes no
  // model versions. A second, nested training-only split qualifies tactics.
  const tactical=fitTactical(train,hold,spread.scale,spread);if(tactical)spread.tactical=tactical;
  pool.winnerResidualCoverage={train:train.filter(x=>x.alignment&&x.winnerScoreVerified).length,holdout:hold.filter(x=>x.alignment&&x.winnerScoreVerified).length};
  const winnerResidual=fitWinnerResidual(train,hold,spread,true);if(winnerResidual)spread.winnerResidual=winnerResidual;
  pool.environmentCoverage={train:train.filter(x=>finite(x.environment)).length,holdout:hold.filter(x=>finite(x.environment)).length};const environment=fitTacticalTotal(train,hold,total.scale,total);if(environment)total.environment=environment;
  for(const scope of new Set(hold.map(x=>x.scope))){
   const local=hold.filter(x=>x.scope===scope),prior=train.filter(x=>x.scope===scope);
   if(local.length<5||prior.length<5)continue;
   const localFit={train:prior.length,holdout:local.length};
   for(const [kind,fit] of Object.entries({spread,total}))localFit[kind]=localResidualGate(train,prior,local,kind,fit);
   if(localFit.spread.allowed&&winnerResidual){
    const buckets={};
    for(const k of ['aligned','opposed']){
     const v=local.filter(x=>x.alignment===k&&x.winnerScoreVerified),t=prior.filter(x=>x.alignment===k&&x.winnerScoreVerified);
     if(t.length<3||v.length<3)continue;
     const base=mean(v.map(x=>incumbentWinnerLoss(pooledSpreadIncumbent(spread,x,localFit.spread),x))),trial=mean(v.map(x=>(winnerResidualProbability(winnerResidual.buckets[k].histogram,x)-x.hit)**2));
     if(finite(base)&&finite(trial)&&trial+.004<base&&trial<=base*.95)buckets[k]={train:t.length,holdout:v.length,baselineBrier:base,holdoutBrier:trial};
    }
    if(Object.keys(buckets).length)localFit.spread.winnerResiduals=buckets;
   }
   if(localFit.total.allowed&&environment){
    const buckets={},bucket=x=>finite(x.environment)?(x.environment<environment.threshold?'low':'high'):null;
    for(const k of ['low','high']){const v=local.filter(x=>bucket(x)===k),t=prior.filter(x=>bucket(x)===k);if(v.length<3||t.length<3)continue;
     const base=mean(v.map(x=>{const sk=total.situation&&situationBucket(x,'total',total.situation.threshold),h=localFit.total.situations?.[sk]?total.situation.buckets[sk].histogram:total.histogram;return situationLoss(h,[x],'total',total.scale)})),trial=situationLoss(environment.buckets[k].histogram,v,'total',total.scale);
     if(finite(base)&&finite(trial)&&trial+.004<base&&trial<=base*.95)buckets[k]={train:t.length,holdout:v.length,baselineBrier:base,holdoutBrier:trial};
    }if(Object.keys(buckets).length)localFit.total.environments=buckets;
   }
   if(localFit.spread.allowed||localFit.total.allowed)pool.leagues[scope]=localFit;
  }
  if(Object.keys(pool.leagues).length)soccerPools[version]=pool;
 }
 return {version:VERSION,generatedAt:new Date(now).toISOString(),groups,soccerPools};
}
function situationalHistogram(fit,p,key){
 const q=fit?.situation,x={projectedSpread:p.awayScore-p.homeScore,projectedTotal:p.awayScore+p.homeScore};
 if(!q||q.feature!==(key==='spread'?'projected-favorite-side':'projected-scoring-environment')||q.train<60||q.holdout<30||!finite(q.threshold)||!(q.holdoutBrier+.004<q.baselineBrier)||!['low','high'].every(k=>q.buckets?.[k]?.train>=20&&q.buckets[k].holdout>=8&&q.buckets[k].holdoutBrier<=q.buckets[k].baselineBrier+.002))return null;
 const bucket=q.buckets[situationBucket(x,key,q.threshold)];return bucket?.histogram?{histogram:bucket.histogram,sample:bucket.holdout,kind:'validated '+(key==='spread'?'favorite-side':'scoring-environment')+' residual'}:null;
}
function validFixtureTactical(f,scope,p,now){
 return f?.policy==='sport-opponent-tactics-v1'&&f.scope===scope&&f.modelVersion===p.modelVersion&&f.gameId===p.fixtureId&&ts(f.kickoff)===p.start*1000&&ts(f.capturedAt)<=now&&now-ts(f.capturedAt)<=72*3600000&&f.awayId===p.awayId&&f.homeId===p.homeId&&f.awayScore===p.awayScore&&f.homeScore===p.homeScore;
}
function fixtureEstimate(report,scope,p,kind,line,now=Date.now()){
 if(report?.version!==VERSION||!(ts(report.generatedAt)<=now&&now-ts(report.generatedAt)<48*3600000)||!p?.modelVersion||p.archived||!(p.start*1000>now))return null;
 const group=report.groups?.[scope+'|'+p.modelVersion];
 if(kind==='moneyline'&&group?.winner?.train>=60&&group.winner.n>=30&&ts(group.winner.through)<=ts(report.generatedAt)&&finite(p.rankScore)){
  const key=clamp(Math.floor(p.rankScore*10),5,9),probability=group.winner.rates?.[key],f=p.tacticalFeature,align=winnerAlignment(f?.value,p.winnerSide),t=group.winner.tactical,q=t?.bins?.[key];
  if(finite(probability)){
   const winnerId=p.winnerSide==='away'?p.awayId:p.winnerSide==='home'?p.homeId:null;
   if(align&&winnerId&&f?.winnerId===winnerId&&validFixtureTactical(f,scope,p,now)&&t?.feature==='winner-tactical-alignment-v1'&&q?.train>=60&&q.holdout>=30&&q.holdoutBrier+.004<q.baselineBrier&&q.holdoutBrier<=q.baselineBrier*.95&&['aligned','opposed'].every(k=>q.buckets?.[k]?.train>=20&&q.buckets[k].holdout>=8&&q.buckets[k].holdoutBrier<=q.buckets[k].baselineBrier+.002&&finite(q.buckets[k].probability)&&q.buckets[k].probability>0&&q.buckets[k].probability<1)){
    return {probability:q.buckets[align].probability,sample:q.buckets[align].holdout,kind:'validated opponent-tactical winner reliability'};
   }
   return {probability,sample:group.winner.n,kind:'winner reliability'};
  }
 }
 const pool=scope.startsWith('soccer:')?report.soccerPools?.[p.modelVersion]:null,local=pool?.leagues?.[scope],metric=kind==='moneyline'?'spread':kind;
 const own=group?.score?.train>=60&&group.score.holdout>=30&&ts(group.score.through)<=ts(report.generatedAt)&&group.score[metric]?.holdoutBrier<2/3,pooled=!own&&pool?.train>=90&&pool.holdout>=40&&local?.train>=5&&local.holdout>=5&&local[metric]?.allowed===true&&ts(pool.through)<=ts(report.generatedAt),score=own?group.score:pooled?pool:null;
 if(!score||![p.awayScore,p.homeScore].every(finite))return null;const candidate=situationalHistogram(score[metric],p,metric),localContext=pooled&&candidate?local[metric]?.situations?.[situationBucket({projectedSpread:p.awayScore-p.homeScore,projectedTotal:p.awayScore+p.homeScore},metric,score[metric].situation.threshold)]:null;
 const response=own&&metric==='spread'?score.spread.response:null,feature=p.responseFeature?.scope===scope?p.responseFeature.value:null;
 const matched=['away-response','home-response'].includes(feature)&&response?.feature==='verified-late-score-response'&&response.train>=60&&response.holdout>=30&&response.holdoutBrier+.004<response.baselineBrier&&['away-response','home-response'].every(k=>response.buckets?.[k]?.train>=20&&response.buckets[k].holdout>=8&&response.buckets[k].holdoutBrier<=response.buckets[k].baselineBrier+.002)?response.buckets[feature]:null;
 const tactic=metric==='spread'?score.spread.tactical:null,f=p.tacticalFeature,validTactical=validFixtureTactical(f,scope,p,now);
 const e=metric==='total'?score.total.environment:null,environmentKey=validTactical&&finite(f.environment)&&f.environment>0&&f.environment<=1&&finite(e?.threshold)&&e.threshold>0&&e.threshold<=1?(f.environment<e.threshold?'low':'high'):null;
 const environment=environmentKey&&e.feature==='sport-tactical-environment-v1'&&e.train>=60&&e.holdout>=30&&e.holdoutBrier+.004<e.baselineBrier&&e.holdoutBrier<=e.baselineBrier*.95&&['low','high'].every(k=>e.buckets?.[k]?.train>=20&&e.buckets[k].holdout>=8&&e.buckets[k].holdoutBrier<=e.buckets[k].baselineBrier+.002)?e.buckets[environmentKey]:null;
 const localEnvironment=pooled&&environment?local.total?.environments?.[environmentKey]:null,eligibleEnvironment=environment&&(own||localEnvironment?.train>=3&&localEnvironment.holdout>=3&&localEnvironment.holdoutBrier+.004<localEnvironment.baselineBrier&&localEnvironment.holdoutBrier<=localEnvironment.baselineBrier*.95);
 const tactical=validTactical&&['away-tactical','home-tactical'].includes(f.value)&&tactic?.feature==='sport-opponent-tactics-v1'&&tactic.train>=60&&tactic.holdout>=30&&tactic.holdoutBrier+.004<tactic.baselineBrier&&tactic.holdoutBrier<=tactic.baselineBrier*.95&&['away-tactical','home-tactical'].every(k=>tactic.buckets?.[k]?.train>=20&&tactic.buckets[k].holdout>=8&&tactic.buckets[k].holdoutBrier<=tactic.buckets[k].baselineBrier+.002)?tactic.buckets[f.value]:null;
 const localTactical=pooled&&tactical?local.spread?.tactics?.[f.value]:null;
 const eligibleTactical=tactical&&(own||localTactical?.train>=3&&localTactical.holdout>=3&&localTactical.holdoutBrier+.004<localTactical.baselineBrier&&localTactical.holdoutBrier<=localTactical.baselineBrier*.95);
 const conditioned=eligibleEnvironment?{histogram:environment.histogram,sample:pooled?localEnvironment.holdout:environment.holdout,kind:pooled?'pooled tactical scoring-environment residual, league-checked':'validated sport-specific tactical scoring-environment residual'}:eligibleTactical?{histogram:tactical.histogram,sample:pooled?localTactical.holdout:tactical.holdout,kind:pooled?'pooled opponent-tactical residual, league-checked':'validated sport-specific opponent-tactical residual'}:matched?{histogram:matched.histogram,sample:matched.holdout,kind:'validated late-game score-response residual'}:pooled?(localContext?.train>=3&&localContext.holdout>=3&&localContext.holdoutBrier+.004<localContext.baselineBrier?{...candidate,sample:localContext.holdout,kind:'pooled '+candidate.kind+', league-checked'}:null):candidate;
 const sample=conditioned?.sample??(pooled?local.holdout:score.holdout),scopeLabel=conditioned?.kind??(pooled?'pooled soccer residual, league-checked':'score-residual estimate'),distribution=conditioned?.histogram??score[metric]?.histogram;
 if(kind==='moneyline'&&['away','home','draw'].includes(p.winnerSide)&&score.spread?.holdoutBrier<2/3){
  const w=!group?.winner?score.spread.winnerResidual:null,align=validTactical&&winnerAlignment(f.value,p.winnerSide),winnerId=p.winnerSide==='away'?p.awayId:p.winnerSide==='home'?p.homeId:null;
  if(align&&winnerId&&f.winnerId===winnerId&&w?.feature==='winner-oriented-tactical-residual-v1'&&w.train>=60&&w.holdout>=30&&w.holdoutBrier+.004<w.baselineBrier&&w.holdoutBrier<=w.baselineBrier*.95&&['aligned','opposed'].every(k=>w.buckets?.[k]?.train>=20&&w.buckets[k].holdout>=8&&w.buckets[k].holdoutBrier<=w.buckets[k].baselineBrier+.002)){
   const localWinner=pooled?local.spread?.winnerResiduals?.[align]:null,q=w.buckets[align],probability=winnerResidualProbability(q.histogram,{winnerSide:p.winnerSide,projectedSpread:p.awayScore-p.homeScore});
   if(finite(probability)&&(own||localWinner?.train>=3&&localWinner.holdout>=3&&localWinner.holdoutBrier+.004<localWinner.baselineBrier&&localWinner.holdoutBrier<=localWinner.baselineBrier*.95))return {probability,sample:pooled?localWinner.holdout:q.holdout,kind:pooled?'pooled tactical winner residual, league-checked':'validated tactical winner residual'};
  }
  const t=tails(distribution,p.homeScore-p.awayScore);return t?{probability:t[p.winnerSide==='away'?'higher':p.winnerSide==='home'?'lower':'equal'],sample,kind:scopeLabel}:null;
 }
 if(!finite(line)||!['spread','total'].includes(kind)||!(score[kind]?.holdoutBrier<2/3))return null;
 const projected=kind==='spread'?p.awayScore-p.homeScore:p.awayScore+p.homeScore,cut=kind==='spread'?-line-projected:line-projected,t=tails(distribution,cut);
 return t?{...t,kind:scopeLabel,sample}:null;
}
// Each fixture contributes one mean Brier/absolute-error comparison per metric.
// Repeated players and correlated goals never count as separate independent games.
function soccerPlayerLearning(boards,results,now=Date.now()){
 const by=new Map(),bad=new Set();for(const r of results||[]){if(!r?.id)continue;if(by.has(r.id)&&JSON.stringify(by.get(r.id))!==JSON.stringify(r))bad.add(r.id);else by.set(r.id,r)}
 const rows={},seen=new Set();
 for(const b of boards||[]){const kick=ts(b.kickoff),captured=ts(b.capturedAt),r=by.get(b.id);
  if(b.policy!=='soccer-player-archive-v1'||!['soccer:eng.1','soccer:uefa.champions','soccer:fifa.world'].includes(b.scope)||!b.modelVersion||!b.gameId||!(captured<kick&&kick<now)||!r||bad.has(b.id)||r.capturedAt!==b.capturedAt||b.source!=='https://site.api.espn.com/apis/site/v2/sports/soccer/'+b.scope.slice(7)+'/summary?event='+b.gameId)continue;
  const id=b.scope+'|'+b.gameId+'|'+kick;if(seen.has(id))continue;seen.add(id);
  for(const metric of ['goals','assists']){
   const comparisons=[];for(const p of b.candidates||[]){if(p.metric!==metric||!p.contextTrial||p.contextTrial.sample<8||!finite(p.expected)||!finite(p.contextTrial.expected)||![p.researchProbability,p.contextTrial.probability].every(v=>finite(v)&&v>=0&&v<=1))continue;
    const grades=(r.legs||[]).filter(x=>x.key===p.key);if(grades.length!==1)continue;const x=grades[0],v=x.actual,observed=ts(x.observedAt);if(x.source!==b.source||x.marketSettlement!==false||!Number.isSafeInteger(v)||v<0||x.status!==(v>=1?'hit':'miss')||!(kick<observed&&observed<=now))continue;
    comparisons.push({observed,brier:(p.researchProbability-Number(v>=1))**2-(p.contextTrial.probability-Number(v>=1))**2,mae:Math.abs(v-p.expected)-Math.abs(v-p.contextTrial.expected)});
   }
   if(comparisons.length)(rows[b.scope+'|'+b.modelVersion+'|'+metric]||=[]).push({id,kick,captured,observed:Math.max(...comparisons.map(x=>x.observed)),brier:mean(comparisons.map(x=>x.brier)),mae:mean(comparisons.map(x=>x.mae))});
  }
 }
 const groups={};for(const [k,x] of Object.entries(rows)){const part=partition(x,40,20),metrics=a=>({n:a.length,brierDelta:mean(a.map(z=>z.brier)),maeDelta:mean(a.map(z=>z.mae))}),train=metrics(part?.train||[]),holdout=metrics(part?.hold||[]);groups[k]={observations:x.length,train,holdout,through:new Date(Math.max(...x.map(z=>z.observed))).toISOString(),active:!!part&&train.brierDelta>.002&&holdout.brierDelta>.002&&train.maeDelta>0&&holdout.maeDelta>0}}
 return {version:VERSION,generatedAt:new Date(now).toISOString(),groups};
}
function soccerPlayerMode(report,scope,version,metric,now){
 const a=report?.groups?.[scope+'|'+version+'|'+metric],generated=ts(report?.generatedAt);
 return report?.version===VERSION&&generated<=now&&now-generated<48*3600000&&a?.active===true&&a.train?.n>=40&&a.holdout?.n>=20&&a.train.brierDelta>.002&&a.holdout.brierDelta>.002&&a.train.maeDelta>0&&a.holdout.maeDelta>0&&ts(a.through)<=generated;
}
const api={VERSION,lateResponse,tacticalFeature,soccerPlayerLearning,soccerPlayerMode,playerBuffer,tierBufferOrder,tierMode,tierPair,playerLearning,fixtureLearning,fixtureEstimate,tails};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyMarginLearning=api;
})(typeof globalThis!=='undefined'?globalThis:this);
