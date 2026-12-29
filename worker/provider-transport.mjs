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
 const r=await fetcher(target,{headers:{Accept:'application/json',...headers},signal:transportSignal(12000)});
 if(!r.ok){try{await r.body?.cancel()}catch{}const e=new Error('Provider HTTP '+r.status);e.status=r.status;throw e}
 const data=await r.json(),observedAt=new Date(now()).toISOString(),valid=validate(data);
 if(cache&&valid)try{
  const body=JSON.stringify(data);
  if(body.length<=1_000_000)await cache.put(key,new Response(body,{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age='+ttl,'X-Provider-Retrieved-At':observedAt}}));
 }catch{/* cache failure never becomes provider failure */}
 return {data,observedAt,cacheState:'miss',remainingSeconds:ttl,valid};
}
