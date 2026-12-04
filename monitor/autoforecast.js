// V3.6.42: server-owned, reproducible pregame soccer snapshots.
// This intentionally covers soccer only: goal-based Poisson is not suitable for NFL/NBA/NHL.
export const AUTO_MODEL='soccer-poisson-3.6.42';
export const AUTO_LEAGUES=['soccer/eng.1','soccer/esp.1','soccer/ita.1','soccer/ger.1','soccer/fra.1'];
const DAY=86400000;
const stamp=d=>new Date(d).toISOString().slice(0,10).replace(/-/g,'');
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function teamIds(event){
 const cs=event?.competitions?.[0]?.competitors||[];
 const h=cs.find(c=>c.homeAway==='home'),a=cs.find(c=>c.homeAway==='away');
 return h?.team?.id&&a?.team?.id?{home:String(h.team.id),away:String(a.team.id),h,a}:null;
}
export function poisson(lambda,max=12){
 if(!Number.isFinite(lambda)||lambda<0||lambda>10)throw Error('Invalid expected goals');
 const p=[Math.exp(-lambda)];for(let i=1;i<=max;i++)p.push(p[i-1]*lambda/i);
 return p;
}
export function matchProbabilities(homeXg,awayXg){
 const hp=poisson(homeXg),ap=poisson(awayXg);
 let home=0,away=0,draw=0;
 for(let h=0;h<hp.length;h++)for(let a=0;a<ap.length;a++){
  const p=hp[h]*ap[a];if(h>a)home+=p;else if(a>h)away+=p;else draw+=p;
 }
 const sum=home+away+draw;
 if(sum<=0)throw Error('Empty distribution');
 return {homeWin:home/sum,awayWin:away/sum,draw:draw/sum};
}
function extractHistory(events,now){
 const games=[];
 for(const e of events){
  if(!e?.status?.type?.completed)continue;
  const t=teamIds(e),date=Date.parse(e.date);
  if(!t||!Number.isFinite(date)||date>=now.getTime())continue;
  const hs=Number(t.h.score),as=Number(t.a.score);
  if(!Number.isInteger(hs)||!Number.isInteger(as)||hs<0||as<0||hs>25||as>25)continue;
  games.push({id:String(e.id),date,home:t.home,away:t.away,hs,as});
 }
 return [...new Map(games.map(g=>[g.id,g])).values()];
}
function teamForm(games,id,now){
 let scored=0,conceded=0,weight=0,n=0;
 for(const g of games){
  if(g.home!==id&&g.away!==id)continue;
  const days=(now.getTime()-g.date)/DAY;
  if(days<0||days>90)continue;
  const w=Math.exp(-days/45);
  scored+=(g.home===id?g.hs:g.as)*w;
  conceded+=(g.home===id?g.as:g.hs)*w;
  weight+=w;n++;
 }
 return {scored:weight?scored/weight:0,conceded:weight?conceded/weight:0,n};
}
export function forecastSoccer(events,fixture,now=new Date()){
 const t=teamIds(fixture);if(!t)return null;
 const kickoff=Date.parse(fixture.date);
 if(!Number.isFinite(kickoff)||kickoff<=now.getTime()+60000||kickoff>now.getTime()+3*DAY)return null;
 const history=extractHistory(events,now);
 // Require enough real completed league games and both teams' recent form.
 if(history.length<25)return null;
 const h=teamForm(history,t.home,now),a=teamForm(history,t.away,now);
 if(h.n<4||a.n<4)return null;
 const leagueHome=history.reduce((s,g)=>s+g.hs,0)/history.length;
 const leagueAway=history.reduce((s,g)=>s+g.as,0)/history.length;
 if(leagueHome<0.4||leagueHome>4||leagueAway<0.3||leagueAway>4)return null;
 // Shrink small team samples toward league means; home advantage is observed league baseline.
 const hs=(h.scored*h.n+leagueHome*6)/(h.n+6);
 const hc=(h.conceded*h.n+leagueAway*6)/(h.n+6);
 const as=(a.scored*a.n+leagueAway*6)/(a.n+6);
 const ac=(a.conceded*a.n+leagueHome*6)/(a.n+6);
 const homeXg=clamp(leagueHome*(hs/leagueHome)*(ac/leagueHome),0.2,4.5);
 const awayXg=clamp(leagueAway*(as/leagueAway)*(hc/leagueAway),0.2,4.5);
 const p=matchProbabilities(homeXg,awayXg);
 return {eventId:String(fixture.id),kickoff:new Date(kickoff).toISOString(),homeXg,awayXg,...p,historyGames:history.length,homeGames:h.n,awayGames:a.n};
}
async function getEvents(fetcher,league,dates){
 const url='https://site.api.espn.com/apis/site/v2/sports/'+league+'/scoreboard?dates='+dates+'&limit=500';
 const res=await fetcher(url,{headers:{Accept:'application/json'}});
 if(!res.ok)throw Error('ESPN '+league+' HTTP '+res.status);
 const json=await res.json();
 if(!Array.isArray(json.events))throw Error('ESPN events missing '+league);
 return json.events;
}
export async function createPregameSnapshots(env,{fetcher=fetch,now=new Date(),leagues=AUTO_LEAGUES}={}){
 if(!env.PREDICTIONS_DB)throw Error('PREDICTIONS_DB required');
 const db=env.PREDICTIONS_DB;
 let created=0,eligible=0,skipped=0;const failures=[];
 for(const league of leagues){
  try{
   // One historical range and one future range per league; no fixture invented.
   const past=await getEvents(fetcher,league,stamp(new Date(now.getTime()-60*DAY))+'-'+stamp(new Date(now.getTime()-DAY)));
   const upcoming=await getEvents(fetcher,league,stamp(now)+'-'+stamp(new Date(now.getTime()+3*DAY)));
   for(const fixture of upcoming){
    if(fixture?.status?.type?.completed){skipped++;continue}
    const p=forecastSoccer(past,fixture,now);
    if(!p){skipped++;continue}
    eligible++;
    const id=league+':'+p.eventId;
    // First immutable pregame forecast wins; no overwriting after lineup/news changes.
    const sourceUrl='https://www.espn.com/soccer/match/_/gameId/'+encodeURIComponent(p.eventId);
    const result=await db.prepare('INSERT OR IGNORE INTO monitor_snapshots (id,league,event_id,recorded_at,kickoff,model_version,home_xg,away_xg,home_win,away_win,draw,source_url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id,league,p.eventId,now.toISOString(),p.kickoff,AUTO_MODEL,p.homeXg,p.awayXg,p.homeWin,p.awayWin,p.draw,sourceUrl).run();
    created+=result.meta?.changes||0;
   }
  }catch(e){failures.push({league,error:String(e?.message||e).slice(0,160)})}
 }
 return {model:AUTO_MODEL,created,eligible,skipped,failedLeagues:failures};
}
