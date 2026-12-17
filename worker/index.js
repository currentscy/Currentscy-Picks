// Production entrypoint: retains all V3.2 routes, authenticated D1 monitoring,
// and adds read-only, game-scoped NFL personnel verification.
import baseline from './v3.2-baseline.js';
import {integrateMonitoring} from '../monitor/integrate.js';
import {withNFLWeekPersonnel} from './nfl-week-personnel.js';
import {withAIMatchup} from './ai-matchup.js';
import {withNFLApiSportsDiagnostic} from './nfl-api-sports-diagnostic.mjs';
import {withNFLMultiProvider} from './nfl-multi-provider.mjs';
const sports=withNFLMultiProvider(withNFLApiSportsDiagnostic(withAIMatchup(withNFLWeekPersonnel(integrateMonitoring(baseline)))));
export default {
 fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(['/basketball-markets','/nfl-player-markets','/api/kalshi/markets'].includes(path))
   return Response.json({ok:false,status:'disabled'},{status:410,headers:{'Cache-Control':'no-store'}});
  return sports.fetch(request,env,ctx);
 }
};
