// Safe Groq research transport for the existing Python research pipeline.
// Uses the already configured GROQ_API_KEY secret from GitHub Actions.
// Never logs or embeds credentials in files, CLI args, or HTTP URLs.
import {readFileSync} from 'node:fs';
const key=process.env.GROQ_API_KEY;
if(!key){process.stdout.write(JSON.stringify({ok:false,error:'not-configured'}));process.exit(0)}
const prompt=readFileSync(0,'utf8').slice(0,9000);
const model=process.env.GROQ_MODEL||'openai/gpt-oss-20b';
if(!prompt.trim()){process.stdout.write(JSON.stringify({ok:false,error:'empty-prompt'}));process.exit(0)}
try{
 const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{
  method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
  body:JSON.stringify({model,temperature:.1,max_completion_tokens:800,
   messages:[{role:'system',content:'You are a cautious sports evidence auditor. No fabricated facts or numerical probabilities.'},
             {role:'user',content:prompt}]}),
  signal:AbortSignal.timeout(25000)
 });
 if(!r.ok){process.stdout.write(JSON.stringify({ok:false,httpStatus:r.status}));process.exit(0)}
 const data=await r.json();
 const answer=String(data?.choices?.[0]?.message?.content||'').slice(0,3500);
 process.stdout.write(JSON.stringify({ok:!!answer.trim(),analysis:answer}));
}catch(e){process.stdout.write(JSON.stringify({ok:false,error:e?.name==='TimeoutError'?'timeout':'unavailable'}))}
