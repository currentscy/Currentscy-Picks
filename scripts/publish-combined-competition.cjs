'use strict';
// Uses only existing immutable repository records; no provider calls or new database.
const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),I=require('./feature-interactions.cjs');
const root=path.join(__dirname,'../research-ledger'),dir=path.join(root,'postgame-diagnosis');
function scan(folder){if(!fs.existsSync(folder))return [];return fs.readdirSync(folder,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scan(path.join(folder,x.name)):x.name.endsWith('.json')?A.read(path.join(folder,x.name),[]):[]).filter(Boolean);}
function run(now=Date.now()){
 const predictions=scan(path.join(A.root,'predictions')),results=scan(path.join(A.root,'results')),tennis=A.read(path.join(root,'tennis','forecasts.json'),[]),outcomes=A.read(path.join(root,'tennis','outcomes.json'),[]);
 const x=I.audit(predictions,results,tennis,outcomes,now),report={...x.modelCompetition,archive:{predictions:predictions.length,results:results.length,tennisForecasts:tennis.length,tennisOutcomes:outcomes.length},scopeCoverage:x.coverage,combinedFootballCoverage:x.combinedFootball.coverage};
 if(!predictions.length||!results.length||!report.stats.matchedObservations||report.productionChanged!==false)throw Error('Existing ledger not available or no matched competition evidence');
 fs.mkdirSync(dir,{recursive:true});A.write(path.join(dir,'combined-model-competition.json'),report);
 const R=require('./combined-policy-readiness.cjs'),readinessFile=path.join(dir,'combined-policy-readiness.json'),gate=R.build(report,A.read(readinessFile,null),now);A.write(readinessFile,gate);
 console.log(JSON.stringify({phase15:gate.version,engineeringReady:gate.engineeringReady,blockers:gate.blockers,counts:gate.counts,sportCoverage:gate.sportCoverage,productionActivations:gate.productionActivations}));
 console.log(JSON.stringify({phase14:report.version,archive:report.archive,coverage:report.scopeCoverage,combinedFootballCoverage:report.combinedFootballCoverage,stats:report.stats,productionChanged:report.productionChanged}));return report;
}
if(require.main===module)run();module.exports={run};
