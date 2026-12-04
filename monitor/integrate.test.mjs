import test from 'node:test';
import assert from 'node:assert/strict';
import {integrateMonitoring} from './integrate.js';
test('preserves existing production routes',async()=>{
 const legacy={fetch:async()=>new Response('original',{status:207})};
 const worker=integrateMonitoring(legacy);
 const response=await worker.fetch(new Request('https://example.com/health'),{},{});
 assert.equal(response.status,207);
 assert.equal(await response.text(),'original');
});
test('does not expose monitoring status without server token',async()=>{
 const worker=integrateMonitoring({fetch:async()=>new Response('original')});
 const response=await worker.fetch(new Request('https://example.com/monitor-status'),{},{});
 assert.equal(response.status,401);
});
test('delegates OPTIONS to existing CORS handler',async()=>{
 const worker=integrateMonitoring({fetch:async()=>new Response('cors',{status:204})});
 const response=await worker.fetch(new Request('https://example.com/monitor-snapshot',{method:'OPTIONS'}),{},{});
 assert.equal(response.status,204);
});
test('scheduled invocation delegates to existing handler and monitoring',()=>{
 let originalCalled=false,monitorCalled=false;
 const worker=integrateMonitoring({fetch:async()=>new Response('ok'),scheduled:()=>{originalCalled=true}});
 const ctx={waitUntil(p){monitorCalled=true;p.catch(()=>{})}};
 worker.scheduled({}, {}, ctx);
 assert.equal(originalCalled,true);assert.equal(monitorCalled,true);
});
