/* V4.4.12: source-attributed college history and injury recovery. */
(function(root){'use strict';
const ts=Date.parse,finite=Number.isFinite,DAY=86400000,BASE='https://site.api.espn.com/apis/site/v2/sports/',routes={nfl:'football/nfl',nba:'basketball/nba',ncaa:'football/college-football',ncaab:'basketball/mens-college-basketball',nhl:'hockey/nhl',mlb:'baseball/mlb'};
const id=x=>String(x?.id||''),score=x=>{let v=x&&typeof x==='object'?x.value??x.displayValue:x;return v!==null&&v!==undefined&&v!==''&&typeof v!=='boolean'&&/^\d+(?:\.\d+)?$/.test(String(v))?+v:null};
function completedRows(data,teamId,cutoff){
 const out=new Map(),bad=new Set();for(const e of data?.events||[]){const c=e.competitions?.[0],st=c?.status?.type||e.status?.type,t=ts(c?.date||e.date),cs=c?.competitors||[],own=cs.find(x=>id(x.team)===teamId),opp=cs.find(x=>x!==own);if(!e.id||st?.completed!==true||/cancel|abandon|postpon|suspend|forfeit/i.test([st.name,st.description,st.detail].join(' '))||!finite(t)||t>=cutoff||t<cutoff-120*DAY||cs.length!==2||!own||!id(opp?.team)||id(opp.team)===teamId||!['home','away'].includes(own.homeAway)||!['home','away'].includes(opp.homeAway)||own.homeAway===opp.homeAway)continue;
 const a=score(own.score),b=score(opp.score);if(!finite(a)||!finite(b))continue;const row={date:new Date(t).toISOString(),gameId:String(e.id),scored:a,allowed:b,opponent:opp.team.displayName||'Opponent',opponentId:id(opp.team),teamName:own.team.displayName||'',venue:c.neutralSite===true?'neutral':own.homeAway,quarters:null,opponentQuarters:null},old=out.get(row.gameId);if(old&&(old.scored!==a||old.allowed!==b||old.opponentId!==row.opponentId))bad.add(row.gameId);else out.set(row.gameId,row)}
 return [...out].filter(([k])=>!bad.has(k)).map(([,v])=>v).sort((a,b)=>ts(b.date)-ts(a.date));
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
 const missing=teams.filter(x=>!rows.some(y=>y.teamId===id(x.team)));if(!missing.length)return rows;
 try{const r=await fetcher(BASE+route+'/injuries',{signal:AbortSignal.timeout(9000)});if(r.ok)rows.push(...injuryGroups(await r.json(),missing,'ESPN league injury report · team-specific, not game-day confirmation'))}catch{}return rows;
}
const api={completedRows,recoverCollege,injuryGroups,injuries,score};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyFixtureRecovery=api;
})(typeof window!=='undefined'?window:globalThis);
