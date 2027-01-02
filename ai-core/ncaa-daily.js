(function(root){'use strict';
const DAY=86400000,finite=Number.isFinite,fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
function day(value){const d=new Date(value);if(!finite(+d))return null;const parts=fmt.formatToParts(d),n=k=>+parts.find(x=>x.type===k)?.value;return Date.UTC(n('year'),n('month')-1,n('day'))}
const P=()=>root.CurrentscyProductionForecast||(typeof require==='function'?require('./production-forecast.js'):null);
function teams(g){const c=g?.competitors||[],a=c.find(x=>x.homeAway==='away')?.team,h=c.find(x=>x.homeAway==='home')?.team;return [a,h]}
function valid(g){const [a,h]=teams(g);return !!(g?.id&&a?.id&&h?.id&&String(a.id)!==String(h.id)&&a.displayName&&h.displayName&&[a,h].every(t=>! /^(?:tbd|tba|unknown|to be determined)$/i.test(t.displayName.trim())))}
function sameGame(a,b){if(!valid(a)||!valid(b)||String(a.id)!==String(b.id)||Date.parse(a.date)!==Date.parse(b.date))return false;return P().sameFixture(a,b,'ncaa')}
function future(g,now){return valid(g)&&Date.parse(g.date)>now&&g.completed!==true&&!/final|complete|postgame|cancel|postpone|suspend|abandon|in progress|halftime/i.test(String(g.status||''))}
function supported(g,p){const [a,h]=teams(g);return valid(g)&&P().eligible('ncaa',p)&&finite(p.rankScore)&&p.rankScore>=0&&p.rankScore<=1&&finite(p.awayScore)&&finite(p.homeScore)&&p.awayScore!==p.homeScore&&finite(p.historySample)&&p.historySample>=3&&p.winner===(p.awayScore>p.homeScore?a.displayName:h.displayName)}
function build(games,forecasts,now=Date.now(),limit=5){const start=day(now),seen=new Set(),all=[];for(const g of games||[]){if(!valid(g)||seen.has(String(g.id))||day(g.date)!==start||/cancel|postpone|abandon|suspend/i.test(g.status||''))continue;seen.add(String(g.id));all.push(g)}
 const slate=all,days=1,qualified=P().boardCandidates('ncaa',(games||[]).filter(g=>day(g?.date)===start),forecasts,now),checked=qualified.forecasts;
 const ranked=qualified.games.filter(g=>future(g,now)&&supported(g,checked[g.id])).sort((a,b)=>checked[b.id].rankScore-checked[a.id].rankScore||Date.parse(a.date)-Date.parse(b.date)||String(a.id).localeCompare(String(b.id)));
 return {day:start,observedAt:new Date(now).toISOString(),days,scheduled:slate.length,qualified:ranked.length,entries:ranked.slice(0,limit).map(g=>({id:g.id,date:g.date,capturedAt:new Date(now).toISOString(),game:g,forecast:checked[g.id]})),calibrated:false};
}
function current(board,now=Date.now()){return board?.day===day(now)&&Array.isArray(board.entries)&&board.entries.length<=5&&board.days===1&&finite(Date.parse(board.observedAt))&&Date.parse(board.observedAt)<=now&&board.entries.every(e=>supported(e.game,e.forecast)&&!!P().frozen(e,e.game,now,'ncaa')&&future(e.game,Date.parse(board.observedAt))&&day(e.game.date)===board.day)}
const api={day,valid,sameGame,future,supported,build,current};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyNCAADaily=api;
})(typeof window!=='undefined'?window:globalThis);
