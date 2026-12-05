/* Shared pregame history, not forecasts or prices. Exact fixture and source identity. */
(function(root){'use strict';
const finite=Number.isFinite,ts=Date.parse;
function sides(g){const cs=g?.competitors||g?.competitions?.[0]?.competitors||[],a=cs.filter(c=>c.homeAway==='away'),h=cs.filter(c=>c.homeAway==='home');return cs.length===2&&a.length===1&&h.length===1&&a[0].team?.id&&h[0].team?.id&&String(a[0].team.id)!==String(h[0].team.id)?{away:a[0].team,home:h[0].team}:null}
function position(p){const k=String(p||'').toUpperCase().replace(/[^A-Z]/g,'');return ['PG','SG','G','POINTGUARD','SHOOTINGGUARD','GUARD'].includes(k)?'G':['SF','PF','F','SMALLFORWARD','POWERFORWARD','FORWARD'].includes(k)?'F':['C','CENTER'].includes(k)?'C':null}
function footballPos(p){const x=String(p||'').toUpperCase().replace(/[^A-Z]/g,'');return ({QUARTERBACK:'QB',RUNNINGBACK:'RB',HB:'RB',WIDERECEIVER:'WR',TIGHTEND:'TE',FULLBACK:'FB'})[x]||(['QB','RB','WR','TE','FB'].includes(x)?x:null)}
function allowed(players,sport){const out={},missing=new Set(),metrics=sport==='nba'?['pts','reb','ast','threes','pra']:['recYds','receptions','targets','rushYds','rushAtt','passYds','passAtt','passCmp'];for(const p of players||[]){const pos=sport==='nba'?position(p.position):footballPos(p.pos),stats={...(p.stats||{})};if(sport==='nba'&&['pts','reb','ast'].every(k=>finite(stats[k])))stats.pra=stats.pts+stats.reb+stats.ast;
 for(const metric of metrics){const v=stats[metric];if(!finite(v))continue;if(!pos){if(v!==0)missing.add(metric);continue}const key=pos+':'+metric;out[key]=(out[key]||0)+v}}
 for(const k of Object.keys(out))if(missing.has(k.split(':')[1]))delete out[k];return out}
function valid(data,sport,g,now=Date.now()){const s=sides(g),at=ts(data?.generatedAt),kick=ts(g?.date);if(!s||data?.schemaVersion!==1||data.sport!==sport||String(data.gameId)!==String(g.id)||ts(data.kickoff)!==kick||!finite(at)||at>now||at>=kick||now-at>8*3600000||now>=kick||data.awayId!==String(s.away.id)||data.homeId!==String(s.home.id)||!Array.isArray(data.teams)||data.teams.length!==2)return false;
 return [s.away,s.home].every(t=>{const x=data.teams.find(z=>String(z.id)===String(t.id));return x&&Array.isArray(x.games)&&x.games.length>=7&&x.games.length<=12&&new Set(x.games.map(r=>String(r.gameId))).size===x.games.length&&x.games.every(r=>r.gameId&&finite(ts(r.date))&&ts(r.date)<at&&ts(r.date)<kick&&Array.isArray(r.players)&&r.players.length&&r.allowed&&typeof r.allowed==='object')})}
function historyRecord(sport,event,summary,teamId,parse,now,kick){
 const s=sides(event),c=summary?.header?.competitions?.[0],v=sides(c),d=ts(event?.date);if(!s||!v||String(c.id||summary.header?.id)!==String(event.id)||!finite(d)||!finite(ts(c.date))||Math.abs(ts(c.date)-d)>15*60000||d>=now||d>=kick||c.status?.type?.completed!==true||String(v.away.id)!==String(s.away.id)||String(v.home.id)!==String(s.home.id))return null;
 const other=String(s.away.id)===String(teamId)?s.home:String(s.home.id)===String(teamId)?s.away:null;if(!other)return null;
 const players=parse(summary,String(teamId)),opp=parse(summary,String(other.id));if(!players?.length||!opp?.length)return null;
 return {date:event.date,gameId:String(event.id),opponentId:String(other.id),players,allowed:allowed(opp,sport)}
}
const api={sides,position,allowed,valid,historyRecord};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyMatchupHistory=api;
})(typeof window!=='undefined'?window:globalThis);