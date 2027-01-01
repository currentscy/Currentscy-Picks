/* Bounded, rolling evidence summary: leg accuracy and all-leg accuracy by
 * actual card size, never an expected payout or market settlement. */
const fs=require('node:fs'),path=require('node:path'),D=require('../dashboard/dynamic-parlay.js'),A=require('./pick-audit.cjs'),P=require('./parlay-audit-v448.cjs'),V=require('../dashboard/v4814-settlement.js');
const ts=Date.parse,finite=Number.isFinite,SHARP2=require('../ai-core/sharp-money-v2.js').VERSION,B=require('../dashboard/matchup-board.js');
const policies=[D.VERSION,D.LEGACY_CONSERVATIVE_VERSION,D.CONSERVATIVE_VERSION,D.SHARP_VERSION,SHARP2];
const policyScope=(scope,policy)=>policy===D.VERSION?scope:scope+':'+([D.SHARP_VERSION,SHARP2].includes(policy)?policy:policy.slice('matchup-'.length));
const first=(rows,key)=>{const chosen=new Map(),bad=new Set();for(const b of rows.sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)))){const k=key(b),old=chosen.get(k);if(!old)chosen.set(k,b);else if(ts(old.capturedAt)===ts(b.capturedAt)&&JSON.stringify(old)!==JSON.stringify(b))bad.add(k);}return [...chosen].filter(([k])=>!bad.has(k)).map(([,b])=>b);};
function validMatchup(b,sport,now){const at=ts(b?.capturedAt),kick=ts(b?.kickoff),d=b?.dynamicParlay;if(!b?.id||b.sport!==sport||!b.gameId||!finite(at)||!finite(kick)||at>=kick||at>now||!policies.includes(d?.policy)||!Array.isArray(b.legs))return false;
 if(d.policy===SHARP2){const g={id:b.gameId,date:b.kickoff,competitors:['away','home'].map(homeAway=>({homeAway,team:{id:b[homeAway+'Id']}}))};return b.sportsOnly===true&&B.valid(b,sport,g,at)&&D.valid(d,b.legs.map(p=>({...p,gameId:b.gameId})));}
 return d.legCount===0?b.legs.length<=1&&D.valid(d,[]):P.validBoard(b,now)&&D.valid(d,b.legs.map(p=>({...p,gameId:b.gameId})));
}
function record(groups,scope,d,grades){
 const n=d.legCount,mode=d.policy===SHARP2?d.status:null,key=scope+'|'+n+(mode?'|'+mode:''),x=groups[key]??={scope,legs:n,tier:d.tier,...(mode?{qualification:mode}:{}),boards:0,gradedLegs:0,hitLegs:0,voidLegs:0,fullyGradedBoards:0,allCorrectBoards:0,pendingBoards:0};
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
   const d=b.dynamicParlay,cohort=policyScope(scope,d.policy);unavailable[cohort]??=0;if(!d.legCount){unavailable[cohort]++;continue}
   const r=read(base,sport,'results',name),rows=r?.capturedAt===b.capturedAt&&(r.day??r.week)===(b.day??b.week)?r.legs:[],grades=d.legs.map(p=>V.playerGrade(p,rows,now)?.status||null);
   record(groups,cohort,d,grades);
  }
 }
 for(const sport of ['nfl','nba']){
  const scope='matchup:'+sport;unavailable[scope]=0;
  const rows=[],results=new Map(),conflicts=new Set();
  for(const name of names('matchup-decisions','predictions',sport)){
   const p=read('matchup-decisions','predictions',sport,name),r=read('matchup-decisions','results',sport,name);
   if(Array.isArray(p))rows.push(...p);
   for(const x of Array.isArray(r)?r:[]){if(!x?.id)continue;if(results.has(x.id)&&JSON.stringify(results.get(x.id))!==JSON.stringify(x))conflicts.add(x.id);else results.set(x.id,x);}
  }
  // Across all files, first valid card per physical fixture and policy;
  // conflicts at the same first timestamp are not replaced using hindsight.
  for(const b of first(rows.filter(b=>validMatchup(b,sport,now)),b=>b.gameId+'|'+ts(b.kickoff)+'|'+b.dynamicParlay.policy)){
   const cohort=policyScope(scope,b.dynamicParlay.policy);unavailable[cohort]??=0;
   if(!b.dynamicParlay.legCount){unavailable[cohort]++;continue;}
   const r=conflicts.has(b.id)?null:results.get(b.id);
   record(groups,cohort,b.dynamicParlay,b.legs.map(p=>P.stat(b,p,r,now)));
  }
 }
 // The contextual league board has a separate first-edition cohort. Grade
 // its actual selected targets only; the original Top 10 is not a parlay.
 for(const sport of ['nfl','nba']){
  const scope='context-league:'+sport;unavailable[scope+':'+D.SHARP_VERSION]=0;unavailable[scope+':'+SHARP2]=0;
  for(const name of names('matchup-decisions','league-predictions',sport)){
   const rows=read('matchup-decisions','league-predictions',sport,name),results=read('matchup-decisions','league-results',sport,name);
   const valid=(Array.isArray(rows)?rows:[]).filter(x=>x?.policy==='league-matchups-v3'&&x.sport===sport&&[D.SHARP_VERSION,SHARP2].includes(x.sharpSelection?.policy)&&ts(x.capturedAt)<=now&&ts(x.capturedAt)<ts(x.firstStart)&&Array.isArray(x.legs)&&Array.isArray(x.games)&&(x.sharpSelection.policy!==SHARP2||ts(x.sharpSelection.capturedAt)===ts(x.capturedAt)&&x.legs.every(p=>p.quote==null&&p.market==null))&&D.valid(x.sharpSelection,x.legs.map(p=>({...p,quote:null,market:null})))&&x.legs.every(p=>x.games.some(g=>g.gameId===p.gameId&&ts(g.kickoff)===ts(p.date)&&[g.awayId,g.homeId].includes(p.teamId))));
   for(const b of first(valid,x=>x.sharpSelection.policy)){const cohort=policyScope(scope,b.sharpSelection.policy);if(!b.legs.length){unavailable[cohort]++;continue;}
   const grades=b.legs.map(p=>{
    const id=[b.id,b.capturedAt,p.gameId].join('|'),matches=(Array.isArray(results)?results:[]).filter(r=>r.id===id&&r.sport===sport&&r.gameId===p.gameId);
    return V.playerGrade(p,matches.length===1?matches[0].legs:[],now)?.status||null;
   });
   record(groups,cohort,b.sharpSelection,grades);
   }
  }
 }
 return {schemaVersion:1,version:D.VERSION,sharpPolicy:D.SHARP_VERSION,sharpPolicyV2:SHARP2,generatedAt:new Date(now).toISOString(),groups:finish(groups),unavailable,combinedPriceVerified:false,jointProbabilityVerified:false,performanceTargets:{leagueLeg:[.85,.96],matchupLeg:[.85,.95]},note:'First archived dynamic card per date/week or fixture and actual policy; per-leg and all-leg statistical hit rates separately; historical/size filters are not probabilities. No verified combined payout or return.'};
}
function main(){const root=path.join(__dirname,'../research-ledger'),dest=path.join(root,'validation/dynamic-parlay.json'),r=build(root),old=A.read(dest,null),sig=x=>{if(!x)return null;const {generatedAt,...v}=x;return JSON.stringify(v)};if(sig(old)!==sig(r)||Date.now()-ts(old?.generatedAt)>=12*3600000)A.write(dest,r);console.log(JSON.stringify({groups:r.groups,unavailable:r.unavailable}))}
if(require.main===module)main();
module.exports={build,record,finish,first,validMatchup};

