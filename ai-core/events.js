/* Event sequence model. Requires observed scoring-event distributions, never invents them. */
(function(root){
'use strict';
const football=new Set([0,2,3,6,7,8]);
const basketball=new Set([0,1,2,3,4]);
const allowed={nfl:football,ncaa:football,nba:basketball,ncaab:basketball,soccer:new Set([0,1]),nhl:new Set([0,1]),mlb:new Set([0,1,2,3,4])};
function distribution(sport,events,scoringMultiplier=1){
 const valid=allowed[sport];if(!valid||!Array.isArray(events)||events.length<30||events.some(x=>!valid.has(x)))return null;
 const counts=new Map();for(const x of events)counts.set(x,(counts.get(x)||0)+1);
 if(![1,1.05].includes(scoringMultiplier)||scoringMultiplier!==1&&!['nfl','ncaa'].includes(sport))return null;
 if(scoringMultiplier===1)return [...counts].map(([points,count])=>({points,p:count/events.length}));
 const total=[...counts].reduce((n,[points,count])=>n+count*(points>0?scoringMultiplier:1),0);
 return [...counts].map(([points,count])=>({points,p:count*(points>0?scoringMultiplier:1)/total}));
}
function simulate(sport,input,scoringMultiplier=1){
 const a=distribution(sport,input?.awayEvents,scoringMultiplier),h=distribution(sport,input?.homeEvents,scoringMultiplier),periods=input?.opportunities;
 if(!a||!h||!Array.isArray(periods)||!periods.length||periods.length>12||periods.some(x=>!x||![x.away,x.home].every(n=>Number.isInteger(n)&&n>=0&&n<=200)))return null;
 let seed=Number.isInteger(input.seed)?input.seed>>>0:123456789;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const draw=d=>{let r=random();for(const x of d){r-=x.p;if(r<0)return x.points}return d.at(-1).points};
 const runs=4000,paths=[];let wins=0,losses=0,ties=0,meanA=0,meanH=0;
 for(let i=0;i<runs;i++){let away=0,home=0;const rows=[];for(const p of periods){let da=0,dh=0;for(let j=0;j<p.away;j++)da+=draw(a);for(let j=0;j<p.home;j++)dh+=draw(h);away+=da;home+=dh;rows.push({away,home,periodAway:da,periodHome:dh})}paths.push({away,home,rows});meanA+=away;meanH+=home;if(away>home)wins++;else if(home>away)losses++;else ties++}
 meanA/=runs;meanH/=runs;
 // Choose a real simulated path nearest the conditional mean of the leading outcome.
 const outcome=wins>=Math.max(losses,ties)?1:losses>=ties?-1:0;
 const candidates=paths.filter(p=>Math.sign(p.away-p.home)===outcome);
 const ca=candidates.reduce((s,p)=>s+p.away,0)/candidates.length,ch=candidates.reduce((s,p)=>s+p.home,0)/candidates.length;
 candidates.sort((x,y)=>(x.away-ca)**2+(x.home-ch)**2-(y.away-ca)**2-(y.home-ch)**2);
 return {...candidates[0],runs,awayWin:wins/runs,homeWin:losses/runs,tie:ties/runs,meanA,meanH,uncalibrated:true,method:'Empirical scoring-event sampling; fixed opportunities; no verified tactical adjustment'};
}
// Completed ESPN drives only; reconcile every game against official final scores.
function footballGame(summary,game){
 const drives=summary?.drives?.previous, sides=game?.competitors||[];
 const away=sides.find(x=>x.homeAway==='away'),home=sides.find(x=>x.homeAway==='home');
 if(!Array.isArray(drives)||!away?.team?.id||!home?.team?.id)return null;
 const ids=[String(away.team.id),String(home.team.id)],out=ids.map(()=>Array.from({length:4},()=>[]));
 let prior=[0,0];const seen=new Set();
 for(const drive of drives){
  const owner=ids.indexOf(String(drive.team?.id)),plays=drive.plays;
  if(owner<0||!Array.isArray(plays)||!plays.length||!drive.id||seen.has(String(drive.id)))return null;
  seen.add(String(drive.id));
  const points=[0,0];let period=null;
  for(const play of plays){
   const q=Number(play.period?.number);
   if(!Number.isInteger(q)||q<1||q>4)return null;
   if(period===null)period=q;
   if(play.awayScore==null||play.homeScore==null)return null;
   const next=[Number(play.awayScore),Number(play.homeScore)];
   if(next.some((n,i)=>!Number.isInteger(n)||n<prior[i]))return null;
   for(let i=0;i<2;i++){if(next[i]>prior[i]){if(points[i]&&period!==q)return null;points[i]+=next[i]-prior[i];period=q;}}
   prior=next;
  }
  // Defensive scores are credited to the actual scoring side, not the possessing team.
  if(points.some(n=>!football.has(n)))return null;
  out[owner][period-1].push(points[owner]);
  if(points[1-owner])out[1-owner][period-1].push(points[1-owner]);
 }
 if(prior[0]!==Number(away.score)||prior[1]!==Number(home.score))return null;
 return Object.fromEntries(ids.map((id,i)=>[id,out[i]]));
}
function footballInput(awayGames,homeGames){
 if(![awayGames,homeGames].every(g=>Array.isArray(g)&&g.length>=3&&g.every(x=>Array.isArray(x)&&x.length===4)))return null;
 const flatten=g=>g.flat(2);
 const count=(g,i)=>Math.round(g.reduce((n,x)=>n+x[i].length,0)/g.length);
 return {awayEvents:flatten(awayGames),homeEvents:flatten(homeGames),opportunities:Array.from({length:4},(_,i)=>({away:count(awayGames,i),home:count(homeGames,i)}))};
}
const api={distribution,simulate,footballGame,footballInput};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyEvents=api;
})(typeof window!=='undefined'?window:globalThis);
