/* Bounded, rolling evidence summary: leg accuracy and all-leg accuracy by
 * actual card size, never an expected payout or market settlement. */
const fs=require('node:fs'),path=require('node:path'),D=require('../dashboard/dynamic-parlay.js'),A=require('./pick-audit.cjs'),P=require('./parlay-audit-v448.cjs'),V=require('../dashboard/v4814-settlement.js');
const ts=Date.parse;
function record(groups,scope,d,grades){
 const n=d.legCount,key=scope+'|'+n,x=groups[key]??={scope,legs:n,tier:d.tier,boards:0,gradedLegs:0,hitLegs:0,voidLegs:0,fullyGradedBoards:0,allCorrectBoards:0,pendingBoards:0};
 x.boards++;const graded=grades.filter(g=>g==='hit'||g==='miss').length,hits=grades.filter(g=>g==='hit').length;
 x.gradedLegs+=graded;x.hitLegs+=hits;x.voidLegs+=grades.filter(g=>g==='void').length;
 if(graded===n){x.fullyGradedBoards++;x.allCorrectBoards+=Number(hits===n)}else if(grades.some(g=>!g))x.pendingBoards++;
 return x;
}
function finish(groups){for(const x of Object.values(groups)){x.legAccuracy=x.gradedLegs?x.hitLegs/x.gradedLegs:null;x.allLegAccuracy=x.fullyGradedBoards?x.allCorrectBoards/x.fullyGradedBoards:null}return groups}
function build(root,now=Date.now()){
 const groups={},unavailable={},read=(...parts)=>A.read(path.join(root,...parts),null);
 const names=(...parts)=>{try{return fs.readdirSync(path.join(root,...parts)).filter(n=>n.endsWith('.json')).sort()}catch{return []}};
 for(const sport of ['nba','nfl','nhl']){
  const base=sport==='nfl'?'weekly-player-picks':'daily-player-picks',scope='league:'+sport;
  unavailable[scope]=0;
  for(const name of names(base,sport,'predictions')){
   const b=read(base,sport,'predictions',name);if(!D.validLeague(b)||ts(b.capturedAt)>now)continue;
   const d=b.dynamicParlay,policyScope=d.policy===D.SHARP_VERSION?scope+':'+D.SHARP_VERSION:scope;unavailable[policyScope]??=0;if(!d.legCount){unavailable[policyScope]++;continue}
   const r=read(base,sport,'results',name),rows=r?.capturedAt===b.capturedAt&&(r.day??r.week)===(b.day??b.week)?r.legs:[],grades=d.legs.map(p=>V.playerGrade(p,rows,now)?.status||null);
   record(groups,policyScope,d,grades);
  }
 }
 for(const sport of ['nfl','nba']){
  const scope='matchup:'+sport;unavailable[scope]=0;
  for(const name of names('matchup-decisions','predictions',sport)){
   // Use only the first valid dynamic snapshot for each actual fixture. Never
   // choose a later snapshot based on whether its outcome is available.
   const rows=read('matchup-decisions','predictions',sport,name),results=read('matchup-decisions','results',sport,name),seen=new Set();
   for(const b of (Array.isArray(rows)?rows:[]).filter(b=>[D.VERSION,D.LEGACY_CONSERVATIVE_VERSION,D.CONSERVATIVE_VERSION,D.SHARP_VERSION].includes(b.dynamicParlay?.policy)&&b.sport===sport&&ts(b.capturedAt)<ts(b.kickoff)&&ts(b.capturedAt)<=now).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)))){
    const policyScope=b.dynamicParlay.policy===D.VERSION?scope:scope+':'+(b.dynamicParlay.policy===D.SHARP_VERSION?D.SHARP_VERSION:b.dynamicParlay.policy.slice('matchup-'.length)),id=b.gameId+'|'+b.kickoff+'|'+b.dynamicParlay.policy;if(seen.has(id))continue;unavailable[policyScope]??=0;
    if(b.dynamicParlay.legCount===0&&b.legs?.length<=1&&D.valid(b.dynamicParlay,[])){seen.add(id);unavailable[policyScope]++;continue}
    if(!P.validBoard(b,now)||!D.valid(b.dynamicParlay,b.legs.map(p=>({...p,gameId:b.gameId}))))continue;
    seen.add(id);const matches=(Array.isArray(results)?results:[]).filter(r=>r.id===b.id),r=matches.length===1?matches[0]:null;
    record(groups,policyScope,b.dynamicParlay,b.legs.map(p=>P.stat(b,p,r,now)));
   }
  }
 }
 // The contextual league board has a separate first-edition cohort. Grade
 // its actual selected targets only; the original Top 10 is not a parlay.
 for(const sport of ['nfl','nba']){
  const scope='context-league:'+sport+':'+D.SHARP_VERSION;unavailable[scope]=0;
  for(const name of names('matchup-decisions','league-predictions',sport)){
   const rows=read('matchup-decisions','league-predictions',sport,name),results=read('matchup-decisions','league-results',sport,name);
   const b=(Array.isArray(rows)?rows:[]).filter(x=>x?.policy==='league-matchups-v3'&&x.sport===sport&&ts(x.capturedAt)<=now&&ts(x.capturedAt)<ts(x.firstStart)&&Array.isArray(x.legs)&&Array.isArray(x.games)&&D.valid(x.sharpSelection,x.legs.map(p=>({...p,quote:null,market:null})))&&x.legs.every(p=>x.games.some(g=>g.gameId===p.gameId&&ts(g.kickoff)===ts(p.date)&&[g.awayId,g.homeId].includes(p.teamId)))).sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)))[0];
   if(!b)continue;if(!b.legs.length){unavailable[scope]++;continue}
   const grades=b.legs.map(p=>{
    const id=[b.id,b.capturedAt,p.gameId].join('|'),matches=(Array.isArray(results)?results:[]).filter(r=>r.id===id&&r.sport===sport&&r.gameId===p.gameId);
    return V.playerGrade(p,matches.length===1?matches[0].legs:[],now)?.status||null;
   });
   record(groups,scope,b.sharpSelection,grades);
  }
 }
 return {schemaVersion:1,version:D.VERSION,sharpPolicy:D.SHARP_VERSION,generatedAt:new Date(now).toISOString(),groups:finish(groups),unavailable,combinedPriceVerified:false,jointProbabilityVerified:false,performanceTargets:{leagueLeg:[.85,.96],matchupLeg:[.85,.95]},note:'First archived dynamic card per date/week or fixture; per-leg and all-leg statistical hit rates separately; historical/size filters are not probabilities. No verified combined payout or return.'};
}
function main(){const root=path.join(__dirname,'../research-ledger'),dest=path.join(root,'validation/dynamic-parlay.json'),r=build(root),old=A.read(dest,null),sig=x=>{if(!x)return null;const {generatedAt,...v}=x;return JSON.stringify(v)};if(sig(old)!==sig(r)||Date.now()-ts(old?.generatedAt)>=12*3600000)A.write(dest,r);console.log(JSON.stringify({groups:r.groups,unavailable:r.unavailable}))}
if(require.main===module)main();
module.exports={build,record,finish};

