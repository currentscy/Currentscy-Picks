/* Historical score-only replay; never modifies prospective samples. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),N=require('../dashboard/score-research-v453.js'),M=require('../dashboard/live-intelligence-v450.js');
const DAY=86400000,ts=Date.parse,finite=Number.isFinite,mean=a=>a.reduce((s,x)=>s+x,0)/a.length,code=t=>new Date(t).toISOString().slice(0,10).replace(/-/g,'');
function normalize(payload,now){
 const out=[];
 for(const e of payload.events||[]){const c=e.competitions?.[0],stamp=ts(e.date),a=c?.competitors?.find(x=>x.homeAway==='away'),h=c?.competitors?.find(x=>x.homeAway==='home'),ids=[a,h].map(x=>String(x?.team?.id||'')),scores=[a,h].map(x=>x?.score==null||x.score===''?NaN:Number(x.score));
 if(!e.id||!finite(stamp)||stamp>=now||Number(e.season?.type)!==2||!c||c.competitors?.length!==2||!(e.status?.type||c.status?.type)?.completed||!ids.every(Boolean)||ids[0]===ids[1]||!scores.every(x=>Number.isInteger(x)&&x>=0))continue;
 out.push({id:String(e.id),date:new Date(stamp).toISOString(),awayId:ids[0],homeId:ids[1],away:scores[0],home:scores[1]})}
 return out;
}
function replay(fixtures,now){
 const unique=new Map(),conflicts=new Set();for(const x of fixtures){if(!x?.id||!finite(ts(x.date))||ts(x.date)>=now||!x.awayId||!x.homeId||x.awayId===x.homeId||![x.away,x.home].every(v=>Number.isInteger(v)&&v>=0))continue;const old=unique.get(x.id);if(old&&JSON.stringify(old)!==JSON.stringify(x))conflicts.add(x.id);else unique.set(x.id,x)}
 const ordered=[...unique.values()].filter(x=>!conflicts.has(x.id)).sort((a,b)=>ts(a.date)-ts(b.date)||a.id.localeCompare(b.id)),pairs=[];
 for(const g of ordered){
  const cutoff=ts(g.date)-2*DAY,records=new Map();
  for(const x of ordered){if(ts(x.date)>=cutoff)break;for(const [id,opponentId,scored,allowed] of [[x.awayId,x.homeId,x.away,x.home],[x.homeId,x.awayId,x.home,x.away]]){const a=records.get(id)||[];a.push({gameId:x.id,date:x.date,opponentId,scored,allowed});records.set(id,a)}}
  const recent=id=>(records.get(id)||[]).slice(-5),a=recent(g.awayId),h=recent(g.homeId);if(a.length<3||h.length<3)continue;
  const cmp={awayScored:mean(a.map(x=>x.scored)),homeScored:mean(h.map(x=>x.scored)),awayAllowed:mean(a.map(x=>x.allowed)),homeAllowed:mean(h.map(x=>x.allowed))};
  const base={awayScore:Math.round((cmp.awayScored+cmp.homeAllowed)/2),homeScore:Math.round((cmp.homeScored+cmp.awayAllowed)/2)};
  const target={id:g.id,date:g.date,competitors:[{homeAway:'away',team:{id:g.awayId}},{homeAway:'home',team:{id:g.homeId}}]};
  const challenger=N.candidate(target,base,records,new Map(),null,cutoff),guard=N.matchupGuard(cmp,{},null);if(!challenger||!guard)continue;
  pairs.push({gameId:g.id,kickoff:g.date,actualAway:g.away,actualHome:g.home,baselineAway:base.awayScore,baselineHome:base.homeScore,away:challenger.away,home:challenger.home,guardAway:guard.away,guardHome:guard.home});
 }
 return {version:'nfl-v4534-chronological-score-only-v1',generatedAt:new Date(now).toISOString(),method:'Regular-season finals only; 48-hour result embargo; chronological split; comparator is simple offense-defense baseline, not exact legacy simulation',games:ordered.length,conflicts:conflicts.size,paired:pairs.length,challenger:M.evaluate(pairs),defenseGuard:M.evaluate(pairs.map(x=>({...x,away:x.guardAway,home:x.guardHome}))),missing:['Historical drive samples','Timestamped pregame personnel, pressure and coverage'],prospectiveSamplesAdded:0,productionEligible:false};
}
async function main(){const now=Date.now(),year=new Date(now).getUTCFullYear(),start=Date.UTC(year-(new Date(now).getUTCMonth()<2?1:0),8,1),games=[],health=[];
 const days=[];for(let t=start;t<now;t+=DAY)days.push(code(t));
 async function get(dates){try{const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates='+dates+'&limit=500',{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status);const payload=await r.json(),rows=normalize(payload,now);games.push(...rows);health.push({dates,events:payload.events?.length||0,rows:rows.length,status:'ok'})}catch(e){health.push({dates,status:'failed',error:String(e.message).slice(0,120)})}}
 for(let i=0;i<days.length;i+=5)await Promise.all(days.slice(i,i+5).map(get));
 const report={...replay(games,now),source:'ESPN NFL regular season scoreboard',health};const out=path.join(__dirname,'../research-ledger/live-intelligence/score-replay-v4534.json');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report)+'\n');console.log(JSON.stringify({games:report.games,paired:report.paired,challenger:report.challenger,guard:report.defenseGuard}));if(!report.paired)process.exitCode=1;
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={normalize,replay};
