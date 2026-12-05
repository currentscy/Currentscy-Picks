/* Matchup-only research board. Prices are exact read-only Kalshi asks; gaps are not calibrated expected value. */
(function(root){'use strict';
const finite=Number.isFinite;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),mean=v=>v.reduce((s,x)=>s+x,0)/v.length;
const shrink=(h,n)=>(h+1)/(n+2);
function evaluate(p,sport){
 const x=p.matchupInputs,line=p.threshold??p.line,direction=p.direction||'over',sign=direction==='under'?-1:1;
 if(!x||x.available!==true||!finite(line)||!Array.isArray(x.values)||x.values.length<7||!x.values.every(finite)||!Array.isArray(x.workloads)||x.workloads.length<5||!x.workloads.every(finite)||x.opponentGames<5||!finite(x.opponentAllowed)||!finite(x.opponentBaseline)||x.opponentBaseline<=0||x.roleChanged)return null;
 const values=x.values.slice(0,10),work=x.workloads.slice(0,10),w=mean(work);if(w<=0||mean(values)<=0)return null;
 const recentWork=mean(work.slice(0,5)),workRatio=recentWork/w,opRatio=x.opponentAllowed/x.opponentBaseline;
 // Conservative bounded production adjustments, using a two-team historical positional baseline, not a league-wide or individual defender grade.
 const opponent=clamp((opRatio-1)*.35,-.10,.10),workload=clamp((workRatio-1)*.4,-.08,.08);
 let script=0,scriptText='Game script not quantified';
 if(finite(x.margin)){
  const big=sport==='nfl'?7:10;
  if(sport==='nfl'&&Math.abs(x.margin)>=big){
   const lead=x.margin>0;
   if(p.metric==='rushYds'&&['RB','FB'].includes(p.position)){script=lead?.06:-.06;scriptText=lead?'Projected lead may support carries':'Projected deficit may reduce carries'}
   else if(['passYds','passCmp','recYds','receptions'].includes(p.metric)){script=lead?-.04:.04;scriptText=lead?'Projected lead may reduce passing volume':'Projected deficit may increase passing volume'}
   else scriptText='No validated workload adjustment for this metric';
  }else if(sport==='nba'&&Math.abs(x.margin)>=big){script=-.035;scriptText='Projected wide margin may reduce starter minutes'}
  else scriptText='Projected close game; no script adjustment';
 }
 const multiplier=1+opponent+workload+script,hit=v=>direction==='under'?v<line:v>=line,adjusted=values.map(v=>v*multiplier);
 const hits=values.filter(hit).length,recent=values.slice(0,5).filter(hit).length,adjHits=adjusted.filter(hit).length,adjRecent=adjusted.slice(0,5).filter(hit).length;
 const favorable=sign*(opponent+workload+script),rate=shrink(adjHits,values.length),recentRate=shrink(adjRecent,5);
 // Weighted likelihood evidence, not a calibrated win probability. Market data is deliberately absent.
 const score=clamp(.65*rate+.25*recentRate+.10*shrink(hits,values.length)+clamp(favorable*.30,-.04,.04),0,1);
 if(hits/values.length<.70||recent<3||adjHits/values.length<.70||score<.68||favorable<-.09)return null;
 return {score,adjustedHits:adjHits,sample:values.length,recentHits:recent,opRatio,workRatio,script,scriptText,projectedMean:mean(adjusted),opponent,workload,model:'v4.2.21-contextual-frequency',calibrated:false};
}
function rank({sport,gameId,candidates,quoteFor=()=>null}){
 if(!['nfl','nba'].includes(sport))return {legs:[],qualified:0,unpriced:0};
 const pool=[],seen=new Set();
 for(const p of candidates||[]){
  if(String(p.gameId)!==String(gameId)||!p.playerId||!p.teamId||p.questionable||p.questionableThisWeek||!finite(p.hit)||!finite(p.sample)||p.sample<7||p.hit/p.sample<.7||!finite(p.recentHit)||p.recentHit<3||p.hit>p.sample||p.recentHit>5)continue;
  const line=sport==='nfl'?p.threshold:p.line,direction=p.direction||'over';
  if(!finite(line)||!p.metric||!['over','under'].includes(direction))continue;
  const k=[p.playerId,p.metric,line,direction].join(':');if(seen.has(k))continue;seen.add(k);
  const context=evaluate(p,sport);if(!context)continue;
  const raw=quoteFor(p),q=raw&&raw.ticker&&raw.side===(direction==='over'?'YES':'NO')&&finite(raw.ask)&&raw.ask>0&&raw.ask<1?raw:null;
  const observed=p.hit/p.sample,gap=q?observed-q.ask:null;
  pool.push({...p,line,direction,observed,gap,confidence:context.score,context,quote:q});
 }
 // Ranking and line choice never use market price, availability of a quote, or the price gap.
 pool.sort((a,b)=>b.confidence-a.confidence||b.context.adjustedHits/b.context.sample-a.context.adjustedHits/a.context.sample||b.observed-a.observed||String(a.playerId).localeCompare(String(b.playerId))||a.metric.localeCompare(b.metric)||Math.abs(a.line-a.context.projectedMean)-Math.abs(b.line-b.context.projectedMean)||a.line-b.line);
 const legs=[],byPlayer=new Map(),tickers=new Set();
 for(const p of pool){
  const prior=byPlayer.get(String(p.playerId))||[];
  if(prior.length>=2||p.quote&&tickers.has(p.quote.ticker))continue;
  if(prior.some(x=>x.metric===p.metric||x.metric==='pra'&&['pts','reb','ast'].includes(p.metric)||p.metric==='pra'&&['pts','reb','ast'].includes(x.metric)))continue;
  legs.push({...p,samePlayer:prior.length>0});prior.push(p);byPlayer.set(String(p.playerId),prior);if(p.quote)tickers.add(p.quote.ticker);if(legs.length===10)break;
 }
 const repeated=new Set(legs.filter(x=>x.samePlayer).map(x=>String(x.playerId)));
 return {legs:legs.map(x=>({...x,samePlayer:repeated.has(String(x.playerId))})),qualified:pool.length,unpriced:legs.filter(x=>!x.quote).length,priced:legs.filter(x=>x.quote).length,sort:'matchup',correlated:legs.length>1,calibrated:false};
}
function summary(p){
 const out=[],f=x=>finite(x)?x.toFixed(1):null;
 if(p.context){const c=p.context,sg=p.direction==='under'?-1:1;out.push('Context-adjusted production: '+f(c.projectedMean)+' · '+c.adjustedHits+'/'+c.sample+' historical outcomes still meet this line after adjustments');out.push('Opponent positional production vs two-team sample: '+(100*(c.opRatio-1)).toFixed(0)+'% · '+(sg*c.opponent>0?'supports this direction':sg*c.opponent<0?'works against this direction':'neutral'));out.push('Recent workload vs sample: '+(100*(c.workRatio-1)).toFixed(0)+'% · '+c.scriptText);}
 if(p.receivingRole){const r=p.receivingRole;out.push(f(r.targetsPerGame)+' targets/game · '+Math.round(r.share*100)+'% of tracked WR targets ('+r.games+' common games)')}
 else if(finite(p.usageMean))out.push(f(p.usageMean)+' '+({targets:'targets',passAtt:'pass attempts',rushAtt:'carries'}[p.usageMetric]||'usage')+'/game');
 else if(finite(p.minutes))out.push(f(p.minutes)+' minutes/game');
 if(finite(p.opponentAllowed)&&p.opponentGames>=5){const unit={recYds:'receiving yds',rushYds:'rushing yds',passYds:'passing yds',receptions:'receptions',passCmp:'completions',pts:'points',reb:'rebounds',ast:'assists',threes:'threes',pra:'PRA'}[p.metric]||p.metric;
 out.push((p.opponent||'Opponent')+' allows '+f(p.opponentAllowed)+' '+unit+'/game to '+(p.opponentPosition?({G:'guards',F:'forwards',C:'centers'}[p.opponentPosition]||p.opponentPosition+'s'):p.position+'s')+' as a group ('+p.opponentGames+' games)');}
 if(p.h2hGames>=2&&finite(p.h2hHits))out.push('Prior opponent: '+p.h2hHits+'/'+p.h2hGames);
 return out;
}
function roleLabel(p){return p.receivingRole?.label||(p.position==='WR'&&p.depthRole?'WR · depth '+String(p.depthRole).replace(/^WR/,''):p.role||p.position||'')}
function key(p){return [p.gameId,p.playerId,p.metric,p.threshold??p.line,p.direction||'over'].join(':')}
const api={rank,evaluate,summary,roleLabel,key};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyParlays=api;
})(typeof window!=='undefined'?window:globalThis);
