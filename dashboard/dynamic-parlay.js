/* Size-aware statistical parlay research. Neither a rank nor a historical
 * frequency is a calibrated win probability. No synthetic combo price/EV.
 * The selector never places trades, requests prices or alters prior captures. */
(function(root){'use strict';
const VERSION='dynamic-parlay-v1',LEGACY_CONSERVATIVE_VERSION='matchup-conservative-v1',CONSERVATIVE_VERSION='matchup-conservative-v2',finite=Number.isFinite;
// The matchup pool already passed the baseline history screen. Use history
// for ranking without imposing another hit-rate cutoff on that pool.
const CONSERVATIVE={label:'Conservative',historical:null,recent:.8,stress:.8,rankTolerance:0};
// Only validate old snapshots with the rule that was active at capture.
const LEGACY_CONSERVATIVE={...CONSERVATIVE,historical:.85};
const TIERS=[
 {min:2,max:3,label:'Moderately aggressive',historical:.85,recent:.8,stress:.8,rankTolerance:.035},
 {min:4,max:5,label:'Balanced',historical:.9,recent:.8,stress:.85,rankTolerance:0},
 {min:6,max:7,label:'Conservative',historical:.9,recent:1,stress:.9,rankTolerance:0},
 {min:8,max:10,label:'Extremely conservative',historical:.95,recent:1,stress:.95,rankTolerance:0}
];
const tierFor=n=>TIERS.find(t=>n>=t.min&&n<=t.max)||null;
const line=p=>p.line??p.threshold, direction=p=>p.direction||'over',key=p=>[p.gameId,p.playerId,p.metric,line(p),direction(p)].join(':');
const rank=p=>p.confidence??p.score??p.rank;
const rate=(h,n)=>Number.isInteger(h)&&Number.isInteger(n)&&n>0&&h>=0&&h<=n?h/n:null;
// Bounded price preference, separate from the statistical score and eligibility.
// Compare exact contracts at capture only. Historical frequency is not EV.
function priceGap(p,now){
 const q=p.quote,at=Date.parse(q?.checkedAt),end=Date.parse(q?.closeTime),start=Date.parse(p.date),h=rate(p.hit,p.sample);
 if(h===null||q?.source!=='Kalshi public market endpoint'||!q.eventTicker||!q.ticker?.startsWith(q.eventTicker+'-')||
    q.side!==(direction(p)==='over'?'YES':'NO')||!finite(q.ask)||q.ask<=0||q.ask>=1||
    !finite(at)||at>now||now-at>90000||!(end>now)||finite(start)&&start<=now||q.askSize!=null&&!(q.askSize>0))return null;
 return h-q.ask;
}
function priceAdjustment(p,now){
 const gap=priceGap(p,now);
 if(gap===null)return 0;
 return Math.max(-.04,Math.min(.04,gap*.2));
}
function byPrice(pool,now=Date.now()){
 const score=p=>rank(p)+priceAdjustment(p,now);
 return [...pool].sort((a,b)=>score(b)-score(a));
}
function evidence(p,kind){
 const historical=rate(p.hit,p.sample),recent=rate(p.recentHit,p.recentSample??Math.min(5,p.sample)),quality=p.selectionQuality,stress=kind==='matchup'?rate(quality?.stressHits,quality?.sample):null;
 return {historical,recent,stress,sample:p.sample,recentSample:p.recentSample??Math.min(5,p.sample)};
}
function qualifies(p,t,kind){
 if(!t||!p?.gameId||!p.playerId||!p.teamId||!p.metric||!Number.isInteger(line(p))||line(p)<1||!['over','under'].includes(direction(p))||p.questionable||p.questionableThisWeek||p.injuryVerified===false||!finite(rank(p)))return false;
 const e=evidence(p,kind);
 return e.sample>=7&&e.recentSample>=5&&finite(e.historical)&&(t.historical===null||e.historical>=t.historical)&&finite(e.recent)&&e.recent>=t.recent&&(kind!=='matchup'||qualityPass(p,t,e));
}
function qualityPass(p,t,e){return p.selectionQuality?.passed===true&&p.selectionQuality?.sample>=7&&finite(e.stress)&&e.stress>=t.stress&&p.selectionQuality.stressRate===e.stress}
function harder(a,b){return direction(a)==='under'?line(a)<line(b):line(a)>line(b)}
function sameTarget(a,b){return String(a.gameId)===String(b.gameId)&&String(a.playerId)===String(b.playerId)&&String(a.teamId)===String(b.teamId)&&a.metric===b.metric&&direction(a)===direction(b)}
// Selection heuristics only. A weak tail cannot ride on one excellent leg.
function quality(p,kind,now){
 const e=evidence(p,kind);
 const history=(p.hit+1)/(p.sample+2);
 return .55*rank(p)+.25*history+.10*e.recent+.10*(e.stress??history)+priceAdjustment(p,now);
}
// Compare complete cards. Aim for ten, with a stronger preference for reaching five.
// Scores are ranking heuristics, not probabilities or expected returns.
const targetLegs=10,preferredMinimum=5;
function supportsSize(p,n,now,sportsOnly){
 if(sportsOnly)return n<4||(p.hit+1)/(p.sample+2)>=Math.min(11/12,.80+.02*(n-4))-1e-9;
 const gap=priceGap(p,now);
 if(n<4)return gap===null||gap>=-1e-9;
 return gap!==null&&gap>=.02+.01*(n-4)-1e-9&&
  (p.hit+1)/(p.sample+2)>=Math.min(11/12,.80+.02*(n-4))-1e-9;
}
function cardScore(rows,kind,now,sportsOnly){
 const n=rows.length,scores=rows.map(p=>quality(p,kind,now)),floor=Math.min(...scores);
 if(Math.max(...scores)-floor>.05)return -Infinity;
 const mean=scores.reduce((a,b)=>a+b,0)/n;
 // Extra legs above five need increasing support from the weakest quote
 // and history. A narrow price margin favors stopping at five.
 const extra=Math.max(0,n-preferredMinimum);
 const support=extra?Math.min(...rows.map(p=>Math.min(sportsOnly?1:priceGap(p,now),(p.hit+1)/(p.sample+2)-.75))):0;
 return .6*floor+.4*mean-.006*Math.max(0,preferredMinimum-n)-.001*Math.max(0,targetLegs-n)+extra*.04*(support-.08-.005*extra);
}
function chooseForTier(pool,t,kind,n,compatible,now,sportsOnly){
 const available=pool.filter(p=>qualifies(p,t,kind)&&supportsSize(p,n,now,sportsOnly))
  .sort((a,b)=>quality(b,kind,now)-quality(a,kind,now)||key(a).localeCompare(key(b)));
 const selected=[],games=new Set(),players=new Map(),tickers=new Set();
 function allowed(p){
  const prior=players.get(String(p.playerId))||[];
  if(kind==='league'&&(games.has(String(p.gameId))||prior.length))return false; // diversify physical fixtures, not an independence claim
  if(prior.length>=2||prior.some(x=>x.metric===p.metric||x.metric==='pra'&&['pts','reb','ast'].includes(p.metric)||p.metric==='pra'&&['pts','reb','ast'].includes(x.metric))||p.quote?.ticker&&tickers.has(p.quote.ticker))return false;
  return selected.every(x=>compatible(x,p,n));
 }
 // Only within a short card, allow a harder version of the same target if its
 // evidence still clears the tier and its rank loss is within the stated bound.
 for(const p of available){
  if(!allowed(p))continue;
  const base=priceGap(p,now),tolerance=n===2?t.rankTolerance:t.rankTolerance/2;
  const alternative=tolerance&&base!==null?available.find(x=>{
   const gap=priceGap(x,now);
   return sameTarget(x,p)&&harder(x,p)&&gap!==null&&gap>base&&
    x.quote.ask<p.quote.ask&&rank(p)-rank(x)<=tolerance&&allowed(x);
  }):null;
  const pick=alternative||p;
  selected.push(pick);games.add(String(pick.gameId));players.set(String(pick.playerId),[...(players.get(String(pick.playerId))||[]),pick]);if(pick.quote?.ticker)tickers.add(pick.quote.ticker);
  if(selected.length===n)break;
 }
 return selected;
}
function select(pool,{kind='league',max=10,now=Date.now(),compatible=()=>true,sportsOnly=false}={}){
 // Live callers strip any previously saved quote before ranking or sizing.
 if(sportsOnly&&Array.isArray(pool))pool=pool.map(p=>p&&({...p,market:null,quote:null}));
 if(!['league','matchup'].includes(kind))throw Error('Invalid dynamic parlay kind');
 const rows=Array.isArray(pool)?pool:[],unique=new Map(),conflicts=new Set();
 for(const p of rows){if(!p||!p.gameId||!p.playerId)continue;const k=key(p),old=unique.get(k);if(old&&String(old.teamId)!==String(p.teamId))conflicts.add(k);else if(!old)unique.set(k,p)}
 const candidates=[...unique].filter(([k])=>!conflicts.has(k)).map(([,p])=>p),limit=Math.min(10,Math.max(0,Math.floor(max)));
 let legs=[],tier=null,best=-Infinity;
 const viableSizes=[];
 for(let n=2;n<=limit;n++){
  const t=tierFor(n),picked=chooseForTier(candidates,t,kind,n,compatible,now,sportsOnly);
  if(picked.length!==n)continue;
  const score=cardScore(picked,kind,now,sportsOnly);
  if(!finite(score))continue;
  viableSizes.push(n);
  if(score>best+1e-9){legs=picked;tier=t;best=score}
 }
 return {policy:VERSION,...(sportsOnly?{evidenceMode:'sports-v5.1'}:{}),selectionRule:'adaptive-size',targetLegs,preferredMinimum,viableSizes,kind,status:legs.length?'research-ready':'insufficient-qualified-legs',legCount:legs.length,tier:tier?.label??null,thresholds:tier?{historical:tier.historical,recent:tier.recent,stress:kind==='matchup'?tier.stress:null,rankTolerance:tier.rankTolerance}:null,qualifiedCandidates:candidates.filter(p=>qualifies(p,TIERS[0],kind)).length,keys:legs.map(key),legs,calibrated:false,jointProbability:null,combinedPrice:null,expectedValue:null,marketStatus:'combo-price-and-fees-unverified'};
}
// Sports-only same-fixture cards maximize qualified depth before comparing
// scores. Unresolved pair evidence is reported separately, never independence.
function conservativeEligible(p){return qualifies(p,CONSERVATIVE,'matchup')&&rank(p)>=.68}
function conservative(pool,{max=10,compatible=()=>true,now=Date.now()}={}){
 const limit=Math.min(10,Math.max(0,Math.floor(max))),unique=new Map(),ambiguous=new Set();
 for(const input of Array.isArray(pool)?pool:[]){
  if(!input)continue;const p={...input,market:null,quote:null,gap:null};
  if(!conservativeEligible(p))continue;
  const k=key(p),old=unique.get(k);
  if(old&&String(old.teamId)!==String(p.teamId))ambiguous.add(k);else if(!old)unique.set(k,p);
 }
 const q=p=>quality(p,'matchup',now),rows=[...unique].filter(([k])=>!ambiguous.has(k)).map(([,p])=>p).sort((a,b)=>q(b)-q(a)||key(a).localeCompare(key(b)));
 // Prefer another qualified player before doubling up on one player.
 // A second distinct, compatible metric can still complete a deeper card.
 const canAdd=(picked,p)=>{if(picked.length&&String(picked[0].gameId)!==String(p.gameId))return false;const prior=picked.filter(x=>String(x.playerId)===String(p.playerId));return prior.length<2&&!prior.some(x=>x.metric===p.metric||x.metric==='pra'&&['pts','reb','ast'].includes(p.metric)||p.metric==='pra'&&['pts','reb','ast'].includes(x.metric))&&picked.every(x=>compatible(x,p,limit));};
 const fill=(order,diverse=true)=>{
  const picked=[],later=[],players=new Set();
  for(const p of order){
   if(picked.length>=limit)break;
   if(diverse&&players.has(String(p.playerId))){later.push(p);continue}
   if(canAdd(picked,p)){picked.push(p);players.add(String(p.playerId))}
  }
  for(const p of later){if(picked.length>=limit)break;if(canAdd(picked,p))picked.push(p)}
  return picked;
 };
 const breadth=a=>new Set(a.map(p=>String(p.playerId))).size;
 let best=fill(rows);
 const consider=a=>{
  if(a.length>best.length||a.length===best.length&&(breadth(a)>breadth(best)||
    breadth(a)===breadth(best)&&a.reduce((n,p)=>n+q(p),0)>best.reduce((n,p)=>n+q(p),0)))best=a;
 };
 if(best.length<limit)consider(fill(rows,false));
 // A bounded multi-start avoids one early correlated leg needlessly blocking
 // several compatible players. Never relax the fixed evidence floor.
 for(const seed of rows.slice(0,40)){
  if(best.length===limit&&breadth(best)===limit)break;
  const order=[seed,...rows.filter(p=>p!==seed)];
  consider(fill(order));
  if(best.length<limit)consider(fill(order,false));
 }
 const legs=best.length>=2?best.sort((a,b)=>q(b)-q(a)||key(a).localeCompare(key(b))):[];
 return {policy:CONSERVATIVE_VERSION,evidenceMode:'sports-v5.1',selectionRule:'qualified-depth-first',targetLegs:10,preferredMinimum:5,viableSizes:Array.from({length:Math.max(0,legs.length-1)},(_,i)=>i+2),kind:'matchup',status:legs.length?'research-ready':'insufficient-qualified-legs',legCount:legs.length,tier:legs.length?CONSERVATIVE.label:null,thresholds:legs.length?{historical:CONSERVATIVE.historical,recent:CONSERVATIVE.recent,stress:CONSERVATIVE.stress,rankTolerance:0}:null,qualifiedCandidates:rows.length,keys:legs.map(key),legs,calibrated:false,jointProbability:null,combinedPrice:null,expectedValue:null,marketStatus:'combo-price-and-fees-unverified'};
}
// V5.2 Sharp Money: production research cards prioritize individual evidence,
// not card length. Historical policies above remain readable for frozen grades.
// A statistical score is not a calibrated probability or betting value.
const SHARP_VERSION='sharp-money-v1';
const SHARP={historical:.70,recent:.8,stress:.8,rankTolerance:0};
function sharpEligible(p,kind){
 return qualifies(p,SHARP,kind)&&rank(p)>=.68&&rank(p)<=1;
}
function strongSharp(p,kind,n){
 const e=evidence(p,kind);
 // Extra legs require exceptional consistency, not a universal 85% cutoff.
 return sharpEligible(p,kind)&&e.sample>=(n===3?20:10)&&e.historical>=.95&&e.recent===1&&rank(p)>=.8&&(kind!=='matchup'||e.stress>=.9);
}
function cleanSharp(p){
 // Strip quote/rank preferences. Callers supply independent sports scores.
 const {quote,market,gap,priceGap,marketRank,marketRankScore,marketProbability,...rest}=p;
 return {...rest,quote:null,market:null,gap:null};
}
function sharpScore(p,kind){
 const e=evidence(p,kind),history=(p.hit+1)/(p.sample+2);
 const contextual=rate(p.context?.adjustedHits,p.context?.sample);
 const lift=contextual===null?0:clampSharp(contextual-e.historical,-.1,.1);
 return .50*rank(p)+.25*history+.15*e.recent+.10*(e.stress??history)+.15*lift;
}
function clampSharp(x,lo,hi){return Math.min(hi,Math.max(lo,x))}
function sharpIdentity(p){
 return !!(p?.gameId&&p.playerId&&p.teamId&&p.metric&&Number.isInteger(line(p))&&line(p)>0&&
  ['over','under'].includes(direction(p))&&finite(rank(p))&&rank(p)>=0&&rank(p)<=1&&
  rate(p.hit,p.sample)!==null&&p.sample>=7&&rate(p.recentHit,p.recentSample??Math.min(5,p.sample))!==null&&
  !p.questionable&&!p.questionableThisWeek&&p.injuryVerified!==false);
}
function sharpWatch(p){
 return p?{key:key(p),name:String(p.name||'Player '+p.playerId).slice(0,120),
  label:String(p.label||line(p)+' '+p.metric+' '+direction(p)).slice(0,120),
  status:'unqualified-watchlist',hit:p.hit,sample:p.sample}:null;
}
function jointVerified(j,n){
 return Number.isInteger(j?.commonGames)&&j.commonGames>=(n===3?20:7)&&Number.isInteger(j.hits)&&
  j.hits>=0&&j.hits<=j.commonGames&&j.rate===j.hits/j.commonGames&&j.rate>=.9;
}
function sharp(pool,{kind='league',max=3,now=Date.now(),compatible=()=>true,joint=()=>null}={}){
 if(!['league','matchup'].includes(kind))throw Error('Invalid sharp card kind');
 const unique=new Map(),ambiguous=new Set();
 for(const input of Array.isArray(pool)?pool:[]){
  if(!sharpIdentity(input)||finite(Date.parse(input.date))&&Date.parse(input.date)<=now)continue;
  const p=cleanSharp(input),k=key(p),old=unique.get(k);
  if(old&&(String(old.teamId)!==String(p.teamId)||rank(old)!==rank(p)||old.hit!==p.hit||old.sample!==p.sample||old.recentHit!==p.recentHit))ambiguous.add(k);
  else if(!old)unique.set(k,p);
 }
 const candidates=[...unique].filter(([k])=>!ambiguous.has(k)).map(([,p])=>p);
 const ordered=candidates.filter(p=>sharpEligible(p,kind)).sort((a,b)=>sharpScore(b,kind)-sharpScore(a,kind)||key(a).localeCompare(key(b)));
 const limit=Math.min(3,Math.max(0,Math.floor(max)));
 const best=limit?ordered[0]:null,legs=best?[best]:[],viableSizes=best?[1]:[];
 let jointEvidence=null;
 // Only expand the strongest single with equally exceptional, distinct players.
 // Do not substitute a weak second leg for a stronger conservative single.
 const distinct=(a,b)=>String(a.playerId)!==String(b.playerId)&&(kind==='league'?String(a.gameId)!==String(b.gameId):String(a.gameId)===String(b.gameId));
 if(best){
  for(let n=2;n<=limit;n++){
   if(!strongSharp(best,kind,n))break;
   const choices=ordered.filter(p=>p!==best&&strongSharp(p,kind,n)&&sharpScore(best,kind)-sharpScore(p,kind)<=.025).slice(0,40);
   let found=null,observed=null;
   const consider=rows=>{
    if(!rows.every((a,i)=>rows.slice(i+1).every(b=>distinct(a,b)&&compatible(a,b,n))))return;
    const j=kind==='matchup'?joint(rows):null;
    if(kind==='matchup'&&!jointVerified(j,n))return;
    found=rows;observed=j?{commonGames:j.commonGames,hits:j.hits,rate:j.rate}:null;
   };
   if(n===2){for(const a of choices){consider([best,a]);if(found)break;}}
   else{for(let i=0;i<choices.length&&!found;i++)for(let j=i+1;j<choices.length&&!found;j++)consider([best,choices[i],choices[j]])}
   if(!found)break;
   legs.splice(0,legs.length,...found);viableSizes.push(n);jointEvidence=observed;
  }
 }
 const tier=legs.length===1?'Conservative single':legs.length===2?'Sharp double':legs.length===3?'Sharp triple':null;
 const watchlist=legs.length?null:sharpWatch(candidates.sort((a,b)=>rank(b)-rank(a)||key(a).localeCompare(key(b)))[0]);
 return {policy:SHARP_VERSION,evidenceMode:'sports-v5.1',selectionRule:'sharp-quality-first',targetLegs:null,preferredMinimum:null,
  viableSizes,kind,status:legs.length?'research-ready':'insufficient-qualified-legs',legCount:legs.length,tier,
  thresholds:legs.length?{...SHARP,stress:kind==='matchup'?SHARP.stress:null}:null,qualifiedCandidates:ordered.length,
  keys:legs.map(key),legs,watchlist,jointEvidence,calibrated:false,jointProbability:null,combinedPrice:null,expectedValue:null,
  marketStatus:'combo-price-and-fees-unverified'};
}
function validSharp(board,legs){
 if(!board||board.policy!==SHARP_VERSION||board.evidenceMode!=='sports-v5.1'||board.selectionRule!=='sharp-quality-first'||
  board.targetLegs!==null||board.preferredMinimum!==null||!['matchup','league'].includes(board.kind)||!Array.isArray(legs)||
  board.legCount!==legs.length||legs.length>3||!Array.isArray(board.keys)||board.keys.length!==legs.length||
  new Set(board.keys).size!==legs.length||board.keys.some((k,i)=>k!==key(legs[i]))||
  board.calibrated!==false||board.jointProbability!==null||board.combinedPrice!==null||board.expectedValue!==null||
  board.marketStatus!=='combo-price-and-fees-unverified'||!Number.isInteger(board.qualifiedCandidates)||board.qualifiedCandidates<legs.length||
  JSON.stringify(board.viableSizes)!==JSON.stringify(Array.from({length:legs.length},(_,i)=>i+1)))return false;
 if(!legs.length)return board.tier===null&&board.thresholds===null&&board.status==='insufficient-qualified-legs'&&board.jointEvidence===null&&
  (board.watchlist===null||board.watchlist?.status==='unqualified-watchlist'&&typeof board.watchlist.key==='string'&&typeof board.watchlist.label==='string'&&typeof board.watchlist.name==='string'&&rate(board.watchlist.hit,board.watchlist.sample)!==null);
 const t=board.thresholds,k=board.kind,n=legs.length;
 if(board.status!=='research-ready'||board.tier!==['','Conservative single','Sharp double','Sharp triple'][n]||board.watchlist!==null||
  t?.historical!==SHARP.historical||t.recent!==SHARP.recent||t.stress!==(k==='matchup'?SHARP.stress:null)||t.rankTolerance!==0||
  !legs.every(p=>p.quote===null&&p.market==null&&sharpEligible(p,k))||
  new Set(legs.map(p=>String(p.playerId))).size!==n||new Set(legs.map(p=>String(p.gameId))).size!==(k==='matchup'?1:n))return false;
 if(n>1&&!legs.every(p=>strongSharp(p,k,n)))return false;
 return k==='matchup'&&n>1?jointVerified(board.jointEvidence,n):board.jointEvidence===null;
}
function sharpV2(pool,opts={}){
 const V=root.CurrentscySharpMoneyV2||(typeof require==='function'?require('../ai-core/sharp-money-v2.js'):null);
 if(!V)throw Error('Statistical card engine unavailable');
 const kind=opts.kind||'league';
 return V.select(pool,{...opts,fallback:rows=>sharp(rows,{kind,max:1,now:opts.now}).legs[0]||null});
}
function summary(board){const {legs,...meta}=board;return meta}
function valid(board,legs){
 if(board?.policy===SHARP_VERSION)return validSharp(board,legs);
 if(board?.policy==='sharp-money-v2'){const V=root.CurrentscySharpMoneyV2||(typeof require==='function'?require('../ai-core/sharp-money-v2.js'):null);return !!V&&V.valid(board,legs)&&(board.status!=='ordinary-research'||legs.every(p=>sharpEligible(p,board.kind)));}
 if(!board||![VERSION,LEGACY_CONSERVATIVE_VERSION,CONSERVATIVE_VERSION].includes(board.policy)||!['league','matchup'].includes(board.kind)||!Array.isArray(legs)||board.legCount!==legs.length||!Array.isArray(board.keys)||board.keys.length!==legs.length||new Set(board.keys).size!==legs.length||board.keys.some((k,i)=>k!==key(legs[i]))||board.calibrated!==false||board.jointProbability!==null||board.combinedPrice!==null||board.expectedValue!==null||board.marketStatus!=='combo-price-and-fees-unverified')return false;
 const fixed=board.policy===CONSERVATIVE_VERSION?CONSERVATIVE:board.policy===LEGACY_CONSERVATIVE_VERSION?LEGACY_CONSERVATIVE:null;
 if(fixed&&(board.kind!=='matchup'||board.selectionRule!=='qualified-depth-first'||board.evidenceMode!=='sports-v5.1'||legs.length>10||legs.some(p=>p.quote!==null||rank(p)<.68)))return false;
 if(!legs.length)return board.status==='insufficient-qualified-legs'&&board.tier===null&&board.thresholds===null;
 if(fixed&&legs.length<2)return false;
 const t=fixed||tierFor(legs.length),f=board.thresholds;
 if(!t||board.status!=='research-ready'||board.tier!==t.label||f?.historical!==t.historical||f?.recent!==t.recent||f?.stress!==(board.kind==='matchup'?t.stress:null)||f?.rankTolerance!==t.rankTolerance||!legs.every(p=>qualifies(p,t,board.kind)))return false;
 if(board.kind==='league'&&(new Set(legs.map(p=>String(p.gameId))).size!==legs.length||new Set(legs.map(p=>String(p.playerId))).size!==legs.length))return false;
 return true;
}
// Keep original daily/weekly picks separate from the frozen dynamic card,
// but grade the union exactly once against the existing official stat source.
function validLeague(b){
 const d=b?.dynamicParlay,cap=Date.parse(b?.capturedAt);
 return !!(d&&d.kind==='league'&&valid(d,d.legs)&&finite(cap)&&(d.policy!=='sharp-money-v2'||Date.parse(d.capturedAt)===cap)&&Array.isArray(b.games)&&d.legs.every(p=>p.key===key(p)&&Date.parse(p.date)>cap&&b.games.some(g=>String(g.id)===String(p.gameId)&&Date.parse(g.date)===Date.parse(p.date)&&[String(g.awayId),String(g.homeId)].includes(String(p.teamId)))));
}
function allPicks(b){const rows=new Map();for(const p of [...(b?.picks||[]),...(validLeague(b)?b.dynamicParlay.legs:[])])if(!rows.has(key(p)))rows.set(key(p),p);return [...rows.values()]}
function leagueBoard(pool,picks,games,now,phase4=false){
 const eligible=(pool||[]).filter(p=>p&&Date.parse(p.date)>now&&games.some(g=>String(g.id)===String(p.gameId)&&Date.parse(g.date)===Date.parse(p.date)&&(g.competitors||[]).some(c=>String(c.team?.id)===String(p.teamId))));
 const board=phase4?sharpV2(eligible,{kind:'league',now}):sharp(eligible,{kind:'league',now});
 return {...board,legs:board.legs.map(p=>({...p,line:line(p),direction:direction(p),key:key(p),market:null,quote:null,marketStatus:'disabled'}))};
}
const api={SHARP_VERSION,sharp,sharpV2,sharpEligible,validSharp,priceAdjustment,byPrice,VERSION,LEGACY_CONSERVATIVE_VERSION,CONSERVATIVE_VERSION,CONSERVATIVE,conservativeEligible,conservative,TIERS,tierFor,key,evidence,qualifies,select,summary,valid,validLeague,allPicks,leagueBoard};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyDynamicParlay=api;
})(typeof window!=='undefined'?window:globalThis);
