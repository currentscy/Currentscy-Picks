'use strict';
// Context boards have their own pregame record. They never replace the original
// weekly/daily rankings or contribute extra observations to matchup learning.
const I=require('../ai-core/player-intelligence-v647.js'),D=require('../dashboard/dynamic-parlay.js'),P=require('../dashboard/matchup-parlays.js'),{ptDay}=require('../dashboard/basketball-picks.js');
const POLICY='league-matchups-v3',ts=Date.parse,finite=Number.isFinite;
const clamp=x=>Math.max(-1,Math.min(1,x));
// These are statistical milestones, never fetched lines. The NFL selector
// applies its position/role bounds, history and availability checks to each.
function nflCandidates(input,expand,script=false){
 const N=require('../dashboard/nfl-player-picks.js'),base=N.candidates(input).pool;
 const keys=new Map(base.map(p=>[D.key(p),p])),add=(rows,flag)=>{for(const p of rows){const k=D.key(p),prior=keys.get(k);if(prior){if(flag==='scriptOnly'&&prior.leagueOnly)prior.scriptEligible=true;continue;}const row={...p,[flag]:true};keys.set(k,row);base.push(row)}};
 if(expand){
  const yardage=Array.from({length:24},(_,i)=>(i+1)*5);
  const lines={recYds:yardage,rushYds:yardage,passYds:[175,200,225,250,275,300,325,350],passCmp:[14,16,18,20,22,24,26,28,30],receptions:[2,3,4,5,6,7,8,9,10]};
  add(N.candidates({...input,linesFor:({metric})=>lines[metric]||[]}).pool,'leagueOnly');
 }
 if(script)add(N.candidates({...input,scriptLadder:true}).pool,'scriptOnly');
 return base;
}
function project(p){
 if(!D.conservativeEligible(p)||p.hit/p.sample<.70||!p.matchupInputs?.available)return null;
 const c=p.context,x=p.matchupInputs,values=x.values.slice(0,10);
 if(!c||values.length!==p.sample||!values.every(finite)||!Number.isInteger(x.opponentGames)||x.opponentGames<5||
    ![c.projectedMean,c.opRatio,c.workRatio,c.opponent,c.workload,c.script].every(finite))return null;
 const mean=values.reduce((a,v)=>a+v,0)/values.length;
 if(mean<=0||c.projectedMean<=0)return null;
 const sign=p.direction==='under'?-1:1;
 // A 5+ and an under 5 are opposite sides of the same integer boundary.
 const boundary=p.line-.5,margin=sign*(c.projectedMean-boundary);
 if(margin<=0)return null;
 const spread=Math.max(1,Math.sqrt(values.reduce((a,v)=>a+(v-mean)**2,0)/values.length));
 const shift=sign*(c.projectedMean-mean),lift=shift/mean;
 const support=sign*(c.opponent+c.script+(c.tacticalAdjustment||0));
 // Stats settle in integers. A projected 0.98 is still one three, not zero.
 // Recheck both directions on the actual projection, including efficiency.
 const hits=ratio=>values.filter(v=>sign*(Math.round(v*ratio)-boundary)>0).length;
 const adjustedHits=hits(c.projectedMean/mean),stressHits=hits(c.projectedMean/mean-sign*.05);
 if(stressHits/p.sample<.80||stressHits!==p.selectionQuality.stressHits||adjustedHits!==c.adjustedHits)return null;
 const gain=(adjustedHits-p.hit)/p.sample;
 const evidence=Math.sqrt(p.sample/10*Math.min(1,x.opponentGames/10));
 // A perfect record at an easy line must not always beat a tighter one.
 // Scale by within-player dispersion so yards cannot swamp assists.
 const change=clamp(shift/spread)*evidence,room=sign*(mean-boundary)/spread;
 const relevance=1-Math.min(1,Math.max(0,room)/1.5);
 const confidence=.65*(adjustedHits+1)/(p.sample+2)+.25*(p.recentHit+1)/7+.10*(p.hit+1)/(p.sample+2);
 const robustness=.65*confidence+.35*stressHits/p.sample;
 const individual=.60*robustness+.18*relevance+.16*change+.06*clamp(gain*5);
 // Require an identifiable opponent, tactical or game-script contribution,
 // beyond workload alone. Ignore changes smaller than rounding noise and
 // lines already more than one typical deviation inside the player's mean.
 const dynamic=lift>=.02&&support>0&&room<=1?
  .35*robustness+.30*change+.15*clamp(support*10)*evidence+.12*relevance+.08*clamp(gain*5):null;
 // Explicit allowlist. No quotes, market-derived ranks, or raw game logs.
 return {key:D.key(p),gameId:String(p.gameId),date:p.date,playerId:String(p.playerId),teamId:String(p.teamId),
  name:p.name,position:p.position,role:P.roleLabel(p),...(p.roleEvidence?{roleEvidence:p.roleEvidence}:{}),team:p.team,opponent:p.opponent,metric:p.metric,
  line:p.line,direction:p.direction,label:p.label,hit:p.hit,sample:p.sample,recentHit:p.recentHit,recentSample:5,
  stressHits,adjustedHits,mean,projected:c.projectedMean,
  workRatio:c.workRatio,opRatio:c.opRatio,opponentGames:x.opponentGames,script:c.script,scriptText:c.scriptText,
  tactical:c.tacticalAdjustment||0,workload:c.workload,opponentEffect:c.opponent,confidence,
  lift,individual,dynamic};
}
function select(pool,kind){
 const dynamic=kind==='dynamic',selected=[],players=new Set(),games=new Map();
 const ranked=pool.filter(p=>finite(p[kind])).sort((a,b)=>b[kind]-a[kind]||b.confidence-a.confidence||a.key.localeCompare(b.key));
 for(const p of ranked){
  const count=games.get(p.gameId)||0;
  if(players.has(p.playerId)||count>=(dynamic?1:3))continue;
  selected.push(p);players.add(p.playerId);games.set(p.gameId,count+1);
  if(selected.length===10)break;
 }
 return dynamic&&selected.length<2?[]:selected;
}
function nextEdition(sport,scheduled,now,previous=[]){
 if(!['nfl','nba'].includes(sport)||!finite(now))return null;
 const day=ptDay(now),today=scheduled.filter(g=>finite(ts(g.date))&&ptDay(g.date)===day);
 if(!today.length||today.some(g=>ts(g.date)<=now||g.started))return null;
 const firstStart=Math.min(...today.map(g=>ts(g.date)));
 const phase=firstStart-now>90*60000?'opening':'pregame',id=[sport,day,phase,'v3'].join('-');
 if(previous.some(b=>b.id===id||ts(b.firstStart)<=now||b.policy===POLICY&&b.phase==='pregame'))return null;
 return {day,today,firstStart,phase,id};
}
function capture(sport,scheduled,verified,now,previous=[],validation=null,{phase4=false,adaptiveReport=null}={}){
 const edition=nextEdition(sport,scheduled,now,previous);
 if(!edition)return null;
 const {day,today,firstStart,phase,id}=edition;
 const games=[],pool=[],raw=new Map();
 for(const g of today.sort((a,b)=>ts(a.date)-ts(b.date)||String(a.id).localeCompare(String(b.id)))){
  const item=verified.get(String(g.id)),b=item?.board;
  if(!b||b.sport!==sport||!b.sportsOnly||!b.personnelVerified||b.gameId!==String(g.id)||
     ts(b.kickoff)!==ts(g.date)||!(ts(b.capturedAt)<=now)||!b.awayId||!b.homeId)continue;
  games.push({gameId:b.gameId,kickoff:b.kickoff,awayId:b.awayId,homeId:b.homeId,checkedAt:b.capturedAt});
  for(const p of item.pool){
   if(p.gameId!==b.gameId||ts(p.date)!==ts(b.kickoff)||![b.awayId,b.homeId].includes(p.teamId))continue;
   const row=project(p);if(row){pool.push(row);raw.set(row.key,p)}
  }
 }
 // A transient outage must not replace a complete opening board near kickoff.
 if(!games.length||previous.some(b=>b.games.some(g=>!games.some(x=>x.gameId===g.gameId))))return null;
 const picks=select(pool,'individual');
 // Prefer contextual opportunities, then fall back to a conservative single.
 const context=pool.filter(p=>finite(p.dynamic)),opts={kind:'league',now,max:context.length?3:1},sharp=phase4?D.sharpV2(context.length?context:pool,{...opts,forecastFor:p=>I.fromCandidate(sport,raw.get(p.key),now,validation,true,adaptiveReport),historyFor:p=>raw.get(p.key)?.matchupInputs?.datedValues,validation:adaptiveReport?.joint}):D.sharp(context.length?context:pool,opts);
 const legs=sharp.legs.map(p=>({...pool.find(x=>x.key===p.key),...(phase4?{intelligence:p.intelligence}: {})}));

 if(!picks.length&&!previous.length)return null;
 const enrich=p=>{const x=raw.get(p.key);return x&&!Object.hasOwn(p,'intelligence')?{...p,intelligence:I.fromCandidate(sport,x,now,validation,true,adaptiveReport)}:p};
 return {policy:POLICY,id,sport,day,phase,capturedAt:new Date(now).toISOString(),firstStart:new Date(firstStart).toISOString(),
  scheduled:today.length,games,screened:pool.length,picks:picks.map(enrich),legs:legs.map(enrich),sharpContextual:context.length>0,sharpSelection:D.summary(sharp)};
}
function settlementBoards(b){
 const all=[...new Map([...b.picks,...b.legs].map(p=>[p.key,p])).values()];
 return b.games.map(g=>({...g,id:[b.id,b.capturedAt,g.gameId].join('|'),day:b.day,sport:b.sport,capturedAt:b.capturedAt,
   legs:all.filter(p=>p.gameId===g.gameId)})).filter(g=>g.legs.length);
}
module.exports={POLICY,nflCandidates,project,select,nextEdition,capture,settlementBoards};

