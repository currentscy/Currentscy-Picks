'use strict';
// Phase 0: attach attributable, pregame-only supplemental evidence to the tactical packet.
// Never promote a model or infer a defender/confirmed starter from historical boxes.
const norm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const date=x=>Date.parse(x);
function build(g,d,now=Date.now()){
 if(g?.scope!=='ncaab'||!Array.isArray(g.sides)||g.sides.length!==2||!d||!Number.isFinite(date(g.kickoff))||now>=date(g.kickoff))return null;
 const fresh=k=>{const p=d.providers?.[k],t=date(p?.observedAt);return p?.status==='verified-payload'&&Number.isFinite(t)&&t<=now&&t<date(g.kickoff)&&now-t<=36*3600000?p:null};
 const day=new Date(now).toISOString().slice(0,10),cutoff=new Date(date(g.kickoff)).toISOString().slice(0,10),before=x=>typeof x?.through==='string'&&x.through<day&&x.through<cutoff;
 const aliases=new Map();
 for(const [id,t] of Object.entries(d.teams||{}))for(const a of (t.aliases||[]).map(norm).filter(Boolean)){if(!aliases.has(a))aliases.set(a,new Set());aliases.get(a).add(id)}
 const names=t=>new Set([t.name,...(d.teams?.[t.id]?.aliases||[])].map(norm).filter(a=>a&&(!aliases.has(a)||aliases.get(a).size===1)));
 const sides={};for(const t of g.sides){
  const a=names(t),team=d.teams?.[t.id],p=d.players?.[t.id]||{};
  const matches=Object.entries(d.torvik||{}).filter(([k])=>a.has(k));
  sides[t.side]={teamId:t.id,team: fresh('sportsdataverse-team')&&before(team)?team:null,
   recentPlayers:fresh('sportsdataverse-player')?Object.fromEntries(Object.entries(p).filter(([,x])=>before(x))):{},
   torvik:fresh('bart-torvik')&&matches.length===1?matches[0][1]:null};
 }
 const away=g.sides.find(t=>t.side==='away'),home=g.sides.find(t=>t.side==='home');if(!away||!home)return null;
 const aa=names(away),hh=names(home),found=new Map();
 const match=(a,b)=>Array.isArray(b)&&b.some(x=>a.has(norm(x)));
 for(const [day,events] of Object.entries(d.ncaaScoreboards||{})){
  if(!fresh('ncaa-'+day)||Math.abs(date(day)-date(cutoff))>86400000||!Array.isArray(events))continue;
  for(const e of events)if(match(aa,e.away)&&match(hh,e.home)&&!String(e.state).match(/final|live|in.progress/i))found.set(e.id,{id:e.id,date:day,state:e.state});
 }
 return {version:'ncaab-keyless-v1',observedAt:d.generatedAt,providers:Object.fromEntries(Object.keys(d.providers||{}).filter(k=>fresh(k)).map(k=>[k,d.providers[k]])),sides,ncaa:found.size===1?[...found.values()][0]:null,independentESPNConfirmation:false,productionChanged:false};
}
module.exports={build};