// Authenticated server-to-server reporting only. No CORS or public cache.
const periods=new Set(['7','30','90','lifetime']);
const reply=(status,data,headers={})=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers}});
const bytes=new TextEncoder();
async function authorized(req,env){
  const expected=env.PERFORMANCE_READ_TOKEN;
  const presented=req.headers.get('Authorization')||'';
  if(typeof expected!=='string'||expected.length<32||expected===env.PREDICTIONS_WRITE_TOKEN||
     !/^Bearer [!-~]{32,256}$/.test(presented))return false;
  const hash=v=>crypto.subtle.digest('SHA-256',bytes.encode(v));
  const [a,b]=await Promise.all([hash(expected),hash(presented.slice(7))]);
  if(crypto.subtle.timingSafeEqual)return crypto.subtle.timingSafeEqual(a,b);
  // Node's Web Crypto lacks the Workers extension.
  const x=new Uint8Array(a),y=new Uint8Array(b);
  let diff=0;
  for(let n=0;n<32;n++)diff|=x[n]^y[n];
  return diff===0;
}
const validKey={
 picks:/^[a-z0-9._:-]{1,64}\|(top|matchup)$/i,
 confidence:/^[a-z0-9._:-]{1,64}\|(top|matchup)\|(display|raw)\|[0-9]0?$/i,
 props:/^(nfl|nba)\|[a-z0-9._:-]{1,64}\|(over|under)$/i,
 players:/^(nfl|nba)\|[a-z0-9._:-]{1,64}\|(over|under)\|[a-z0-9._:-]{1,64}$/i,
 tickets:/^(nfl|nba)\|([2-9]|10)$/
};
function count(n){
  if(!Number.isSafeInteger(n)||n<0)throw Error();
  return n;
}
function aggregate(kind,x){
  if(typeof x.key!=='string'||!validKey[kind].test(x.key))throw Error();
  const hits=count(x.hits),misses=count(x.misses),n=hits+misses;
  if(x.n!==n||kind==='players'&&n<3)throw Error();
  const a={key:x.key,n,hits,misses,void:count(x.void),unresolved:count(x.unresolved),rate:n?hits/n:null};
  if(kind==='confidence'){
    if(!n||![x.predicted,x.brier].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw Error();
    Object.assign(a,{predicted:x.predicted,brier:x.brier,gap:a.rate-x.predicted});
  }
  return a;
}
function project(period,row){
  const t=Date.parse(row.as_of);
  if(!Number.isFinite(t)||t>Date.now()+60000)throw Error();
  const {data,integrity:i}=JSON.parse(row.summary),coverage=i.coverage;
  const stats=Object.fromEntries(Object.keys(validKey).map(k=>[k,data[k].map(x=>aggregate(k,x))]));
  const rows=coverage.rows.map(x=>{
    if(!/^[a-z0-9._:-]{1,64}$/i.test(x.scope)||!/^\d{8}$/.test(x.date))throw Error();
    return {scope:x.scope,date:x.date,observed:count(x.observed),final:count(x.final),
      archived:count(x.archived),missing:count(x.missing),unresolved:count(x.unresolved),partial:x.partial!==false};
  });
  return {ok:true,version:1,source:'archived website picks',period,asOf:new Date(t).toISOString(),
    ...stats,roi:null,pricedCount:0,integrity:{repeated:count(i.repeated),conflicts:count(i.conflicts),
      conflictingResults:count(i.conflictingResults),coverage:{rows,complete:coverage.complete===true,
      asOf:coverage.asOf?new Date(coverage.asOf).toISOString():null}}};
}
const instances=new WeakMap();
export async function performance(req,env={}){
  if(req.method!=='GET')return reply(405,{ok:false},{Allow:'GET'});
  if(!await authorized(req,env))return reply(401,{ok:false},{'WWW-Authenticate':'Bearer'});
  const query=new URL(req.url).searchParams,period=query.get('window')??'30';
  if(!periods.has(period)||[...query.keys()].some(k=>k!=='window')||query.getAll('window').length>1)
    return reply(400,{ok:false});
  const db=env.PREDICTIONS_DB;
  if(!db)return reply(503,{ok:false});
  const now=Date.now();
  if(!instances.has(db))instances.set(db,{cache:new Map(),until:0,requests:0});
  const state=instances.get(db);
  if(state.until<=now){state.until=now+60000;state.requests=0;}
  if(++state.requests>60)return reply(429,{ok:false},{'Retry-After':'60'});
  const prev=state.cache.get(period);
  if(prev?.until>now)return prev.report?reply(200,prev.report):reply(503,{ok:false});
  try{
    const row=await db.prepare('SELECT as_of,summary FROM performance_summary_v1 WHERE period=? LIMIT 1').bind(period).first();
    const report=project(period,row);
    state.cache.set(period,{until:now+900000,report});
    return reply(200,report);
  }catch{
    state.cache.set(period,{until:now+30000});
    return reply(503,{ok:false});
  }
}
