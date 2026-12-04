// Currentscy Picks monitoring backend. Deploy with Wrangler after provisioning D1.
const leagues=['soccer/esp.1','soccer/eng.1','football/nfl','basketball/nba'];
const dateKey=d=>d.toISOString().slice(0,10).replace(/-/g,'');
async function scoreboard(path,date){const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+path+'/scoreboard?dates='+dateKey(date)+'&limit=500');if(!r.ok)throw Error(path+' '+r.status);return (await r.json()).events||[]}
function competitors(e){const c=e.competitions?.[0]?.competitors||[];return {home:c.find(x=>x.homeAway==='home'),away:c.find(x=>x.homeAway==='away')}}
function goalDistribution(a,h){const p=x=>{let z=[Math.exp(-x)];for(let i=1;i<=9;i++)z.push(z[i-1]*x/i);return z};const aa=p(a),hh=p(h);let w=0,d=0,l=0;for(let i=0;i<10;i++)for(let j=0;j<10;j++){const x=aa[i]*hh[j];if(i>j)w+=x;else if(i===j)d+=x;else l+=x}const t=w+d+l;return {away:w/t,draw:d/t,home:l/t}}
async function run(env){
 if(!env.DB)throw Error('D1 database not bound');
 const now=new Date(),future=new Date(now.getTime()+86400000);
 const jobs=await Promise.allSettled(leagues.flatMap(league=>[now,future].map(async day=>({league,events:await scoreboard(league,day)}))));
 let scanned=0,stored=0,graded=0;
 for(const job of jobs){if(job.status!=='fulfilled')continue;const {league,events}=job.value;
 for(const e of events){const {home,away}=competitors(e);if(!home?.team?.id||!away?.team?.id)continue;scanned++;
 const key=league+':'+e.id,complete=!!e.status?.type?.completed,started=Date.parse(e.date)<=now.getTime();
 const existing=await env.DB.prepare('SELECT id FROM forecasts WHERE id=?').bind(key).first();
 if(!existing&&!started){
  // Conservative provisional estimate, explicitly not an opponent-adjusted production model.
  // Ingestion is ready; do not publish this fallback as a trusted public forecast.
  const forecast={away:1.15,home:1.45},prob=goalDistribution(forecast.away,forecast.home);
  await env.DB.prepare('INSERT OR IGNORE INTO forecasts(id,league,event_id,kickoff,created_at,away_team,home_team,away_xg,home_xg,away_win,draw,home_win,model,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .bind(key,league,String(e.id),e.date,now.toISOString(),away.team.displayName,home.team.displayName,forecast.away,forecast.home,prob.away,prob.draw,prob.home,'placeholder-unverified','provisional').run();stored++;
 }
 if(complete&&Number.isFinite(Number(home.score))&&Number.isFinite(Number(away.score))){
  const r=await env.DB.prepare("UPDATE forecasts SET actual_away=?,actual_home=?,graded_at=?,status='graded' WHERE id=? AND graded_at IS NULL").bind(Number(away.score),Number(home.score),now.toISOString(),key).run();graded+=r.meta?.changes||0;
 }
 }}
 const summary=await env.DB.prepare("SELECT COUNT(*) AS n, AVG(CASE WHEN (home_win>away_win AND home_win>draw AND actual_home>actual_away) OR (away_win>home_win AND away_win>draw AND actual_away>actual_home) OR (draw>=home_win AND draw>=away_win AND actual_home=actual_away) THEN 1.0 ELSE 0 END) AS accuracy, AVG((ABS(away_xg-actual_away)+ABS(home_xg-actual_home))/2) AS mae FROM forecasts WHERE graded_at IS NOT NULL AND model!='placeholder-unverified'").first();
 await env.DB.prepare('INSERT INTO runs(created_at,scanned,stored,graded,report) VALUES(?,?,?,?,?)').bind(now.toISOString(),scanned,stored,graded,JSON.stringify({summary,failedFeeds:jobs.filter(j=>j.status==='rejected').length})).run();
 return {scanned,stored,graded,summary,failedFeeds:jobs.filter(j=>j.status==='rejected').length};
}
export default {
 async scheduled(_event,env,ctx){ctx.waitUntil(run(env))},
 async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname==='/health'){const r=await env.DB.prepare('SELECT created_at,scanned,stored,graded FROM runs ORDER BY id DESC LIMIT 1').first();return Response.json({service:'currentscy-monitor',lastRun:r||null})}
  if(url.pathname==='/metrics'){const r=await env.DB.prepare("SELECT COUNT(*) AS graded, AVG((ABS(away_xg-actual_away)+ABS(home_xg-actual_home))/2) AS goal_mae FROM forecasts WHERE graded_at IS NOT NULL AND model!='placeholder-unverified'").first();return Response.json(r||{})}
  return new Response('Not found',{status:404})
 }
};
