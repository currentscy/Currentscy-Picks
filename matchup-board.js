/* Canonical archived matchup decisions: compact records, not raw player histories. */
(function(root){'use strict';
const finite=Number.isFinite,ts=Date.parse,norm=x=>String(x||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g,'');
function identity(g){const c=g?.competitors||[],a=c.filter(x=>x.homeAway==='away'),h=c.filter(x=>x.homeAway==='home');return c.length===2&&a.length===1&&h.length===1&&a[0].team?.id&&h[0].team?.id&&String(a[0].team.id)!==String(h[0].team.id)?{awayId:String(a[0].team.id),homeId:String(h[0].team.id)}:null}
function valid(b,sport,g,now=Date.now()){const i=identity(g);return !!i&&b?.schemaVersion===1&&b.sport===sport&&String(b.gameId)===String(g.id)&&b.awayId===i.awayId&&b.homeId===i.homeId&&ts(b.kickoff)===ts(g.date)&&finite(ts(b.capturedAt))&&ts(b.capturedAt)<=now&&ts(b.capturedAt)<ts(g.date)&&now<ts(g.date)&&now-ts(b.capturedAt)<95*60000&&Array.isArray(b.legs)&&b.legs.length<=10&&b.legs.every(p=>p.playerId&&[i.awayId,i.homeId].includes(p.teamId)&&finite(p.line)&&finite(p.confidence)&&p.quote?.ticker&&p.quote.side===(p.direction==='under'?'NO':'YES')&&finite(p.quote.ask)&&p.quote.ask>0&&p.quote.ask<1)}
function latest(rows,sport,g,now=Date.now()){return (Array.isArray(rows)?rows:[]).filter(x=>valid(x,sport,g,now)).sort((a,b)=>ts(b.capturedAt)-ts(a.capturedAt))[0]||null}
function injuryStatus(v){if(typeof v==='string')return v;if(!v||typeof v!=='object')return '';return [v.description,v.displayName,v.name,v.abbreviation,typeof v.status==='string'?v.status:null,v.type?.description,v.type?.name].filter(x=>typeof x==='string'&&x.trim()).join(' · ')}
function injuryRows(payload,id,scoped=false){
 const groups=Array.isArray(payload?.injuries)?payload.injuries:Array.isArray(payload?.items)?payload.items:Array.isArray(payload?.teams)?payload.teams:null;if(!groups)return {checked:false,rows:[]};
 const group=groups.find(x=>String(x.team?.id||'')===String(id)&&Array.isArray(x.injuries||x.players||x.items));
 const entries=group?(group.injuries||group.players||group.items):scoped&&groups.every(x=>!Array.isArray(x.injuries)&&!Array.isArray(x.players)&&!Array.isArray(x.items))?groups:null;
 if(!entries)return {checked:false,rows:[]};
 return {checked:true,rows:entries.map(x=>{const a=x.athlete||x.player||x;return {id:String(a.id||''),name:String(a.displayName||a.fullName||x.name||''),status:[x.status,x.type,x.details?.status,x.injury?.status,x.gameStatus,x.details?.gameStatus].map(injuryStatus).filter(Boolean).join(' · ')}}).filter(p=>p.name&&p.status)}
}
function merge(...lists){const rows=[],severity=s=>/\b(out|inactive|injured reserve|ir|pup|suspended|ruled out|will not play)\b/i.test(s)?4:/doubtful/i.test(s)?3:/questionable|game.time.decision|limited|did not practice|not practicing/i.test(s)?2:1;
 for(const p of lists.flat()){if((!p.name&&!p.id)||!p.status)continue;const k=rows.findIndex(x=>(p.id&&x.id&&String(p.id)===String(x.id))||(p.name&&x.name&&norm(p.name)===norm(x.name)));if(k<0)rows.push({...p});else if(severity(p.status)>=severity(rows[k].status))rows[k]={...rows[k],...p,id:p.id||rows[k].id}}
 return rows}
function official(g,team,now=Date.now()){if(String(g.id)!=='401873098'||ts(g.date)!==ts('2026-12-06T18:00:00Z')||String(team).toUpperCase()!=='ATL'||now<ts('2026-12-04T21:25:00Z')||now>=ts(g.date))return [];
 return [['Jahan Dotson','Out'],['Michael Penix Jr.','Questionable'],['Billy Bowman Jr.','Out']].map(([name,status])=>({name,status,source:'https://www.atlantafalcons.com/news/falcons-injury-report-michael-penix-lions-questionable-back'}))}
const api={identity,valid,latest,injuryRows,merge,official};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyMatchupBoard=api;
})(typeof window!=='undefined'?window:globalThis);