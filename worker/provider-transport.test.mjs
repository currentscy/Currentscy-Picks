import test from 'node:test';import assert from 'node:assert/strict';import {cachedProviderJSON,providerCooldown,markProviderCooldown,quotaScope,retryDelay} from './provider-transport.mjs';
const mock=()=>{const records=new Map();return {records,async match(k){return records.get(k.url)?.clone()},async put(k,r){records.set(k.url,r.clone())}}};
test('validated provider cache reuses data, retains timestamp, isolates keys and expires without stale fallback',async()=>{
 let at=Date.parse('2026-12-29T12:00Z'),calls=0;const cache=mock(),opts={origin:'https://worker.example',headers:{Authorization:'Bearer test-only'},ttl:300,validate:j=>Array.isArray(j?.response)&&j.response.length>0,cache,now:()=>at,fetcher:async()=>{calls++;return Response.json({response:[{id:1}]})}};
 const url='https://example.test/games',a=await cachedProviderJSON(url,opts);at+=60000;const b=await cachedProviderJSON(url,opts);
 assert.equal(a.cacheState,'miss');assert.equal(b.cacheState,'hit');assert.equal(b.observedAt,a.observedAt);assert.equal(b.remainingSeconds,240);assert.equal(calls,1);
 assert.equal((await cachedProviderJSON(url,{...opts,headers:{Authorization:'Bearer another-key'}})).cacheState,'miss');assert.equal(calls,2);
 assert.doesNotMatch([...cache.records.keys()].join(' '),/test-only|another-key|example.test\/games/);
 at+=300000;assert.equal((await cachedProviderJSON(url,opts)).cacheState,'miss');assert.equal(calls,3);
});
test('HTTP 200 vendor error or empty payload is not cached, 429 is explicit',async()=>{
 const cache=mock(),opts={origin:'https://worker.example',cache,validate:j=>Array.isArray(j?.response)&&j.response.length>0&&!Object.keys(j.errors||{}).length};
 const url='https://example.test/teams';
 for(const body of [{errors:{requests:'quota exceeded'},response:[]},{response:[]}])assert.equal((await cachedProviderJSON(url,{...opts,fetcher:async()=>Response.json(body)})).valid,false);
 assert.equal(cache.records.size,0);
 await assert.rejects(cachedProviderJSON(url,{...opts,fetcher:async()=>new Response('{}',{status:429})}),e=>e.status===429);
});

test('private production provider adapters reuse the verified, redirect-safe transport',async()=>{
 const fs=await import('node:fs/promises'),src=await fs.readFile(new URL('./index.js',import.meta.url),'utf8');
 assert.match(src,/import \{outboundFetch,transportFailure,transportSignal\} from '\.\/provider-transport\.mjs'/);
 assert.equal(src.split('\n').filter(line=>line.includes('await fetch(')&&line.includes("redirect:'error'")).length,0);
 assert.ok(src.split('\n').filter(line=>line.includes('await outboundFetch(')).length>=12);
});

test('concurrent cache misses share a single upstream request without retaining failures',async()=>{
 const cache=mock();let calls=0,release;const pause=new Promise(r=>release=r);
 const fetcher=async()=>{calls++;await pause;return Response.json({response:[{id:1}]})};
 const options={origin:'https://worker.example',cache,validate:j=>Array.isArray(j.response),fetcher};
 const pending=Array.from({length:12},()=>cachedProviderJSON('https://example.test/teams',options));
 await new Promise(r=>setTimeout(r,20));release();const rows=await Promise.all(pending);
 assert.equal(calls,1);assert.ok(rows.every(r=>r.valid&&r.observedAt===rows[0].observedAt));
 let failures=0;const bad={...options,cache:mock(),fetcher:async()=>{failures++;return new Response('{}',{status:429})}};
 await assert.rejects(cachedProviderJSON('https://example.test/limited',bad),e=>e.status===429);
 await assert.rejects(cachedProviderJSON('https://example.test/limited',bad),e=>e.status===429);assert.equal(failures,1);
});

test('quota cooldown shares across routes, isolates credentials, respects retry delay and expires',async()=>{
 const cache=mock(),origin='https://worker.example';let at=Date.parse('2026-12-31T12:00Z'),calls=0;
 const opts={origin,cache,now:()=>at,headers:{Authorization:'test-one'},validate:j=>Array.isArray(j.data),fetcher:async()=>{calls++;return calls===1?new Response('{}',{status:429,headers:{'Retry-After':'120'}}):Response.json({data:[1]})}};
 await assert.rejects(cachedProviderJSON('https://quota.example/a',opts),e=>e.status===429);
 await assert.rejects(cachedProviderJSON('https://quota.example/b',opts),e=>e.status===429);assert.equal(calls,1);
 await cachedProviderJSON('https://quota.example/b',{...opts,headers:{Authorization:'test-two'}});assert.equal(calls,2);
 at+=121000;await cachedProviderJSON('https://quota.example/b',opts);assert.equal(calls,3);
 assert.doesNotMatch([...cache.records.keys()].join(' '),/test-one|test-two|quota.example/);
 assert.equal(retryDelay(new Headers({'Retry-After':'120'}),at),120);
});
