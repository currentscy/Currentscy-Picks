// Non-destructive integration of the supplied V3.2 production Worker.
import {handleMonitorRequest,monitorScheduled} from './adapter.js';
const monitorPaths=new Set(['/monitor-snapshot','/monitor-status']);
export function integrateMonitoring(existingWorker){
 if(!existingWorker||typeof existingWorker.fetch!=='function')throw Error('Existing Worker fetch handler required');
 return {
  async fetch(request,env,ctx){
   const url=new URL(request.url);
   if(!monitorPaths.has(url.pathname))return existingWorker.fetch(request,env,ctx);
   const origin=request.headers.get('Origin'),allowed=env.ALLOWED_ORIGIN||'https://currentscy.github.io';
   if(origin&&origin!==allowed)return new Response(JSON.stringify({error:'Origin not permitted'}),{status:403,headers:{'Content-Type':'application/json'}});
   if(request.method==='OPTIONS')return new Response(null,{status:204,headers:origin===allowed?{'Access-Control-Allow-Origin':allowed,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization','Vary':'Origin'}:{}});
   const response=await handleMonitorRequest(request,env);
   if(!response)return existingWorker.fetch(request,env,ctx);
   if(origin!==allowed)return response;
   const headers=new Headers(response.headers);
   headers.set('Access-Control-Allow-Origin',allowed);
   headers.set('Vary','Origin');
   return new Response(response.body,{status:response.status,headers});
  },
  scheduled(event,env,ctx){
   // Keep the existing scheduled handler and the monitoring task independently observable.
   const pending=monitorScheduled(event,env,ctx);
   if(typeof existingWorker.scheduled==='function'){
    const legacy=Promise.resolve().then(()=>existingWorker.scheduled(event,env,ctx));
    ctx.waitUntil(legacy);
   }
   return pending;
  }
 };
}
