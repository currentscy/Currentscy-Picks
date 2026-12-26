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
function summary(board){const {legs,...meta}=board;return meta}
function valid(board,legs){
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
 return !!(d&&d.kind==='league'&&valid(d,d.legs)&&finite(cap)&&Array.isArray(b.games)&&d.legs.every(p=>p.key===key(p)&&Date.parse(p.date)>cap&&b.games.some(g=>String(g.id)===String(p.gameId)&&Date.parse(g.date)===Date.parse(p.date)&&[String(g.awayId),String(g.homeId)].includes(String(p.teamId)))));
}
function allPicks(b){const rows=new Map();for(const p of [...(b?.picks||[]),...(validLeague(b)?b.dynamicParlay.legs:[])])if(!rows.has(key(p)))rows.set(key(p),p);return [...rows.values()]}
function leagueBoard(pool,picks,games,now){
 const eligible=(pool||[]).filter(p=>p&&Date.parse(p.date)>now&&games.some(g=>String(g.id)===String(p.gameId)&&Date.parse(g.date)===Date.parse(p.date)&&(g.competitors||[]).some(c=>String(c.team?.id)===String(p.teamId))));
 const board=select(eligible,{kind:'league',now,sportsOnly:true});
 return {...board,legs:board.legs.map(p=>({...p,line:line(p),direction:direction(p),key:key(p),market:null,quote:null,marketStatus:'disabled'}))};
}
const api={priceAdjustment,byPrice,VERSION,LEGACY_CONSERVATIVE_VERSION,CONSERVATIVE_VERSION,CONSERVATIVE,conservativeEligible,conservative,TIERS,tierFor,key,evidence,qualifies,select,summary,valid,validLeague,allPicks,leagueBoard};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyDynamicParlay=api;
})(typeof window!=='undefined'?window:globalThis);

