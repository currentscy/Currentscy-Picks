// Non-destructive adapter: wrap the existing production Worker's default export.
// Do not deploy this module by itself. Existing fetch routes remain authoritative.
import {handleMonitorRequest,monitorScheduled} from './adapter.js';
const monitorPaths=new Set(['/monitor-snapshot','/monitor-status']);
export function integrateMonitoring(existingWorker){
 if(!existingWorker||typeof existingWorker.fetch!=='function')throw Error('Existing Worker fetch handler required');
 return {
  async fetch(request,env,ctx){
   const url=new URL(request.url);
   if(!monitorPaths.has(url.pathname))return existingWorker.fetch(request,env,ctx);
   if(request.method==='OPTIONS'){
    // Keep CORS policy delegated to the existing Worker, not a permissive new endpoint.
    return existingWorker.fetch(request,env,ctx);
   }
   const response=await handleMonitorRequest(request,env);
   return response||existingWorker.fetch(request,env,ctx);
  },
  scheduled(event,env,ctx){
   const pending=monitorScheduled(event,env,ctx);
   if(typeof existingWorker.scheduled==='function')existingWorker.scheduled(event,env,ctx);
   return pending;
  }
 };
}
