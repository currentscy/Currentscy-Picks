/* Read-only production Cloudflare Worker and AI readiness audit.
 * Never prints credentials, private script content, or account identifiers.
 */
const domain='https://currentscy-picks-api.johnnybawmie.workers.dev';
const account=process.env.CLOUDFLARE_ACCOUNT_ID||'';
const token=process.env.CLOUDFLARE_API_TOKEN||'';
const name='currentscy-picks-api';
const results={};
async function get(url,opts={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),13000);
 try{return await fetch(url,{...opts,signal:controller.signal})}finally{clearTimeout(timer)}
}
async function probe(path){
 try{
  const r=await get(domain+path,{headers:{Origin:'https://currentscy.github.io'}});
  const contentType=r.headers.get('Content-Type')||'';
  let result={httpStatus:r.status,json:contentType.includes('json')};
  if(result.json){
   const body=await r.json().catch(()=>({}));
   if(path==='/ai-health'){result.configured=body?.configured===true;result.available=body?.ok===true;result.revision=typeof body?.revision==='string'?body.revision:null;result.providerBindings={groq:body?.providers?.groq===true,gemini:body?.providers?.gemini===true,workersAI:body?.providers?.workersAI===true};}
   if(path.includes('endpoint=/health'))result.ok=body?.ok===true;
  }
  return result;
 }catch(e){return {reachable:false,error:e?.name==='AbortError'?'timeout':'network error'}}
}
results.productionHealth=await probe('/?endpoint=/health');
results.aiHealth=await probe('/ai-health');
results.credentialNameAudit={
 existingAIGatewayTokenPresent:!!process.env.CLOUDFLARE_AI_GATEWAY_TOKEN,
 existingAIGatewayURLPresent:!!process.env.CLOUDFLARE_AI_GATEWAY_URL,
 cloudflareApiTokenPresent:!!token,
 cloudflareAccountIDPresent:!!account,
 alternateNames:{
  CF_API_TOKEN:!!process.env.CF_API_TOKEN,
  CF_ACCOUNT_ID:!!process.env.CF_ACCOUNT_ID,
  CLOUDFLARE_TOKEN:!!process.env.CLOUDFLARE_TOKEN,
  CLOUDFLARE_WORKERS_API_TOKEN:!!process.env.CLOUDFLARE_WORKERS_API_TOKEN,
  CLOUDFLARE_API_KEY:!!process.env.CLOUDFLARE_API_KEY,
  CLOUDFLARE_ACCOUNT_ID_variable:!!process.env.CLOUDFLARE_ACCOUNT_ID_VAR,
  CF_ACCOUNT_ID_variable:!!process.env.CF_ACCOUNT_ID_VAR
 }
};
results.githubActionsCloudflareTokenPresent=!!token;
results.githubActionsAccountIdPresent=!!account;
const good=!!token&&!!account;
if(good){
 const api='https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(account)+'/workers/scripts/'+name;
 try{
  const settings=await get(api+'/settings',{headers:{Authorization:'Bearer '+token}});
  results.settingsHttpStatus=settings.status;
  if(settings.ok){
   const payload=await settings.json();
   const names=(payload.result?.bindings||[]).map(b=>({name:b.name,type:b.type}));
   results.aiBindingsPresent={
    groq:names.some(b=>b.name==='GROQ_API_KEY'&&b.type==='secret_text'),
    gemini:names.some(b=>b.name==='GEMINI_API_KEY'&&b.type==='secret_text'),
    workersAI:names.some(b=>b.name==='AI'&&b.type==='ai')
   };
   results.aiBindingConfigured=Object.values(results.aiBindingsPresent).some(Boolean);
  }
  const deployed=await get(api,{headers:{Authorization:'Bearer '+token}});
  results.scriptReadHttpStatus=deployed.status;
  if(deployed.ok){
   const script=await deployed.text();
   const expectedRoutes=['/cfbd','/predictions','/ufc-profile','/fpl','/health'];
   results.legacyRoutesInLiveSource=Object.fromEntries(expectedRoutes.map(s=>[s,script.includes(s)]));
   const missing=expectedRoutes.filter(x=>!script.includes(x));
   results.safeToOverwrite=false; // NEVER authorizes deployment solely from this shallow audit.
   results.routeSignatureReadiness=missing.length?'review-live-source-before-deploy':'requires-complete-source-diff';
  }
 }catch(e){results.cloudflareReadError=e?.name==='AbortError'?'timeout':'network or permission error'}
}
console.log('Cloudflare AI readiness (redacted metadata only):');
console.log(JSON.stringify(results,null,2));
if(!good){
 console.error('DEPLOYMENT BLOCKED: GitHub Actions is missing a Cloudflare API token and/or account ID.');
 process.exitCode=2;
}else if(results.settingsHttpStatus!==200||results.scriptReadHttpStatus!==200){
 console.error('DEPLOYMENT BLOCKED: Cloudflare token cannot read both Worker settings and source.');
 process.exitCode=2;
}else if(!results.aiBindingConfigured){
 console.error('DEPLOYMENT BLOCKED: No AI provider binding is configured on the production Worker.');
 process.exitCode=2;
}else{
 console.log('Preflight read complete. DEPLOYMENT NOT ATTEMPTED: manual source-diff safety gate still required.');
}
