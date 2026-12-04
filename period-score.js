/* Currentscy Picks V4.0.5 — sport-specific cumulative score checkpoints.
 * Uses legitimate historical NFL quarter totals where they exist.
 * Otherwise performs explicitly labeled even-paced allocation of the existing
 * pregame FULL-TIME projection; this is a scenario illustration, NOT a
 * validated per-period forecast, bookmaker market or simulation.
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
 mlb:{name:'Baseball',unit:'runs',labels:['After 3 innings','After 6 innings','After 9 innings'],segments:9},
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
function build(sport,forecast=null,meta={}){
 const c=config[sport];
 if(!c)return null;
 if(c.unit===null)return {sport,kind:'structure-only',labels:nonScoreRows(sport,meta),
  rows:nonScoreRows(sport,meta),note:'Rounds and sets are sport-specific. No verified round/set outcome model is connected, so no scores or winners are invented.'};
 if(!forecast||!isInt(forecast.awayScore)||!isInt(forecast.homeScore))return {
  sport,kind:'unavailable',rows:[],note:'A supported full-game score is required before showing period estimates.'};
 const n=c.segments;
 let away=allocations(forecast.awayScore,n),home=allocations(forecast.homeScore,n);
 let basis='even-paced',note='Illustrative even-paced allocation of the full-game projection, not an independently calibrated period forecast.';
 if(sport==='nfl'){
  const observed=validNFLQuarters(forecast.nflScenario?.quarterRows,forecast.awayScore,forecast.homeScore);
  if(observed){away=observed.away;home=observed.home;basis='recorded-historical-shares';
   note='Cumulative scoring estimate allocated from observed historical quarter shares; not a separately validated quarter forecast.'}
 }
 const a=cumulative(away),h=cumulative(home);
 const indexes=sport==='mlb'?[2,5,8]:Array.from({length:n},(_,i)=>i);
 const rows=indexes.map((idx,j)=>({label:c.labels[j],away:a[idx],home:h[idx],
  sourceSegments:idx+1}));
 if(rows.length&&rows[rows.length-1].away!==forecast.awayScore||
    rows.length&&rows[rows.length-1].home!==forecast.homeScore)
  return {sport,kind:'unavailable',rows:[],note:'Period totals could not be reconciled to the game forecast.'};
 if(sport==='nhl'&&forecast.awayScore===forecast.homeScore)
  note+=' Tied regulation scores require overtime or a shootout; this display does not model the winner.';
 if(sport==='mlb')note+=' Nine innings are assumed; extra innings, walk-offs and unplayed bottom halves are not modeled.';
 return {sport,kind:'cumulative',basis,unit:c.unit,rows,
  final:{away:forecast.awayScore,home:forecast.homeScore},note};
}
const api={config,build,allocations,validNFLQuarters};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyPeriodScore=api;
})(typeof window!=='undefined'?window:globalThis);
