import test from 'node:test';
import assert from 'node:assert/strict';
import {collectNFLProviders,compareFinals,withNFLMultiProvider} from './nfl-multi-provider.mjs';
const now=new Date('2026-12-10T17:00:00Z');
const rows=[{season:2026,game_type:'REG',game_date:'2026-12-06',away_team:'DAL',home_team:'PHI',away_score:20,home_score:24,game_id:'2026_13_DAL_PHI'}];
const events=[{date:'2026-12-06T18:00:00Z',season:{year:2026,type:2},competitions:[{status:{type:{completed:true}},competitors:[{homeAway:'away',team:{abbreviation:'DAL'},score:'20'},{homeAway:'home',team:{abbreviation:'PHI'},score:'24'}]}]}];
test('final score cross-check verifies date, team, season and completed status',()=>{
 assert.equal(compareFinals(rows,events,2026,now).matched,1);
 assert.equal(compareFinals([{...rows[0],away_score:21}],events,2026,now).conflicts,1);
 assert.equal(compareFinals([{...rows[0],away_score:null}],events,2026,now).matched,0);
 assert.equal(compareFinals([...rows,...rows],events,2026,now).matched,0);
 assert.equal(compareFinals(rows,events,2025,now).matched,0);
});
test('all three providers are reported; only valid payloads counted and no keys emitted',async()=>{
 const fetcher=async(url,opts)=>{
  if(url.includes('american-football.api-sports.io'))return Response.json({errors:{token:'invalid API key secret-a'},response:[]});
  if(url.includes('espn.com'))return Response.json({events});
  if(url.includes('bigballsdata.com'))return Response.json({data:url.includes('/games?')?rows:[{private:'secret-b'}]});
  if(url.includes('/injuries?'))return Response.json({error:{message:'secret-c'}},{status:403});
  return Response.json({data:[{private:'secret-c'}]});
 };
 const r=await collectNFLProviders({API_FOOTBALL_KEY:'secret-a',BIGBALLS_API_KEY:'secret-b',STATYX_API_KEY:'secret-c'},{now,fetcher});
 assert.equal(r.providers.apiSports.authorization,'authorization-blocked');
 assert.equal(r.providers.bigBalls.authorization,'verified');
 assert.equal(r.providers.statyx.checks.injuries.state,'scope-or-plan-restricted');
 assert.equal(r.crossSource.verifiedIndependentFinals,true);
 assert.equal(r.liveInGameVerified,false);
 for(const s of ['secret-a','secret-b','secret-c'])assert.ok(!JSON.stringify(r).includes(s));
});
test('missing bindings produce no calls',async()=>{
 const r=await collectNFLProviders({}, {now,fetcher:async()=>{throw Error('must not call')}});
 assert.equal(r.providers.bigBalls.authorization,'missing-secret');assert.equal(r.providers.statyx.requestsAttempted,0);
});
test('quota stops additional provider calls',async()=>{
 let n=0;const r=await collectNFLProviders({STATYX_API_KEY:'s'},{now,fetcher:async()=>{n++;return Response.json({data:[]},{headers:{'RateLimit-Remaining':'0'}})}});
 assert.equal(n,1);assert.equal(r.providers.statyx.checks.schedule.state,'empty');
});
test('protected route needs dedicated diagnostic token; other routes unaffected',async()=>{
 const w=withNFLMultiProvider({fetch:async()=>new Response('old')});
 const url='https://example.com/internal/nfl-multi-provider-diagnostic';
 assert.equal((await w.fetch(new Request(url),{})).status,405);
 assert.equal((await w.fetch(new Request(url,{method:'POST',headers:{Authorization:'Bearer write'}}),{PREDICTIONS_WRITE_TOKEN:'write'})).status,401);
 const r=await w.fetch(new Request(url,{method:'POST',headers:{Authorization:'Bearer read'}}),{NFL_DIAGNOSTIC_TOKEN:'read'});
 assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');
 assert.equal(await (await w.fetch(new Request('https://example.com/health'),{})).text(),'old');
});


