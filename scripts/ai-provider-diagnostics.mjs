// Verify EXISTING GitHub Actions Gemini/Groq secrets; never print keys,
// prompt responses, provider bodies, auth headers, tokens, or account data.
const timeout=8500;
async function checked(url,headers={},method='GET',body){
 const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);
 try{
  const r=await fetch(url,{method,headers:{Accept:'application/json',...headers},
   body:body?JSON.stringify(body):undefined,signal:c.signal});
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
 const requested=process.env.GROQ_MODEL||'llama-3.1-8b-instant';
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
  }
 }
}else result.groq={status:'not-configured-in-actions'};
if(geminiKey){
 const headers={'x-goog-api-key':geminiKey,'Content-Type':'application/json'};
 const models=await checked('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',headers);
 const options=Array.isArray(models.body?.models)?models.body.models.filter(x=>
  (x.supportedGenerationMethods||[]).includes('generateContent')).map(x=>String(x.name||'').replace(/^models\//,'')):[];
 const original=process.env.GEMINI_MODEL||'gemini-2.5-flash-lite';
 const picked=[original,'gemini-2.5-flash-lite','gemini-2.5-flash','gemini-2.0-flash'].find(x=>options.includes(x));
 result.gemini={modelListStatus:statusOnly(models),modelRequested:original,
  requestedModelAvailable:options.includes(original),
  availablePreferredModels:options.filter(x=>/gemini-2.*(flash|pro)/i.test(x)).slice(0,12)};
 if(models.status===200&&picked){
  result.gemini.generationAttempts=[];
  const variants=[picked,'gemini-2.5-flash'].filter((x,i,a)=>options.includes(x)&&a.indexOf(x)===i);
  for(const candidate of variants){
   for(const version of ['v1beta','v1']){
    const verify=await checked('https://generativelanguage.googleapis.com/'+version+'/models/'+candidate+':generateContent',headers,'POST',{
     contents:[{parts:[{text:'Reply with OK only.'}]}],
     generationConfig:{maxOutputTokens:70,temperature:0}
    });
    const attempt={model:candidate,apiVersion:version,status:statusOnly(verify),
     answerPresent:!!verify.body?.candidates?.[0]?.content?.parts?.some(x=>x.text)};
    result.gemini.generationAttempts.push(attempt);
    if(attempt.answerPresent)break;
   }
   if(result.gemini.generationAttempts.some(x=>x.answerPresent))break;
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
