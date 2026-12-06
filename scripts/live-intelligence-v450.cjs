/* Read-only current NFL board observations; never rewrite picks. */
const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),M=require('../live-intelligence-v450.js'),E=require('../nfl-winner-evidence.js');
const root=path.join(__dirname,'../research-ledger'),dir=path.join(root,'live-intelligence');
const read=(p,d)=>A.read(path.join(root,p),d);
async function get(url){try{const r=await fetch(url,{signal:AbortSignal.timeout(12000),headers:{Accept:'application/json'}});return r.ok?await r.json():null}catch{return null}}
function files(p){try{return fs.readdirSync(path.join(root,p)).filter(x=>x.endsWith('.json')).sort()}catch{return []}}
async function catalog(){const out=[];let cursor='';for(let i=0;i<4;i++){const u=new URL('https://external-api.kalshi.com/trade-api/v2/events');for(const [k,v] of Object.entries({series_ticker:'KXNFLGAME',status:'open',with_nested_markets:'true',limit:'200'}))u.searchParams.set(k,v);if(cursor)u.searchParams.set('cursor',cursor);const j=await get(u);if(!Array.isArray(j?.events))return null;out.push(...j.events);cursor=j.cursor;if(!cursor)return [...new Map(out.map(e=>[e.event_ticker,e])).values()]}return null}
async function main(){
 const now=Date.now(),generatedAt=new Date(now).toISOString(),keys=files('weekly/nfl').map(x=>x.slice(0,-5)).filter(k=>Date.parse(k)>=now-15*86400000&&Date.parse(k)<=now+7*86400000),events=await catalog();
 for(const key of keys){const top=read('weekly/nfl/'+key+'.json',{}),up=read('upsets/nfl/'+key+'.json',{}),fixtures=new Map();
 for(const e of [...(top.entries||[]),...(up.entries||[])])if(e.game&&String(e.id)===String(e.game.id)&&e.date===e.game.date&&Date.parse(e.capturedAt)<Date.parse(e.date)&&Date.parse(e.date)<=now)fixtures.set(String(e.id),e.game);
 const old=read('live-intelligence/history/'+key+'.json',[]),history=[...old],latest={},pregame=read('nfl-winner-evidence/'+key+'.json',{}).games||{},boards=new Map();
 async function situation(g,j){if(j?.situation)return j;const day=A.dateKey(g.date);if(!boards.has(day))boards.set(day,get('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates='+day+'&limit=100'));const b=await boards.get(day),e=b?.events?.find(x=>String(x.id)===String(g.id)),c=e?.competitions?.[0],ids=M.sides(g);if(!c||Date.parse(e.date)!==Date.parse(g.date)||!ids||!['away','home'].every(side=>c.competitors?.some(x=>x.homeAway===side&&String(x.team?.id)===ids[side])))return j;return {...j,situation:c.situation||null}}
 async function quote(g,at){const initial=events?E.marketFor(g,events,new Date(at).toISOString(),true):null;if(initial)return initial;const saved=pregame[g.id],ticker=saved?.market?.eventTicker;if(!E.valid(g,saved,at)||!/^KXNFLGAME-[A-Z0-9]+$/.test(ticker||''))return null;const j=await get('https://external-api.kalshi.com/trade-api/v2/events/'+encodeURIComponent(ticker)+'?with_nested_markets=true');if(!j?.event||j.event.event_ticker!==ticker)return null;const e={...j.event,markets:j.markets||j.event.markets};return E.marketFor(g,[e],new Date().toISOString(),true)}
 for(const g of fixtures.values()){const prior=old.filter(r=>r.gameId===String(g.id)&&r.kickoff===g.date).at(-1);if(prior?.final){latest[g.id]=prior;continue}
 const j=await get('https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+encodeURIComponent(g.id));if(!j){if(prior)latest[g.id]=prior;continue}const data=await situation(g,j),at=Date.now(),v=M.observation(g,data,at);if(!v){if(prior)latest[g.id]=prior;continue}
 const market=!v.final?await quote(g,at):null;
 const row={...v,id:[v.gameId,v.kickoff,v.observedAt].join('|'),market};history.push(row);latest[g.id]=row;
 }
 if(history.length)A.write(path.join(dir,'history',key+'.json'),history);
 A.write(path.join(dir,'latest',key+'.json'),{schemaVersion:1,generatedAt,weekKey:key,games:latest,expected:fixtures.size,observed:Object.keys(latest).length});
 }
 const predictions=files('pick-audit/predictions/nfl').flatMap(f=>read('pick-audit/predictions/nfl/'+f,[])),results=new Map(files('pick-audit/results/nfl').flatMap(f=>read('pick-audit/results/nfl/'+f,[])).map(r=>[r.id,r]));
 const pairs=[];for(const p of predictions.filter(p=>p.kind==='matchup')){const c=p.scoreChallenger,r=results.get(p.id);if(c?.version!==M.VERSION||c.active!==false||!r?.actual||!['hit','miss'].includes(r.status)||Date.parse(c.capturedAt)>=Date.parse(p.kickoff)||Date.parse(c.kickoff)!==Date.parse(p.kickoff)||!p.sides.some(s=>s.id===c.awayId&&s.side==='away')||!p.sides.some(s=>s.id===c.homeId&&s.side==='home'))continue;pairs.push({...c,gameId:p.gameId,actualAway:r.actual[c.awayId],actualHome:r.actual[c.homeId]})}
 A.write(path.join(dir,'score-validation.json'),{generatedAt,...M.evaluate(pairs)});
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
