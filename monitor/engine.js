import {createPregameSnapshots} from './autoforecast.js';
// Currentscy Picks monitoring V3.6.38. Import into existing Worker; never replace API routes.
export const MONITOR_VERSION='3.6.43';
export const MONITOR_LEAGUES=['soccer/eng.1','soccer/esp.1','soccer/ita.1','soccer/ger.1','soccer/fra.1','football/nfl','football/college-football','basketball/nba','basketball/mens-college-basketball','hockey/nhl','baseball/mlb'];
const ymd=d=>d.toISOString().slice(0,10).replace(/-/g,'');
const finite=n=>typeof n==='number'&&Number.isFinite(n);
export function outcome(home,away){if(home>away)return 'home';if(away>home)return 'away';return 'draw'}
export function scoreForecast(p,actualHome,actualAway){
 if(!p||!finite(actualHome)||!finite(actualAway)||actualHome<0||actualAway<0)return null;
 const probs=[p.home_win,p.away_win,p.draw];
 if(probs.some(x=>!finite(x)||x<0||x>1)||Math.abs(probs.reduce((a,b)=>a+b,0)-1)>0.01)return null;
 const actual=outcome(actualHome,actualAway);
 const actualIndex={home:0,away:1,draw:2}[actual];
 const brier=probs.reduce((s,v,i)=>s+(v-(i===actualIndex?1:0))**2,0)/3;
 const logLoss=-Math.log(Math.max(1e-12,probs[actualIndex]));
 return {actual,brier,logLoss,goalMae:(Math.abs(p.home_xg-actualHome)+Math.abs(p.away_xg-actualAway))/2};
}
async function fetchEvents(league,date,fetcher){
 const u='https://site.api.espn.com/apis/site/v2/sports/'+league+'/scoreboard?dates='+ymd(date)+'&limit=500';
 const r=await fetcher(u);if(!r.ok)throw Error('ESPN '+league+' HTTP '+r.status);
 const data=await r.json();return Array.isArray(data.events)?data.events:[];
}
export async function monitorTick(env,{fetcher=fetch,now=new Date(),leagues=MONITOR_LEAGUES}={}){
 const db=env.PREDICTIONS_DB;if(!db)throw Error('PREDICTIONS_DB binding required');
 let scanned=0,graded=0,failures=[];
 // Snapshot creation runs server-side before result grading; errors are reported, not hidden.
 let forecasts={created:0,eligible:0,skipped:0,failedLeagues:[]};
 try{forecasts=await createPregameSnapshots(env,{fetcher,now})}catch(e){failures.push({stage:'pregame',error:String(e).slice(0,160)})}
 failures.push(...forecasts.failedLeagues.map(x=>({stage:'pregame',...x})));
 const dates=[new Date(now.getTime()-86400000),now,new Date(now.getTime()+86400000)];
 for(const league of leagues)for(const date of dates){
  let events;try{events=await fetchEvents(league,date,fetcher)}catch(e){failures.push({league,date:ymd(date),error:String(e).slice(0,100)});continue}
  for(const e of events){
   const teams=e.competitions?.[0]?.competitors||[];
   const home=teams.find(x=>x.homeAway==='home'),away=teams.find(x=>x.homeAway==='away');
   if(!home||!away)continue;scanned++;
   const id=league+':'+String(e.id);
   const done=!!e.status?.type?.completed;
   if(!done)continue;
   const hs=Number(home.score),as=Number(away.score);
   if(!finite(hs)||!finite(as)||hs<0||as<0)continue;
   // Never create invented forecasts. Only grade immutable, pre-existing snapshots.
   const p=await db.prepare('SELECT home_xg,away_xg,home_win,away_win,draw FROM monitor_snapshots WHERE id=? AND recorded_at<? AND graded_at IS NULL').bind(id,e.date).first();
   if(!p)continue;
   const grade=scoreForecast(p,hs,as);if(!grade)continue;
   const r=await db.prepare('UPDATE monitor_snapshots SET actual_home=?,actual_away=?,actual_outcome=?,brier=?,log_loss=?,goal_mae=?,graded_at=? WHERE id=? AND graded_at IS NULL').bind(hs,as,grade.actual,grade.brier,grade.logLoss,grade.goalMae,now.toISOString(),id).run();
   graded+=r.meta?.changes||0;
  }
 }
 await db.prepare('INSERT INTO monitor_runs(run_at,scanned,graded,failed_feeds,errors_json) VALUES(?,?,?,?,?)').bind(now.toISOString(),scanned,graded,failures.length,JSON.stringify(failures.slice(0,20))).run();
 return {version:MONITOR_VERSION,scanned,graded,failedFeeds:failures.length,forecasts};
}
export async function monitorStatus(env){
 const db=env.PREDICTIONS_DB;if(!db)return {ok:false,error:'PREDICTIONS_DB unavailable'};
 const run=await db.prepare('SELECT run_at,scanned,graded,failed_feeds FROM monitor_runs ORDER BY id DESC LIMIT 1').first();
 // One aggregate pass preserves the public response shape and ignores ungraded metrics.
 const agg=await db.prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN graded_at IS NULL THEN 1 ELSE 0 END) AS pending, COUNT(CASE WHEN graded_at IS NOT NULL THEN 1 END) AS graded, AVG(CASE WHEN graded_at IS NOT NULL THEN brier END) AS brier, AVG(CASE WHEN graded_at IS NOT NULL THEN log_loss END) AS logLoss, AVG(CASE WHEN graded_at IS NOT NULL THEN goal_mae END) AS goalMae FROM monitor_snapshots').first();
 const metrics=agg?{graded:agg.graded,brier:agg.brier,logLoss:agg.logLoss,goalMae:agg.goalMae}:null,snapshots=agg?{total:agg.total,pending:agg.pending}:null;
 return {ok:true,version:MONITOR_VERSION,lastRun:run||null,metrics,snapshots};
}
