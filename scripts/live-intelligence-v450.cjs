/* Read-only current NFL board observations; never rewrite picks. */
const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),M=require('../dashboard/live-intelligence-v450.js'),E=require('../dashboard/nfl-winner-evidence.js');
const root=path.join(__dirname,'../research-ledger'),dir=path.join(root,'live-intelligence');
const read=(p,d)=>A.read(path.join(root,p),d);
async function get(url){try{const r=await fetch(url,{signal:AbortSignal.timeout(12000),cache:'no-store',headers:{Accept:'application/json','Cache-Control':'no-cache'}});return r.ok?await r.json():null}catch{return null}}
function files(p){try{return fs.readdirSync(path.join(root,p)).filter(x=>x.endsWith('.json')).sort()}catch{return []}}
async function main(){
 const now=Date.now(),generatedAt=new Date(now).toISOString(),keys=files('weekly/nfl').map(x=>x.slice(0,-5)).filter(k=>Date.parse(k)>=now-15*86400000&&Date.parse(k)<=now+7*86400000),events=[];
 for(const key of keys){const top=read('weekly/nfl/'+key+'.json',{}),up={},fixtures=new Map();
 for(const e of [...(top.entries||[]),...(up.entries||[])])if(e.game&&String(e.id)===String(e.game.id)&&e.date===e.game.date&&Date.parse(e.capturedAt)<Date.parse(e.date)&&Date.parse(e.date)<=now)fixtures.set(String(e.id),e.game);
 const old=require('../dashboard/market-access.js').sportsOnly(read('live-intelligence/history/'+key+'.json',[])),history=[...old],latest={},pregame={},boards=new Map();
 async function situation(g,j){if(j?.situation)return j;const day=A.dateKey(g.date);if(!boards.has(day))boards.set(day,get('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates='+day+'&limit=100'));const b=await boards.get(day),e=b?.events?.find(x=>String(x.id)===String(g.id)),c=e?.competitions?.[0],ids=M.sides(g);if(!c||Date.parse(e.date)!==Date.parse(g.date)||!ids||!['away','home'].every(side=>c.competitors?.some(x=>x.homeAway===side&&String(x.team?.id)===ids[side])))return j;return {...j,situation:c.situation||null}}
 for(const g of fixtures.values()){const prior=old.filter(r=>r.gameId===String(g.id)&&r.kickoff===g.date).at(-1);if(prior?.final){latest[g.id]=prior;continue}
 const j=await get('https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+encodeURIComponent(g.id));if(!j){if(prior)latest[g.id]=prior;continue}const data=await situation(g,j),at=Date.now(),v=M.observation(g,data,at);if(!v){if(prior)latest[g.id]=prior;continue}
 const market=null;
 const row={...v,id:[v.gameId,v.kickoff,v.observedAt].join('|'),market};history.push(row);latest[g.id]=row;
 }
 if(history.length)A.write(path.join(dir,'history',key+'.json'),history);
 A.write(path.join(dir,'latest',key+'.json'),{schemaVersion:1,generatedAt,weekKey:key,games:latest,expected:fixtures.size,observed:Object.keys(latest).length});
 }
 const predictions=files('pick-audit/predictions/nfl').flatMap(f=>read('pick-audit/predictions/nfl/'+f,[])),results=new Map(files('pick-audit/results/nfl').flatMap(f=>read('pick-audit/results/nfl/'+f,[])).map(r=>[r.id,r]));
 const C=require('./score-validation-capture.cjs'),N=require('../dashboard/score-research-v453.js'),captures=files('live-intelligence/score-captures').flatMap(f=>read('live-intelligence/score-captures/'+f,[]));
 for(const [version,file] of [[M.VERSION,'score-validation.json'],[N.VERSION,'score-validation-v453.json']]){const report=C.report(predictions,results,captures,version,now);A.write(path.join(dir,file),report);console.log(JSON.stringify({version,total:report.total,...report.captureAudit,active:false}))}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
