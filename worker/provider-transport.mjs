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