test('uses documented provider authentication and checks advanced Statyx scopes without exposing payloads',async()=>{
 const seen=[];const fetcher=async(url,opts)=>{seen.push(url);
  if(url.includes('bigballsdata.com')){assert.equal(opts.headers.Authorization,'Bearer big');assert.equal(opts.headers['x-api-key'],undefined);return Response.json({data:[]})}
  if(url.includes('statyx.io')){assert.equal(opts.headers['x-api-key'],'stat');assert.equal(opts.headers.Authorization,undefined);if(url.includes('/route-participation'))return new Response('denied',{status:403});return Response.json({data:[{sensitive:'never publish'}]})}
  throw Error('unexpected');
 };
 const r=await collectNFLProviders({BIGBALLS_API_KEY:'big',STATYX_API_KEY:'stat'},{now,fetcher});
 assert.equal(r.providers.statyx.checks.routeParticipation.state,'scope-or-plan-restricted');
 for(const k of ['defenderCoverage','teamDefense','teamCoverage','cfbSchedule'])assert.equal(r.providers.statyx.checks[k].state,'nonempty-payload');
 assert.equal(JSON.stringify(r).includes('never publish'),false);
 assert.ok(seen.some(u=>u.includes('/v1/nfl/route-participation?season=2026')));
});

test('runtime fetch keeps its required global receiver and errors are sanitized',async()=>{
 const {outboundFetch,transportFailure}=await import('./provider-transport.mjs');
 const saved=globalThis.fetch;
 try{globalThis.fetch=function(input,init){assert.equal(this,globalThis);return Promise.resolve(Response.json({data:[]}));};assert.equal((await outboundFetch('https://example.com',{})).status,200);}
 finally{globalThis.fetch=saved;}
 assert.equal(transportFailure(new TypeError('Illegal invocation: confidential detail')),'invalid-fetch-receiver');
 assert.equal(transportFailure(new DOMException('x','TimeoutError')),'timeout');
 assert.equal(transportFailure(new Error('DNS resolution failed')),'dns-error');
});
test('account probe verifies plan without exposing account identity, weekly usage has required week',async()=>{
 const seen=[];const fetcher=async(url,opts)=>{seen.push(url);
 if(url.endsWith('/v1/user/me'))return Response.json({data:{key_id:'private-account-id',plan:'free',paused:false}});
 return Response.json({data:[]});
 };
 const r=await collectNFLProviders({BIGBALLS_API_KEY:'b',STATYX_API_KEY:'s'},{now,fetcher,verifyAccount:true});
 assert.deepEqual(r.providers.bigBalls.subscription,{plan:'free',active:true});
 assert.ok(!JSON.stringify(r).includes('private-account-id'));
 assert.ok(seen.some(x=>x.includes('/weekly-usage?season=2026&week=1')));
});

test('manual mode works without newer compatibility flag and never follows redirects',async()=>{
 const {outboundFetch,transportFailure}=await import('./provider-transport.mjs');
 const saved=globalThis.fetch;let calls=0;
 try{globalThis.fetch=async function(url,init){calls++;assert.equal(this,globalThis);assert.equal(init.redirect,'manual');assert.equal(init.headers['x-api-key'],'test-secret');return new Response(null,{status:302,headers:{Location:'https://untrusted.example/collect'}});};
 await assert.rejects(outboundFetch('https://api.statyx.io/v1/nfl/schedule',{redirect:'error',headers:{'x-api-key':'test-secret'}}),e=>transportFailure(e)==='upstream-redirect-blocked');
 assert.equal(calls,1);
 globalThis.fetch=async function(url,init){assert.equal(init.redirect,'manual');return Response.json({data:[]});};
 assert.equal((await outboundFetch('https://api.statyx.io/v1/nfl/schedule',{redirect:'error'})).status,200);
 }finally{globalThis.fetch=saved;}
});
