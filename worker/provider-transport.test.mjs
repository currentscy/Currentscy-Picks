import test from 'node:test';import assert from 'node:assert/strict';import {cachedProviderJSON} from './provider-transport.mjs';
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
