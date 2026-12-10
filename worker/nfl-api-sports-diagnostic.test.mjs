import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnoseNFL,withNFLApiSportsDiagnostic} from './nfl-api-sports-diagnostic.mjs';
const now=new Date('2026-12-10T17:00:00Z');
const status={account:{email:'private@example.com'},subscription:{plan:'Free',active:true},requests:{current:10,limit_day:100}};
const league=[{league:{id:1},seasons:[{year:2026,coverage:{games:{events:true,statisitcs:{teams:true,players:true}}}}]}];
const games=[{league:{id:1,season:'2026'},game:{id:42,status:{short:'FT'},date:{timestamp:1796600000}}}];
const body=(response,errors=[],http=200)=>new Response(JSON.stringify({response,errors}),{status:http});
test('valid key, current season and sampled data; no raw account data',async()=>{
 const seen=[];const payloads=[status,league,games,[{}],[{}],[{}]];
 const report=await diagnoseNFL('test-secret',{now,fetcher:async(url,opts)=>{seen.push(url);assert.equal(opts.headers['x-apisports-key'],'test-secret');return body(payloads.shift())}});
 assert.equal(report.authorization,'verified');assert.equal(report.currentSeasonDataVerified,true);assert.equal(report.liveInGameVerified,false);
 assert.equal(report.sampleGameId,42);assert.equal(report.chargedRequestsAttempted,5);assert.equal(report.quota.dailyRemaining,85);
 assert.equal(report.checks.playerStatistics.state,'nonempty-payload');assert.equal(report.coverage.playerGameStats,true);assert.equal(seen.length,6);
 assert.ok(!JSON.stringify(report).includes('private@example.com'));assert.ok(!JSON.stringify(report).includes('test-secret'));
});
test('HTTP 200 API error cannot verify authorization',async()=>{
 const r=await diagnoseNFL('test-secret',{now,fetcher:async()=>body([],{token:'Invalid API key test-secret'})});
 assert.equal(r.authorization,'authorization-blocked');assert.equal(r.chargedRequestsAttempted,0);assert.ok(!JSON.stringify(r).includes('test-secret'));
});
test('missing secret never calls provider',async()=>{
 const r=await diagnoseNFL('',{now,fetcher:async()=>{throw Error('unexpected')}});
 assert.equal(r.authorization,'missing-secret');
});
test('zero daily quota prevents data calls',async()=>{
 let n=0;const r=await diagnoseNFL('k',{now,fetcher:async()=>{n++;return body({...status,requests:{current:100,limit_day:100}})}});
 assert.equal(n,1);assert.equal(r.checks.league.state,'quota-exhausted');assert.equal(r.currentSeasonDataVerified,false);
});
test('season mismatch is not verified',async()=>{
 const payloads=[status,[{league:{id:1},seasons:[{year:2025}]}]];
 const r=await diagnoseNFL('k',{now,fetcher:async()=>body(payloads.shift())});
 assert.equal(r.checks.league.state,'season-not-confirmed');assert.equal(r.currentSeasonDataVerified,false);
});
test('diagnostic requires POST and administrator bearer token; preserves existing routes',async()=>{
 const worker=withNFLApiSportsDiagnostic({fetch:async()=>new Response('existing')});
 const env={PREDICTIONS_WRITE_TOKEN:'private-admin'};
 const url='https://worker.example/internal/nfl-api-sports-diagnostic';
 assert.equal((await worker.fetch(new Request(url),env)).status,405);
 assert.equal((await worker.fetch(new Request(url,{method:'POST'}),env)).status,401);
 assert.equal((await worker.fetch(new Request(url,{method:'POST',headers:{Authorization:'Bearer wrong'}}),env)).status,401);
 const res=await worker.fetch(new Request(url,{method:'POST',headers:{Authorization:'Bearer private-admin'}}),env);
 assert.equal(res.status,200);assert.equal((await res.json()).authorization,'missing-secret');assert.equal(res.headers.get('Cache-Control'),'no-store');
 assert.equal(await (await worker.fetch(new Request('https://worker.example/health'),env)).text(),'existing');
});
