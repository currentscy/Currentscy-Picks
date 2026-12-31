/**
 * NFL Player Picks: small, read-only ESPN personnel gateway on existing Worker.
 * The response is scoped to one matchup/event, with no access to secrets.
 * Never interprets a depth-chart position as a confirmed game-day starter.
 */
const BASE='https://site.api.espn.com/apis/site/v2/sports/football/nfl/';
function cors(origin,allow){return {
  'Content-Type':'application/json; charset=utf-8',
  'Access-Control-Allow-Origin':allow,
  'Access-Control-Allow-Methods':'GET, OPTIONS',
  'Vary':'Origin',
  'Cache-Control':'public, max-age=90, s-maxage=180'
}}
function normal(s){return String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'')}
function pos(s){const k=normal(s);return ({quarterback:'QB',qb:'QB',runningback:'RB',rb:'RB',halfback:'RB',hb:'RB',fullback:'FB',fb:'FB',widereceiver:'WR',wr:'WR',tightend:'TE',te:'TE'})[k]||''}
function status(s){if(!s)return '';if(typeof s==='string')return s;return String(s.description||s.displayName||s.name||s.abbreviation||s.status||s.type?.description||'')}
function depthList(payload){
 const out=new Map(),seen=new WeakSet();
 function walk(node,context='',level=0){
  if(!node||typeof node!=='object'||level>14||seen.has(node))return;
  seen.add(node);
  if(Array.isArray(node)){for(const n of node.slice(0,140))walk(n,context,level+1);return}
  const at=node.athlete||node.player;
  const p=pos(node.position?.abbreviation||node.position?.name||node.positionGroup?.abbreviation||node.abbreviation||node.displayName)||context;
  const raw=Number(node.rank??node.depth??node.depthOrder??node.order);
  if(at&&p&&Number.isInteger(raw)&&raw>=1&&raw<=4){
   const player={id:String(at.id||''),name:String(at.displayName||at.fullName||''),pos:p,rank:raw};
   if(player.id||player.name)out.set(player.id||normal(player.name),player);
  }
  if(Array.isArray(node.athletes)&&p){
   node.athletes.forEach((row,i)=>{
    const a=row.athlete||row.player||row;
    const n=Number(row.rank??row.depth??row.depthOrder??row.order);
    const rank=Number.isInteger(n)&&n>0?n:i+1;
    const player={id:String(a.id||''),name:String(a.displayName||a.fullName||''),pos:p,rank};
    if((player.id||player.name)&&rank<=4){
     const key=player.id||normal(player.name),old=out.get(key);
     if(!old||rank<old.rank)out.set(key,player);
    }
   });
  }
  for(const [k,v] of Object.entries(node))
   if(!['athlete','player','athletes'].includes(k)&&v&&typeof v==='object')walk(v,p,level+1);
 }
 walk(payload);
 return [...out.values()].filter(x=>['QB','RB','FB','WR','TE'].includes(x.pos)).slice(0,120);
}
function injuredPlayers(input,team){
 const groups=Array.isArray(input?.injuries)?input.injuries:Array.isArray(input?.items)?input.items:Array.isArray(input?.teams)?input.teams:[];
 const teamGroup=groups.find(x=>String(x.team?.id||x.id||'')===team);
 const entries=teamGroup ? (teamGroup.injuries||teamGroup.players||teamGroup.items||[]) : groups;
 const arr=Array.isArray(entries)?entries:[];
 return arr.filter(x=>!x.team||String(x.team?.id||x.teamId||team)===team).map(x=>{
  const a=x.athlete||x.player||x;
  return {id:String(a.id||''),name:String(a.displayName||a.fullName||x.name||''),
   status:status(x.status)||status(x.type)||status(x.details?.status)||status(x.injury?.status),
   position:pos(a.position?.abbreviation||a.position?.name)};
 }).filter(p=>p.name&&p.status).slice(0,150);
}
// Current roster statuses fill reserve-list omissions from weekly reports.
// An active roster status overrides a historical injury entry (players return from IR).
function reservePlayers(payload,team,now=Date.now()){
 const at=Date.parse(payload?.timestamp);
 if(String(payload?.team?.id||'')!==team||!Array.isArray(payload?.athletes)||!Number.isFinite(at)||at>now+120000||now-at>86400000)return null;
 const rows=[];
 for(const a of payload.athletes.flatMap(g=>Array.isArray(g.items)?g.items:g.id?[g]:[])){
  const id=String(a.id||''),name=String(a.displayName||a.fullName||''),current=normal(a.status?.type||status(a.status));
  if(!id||!name||!current||current==='active'||current==='practicesquad')continue;
  const recent=(Array.isArray(a.injuries)?a.injuries:[]).filter(x=>Number.isFinite(Date.parse(x.date))&&Date.parse(x.date)<=now).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0];
  const ir=/^(injuredreserve|ir|reserveinjured)$/;
  if(!ir.test(current)&&!(current==='daytoday'&&ir.test(normal(status(recent?.status)))))continue;
  rows.push({id,name,status:'Injured Reserve',position:String(a.position?.abbreviation||''),source:'ESPN team roster',date:recent?.date||null});
 }
 return rows;
}
async function upstream(path){
 const ctl=new AbortController(),clock=setTimeout(()=>ctl.abort(),9000);
 try{
  const r=await fetch(BASE+path,{signal:ctl.signal,headers:{Accept:'application/json'}});
  if(!r.ok)throw Error('ESPN '+r.status);
  return await r.json();
 }finally{clearTimeout(clock)}
}
function json(data,statusCode,allow){
 return new Response(JSON.stringify(data),{status:statusCode,headers:cors('',allow)});
}
export function withNFLWeekPersonnel(worker){
 return {
  ...worker,
  async fetch(req,env,ctx){
   const u=new URL(req.url);
   if(u.pathname!=='/nfl-week-personnel')return worker.fetch(req,env,ctx);
   const allow=env.ALLOWED_ORIGIN||'https://currentscy.github.io';
   if(req.headers.get('Origin')&&req.headers.get('Origin')!==allow)return json({ok:false,error:'Origin not allowed'},403,allow);
   if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors('',allow)});
   if(req.method!=='GET')return json({ok:false,error:'Method not allowed'},405,allow);
   const team=u.searchParams.get('team')||'',event=u.searchParams.get('event')||'';
   if(!/^[0-9]{1,3}$/.test(team)||!/^[0-9]{5,12}$/.test(event))return json({ok:false,error:'Invalid team/game ID'},400,allow);
   const fetchedAt=new Date().toISOString();
   const [chart,injs,summary,roster]=await Promise.allSettled([
    upstream('teams/'+team+'/depthcharts'),
    upstream('teams/'+team+'/injuries'),
    upstream('summary?event='+event),
    upstream('teams/'+team+'/roster')
   ]);
   const depth=chart.status==='fulfilled'?depthList(chart.value):[];
   const players=new Map();
   const push=x=>{for(const p of x){const key=p.id||normal(p.name);if(key)players.set(key,p)}};
   let summaryReport=false;
   if(summary.status==='fulfilled'&&Array.isArray(summary.value?.injuries)){
    const matches=summary.value.injuries.filter(t=>String(t.team?.id||'')===team);
    for(const t of matches){summaryReport=true;push(injuredPlayers({injuries:t.injuries||[]},team))}
   }
   // Prefer the latest team injury feed over earlier game-summary labels.
   if(injs.status==='fulfilled')push(injuredPlayers(injs.value,team));
   const reserves=roster.status==='fulfilled'?reservePlayers(roster.value,team):null;
   if(reserves)push(reserves);
   return json({ok:true,source:'ESPN',gameId:event,teamId:team,fetchedAt,
    depthVerified:depth.length>0,depth,injuryReportAvailable:(injs.status==='fulfilled'&&(['injuries','teams','items'].some(k=>Array.isArray(injs.value?.[k]))))||summaryReport,
    injuryReportSource:injs.status==='fulfilled'?'team injury feed':summaryReport?'game summary':'unavailable',
    rosterReportAvailable:reserves!==null,rosterReportSource:reserves!==null?'ESPN team roster':'unavailable',
    players:[...players.values()]},200,allow);
  }
 };
}
