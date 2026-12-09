/* Currentscy Picks V4.0.6 — independently modeled sport-specific period checkpoints.
 * Requires completed period-scoring records. Never divides the full-game
 * projection into fictional period scores. No calibrated betting edge claimed.
 * Non-score sports must never display invented round or set scores.
 */
(function(root){
'use strict';
const config={
 nfl:{name:'Football',unit:'points',labels:['End Q1','Halftime','End Q3','Final'],segments:4},
 ncaa:{name:'College football',unit:'points',labels:['End Q1','Halftime','End Q3','Final'],segments:4},
 nba:{name:'Basketball',unit:'points',labels:['End Q1','Halftime','End Q3','Final'],segments:4},
 ncaab:{name:"Men’s college basketball",unit:'points',labels:['Halftime','Final'],segments:2},
 soccer:{name:'Soccer',unit:'goals',labels:['Halftime','Full time'],segments:2},
 nhl:{name:'Hockey',unit:'goals',labels:['End P1','End P2','End P3 / Regulation'],segments:3},
 mlb:{name:'Baseball',unit:'runs',labels:Array.from({length:9},(_,i)=>'After '+(i+1)+' inning'+(i?'s':'')),segments:9},
 tennis:{name:'Tennis',unit:null,labels:['Set 1','Set 2','Deciding set (if needed)','Match result']},
 ufc:{name:'UFC',unit:null,labels:['Round 1','Round 2','Round 3','Rounds 4–5 (five-round bouts)','Fight result']}
};
const isInt=x=>Number.isInteger(x)&&x>=0&&x<=500;
function allocations(total,n){
 if(!isInt(total)||!Number.isInteger(n)||n<1||n>12)return null;
 const base=Math.floor(total/n),r=total-base*n;
 // Even-paced illustrative profile. The final value always reconciles
 // exactly to the displayed full-game projection.
 return Array.from({length:n},(_,i)=>base+(i<r?1:0));
}
function validNFLQuarters(rows,away,home){
 if(!Array.isArray(rows)||rows.length!==4)return null;
 const sorted=[...rows].sort((x,y)=>Number(x.quarter)-Number(y.quarter));
 if(sorted.some((r,i)=>r.quarter!==i+1||!isInt(r.away)||!isInt(r.home)))return null;
 if(sorted.reduce((n,r)=>n+r.away,0)!==away||sorted.reduce((n,r)=>n+r.home,0)!==home)return null;
 return {away:sorted.map(r=>r.away),home:sorted.map(r=>r.home)};
}
function cumulative(segments){
 if(!Array.isArray(segments))return null;
 let total=0;return segments.map(x=>(total+=x));
}
function nonScoreRows(sport,meta={}){
 const c=config[sport];if(!c)return null;
 if(sport==='ufc'){
  const count=meta.rounds===3||meta.rounds===5?meta.rounds:null;
  return (count===3?['Round 1','Round 2','Round 3','Fight result']:
   count===5?['Round 1','Round 2','Round 3','Round 4','Round 5','Fight result']:
   c.labels).map(label=>({label,away:null,home:null,message:'No supported round-level outcome projection'}));
 }
 if(sport==='tennis'){
  const sets=meta.bestOf===3||meta.bestOf===5?meta.bestOf:null;
  const labels=sets===3?['Set 1','Set 2','Deciding set (if needed)','Match result']:
   sets===5?['Set 1','Set 2','Set 3','Set 4 (if needed)','Set 5 (if needed)','Match result']:
   c.labels;
  return labels.map(label=>({label,away:null,home:null,message:'No supported set-level score projection'}));
 }
 return null;
}
/* V4.0.6: independently estimate per-period scoring from completed pregame
 * period records; NEVER divide the full-game projection into equal pieces.
 * Matchup-specific estimate = (team period attack + opposing period defense)/2.
 */
// NHL regulation observations must not inherit a synthetic shootout goal.
// Require integer complete scores and explicit, internally consistent linescores.
function hockeyRegulation(competitors){
 if(!Array.isArray(competitors)||competitors.length!==2||competitors[0].homeAway===competitors[1].homeAway||!competitors.every(c=>['away','home'].includes(c.homeAway)))return null;
 const scores=competitors.map(c=>c.score==null||String(c.score).trim()===''?NaN:Number(c.score));
 const lines=competitors.map(c=>Array.isArray(c.linescores)?c.linescores.map(x=>{const v=x?.value??x?.score;return v==null||String(v).trim()===''?NaN:Number(v)}):[]);
 if(!scores.every(isInt)||scores[0]===scores[1]||lines.some(a=>a.length<3||!a.every(isInt))||lines[0].length!==lines[1].length)return null;
 const totals=lines.map(a=>a.reduce((s,v)=>s+v,0));
 if(totals.some((v,i)=>v!==scores[i]))return null;
 const reg=lines.map(a=>a.slice(0,3)),sum=reg.map(a=>a.reduce((s,v)=>s+v,0));
 if(lines[0].length===3){if(sum[0]===sum[1])return null;}
 else if(sum[0]!==sum[1]||Math.abs(scores[0]-scores[1])!==1||scores.some((v,i)=>v<sum[i])||scores[0]+scores[1]-sum[0]-sum[1]!==1)return null;
 return reg;
}
function historySegments(row,field,n,sport){
 if(!row||!Number.isFinite(row.scored)||!Number.isFinite(row.allowed))return null;
 const v=row[field],expected=sport==='nhl'&&row.hockeyRegulationVerified===true?(field==='quarters'?row.regulationScored:row.regulationAllowed):field==='quarters'?row.scored:row.allowed;
 if(!Array.isArray(v)||v.length!==n)return null;
 if(v.some(x=>!Number.isInteger(x)||x<0||x>100))return null;
 if(v.reduce((a,b)=>a+b,0)!==expected)return null;
 return v;
}
function recencyMeans(rows,field,n,kickoff,sport){
 const filtered=(rows||[]).filter(r=>{
  const t=Date.parse(r.date);
  return Number.isFinite(t)&&(kickoff===null||t<kickoff)&&historySegments(r,field,n,sport);
 }).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,10);
 if(filtered.length<3)return null;
 const sums=Array(n).fill(0);
 let weight=0;
 for(let i=0;i<filtered.length;i++){
  const w=filtered.length-i,segments=historySegments(filtered[i],field,n,sport);
  for(let j=0;j<n;j++)sums[j]+=segments[j]*w;
  weight+=w;
 }
 return {means:sums.map(sum=>sum/weight),n:filtered.length};
}
function predictHistorical(sport,awayGames,homeGames,meta={}){
 const c=config[sport];
 if(!c||!c.segments||!Array.isArray(awayGames)||!Array.isArray(homeGames))return null;
 const kickoff=meta.kickoff?Date.parse(meta.kickoff):null;
 if(meta.kickoff&&!Number.isFinite(kickoff))return null;
 const n=c.segments,away=[],home=[],sample=[];
 // Select each history cohort once, not once per scoring period.
 const a=recencyMeans(awayGames,'quarters',n,kickoff,sport);
 const hDef=recencyMeans(homeGames,'opponentQuarters',n,kickoff,sport);
 const h=recencyMeans(homeGames,'quarters',n,kickoff,sport);
 const aDef=recencyMeans(awayGames,'opponentQuarters',n,kickoff,sport);
 if(!a||!hDef||!h||!aDef)return null;
 for(let i=0;i<n;i++){
  away.push((a.means[i]+hDef.means[i])/2);
  home.push((h.means[i]+aDef.means[i])/2);
  sample.push({awayAttack:a.n,homeDefense:hDef.n,homeAttack:h.n,awayDefense:aDef.n});
 }
 // Round cumulative expected scoring first, then difference successive
 // checkpoints. Avoid the per-inning rounding bias that invents runs.
 function roundSegments(xs){
  let prior=0,acc=0;
  return xs.map(x=>{acc+=x;const next=Math.round(acc),part=next-prior;prior=next;return part});
 }
 const aRounded=roundSegments(away),hRounded=roundSegments(home);
 return {model:'independent-opponent-adjusted-periods',
  basis:'historical-per-period-matchup',
  source:'Completed ESPN period box scores; one provider',
  calculatedAt:meta.calculatedAt||null,
  sample,periodAway:aRounded,periodHome:hRounded,
  expectedAway:away,expectedHome:home,
  totalAway:aRounded.reduce((x,y)=>x+y,0),
  totalHome:hRounded.reduce((x,y)=>x+y,0)};
}
function build(sport,forecast=null,meta={}){
 const c=config[sport];
 if(!c)return null;
 if(c.unit===null)return {sport,kind:'structure-only',labels:nonScoreRows(sport,meta),
  rows:nonScoreRows(sport,meta),
  note:'Rounds and sets are sport-specific. No independently validated round/set score model is available.'};
 const event=forecast?.eventSimulation;
 if((sport==='nfl'||sport==='ncaa')&&event?.rows?.length===4&&event.away===forecast.awayScore&&event.home===forecast.homeScore){
  let a=0,h=0;
  const rows=event.rows.map((r,i)=>{a+=r.periodAway;h+=r.periodHome;return {...r,label:c.labels[i],periodTotal:r.periodAway+r.periodHome,total:r.away+r.home,valid:isInt(r.periodAway)&&isInt(r.periodHome)&&r.away===a&&r.home===h}});
  if(rows.every(r=>r.valid)&&a===event.away&&h===event.home)return {sport,kind:'period-model',basis:'verified-event-simulation',unit:c.unit,rows,final:{away:a,home:h},note:'Historical drive-event simulation; uncalibrated. No verified live tactical adjustment.'};
 }
 const model=forecast?.periodModel;
 if(!model||model.model!=='independent-opponent-adjusted-periods'||
  !Array.isArray(model.periodAway)||!Array.isArray(model.periodHome)||
  model.periodAway.length!==c.segments||model.periodHome.length!==c.segments||
  [...model.periodAway,...model.periodHome].some(x=>!isInt(x))||
  !Array.isArray(model.sample)||model.sample.length!==c.segments||
  model.sample.some(x=>!x||[x.awayAttack,x.homeDefense,x.homeAttack,x.awayDefense].some(n=>!Number.isInteger(n)||n<3)))
  return {sport,kind:'unavailable',rows:[],
   note:'Independent period prediction unavailable: at least three completed period-level games per team and opponent defense are required. No proportional estimates substituted.'};
 // Reconcile historical period shape with the canonical full-game forecast.
 function reconcile(expected,total){
  if(!isInt(total)||!Array.isArray(expected)||expected.length!==c.segments||expected.some(x=>typeof x!=='number'||!Number.isFinite(x)||x<0))return null;
  const sum=expected.reduce((a,b)=>a+b,0);
  if(sum===0)return total===0?expected.map(()=>0):null;
  let acc=0,prior=0;
  return expected.map((x,i)=>{acc+=x;const next=i===expected.length-1?total:Math.round(acc/sum*total);const part=next-prior;prior=next;return part});
 }
 // NHL regulation is independent of the final (possibly OT/SO) forecast.
 const away=sport==='nhl'?model.periodAway:reconcile(model.expectedAway||model.periodAway,forecast.awayScore),home=sport==='nhl'?model.periodHome:reconcile(model.expectedHome||model.periodHome,forecast.homeScore);
 if(!away||!home)return {sport,kind:'unavailable',rows:[],note:'Historical period profile cannot be reconciled with the full-game forecast.'};
 // Football checkpoint paths require plausible scoring-event combinations.
 // Until verified drive/conversion probabilities exist, suppress the
 // arithmetic profile rather than presenting it as an event forecast.
 if(sport==='nfl'||sport==='ncaa')return {sport,kind:'unavailable',rows:[],note:'Football checkpoint forecasts require a drive-level scoring-event model with verified touchdown, field goal, conversion and safety frequencies. Arithmetic point allocations are disabled.'};
 const ac=cumulative(away),hc=cumulative(home);
 const indexes=Array.from({length:c.segments},(_,i)=>i);
 const rows=indexes.map((idx,j)=>{
  const prev=j===0?0:indexes[j-1]+1;
  const periodAway=away.slice(prev,idx+1).reduce((a,b)=>a+b,0);
  const periodHome=home.slice(prev,idx+1).reduce((a,b)=>a+b,0);
  return {label:c.labels[j],away:ac[idx],home:hc[idx],
   periodAway,periodHome,periodTotal:periodAway+periodHome,total:ac[idx]+hc[idx],
   sourceSegments:idx+1};
 });
 let note='Historical opponent-adjusted period scoring profiles reconciled to the main full-game forecast. Quarter-only totals differ from cumulative checkpoint totals. Uncalibrated single-source estimates, not demonstrated betting edges.';
 if(sport==='nhl')note='Independent historical regulation-period model; not forced to equal the full-game forecast. Overtime/shootout outcomes are not predicted. Uncalibrated single-source estimates.';
 if(sport==='mlb')note+=' Nine-inning profile; extra innings, walk-offs and unplayed bottom halves are not modeled.';
 return {sport,kind:'period-model',basis:sport==='nhl'?'independent-regulation-profile':'historical-profile-reconciled-to-full-game',unit:c.unit,rows,
  final:{away:ac.at(-1),home:hc.at(-1)},
  samples:model.sample,note};
}
const api={config,build,predictHistorical,historySegments,allocations,validNFLQuarters,hockeyRegulation};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyPeriodScore=api;
})(typeof window!=='undefined'?window:globalThis);
