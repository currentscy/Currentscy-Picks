/* V4.4.12: source-attributed college history and injury recovery. */
(function(root){'use strict';
const ts=Date.parse,finite=Number.isFinite,DAY=86400000,BASE='https://site.api.espn.com/apis/site/v2/sports/',routes={nfl:'football/nfl',nba:'basketball/nba',ncaa:'football/college-football',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb'};
const id=x=>String(x?.id||''),score=x=>{let v=x&&typeof x==='object'?x.value??x.displayValue:x;return v!==null&&v!==undefined&&v!==''&&typeof v!=='boolean'&&/^\d+(?:\.\d+)?$/.test(String(v))?+v:null};
function completedRows(data,teamId,cutoff){
 const out=new Map(),bad=new Set();for(const e of data?.events||[]){const c=e.competitions?.[0],st=c?.status?.type||e.status?.type,t=ts(c?.date||e.date),cs=c?.competitors||[],own=cs.find(x=>id(x.team)===teamId),opp=cs.find(x=>x!==own);if(!e.id||st?.completed!==true||/cancel|abandon|postpon|suspend|forfeit/i.test([st.name,st.description,st.detail].join(' '))||!finite(t)||t>=cutoff||t<cutoff-120*DAY||cs.length!==2||!own||!id(opp?.team)||id(opp.team)===teamId||!['home','away'].includes(own.homeAway)||!['home','away'].includes(opp.homeAway)||own.homeAway===opp.homeAway)continue;
 const a=score(own.score),b=score(opp.score);if(!finite(a)||!finite(b))continue;const row={date:new Date(t).toISOString(),gameId:String(e.id),scored:a,allowed:b,opponent:opp.team.displayName||'Opponent',opponentId:id(opp.team),teamName:own.team.displayName||'',venue:c.neutralSite===true?'neutral':own.homeAway,quarters:null,opponentQuarters:null},old=out.get(row.gameId);if(old&&(old.scored!==a||old.allowed!==b||old.opponentId!==row.opponentId))bad.add(row.gameId);else out.set(row.gameId,row)}
 return [...out].filter(([k])=>!bad.has(k)).map(([,v])=>v).sort((a,b)=>ts(b.date)-ts(a.date));
}
// Shared per-build index for final score history. Source response ordering must
// not decide which contradictory record trains the production forecast.
function finalHistoryIndex(){
 const accepted=new Map(),physical=new Map(),blockedIds=new Set(),blockedPhysical=new Set();
 function add(event){
  const key=String(event?.id||''),at=Date.parse(event?.date),cs=event?.competitions?.[0]?.competitors||[];
  const sides=['away','home'].map(side=>cs.filter(c=>c.homeAway===side));
  if(!key||!finite(at)||cs.length!==2||sides.some(a=>a.length!==1))return {accepted:false,removed:[]};
  const [a,h]=sides.map(x=>x[0]),away=id(a.team),home=id(h.team),as=score(a.score),hs=score(h.score);
  if(!away||!home||away===home||!Number.isSafeInteger(as)||!Number.isSafeInteger(hs)||as<0||hs<0)return {accepted:false,removed:[]};
  const pair=JSON.stringify([at,...[away,home].sort()]),signature=JSON.stringify([pair,away,home,as,hs]),old=accepted.get(key),other=physical.get(pair);
  if(old?.signature===signature&&!blockedIds.has(key)&&!blockedPhysical.has(pair))return {accepted:false,removed:[]};
  // Different IDs for exactly the same physical fixture are ambiguous; do
  // not guess an ID, double count a game, or let a later replay restore it.
  if(blockedIds.has(key)||blockedPhysical.has(pair)||old||other&&other!==key){
   const removed=new Set(),ids=new Set([key,other].filter(Boolean)),pairs=new Set([pair,old?.pair].filter(Boolean));
   for(const p of pairs){blockedPhysical.add(p);const linked=physical.get(p);if(linked)ids.add(linked);physical.delete(p);}
   for(const k of ids){blockedIds.add(k);const r=accepted.get(k);if(r){removed.add(k);accepted.delete(k);physical.delete(r.pair);blockedPhysical.add(r.pair);}}
   return {accepted:false,removed:[...removed],conflicts:[...ids]};
  }
  accepted.set(key,{signature,pair});physical.set(pair,key);return {accepted:true,removed:[]};
 }
 return {add,isBlocked:key=>blockedIds.has(String(key))};
}
async function recoverCollege(records,games,route,now,fetcher=fetch){
 if(route!==routes.ncaab)return {requested:0,recovered:0};const ids=new Set();for(const g of games){if(ts(g.date)<=now||g.completed===true)continue;for(const c of g.competitors||[]){const k=id(c.team);if(k&&(records.get(k)||[]).filter(x=>ts(x.date)<now).length<5)ids.add(k)}}
 const targets=[...ids].slice(0,64);let recovered=0;
 for(let i=0;i<targets.length;i+=6)await Promise.all(targets.slice(i,i+6).map(async k=>{try{const r=await fetcher(BASE+route+'/teams/'+encodeURIComponent(k)+'/schedule',{signal:AbortSignal.timeout(9000)});if(!r.ok)return;const rows=completedRows(await r.json(),k,now),existing=records.get(k)||[],m=new Map(existing.map(x=>[String(x.gameId),x]));for(const x of rows){const prev=m.get(x.gameId);if(!prev){m.set(x.gameId,x);recovered++}else if(prev.scored!==x.scored||prev.allowed!==x.allowed||String(prev.opponentId)!==x.opponentId)m.delete(x.gameId)}records.set(k,[...m.values()])}catch{}}));
 return {requested:targets.length,recovered};
}
function injuryGroups(data,teams,source){
 const out=[];for(const t of Array.isArray(data?.injuries)?data.injuries:[]){const k=id(t.team),team=teams.find(x=>id(x.team)===k);if(!k||!team||!Array.isArray(t.injuries))continue;const players=t.injuries.filter(p=>id(p.athlete)&&p.athlete.displayName&&typeof (p.status||p.type?.description)==='string'&&(p.status||p.type?.description).trim()).map(p=>({id:id(p.athlete),name:p.athlete.displayName,status:p.status||p.type.description,detail:p.details?.detail||p.details?.type||'',date:p.date||null}));if(players.length)out.push({teamId:k,team:team.team.displayName,source,players})}return out;
}
async function injuries(sport,g,summary,fetcher=fetch,now=Date.now()){
 const teams=g.competitors||[],c=summary?.header?.competitions?.[0],match=c&&String(c.id)===String(g.sourceEventId||g.id)&&c.competitors?.length===2&&teams.length===2&&teams.every(t=>c.competitors.some(x=>id(x.team)===id(t.team)&&x.homeAway===t.homeAway)),rows=match?injuryGroups(summary,teams,'ESPN matchup report'):[],route=routes[sport];
 if(!route||ts(g.date)<=now||teams.length!==2||teams.some(x=>!id(x.team)))return rows;
 const missing=teams.filter(x=>!rows.some(y=>y.teamId===id(x.team)));
 if(missing.length)try{const r=await fetcher(BASE+route+'/injuries',{signal:AbortSignal.timeout(9000)});if(r.ok)rows.push(...injuryGroups(await r.json(),missing,'ESPN league injury report · team-specific, not game-day confirmation'))}catch{}
 // NFL reserve-list coverage is required even when the weekly report already has rows.
 // Reuse the same personnel gateway consumed by player and winner prediction paths.
 if(sport==='nfl'&&/^\d{5,12}$/.test(String(g.id)))await Promise.all(teams.map(async t=>{
  const k=id(t.team);if(!/^\d{1,3}$/.test(k))return;
  try{const url='https://currentscy-picks-api.johnnybawmie.workers.dev/nfl-week-personnel?event='+encodeURIComponent(g.id)+'&team='+encodeURIComponent(k),r=await fetcher(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(11000)});if(!r.ok)return;
   const d=await r.json(),at=ts(d.fetchedAt);if(!d.ok||String(d.gameId)!==String(g.id)||String(d.teamId)!==k||d.rosterReportAvailable!==true||!finite(at)||at>now+120000||at>=ts(g.date)||now-at>15*60000)return;
   const reserved=(d.players||[]).filter(p=>p.id&&p.name&&p.status==='Injured Reserve'&&p.source==='ESPN team roster');if(!reserved.length)return;
   let group=rows.find(x=>x.teamId===k);if(!group){group={teamId:k,team:t.team.displayName,source:'ESPN team roster / injured reserve',players:[]};rows.push(group)}else group.source+=' + ESPN team roster / injured reserve';
   for(const p of reserved){const i=group.players.findIndex(x=>String(x.id)===String(p.id));const item={id:String(p.id),name:p.name,status:p.status,detail:'Roster / IR'+(p.position?' · '+p.position:''),date:p.date||null};if(i<0)group.players.push(item);else group.players[i]={...group.players[i],...item}}
  }catch{/* Weekly report remains available; reserve coverage is not established. */}
 }));
 return rows;
}
const api={completedRows,recoverCollege,injuryGroups,injuries,score,finalHistoryIndex};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyFixtureRecovery=api;
})(typeof window!=='undefined'?window:globalThis);
