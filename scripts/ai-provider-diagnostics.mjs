import {mkdirSync,writeFileSync} from 'node:fs';
// Verify EXISTING GitHub Actions Gemini/Groq secrets; never print keys,
// prompt responses, provider bodies, auth headers, tokens, or account data.
const timeout=8500;
async function checked(url,headers={},method='GET',body){
 const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);
 try{
  const r=await fetch(url,{method,headers:{Accept:'application/json',...headers},
   body:body?JSON.stringify(body):undefined,redirect:'error',signal:c.signal});
  let data={};try{data=await r.json()}catch{}
  return {status:r.status,body:data};
 }catch(e){return {status:null,error:e?.name==='AbortError'?'timeout':'network error'}}
 finally{clearTimeout(t)}
}
function statusOnly(r){return r.status??r.error??'unavailable'}
const result={runAt:new Date().toISOString()};
const groqKey=process.env.GROQ_API_KEY||'',geminiKey=process.env.GEMINI_API_KEY||'';
result.existingCredentialsPresent={groq:groqKey.length>0,gemini:geminiKey.length>0};
if(groqKey){
 const headers={Authorization:'Bearer '+groqKey,'Content-Type':'application/json'};
 const models=await checked('https://api.groq.com/openai/v1/models',headers);
 const ids=Array.isArray(models.body?.data)?models.body.data.map(x=>String(x.id)):[];
 const requested=process.env.GROQ_MODEL||'openai/gpt-oss-20b';
 result.groq={modelListStatus:statusOnly(models),modelRequested:requested,
  requestedModelAvailable:ids.includes(requested),
  availablePreferredModels:ids.filter(x=>/llama-3.1-8b-instant|gpt-oss-20b|llama-3.3-70b-versatile/i.test(x)).slice(0,8)};
 if(models.status===200){
  const candidate=[requested,'openai/gpt-oss-20b'].find(x=>ids.includes(x));
  if(candidate){
   const verify=await checked('https://api.groq.com/openai/v1/chat/completions',headers,'POST',{
    model:candidate,messages:[{role:'user',content:'Reply with OK only.'}],max_completion_tokens:160,temperature:0
   });
   result.groq.testedModel=candidate;
   result.groq.generationStatus=statusOnly(verify);
   result.groq.generatedAnswerPresent=!!verify.body?.choices?.[0]?.message?.content;
   const token=process.env.CLOUDFLARE_AI_GATEWAY_TOKEN,account=process.env.CLOUDFLARE_AI_GATEWAY_ACCOUNT_ID;
   if(token&&/^[0-9a-f]{32}$/.test(account||'')&&verify.status===200&&result.groq.generatedAnswerPresent){
    const via=await checked('https://gateway.ai.cloudflare.com/v1/'+account+'/currentscy-picks/groq/chat/completions',
     {...headers,'cf-aig-authorization':'Bearer '+token},'POST',{model:candidate,messages:[{role:'user',content:'Reply with OK only.'}],max_completion_tokens:160,temperature:0});
    result.gateway={provider:'Groq',status:statusOnly(via),answerPresent:!!via.body?.choices?.[0]?.message?.content};
   }else result.gateway={status:'not-configured-or-direct-unverified',answerPresent:false};
  }
 }
}else result.groq={status:'not-configured-in-actions'};
if(geminiKey){
 const headers={'x-goog-api-key':geminiKey,'Content-Type':'application/json'};
 const models=await checked('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',headers);
 const list=[...(models.body?.models||[])];
 let token=models.body?.nextPageToken||'';
 for(let page=0;page<2&&token;page++){
  const next=await checked('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&pageToken='+encodeURIComponent(token),headers);
  if(next.status!==200)break;
  list.push(...(next.body?.models||[]));token=next.body?.nextPageToken||'';
 }
 const options=list.filter(x=>(x.supportedGenerationMethods||[]).includes('generateContent'))
  .map(x=>String(x.name||'').replace('models/',''));
 const original=process.env.GEMINI_MODEL||'gemini-3.5-flash-lite';
 const preferred=['gemini-3.5-flash-lite','gemini-3.8-flash','gemini-3.5-flash','gemini-3.6-flash'];
 result.gemini={modelListStatus:statusOnly(models),modelRequested:original,
  requestedModelAvailable:options.includes(original),
  availableRecentModels:options.filter(x=>x.startsWith('gemini-3')&&(x.includes('flash')||x.includes('pro'))).slice(0,25),
  listedModelCount:options.length};
 if(models.status===200){
  result.gemini.generationAttempts=[];
  const variants=[original,...preferred].filter((x,i,a)=>options.includes(x)&&a.indexOf(x)===i).slice(0,4);
  for(const candidate of variants){
   const verify=await checked('https://generativelanguage.googleapis.com/v1beta/models/'+candidate+':generateContent',headers,'POST',{
    contents:[{parts:[{text:'Reply with OK only.'}]}],
    generationConfig:{maxOutputTokens:128,temperature:0}
   });
   const message=String(verify.body?.error?.message||'').toLowerCase();
   const attempt={model:candidate,apiVersion:'v1beta',status:statusOnly(verify),
    answerPresent:!!verify.body?.candidates?.[0]?.content?.parts?.some(x=>x.text),
    reasonCategory:message.includes('no longer available')?'model_access_restricted':
      message.includes('not found')?'model_not_available':
      verify.status===429?'quota_or_rate_limit':
      verify.status===403?'permission_restricted':null};
   result.gemini.generationAttempts.push(attempt);
   if(attempt.answerPresent||[429,503].includes(verify.status))break;
  }
 }
 }else result.gemini={status:'not-configured-in-actions'};
console.log('Provider connection audit — status and model IDs only; no secrets or provider responses.');
console.log(JSON.stringify(result,null,2));
if(!result.existingCredentialsPresent.groq||!result.existingCredentialsPresent.gemini){
 console.log('Some preexisting GitHub secrets are not visible to this workflow.');
}else if(result.groq.modelListStatus!==200||result.gemini.modelListStatus!==200){
 console.log('Keys were injected but at least one provider refused model discovery. Treat as an access/auth/network problem.');
}

// Optional safe, status-only report for the connection audit; no credentials or response text.
if(process.env.PUBLISH_PROVIDER_DIAGNOSTICS==='true'){const dir='research-ledger/provider-verification';mkdirSync(dir,{recursive:true});writeFileSync(dir+'/ai-direct.json',JSON.stringify(result,null,2)+'\n')}
