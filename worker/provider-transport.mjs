// Explicit receiver for Cloudflare runtime fetch. Never leak URLs, headers or exception text.
// Older Worker compatibility dates reject redirect:"error" before any network call.
// Manual mode is supported; reject redirect responses ourselves, without forwarding credentials.
export async function outboundFetch(input,init={}){
 const r=await globalThis.fetch(input,{...init,redirect:'manual'});
 if([301,302,303,307,308].includes(r.status)||r.type==='opaqueredirect'){
  try{await r.body?.cancel();}catch{}
  const e=new Error('Upstream redirect blocked');e.name='ProviderRedirectError';e.status=r.status;throw e;
 }
 return r;
}
export function transportFailure(error){
 const name=String(error?.name||''),message=String(error?.message||'');
 if(/illegal invocation|incorrect this|incompatible receiver/i.test(message))return 'invalid-fetch-receiver';
 if(name==='TimeoutError'||name==='AbortError'||/timed? ?out|deadline/i.test(message))return 'timeout';
 if(/subrequest|too many requests|resource limit/i.test(message))return 'worker-resource-limit';
 if(name==='ProviderRedirectError')return 'upstream-redirect-blocked';
 if(/redirect/i.test(message))return 'redirect-mode-rejected';
 if(/dns|resolve|enotfound/i.test(message))return 'dns-error';
 if(/tls|ssl|certificate/i.test(message))return 'tls-error';
 return 'network-or-runtime-error';
}
export function transportSignal(ms=8000){
 if(typeof AbortSignal.timeout==='function')return AbortSignal.timeout(ms);
 // A runtime without timeout support is explicitly rejected; don't issue unbounded requests.
 throw new Error('Timeout API unavailable');
}
export async function transportControl(fetcher=outboundFetch){
 const start=Date.now();
 try{const r=await fetcher('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?limit=1',{redirect:'error',signal:transportSignal()});const status=r.status;await r.body?.cancel();return {state:r.ok?'reachable':'http-response',httpStatus:status,elapsedMs:Date.now()-start};}
 catch(e){return {state:transportFailure(e),elapsedMs:Date.now()-start};}
}

// Shared validated JSON cache for the existing public sports gateway routes.
// The cache stores only the already public response body, never credentials or
// provider error payloads. The secret contributes to a non-reversible cache
// identity so a changed credential cannot inherit old entitlement evidence.
// Store only a bounded cooldown timestamp, never provider responses, keys,
// URLs or account details. A credential change creates a different identity.
async function cooldownKey(origin,scope){
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope))),v=>v.toString(16).padStart(2,'0')).join('');
 return new Request(new URL('/__provider-cooldown/'+digest,origin));
}
export async function providerCooldown(origin,scope,{cache=typeof caches!=='undefined'?caches.default:null,now=Date.now}={}){
 if(!cache)return null;
 try{
  const hit=await cache.match(await cooldownKey(origin,scope));if(!hit)return null;
  const x=await hit.json();
  if(!['quota','plan'].includes(x.category)||!Number.isFinite(x.until)||x.until<=now()||x.until>now()+86400000)return null;
  return x;
 }catch{return null}
}
export async function markProviderCooldown(origin,scope,category,seconds,{cache=typeof caches!=='undefined'?caches.default:null,now=Date.now}={}){
 if(!cache||!['quota','plan'].includes(category)||!Number.isFinite(seconds))return;
 const ttl=Math.min(86400,Math.max(1,Math.ceil(seconds))),until=now()+ttl*1000;
 try{await cache.put(await cooldownKey(origin,scope),Response.json({category,until},{headers:{'Cache-Control':'public, max-age='+ttl}}))}catch{/* availability remains fail-soft */}
}
export function retryDelay(headers,now=Date.now(),fallback=60){
 const raw=headers?.get?.('retry-after');if(raw==null||raw==='')return fallback;
 const seconds=/^\d+$/.test(raw)?Number(raw):(Date.parse(raw)-now)/1000;
 return Number.isFinite(seconds)&&seconds>=0?Math.min(86400,Math.max(1,Math.ceil(seconds))):fallback;
}
export function quotaScope(target,headers){
 const h=new Headers(headers),u=new URL(target);
 return JSON.stringify([u.origin,h.get('authorization')||'',h.get('x-apisports-key')||'',h.get('x-api-key')||'']);
}

// Concurrent callers must share the same upstream read instead of spending
// additional quota while the edge cache is still being populated.
const inflightByFetcher=new WeakMap();
async function sharedProviderRead(key,target,headers,fetcher,now){
 let inflight=inflightByFetcher.get(fetcher);
 if(!inflight){inflight=new Map();inflightByFetcher.set(fetcher,inflight)}
 if(inflight.has(key))return inflight.get(key);
 const pending=(async()=>{
  const r=await fetcher(target,{headers:{Accept:'application/json',...headers},signal:transportSignal(12000)});
  if(!r.ok){try{await r.body?.cancel()}catch{}const e=new Error('Provider HTTP '+r.status);e.status=r.status;e.retryAfterSeconds=retryDelay(r.headers,now());throw e}
  return {data:await r.json(),observedAt:new Date(now()).toISOString()};
 })();
 inflight.set(key,pending);
 try{return await pending}finally{if(inflight.get(key)===pending)inflight.delete(key)}
}

export async function cachedProviderJSON(target,{origin,headers={},ttl=300,validate,fetcher=outboundFetch,cache=typeof caches!=='undefined'?caches.default:null,now=Date.now}={}){
 const identity=JSON.stringify([target,[...new Headers(headers).entries()]]);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity))),v=>v.toString(16).padStart(2,'0')).join('');
 const key=new Request(new URL('/__provider-cache/'+digest,origin));
 if(cache)try{
  const hit=await cache.match(key);
  if(hit){const stamp=Date.parse(hit.headers.get('x-provider-retrieved-at')),age=now()-stamp,data=await hit.json();
   if(Number.isFinite(stamp)&&age>=0&&age<ttl*1000&&validate(data))return {data,observedAt:new Date(stamp).toISOString(),cacheState:'hit',remainingSeconds:Math.max(0,Math.floor(ttl-age/1000)),valid:true};
  }
 }catch{/* upstream remains available */}
 const scope=quotaScope(target,headers),blocked=await providerCooldown(origin,scope,{cache,now});
 if(blocked){const e=new Error('Provider cooldown');e.status=429;e.retryAfterSeconds=Math.ceil((blocked.until-now())/1000);throw e}
 let record;
 try{record=await sharedProviderRead(key.url,target,headers,fetcher,now)}
 catch(e){if(e.status===429)await markProviderCooldown(origin,scope,'quota',e.retryAfterSeconds||60,{cache,now});throw e}
 const {data,observedAt}=record,valid=validate(data);
 if(cache&&valid)try{
  const body=JSON.stringify(data);
  if(body.length<=1_000_000)await cache.put(key,new Response(body,{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age='+ttl,'X-Provider-Retrieved-At':observedAt}}));
 }catch{/* cache failure never becomes provider failure */}
 return {data,observedAt,cacheState:'miss',remainingSeconds:ttl,valid};
}
