// Production entrypoint: preserves V3.2 routes and adds authenticated D1 monitoring.
import baseline from './v3.2-baseline.js';
import {integrateMonitoring} from '../monitor/integrate.js';
export default integrateMonitoring(baseline);
