(function(root){'use strict';
const DAY=86400000,finite=Number.isFinite,fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
function day(value){const d=new Date(value);if(!finite(+d))return null;const parts=fmt.formatToParts(d),n=k=>+parts.find(x=>x.type===k)?.value;return Date.UTC(n('year'),n('month')-1,n('day'))}
function teams(g){const c=g?.competitors||[],a=c.find(x=>x.homeAway==='away')?.team,h=c.find(x=>x.homeAway==='home')?.team;return [a,h]}
function valid(g){const [a,h]=teams(g);return !!(g?.id&&a?.id&&h?.id&&String(a.id)!==String(h.id)&&a.displayName&&h.displayName&&[a,h].every(t=>! /^(?:tbd|tba|unknown|to be determined)$/i.test(t.displayName.trim())))}
function sameGame(a,b){if(!valid(a)||!valid(b)||String(a.id)!==String(b.id)||Date.parse(a.date)!==Date.parse(b.date))return false;return teams(a).every((t,i)=>String(t.id)===String(teams(b)[i].id))}
function future(g,now){return valid(g)&&Date.parse(g.date)>now&&g.completed!==true&&!/final|complete|postgame|cancel|postpone|suspend|abandon|in progress|halftime/i.test(String(g.status||''))}
function supported(g,p){const [a,h]=teams(g);return valid(g)&&p&&finite(p.rankScore)&&p.rankScore>=0&&p.rankScore<=1&&finite(p.awayScore)&&finite(p.homeScore)&&p.awayScore!==p.homeScore&&finite(p.historySample)&&p.historySample>=3&&p.winner===(p.awayScore>p.homeScore?a.displayName:h.displayName)}
function build(games,forecasts,now=Date.now()){const start=day(now),seen=new Set(),all=[];for(const g of games||[]){if(!future(g,now)||seen.has(String(g.id))||day(g.date)<start||day(g.date)>=start+14*DAY)continue;seen.add(String(g.id));all.push(g)}
 const primary=all.filter(g=>day(g.date)<start+7*DAY),slate=primary.length?primary:all,days=primary.length||!all.length?7:14;
 const ranked=slate.filter(g=>supported(g,forecasts?.[g.id])).sort((a,b)=>forecasts[b.id].rankScore-forecasts[a.id].rankScore||Date.parse(a.date)-Date.parse(b.date)||String(a.id).localeCompare(String(b.id)));
 return {day:start,observedAt:new Date(now).toISOString(),days,scheduled:slate.length,qualified:ranked.length,entries:ranked.slice(0,5).map(g=>({game:g,forecast:forecasts[g.id]})),calibrated:false};
}
function current(board,now=Date.now()){return board?.day===day(now)&&Array.isArray(board.entries)&&board.entries.length<=5&&[7,14].includes(board.days)&&finite(Date.parse(board.observedAt))&&Date.parse(board.observedAt)<=now&&board.entries.every(e=>supported(e.game,e.forecast)&&future(e.game,Date.parse(board.observedAt))&&day(e.game.date)>=board.day&&day(e.game.date)<board.day+board.days*DAY)}
const api={day,valid,sameGame,future,supported,build,current};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyNCAADaily=api;
})(typeof window!=='undefined'?window:globalThis);
