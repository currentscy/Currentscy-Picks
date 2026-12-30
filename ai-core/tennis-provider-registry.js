/* Ordered source registry. Availability does not imply model eligibility. */
'use strict';
const providers=Object.freeze([
 {id:'espn',order:1,kind:'public-unofficial-endpoints',source:'https://site.api.espn.com/apis/site/v2/sports/tennis/',keyRequired:false,usage:'live fixtures, rankings, results, observed boxscores'},
 {id:'tennisdataset',order:2,kind:'free-sample-csv',source:'https://tennisdataset.com/',sample:'https://tennisdataset.com/datasets/tennis/tennis-matches-sample-30d.csv',license:'CC BY 4.0 sample only',keyRequired:false,usage:'bounded historical calibration; paid full feeds excluded'},
 {id:'sackmann',order:3,kind:'licensed-research',source:'https://github.com/JeffSackmann/tennis_MatchChartingProject',license:'CC BY-NC-SA 4.0',keyRequired:false,usage:'isolated noncommercial research only; explicit rights confirmation before processing or publication'},
 {id:'kalshi',order:4,kind:'public-read-only',source:'https://external-api.kalshi.com/trade-api/v2/events',keyRequired:false,usage:'fixture discovery and cross-source verification; no orders'},
 {id:'api-tennis',order:5,kind:'authorized-api',source:'https://api-tennis.com/documentation',keyRequired:true,usage:'bounded completed singles match rates, matched against verified identities and complete scores; no odds'}
]);
module.exports={providers};

