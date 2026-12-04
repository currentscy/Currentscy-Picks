/* Event sequence model. Requires observed scoring-event distributions, never invents them. */
(function(root){
'use strict';
const football=new Set([0,2,3,6,7,8]);
const basketball=new Set([0,1,2,3,4]);
const allowed={nfl:football,ncaa:football,nba:basketball,ncaab:basketball,soccer:new Set([0,1]),nhl:new Set([0,1]),mlb:new Set([0,1,2,3,4])};
function distribution(sport,events){
 const valid=allowed[sport];if(!valid||!Array.isArray(events)||events.length<30||events.some(x=>!valid.has(x)))return null;
 const counts=new Map();for(const x of events)counts.set(x,(counts.get(x)||0)+1);
 return [...counts].map(([points,count])=>({points,p:count/events.length}));
}
function simulate(sport,input){
 const a=distribution(sport,input?.awayEvents),h=distribution(sport,input?.homeEvents),periods=input?.opportunities;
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
const api={distribution,simulate};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyEvents=api;
})(typeof window!=='undefined'?window:globalThis);
