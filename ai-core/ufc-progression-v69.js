/* Compatibility export for the historical import path. The canonical UFC
 * module owns all fight progression calculations; no separate predictor. */
(function(root){'use strict';
const U=root.CurrentscyUFC||(typeof require==='function'?require('./ufc.js'):null);
if(!U)return;
const api={VERSION:U.PROGRESSION_VERSION,estimate:U.estimateProgression,observe:U.observeProgression};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyUFCProgressionV69=api;
})(typeof window!=='undefined'?window:globalThis);
