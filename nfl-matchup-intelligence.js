/* NFL scoring diagnostics based strictly on completed ESPN game evidence.
 * Not a calibrated score, quarter probability, or first-TD model.
 */
(function(root){
'use strict';
function average(a){return a.length?a.reduce((t,n)=>t+n,0)/a.length:null}
function validPeriods(row){
 if(!Array.isArray(row)||row.length!==4)return null;
 const arr=row.map(x=>Number(x?.value??x?.score??x));
 if(arr.some(x=>!Number.isFinite(x)||x<0||x>70))return null;
 return arr;
}
function preview(forecast,awayGames,homeGames){
 if(!forecast?.comparison||!Number.isFinite(forecast.awayScore)||!Number.isFinite(forecast.homeScore))return null;
 const c=forecast.comparison;
 if(![c.awayScored,c.homeScored,c.awayAllowed,c.homeAllowed].every(Number.isFinite))return null;
 const alternative=(attack,defense,baseline)=>{
  // A defense-controlled low-score sensitivity case, not a second official projection.
  // Use only the opposing defense's actual recent PPG allowed and reduce the
  // current forecast when it is softer than that observed defense.
  if(defense>=attack)return Math.round(baseline);
  return Math.max(0,Math.min(Math.round(baseline),Math.round(.65*defense+.35*baseline)));
 };
 const awayAlt=alternative(c.awayScored,c.homeAllowed,forecast.awayScore);
 const homeAlt=alternative(c.homeScored,c.awayAllowed,forecast.homeScore);
 const warning=(forecast.awayScore+forecast.homeScore)-(awayAlt+homeAlt);
 return {defenseAlternative:{away:awayAlt,home:homeAlt,warning},
  quarterRows:null,firstHalf:null,periodSample:{away:awayGames.filter(x=>validPeriods(x.quarters)).length,home:homeGames.filter(x=>validPeriods(x.quarters)).length}};
}
function touchdownWatchlist(teamReports,injuries=[]){
 const risk=new Map();
 for(const team of injuries)for(const player of team.players||[])risk.set(String(player.name||'').toLowerCase(),String(player.status||''));
 const list=[];
 for(const team of teamReports||[])for(const player of team.athletes||[]){
  if(!['RB','WR','TE','FB'].includes(player.position))continue;
  const status=risk.get(String(player.name).toLowerCase())||'';
  if(/\b(out|inactive|injured reserve|doubtful|ruled out)\b/i.test(status))continue;
  const dates=new Map();
  for(const [category,rows] of Object.entries(player.categories||{})){
   if(!/rush|receiv/i.test(category))continue;
   for(const row of rows||[]){
    const stats=dates.get(row.date)||{rush:0,rec:0,observed:false};
    const index=(row.entries||[]).find(x=>/^(td|tds|touchdowns)$/i.test(String(x.key||x.label||'').trim()));
    if(!index)continue;
    const v=Number(index.value);
    if(!Number.isInteger(v)||v<0||v>10)continue;
    stats[/rush/i.test(category)?'rush':'rec']+=v;
    stats.observed=true;
    dates.set(row.date,stats);
   }
  }
  const gameStats=[...dates.entries()].sort((a,b)=>Date.parse(b[0])-Date.parse(a[0]))
   .map(x=>x[1]).filter(x=>x.observed).slice(0,10);
  if(gameStats.length<5)continue;
  const hits=gameStats.filter(x=>x.rush+x.rec>=1).length,tds=gameStats.reduce((n,x)=>n+x.rush+x.rec,0);
  if(hits<2)continue;
  list.push({id:player.id,name:player.name,team:team.team,pos:player.position,
   hits,starts:gameStats.length,tds,recentHits:gameStats.slice(0,5).filter(x=>x.rush+x.rec>=1).length,
   questionable:/questionable/i.test(status)});
 }
 return list.sort((a,b)=>b.hits/b.starts-a.hits/a.starts||b.recentHits-a.recentHits).slice(0,6);
}
const api={validPeriods,preview,touchdownWatchlist};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.NFLMatchupIntelligence=api;
})(typeof window!=='undefined'?window:globalThis);
