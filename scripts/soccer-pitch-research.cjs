/* Historical event research only. StatsBomb Open Data (Hudl), https://github.com/hudl/open-data.
   Fetch bounded historical competition samples; no live player/club ID matching inferred. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),P=require('../ai-core/soccer-pitch-intelligence.js');
const BASE='https://raw.githubusercontent.com/hudl/open-data/master/data/';
async function get(file){const r=await fetch(BASE+file,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('HTTP '+r.status+' '+file);return r.json()}
async function run(competition='9',season='281'){
 if(!/^\d+$/.test(competition)||!/^\d+$/.test(season))throw Error('Numeric competition and season required');
 const matches=await get('matches/'+competition+'/'+season+'.json'),now=Date.now();
 if(!Array.isArray(matches)||matches.length>500)throw Error('Invalid or oversized match catalog');
 const eligible=matches.filter(m=>Number.isInteger(m.match_id)&&Number.isInteger(m.home_score)&&Number.isInteger(m.away_score)&&Date.parse(m.match_date)<now-86400000).sort((a,b)=>a.match_date.localeCompare(b.match_date)||a.match_id-b.match_id);
 const valid=[],failed=[];
 for(let i=0;i<eligible.length;i+=3)await Promise.all(eligible.slice(i,i+3).map(async m=>{try{const e=await get('events/'+m.match_id+'.json'),v=P.analyze(m,e);if(!v)throw Error('Event identity or regulation score could not be reconciled');valid.push(v)}catch(err){failed.push({matchId:m.match_id,reason:String(err.message).slice(0,160)})}}));
 if(!valid.length)throw Error('No validated event samples; preserve previous report');
 const summary=t=>({name:t.name,coach:t.coach?.id?{id:t.coach.id,name:t.coach.name}:null,formations:t.all.formationChanges,substitutions:t.all.substitutions,metrics:Object.fromEntries(['passes','completedPasses','progressions','finalThirdEntries','boxEntries','pressures','highPressures','regains','highRegains','shots','xg','openPlayXg','setPieceXg','counterXg','passZones','pressureZones','shotZones'].map(k=>[k,t.all[k]])),gameStates:Object.fromEntries(Object.entries(t.states).map(([k,v])=>[k,{events:v.events,xg:v.xg,pressures:v.pressures,highPressures:v.highPressures,finalThirdEntries:v.finalThirdEntries,boxEntries:v.boxEntries,formationChanges:v.formationChanges}]))});
 const out={schemaVersion:1,source:'StatsBomb Open Data (Hudl)',sourceUrl:'https://github.com/hudl/open-data',competition,season,generatedAt:new Date().toISOString(),eligible:eligible.length,validated:valid.length,failed,productionChanged:false,limitations:'Historical research only, nonrepresentative competition coverage. No live identity or tactical probability adjustment.',matches:valid.sort((a,b)=>a.date.localeCompare(b.date)||a.matchId-b.matchId).map(v=>({matchId:v.matchId,date:v.date,score:v.score,home:summary(v.home),away:summary(v.away)}))};
 const target=path.join(__dirname,'../research-ledger/stabilization/soccer-pitch-'+competition+'-'+season+'.json');fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,JSON.stringify(out)+'\n');console.log(JSON.stringify({competition,season,validated:valid.length,failed:failed.length}));return out
}
if(require.main===module)run(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1});
module.exports={run};
