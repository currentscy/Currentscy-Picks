// Production entrypoint: retains all V3.2 routes, authenticated D1 monitoring,
// and adds read-only, game-scoped NFL personnel verification.
import baseline from './v3.2-baseline.js';
import {integrateMonitoring} from '../monitor/integrate.js';
import {withNFLWeekPersonnel} from './nfl-week-personnel.js';
import {withBasketballMarkets} from './basketball-markets.js';
import {withNFLMarkets} from './nfl-markets.js';
import {withAIMatchup} from './ai-matchup.js';
import {withNFLApiSportsDiagnostic} from './nfl-api-sports-diagnostic.mjs';
import {withNFLMultiProvider} from './nfl-multi-provider.mjs';
export default withNFLMultiProvider(withNFLApiSportsDiagnostic(withAIMatchup(withNFLMarkets(withBasketballMarkets(withNFLWeekPersonnel(integrateMonitoring(baseline)))))));
