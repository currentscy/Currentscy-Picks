// V3.6.39 authenticated snapshot ingestion and monitoring adapter.
// Import this module into the existing Worker. Do not expose a public write endpoint.
import {monitorTick,monitorStatus} from './engine.js';
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const validId=s=>typeof s==='string'&&/^[a-z0-9:._/-]{1,120}$/i.test(s);
const validHttps=s=>{try{return typeof s==='string'&&new URL(s).protocol==='https:'}catch{return false}};
const validDate=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&/(Z|[+-]\d\d:\d\d)$/i.test(s);
const probability=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=10;
function authorized(req,env){
 const expected=env.PREDICTIONS_WRITE_TOKEN,raw=req.headers.get('Authorization')||'';
 if(typeof expected!=='string'||expected.length<32||!raw.startsWith('Bearer '))return false;
 const token=raw.slice(7);if(token.length!==expected.length)return false;
 let diff=0;for(let i=0;i<expected.length;i++)diff|=token.charCodeAt(i)^expected.charCodeAt(i);return diff===0;
}
export function validateSnapshot(p,now=Date.now()){
 if(!p||!validId(p.id)||!validId(p.league)||!validId(p.eventId)||!validId(p.modelVersion)||!validDate(p.kickoff)||!validHttps(p.sourceUrl))return 'Invalid identifiers, source or kickoff';
 if(!positive(p.homeXg)||!positive(p.awayXg)||![p.homeWin,p.awayWin,p.draw].every(probability)||Math.abs(p.homeWin+p.awayWin+p.draw-1)>0.001)return 'Invalid score distribution';
 if(Date.parse(p.kickoff)<=now+60000)return 'Kickoff must be at least one minute in future';
 if(p.id!==p.league+':'+p.eventId)return 'Snapshot ID mismatch';
 return null;
}
export async function handleMonitorRequest(req,env){
 const url=new URL(req.url),path=url.pathname;
 if(path==='/monitor-status'&&req.method==='GET'){
  if(!authorized(req,env))return json({error:'Unauthorized'},401);
  try{return json(await monitorStatus(env))}catch{return json({error:'Monitoring database unavailable'},503)}
 }
 if(path!=='/monitor-snapshot')return null;
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(!authorized(req,env))return json({error:'Unauthorized'},401);
 if(!env.PREDICTIONS_DB)return json({error:'D1 binding unavailable'},503);
 const length=Number(req.headers.get('Content-Length')||0);
 if(length>8192)return json({error:'Payload too large'},413);
 let p;try{const raw=await req.text();if(raw.length>8192)return json({error:'Payload too large'},413);p=JSON.parse(raw)}catch{return json({error:'Invalid JSON'},400)}
 const error=validateSnapshot(p);if(error)return json({error},400);
 const recordedAt=new Date().toISOString();
 try{
  const r=await env.PREDICTIONS_DB.prepare('INSERT OR IGNORE INTO monitor_snapshots (id,league,event_id,recorded_at,kickoff,model_version,home_xg,away_xg,home_win,away_win,draw,source_url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
   .bind(p.id,p.league,p.eventId,recordedAt,new Date(p.kickoff).toISOString(),p.modelVersion,p.homeXg,p.awayXg,p.homeWin,p.awayWin,p.draw,p.sourceUrl).run();
  if(r.meta?.changes!==1)return json({error:'Snapshot already recorded; immutable'},409);
  return json({ok:true,id:p.id,recordedAt},201);
 }catch{return json({error:'Database write failed; migration may be required'},503)}
}
export const monitorScheduled=(event,env,ctx)=>ctx.waitUntil(monitorTick(env));
