/**
 * Currentscy Picks V3.6.29 — optional Cloudflare Worker backend.
 * Deploy separately; never commit credentials. All optional sources fail closed.
 * 100m scenarios is a TARGET, not a completed claim.
 */
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','access-control-allow-origin':'*','cache-control':'no-store'}});
const err=(message,status=400)=>json({ok:false,error:message},status);
const safeInt=(x,min,max)=>Number.isInteger(Number(x))&&Number(x)>=min&&Number(x)<=max?Number(x):null;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const id=x=>typeof x==='string'&&/^[\w:.-]{1,120}$/.test(x)?x:null;
const auth=(req,env)=>Boolean(env.ADMIN_TOKEN)&&req.headers.get('authorization')==='Bearer '+env.ADMIN_TOKEN;
async function upstream(url,headers={}){
 const ctl=new AbortController();const t=setTimeout(()=>ctl.abort(),9000);
 try{const r=await fetch(url,{headers,signal:ctl.signal});if(!r.ok)throw Error('Provider HTTP '+r.status);return await r.json()}finally{clearTimeout(t)}
}
function rng(seed){let x=seed>>>0;return ()=>{x=(x+0x6D2B79F5)|0;let t=Math.imul(x^(x>>>15),1|x);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296}}
function normal(random){return Math.sqrt(-2*Math.log(Math.max(1e-12,random())))*Math.cos(2*Math.PI*random())}
function poisson(lambda,random){if(lambda<=0)return 0;if(lambda>35)return Math.max(0,Math.round(lambda+Math.sqrt(lambda)*normal(random)));let k=0,p=1,limit=Math.exp(-lambda);do{k++;p*=random()}while(p>limit);return k-1}
function score(mu,sd,random,sport){return sport==='soccer'||sport==='nhl'||sport==='mlb'?poisson(mu,random):Math.max(0,Math.round(mu+sd*normal(random)))}
function sample(model,n,seed){
 const random=rng(seed),a=model.away,h=model.home,sd=model.sd;let awayWins=0,homeWins=0,draws=0,close=0,sumAway=0,sumHome=0,sumAwaySq=0,sumHomeSq=0;
 for(let i=0;i<n;i++){const x=score(a,sd,random,model.sport),y=score(h,sd,random,model.sport);
  sumAway+=x;sumHome+=y;sumAwaySq+=x*x;sumHomeSq+=y*y;
  if(x>y)awayWins++;else if(y>x)homeWins++;else draws++;
  if(Math.abs(x-y)<=model.closeMargin)close++;
 }
 return {n,awayWins,homeWins,draws,close,sumAway,sumHome,sumAwaySq,sumHomeSq};
}
function validModel(m){return m&&['nfl','ncaa','nba','ncaab','soccer','nhl','mlb'].includes(m.sport)&&finite(m.away)&&finite(m.home)&&m.away>=0&&m.home>=0&&m.away<250&&m.home<250&&finite(m.sd)&&m.sd>0&&m.sd<100&&finite(m.closeMargin)&&m.closeMargin>=0&&m.closeMargin<=30&&m.source==='verified-current-season'&&m.evidenceId&&typeof m.evidenceId==='string'}
const TARGET=100000000;
const SCHEMA_NOTE='Apply schema.sql and configure D1 binding DB. Configure ADMIN_TOKEN secret.';
async function market(q){
 const u=new URL('https://api.elections.kalshi.com/trade-api/v2/markets');u.searchParams.set('limit','100');u.searchParams.set('status','open');
 if(q)u.searchParams.set('event_ticker',q);
 const data=await upstream(u.toString());return {ok:true,markets:(data.markets||[]).map(m=>({ticker:m.ticker,event_ticker:m.event_ticker,title:m.title,status:m.status})),next_cursor:data.cursor||null};
}
async function source(name,env,query){
 const conf={
  striker:{url:env.STRIKER_BASE_URL,key:env.STRIKER_API_KEY,header:'x-api-key'},
  cfbd:{url:'https://api.collegefootballdata.com',key:env.CFBD_API_KEY,header:'Authorization'}
 }[name];
 if(!conf||!conf.key||!conf.url)return {ok:false,source:name,configured:false,error:'Source not configured'};
 // Explicit allowlisted paths only; no arbitrary proxy or credential exposure.
 const allowed=name==='cfbd'?['/games','/stats/season','/stats/game','/teams','/roster']:['/matches','/teams','/players','/competitions'];
 const path=query.get('path')||'';
 if(!allowed.some(p=>path===p||path.startsWith(p+'/')))return {ok:false,error:'Path not allowed'};
 const url=new URL(path,conf.url);for(const [k,v] of query)if(k!=='path')url.searchParams.set(k,v);
 return {ok:true,source:name,data:await upstream(url.toString(),{[conf.header]:name==='cfbd'?'Bearer '+conf.key:conf.key})};
}
async function tactical(body,env){
 const provider=body.provider;if(!['groq','gemini'].includes(provider))return err('Unknown provider');
 if(!body.evidence||typeof body.evidence!=='object'||JSON.stringify(body.evidence).length>16000)return err('Verified evidence object required');
 const prompt='Analyze the following current-season sports matchup evidence. Use ONLY supplied evidence. State tactical strengths, weaknesses, uncertainty and missing data. Never invent stats, injuries or probabilities. Return concise JSON with keys advantages, risks, missing_data. Evidence: '+JSON.stringify(body.evidence);
 if(provider==='groq'){
  if(!env.GROQ_API_KEY)return err('Groq not configured',503);
  const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+env.GROQ_API_KEY,'content-type':'application/json'},body:JSON.stringify({model:env.GROQ_MODEL||'llama-3.3-70b-versatile',messages:[{role:'user',content:prompt}],temperature:0.1,max_tokens:650})});
  if(!r.ok)return err('Groq request failed',502);const data=await r.json();return json({ok:true,provider,text:data.choices?.[0]?.message?.content||'',verified:false});
 }
 if(!env.GEMINI_API_KEY)return err('Gemini not configured',503);
 const url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(env.GEMINI_MODEL||'gemini-3.5-flash-lite')+':generateContent';
 const r=await fetch(url,{method:'POST',headers:{'x-goog-api-key':env.GEMINI_API_KEY,'content-type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.1,maxOutputTokens:800}})});
 if(!r.ok)return err('Gemini request failed',502);const data=await r.json();return json({ok:true,provider,text:(data.candidates?.[0]?.content?.parts||[]).map(x=>x.text||'').join(''),verified:false});
}
async function createJob(body,env){
 if(!env.DB)return err(SCHEMA_NOTE,503);
 const gameId=id(body.gameId),model=body.model;
 if(!gameId||!validModel(model))return err('Game ID and evidence-backed, normalized model required');
 const existing=await env.DB.prepare('SELECT id, completed, target FROM simulation_jobs WHERE id=?').bind(gameId).first();
 if(existing)return json({ok:true,job:existing,created:false});
 const modelText=JSON.stringify(model);
 await env.DB.prepare('INSERT INTO simulation_jobs (id,model_json,target,completed,away_wins,home_wins,draws,close_games,sum_away,sum_home,sum_away_sq,sum_home_sq,created_at) VALUES (?,?,?,0,0,0,0,0,0,0,0,0,?)').bind(gameId,modelText,TARGET,new Date().toISOString()).run();
 return json({ok:true,job:{id:gameId,completed:0,target:TARGET},created:true});
}
async function runBatch(body,env){
 if(!env.DB)return err(SCHEMA_NOTE,503);
 const gameId=id(body.gameId),batch=safeInt(body.batch,0,9999999),count=safeInt(body.count,1,25000);
 if(!gameId||batch===null||count===null)return err('Invalid batch or count (1–25000)');
 const job=await env.DB.prepare('SELECT * FROM simulation_jobs WHERE id=?').bind(gameId).first();
 if(!job)return err('Unknown simulation job',404);
 const model=JSON.parse(job.model_json);if(!validModel(model))return err('Invalid stored model');
 if(Number(job.completed)>=TARGET)return json({ok:true,completed:job.completed,target:TARGET});
 const seed=((batch+1)*2654435761)>>>0;
 const result=sample(model,Math.min(count,TARGET-Number(job.completed)),seed);
 // Idempotent batch: duplicate requests must not double-count.
 const inserted=await env.DB.prepare('INSERT OR IGNORE INTO simulation_batches(job_id,batch_id,n,away_wins,home_wins,draws,close_games,sum_away,sum_home,sum_away_sq,sum_home_sq) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(gameId,batch,result.n,result.awayWins,result.homeWins,result.draws,result.close,result.sumAway,result.sumHome,result.sumAwaySq,result.sumHomeSq).run();
 if(inserted.meta?.changes){
  await env.DB.prepare('UPDATE simulation_jobs SET completed=completed+?,away_wins=away_wins+?,home_wins=home_wins+?,draws=draws+?,close_games=close_games+?,sum_away=sum_away+?,sum_home=sum_home+?,sum_away_sq=sum_away_sq+?,sum_home_sq=sum_home_sq+? WHERE id=?').bind(result.n,result.awayWins,result.homeWins,result.draws,result.close,result.sumAway,result.sumHome,result.sumAwaySq,result.sumHomeSq,gameId).run();
 }
 return status(gameId,env);
}
async function status(gameId,env){
 if(!env.DB)return err(SCHEMA_NOTE,503);
 const x=await env.DB.prepare('SELECT id,target,completed,away_wins,home_wins,draws,close_games,sum_away,sum_home,created_at FROM simulation_jobs WHERE id=?').bind(gameId).first();
 if(!x)return err('Job not found',404);
 const n=Number(x.completed),complete=n===Number(x.target);
 return json({ok:true,jobId:x.id,completed:n,target:x.target,complete,experimental:true,calibrated:false,awayWinProbability:n?x.away_wins/n:null,homeWinProbability:n?x.home_wins/n:null,drawProbability:n?x.draws/n:null,closeGameProbability:n?x.close_games/n:null,meanScore:n?{away:x.sum_away/n,home:x.sum_home/n}:null,createdAt:x.created_at});
}
async function archive(body,env){
 if(!env.DB)return err(SCHEMA_NOTE,503);
 const gameId=id(body.gameId),sport=id(body.sport),kickoff=Date.parse(body.kickoff),now=Date.now();
 if(!gameId||!sport||!Number.isFinite(kickoff)||kickoff<=now||!validModel(body.model))return err('Verified pregame evidence required');
 const data=JSON.stringify({model:body.model,prediction:body.prediction||null,sourceUpdatedAt:body.sourceUpdatedAt||null});
 await env.DB.prepare('INSERT OR IGNORE INTO prediction_archive (id,sport,kickoff,recorded_at,payload) VALUES (?,?,?,?,?)').bind(gameId,sport,body.kickoff,new Date(now).toISOString(),data).run();
 return json({ok:true,gameId,immutable:true});
}
export default {
 async fetch(request,env){
  const u=new URL(request.url),p=u.pathname;
  if(request.method==='OPTIONS')return new Response(null,{headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'}});
  try{
   if(p==='/api/health')return json({ok:true,version:'3.6.29',providers:{espn:true,striker:!!env.STRIKER_API_KEY&&!!env.STRIKER_BASE_URL,cfbd:!!env.CFBD_API_KEY,groq:!!env.GROQ_API_KEY,gemini:!!env.GEMINI_API_KEY,d1:!!env.DB},simulationTarget:TARGET});
   if(p==='/api/kalshi/markets'&&request.method==='GET')return json(await market(u.searchParams.get('event_ticker')));
   if(p==='/api/simulations/status'&&request.method==='GET')return status(id(u.searchParams.get('gameId')),env);
   if(!auth(request,env))return err('Unauthorized',401);
   if(p==='/api/source/striker'&&request.method==='GET')return json(await source('striker',env,u.searchParams));
   if(p==='/api/source/cfbd'&&request.method==='GET')return json(await source('cfbd',env,u.searchParams));
   if(request.method!=='POST')return err('Not found',404);
   const body=await request.json();
   if(p==='/api/tactical')return tactical(body,env);
   if(p==='/api/simulations/create')return createJob(body,env);
   if(p==='/api/simulations/batch')return runBatch(body,env);
   if(p==='/api/predictions/archive')return archive(body,env);
   return err('Not found',404);
  }catch(e){return err('Backend request failed: '+String(e.message||e),502)}
 }
};
