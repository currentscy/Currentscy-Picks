/* v5.1 — Pre-kickoff paired AI-shadow scorecard, never autonomous production promotion.
 * Candidate score is an AI-selected *scenario* transformed into a simple
 * exploratory probability. All sources and outcomes must be independently audited
 * before any production validation claim; this program does NOT make that claim.
 */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import E from './ai-review-evidence.cjs';
const root='research-ledger/';
const read=(path,fallback)=>{try{return JSON.parse(readFileSync(root+path,'utf8'))}catch{return fallback}};
const time=x=>{const d=Date.parse(x);return typeof x==='string'&&Number.isFinite(d)?d:null};
const prob=x=>typeof x==='number'&&Number.isFinite(x)&&x>0&&x<1;
const bound=x=>Math.max(.01,Math.min(.99,x));
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
function metrics(rows,field){
 if(!rows.length)return null;
 const pairs=rows.map(r=>[r[field],r.result]).filter(([p,y])=>prob(p)&&(y===0||y===1));
 if(!pairs.length)return null;
 return {n:pairs.length,brier:+mean(pairs.map(([p,y])=>(p-y)**2)).toFixed(6),
  logLoss:+mean(pairs.map(([p,y])=>-(y*Math.log(p)+(1-y)*Math.log(1-p)))).toFixed(6),
  accuracy:+mean(pairs.map(([p,y])=>(p>=.5?1:0)===y?1:0)).toFixed(4)};
}
function candidate(p,review,kickoff){
 if(!prob(p.baselineProbability)||!review||review.status!=='reviewed'||
  !['Gemini','Groq'].includes(review.provider)||review.gameKey!==p.gameKey||
  !review.evidence?.projection||!review.analysis||!['baseline','defensive','uncertain'].includes(review.analysis.scenario))return null;
 const reviewed=time(review.reviewedAt),predicted=time(p.predictedAt),k=time(kickoff);
 if(reviewed===null||predicted===null||k===null||reviewed>=k||predicted>=k||reviewed<predicted-60*86400000)return null;
 const e=review.evidence,awayId=String(e.away?.id??''),homeId=String(e.home?.id??'');
 if(awayId!==String(p.awayTeamId)||homeId!==String(p.homeTeamId)||time(e.kickoff)!==k)return null;
 const f=e.projection;
 const defensive=review.analysis.scenario==='defensive'&&f.defensive;
 const away=defensive?f.defensive.away:f.awayScore,home=defensive?f.defensive.home:f.homeScore;
 if(typeof away!=='number'||typeof home!=='number'||!Number.isFinite(away)||!Number.isFinite(home)||away<0||home<0)return null;
 const scale=p.gameKey.startsWith('nfl:')?15:p.gameKey.startsWith('nba:')?21:12;
 const boundedEdge=Math.max(-1.2,Math.min(1.2,(home-away)/scale));
 const logit=Math.log(p.baselineProbability/(1-p.baselineProbability));
 return bound(1/(1+Math.exp(-(logit+.30*boundedEdge))));
}
// A duplicate cannot turn one game into multiple independent trials.
function unambiguous(rows,field,signature){
 const unique=new Map(),bad=new Set();
 for(const row of rows||[]){
  const id=row?.[field];if(!id||bad.has(id))continue;
  const old=unique.get(id);
  if(old&&signature(old)!==signature(row)){unique.delete(id);bad.add(id)}
  else if(!old)unique.set(id,row);
 }
 return unique;
}
function evaluate(predictions,outcomes,reviews,gameIndex,now=Date.now()){
 const games=unambiguous(gameIndex,'gameKey',g=>time(g.start));
 const byOutcome=unambiguous((outcomes||[]).filter(o=>o?.verified===true&&(o.result===1||o.result===0)&&time(o.verifiedAt)!==null&&time(o.verifiedAt)<=now),'predictionId',o=>[o.result,o.gameKey].join('|'));
 const unique=unambiguous(predictions,'gameKey',p=>[p.predictionId,p.modelVersion,p.homeTeamId,p.awayTeamId,p.predictedAt,p.baselineProbability].join('|'));
 const ids=unambiguous(predictions,'predictionId',p=>p.gameKey);
 const byReview=new Map();
 for(const r of reviews||[]){
  if(!r?.gameKey)continue;
  const list=byReview.get(r.gameKey)||[];list.push(r);byReview.set(r.gameKey,list);
 }
 const rows=[],rejected={postkickoff:0,badIdentity:0,noOutcome:0,noReview:0};
 for(const p of unique.values()){
  if(!ids.has(p.predictionId)||p.market&&p.market!=='home-win'||!p.modelVersion||!p.homeTeamId||!p.awayTeamId||String(p.homeTeamId)===String(p.awayTeamId))continue;
  if(!p?.gameKey||!prob(p.baselineProbability)||!p.predictionId)continue;
  const game=games.get(p.gameKey),start=game?.start,k=time(start);
  if(k===null||time(p.predictedAt)===null||time(p.predictedAt)>=k){rejected.postkickoff++;continue}
  const outcome=byOutcome.get(p.predictionId);
  if(!outcome||outcome.gameKey&&outcome.gameKey!==p.gameKey||time(outcome.verifiedAt)<k){rejected.noOutcome++;continue}
  const scored={gameKey:p.gameKey,startedAt:start,sport:String(p.gameKey).split(':')[0],
   baseline:p.baselineProbability,result:outcome.result};
  const options=(byReview.get(p.gameKey)||[]).filter(r=>time(r.reviewedAt)!==null&&time(r.reviewedAt)<k).sort((a,b)=>time(b.reviewedAt)-time(a.reviewedAt));
  if(options.length){
   const c=candidate(p,options[0],start);
   if(c!==null&&options.every(r=>time(r.reviewedAt)!==time(options[0].reviewedAt)||r.provider===options[0].provider&&candidate(p,r,start)===c)){
    scored.candidate=c;scored.provider=options[0].provider;scored.model=p.modelVersion;
    scored.earliestCapture=Math.min(time(p.predictedAt),time(options[0].reviewedAt));scored.settled=time(outcome.verifiedAt);
   }
   else rejected.badIdentity++;
  }else rejected.noReview++;
  rows.push(scored);
 }
 const paired=rows.filter(r=>prob(r.candidate)).sort((a,b)=>time(a.startedAt)-time(b.startedAt));
 const bySport={};
 for(const sp of [...new Set(rows.map(r=>r.sport))].sort()){
  const all=rows.filter(r=>r.sport===sp),pr=paired.filter(r=>r.sport===sp);
  bySport[sp]={baseline:metrics(all,'baseline'),pairedN:pr.length,
   pairedBaseline:metrics(pr,'baseline'),pairedCandidate:metrics(pr,'candidate')};
 }
 // An aggregate of unrelated sports or models can never meet a review gate.
 const cohorts={};
 for(const row of paired)(cohorts[[row.sport,row.model,row.provider].join('|')]??=[]).push(row);
 const holdout=[];
 for(const [key,group] of Object.entries(cohorts)){
  const ready=group.length>=200?Math.max(...group.slice(0,150).map(x=>x.settled)):Infinity;
  const later=group.slice(150).filter(x=>x.earliestCapture>ready).slice(0,50);
  if(later.length===50)holdout.push(...later);
  cohorts[key]={pairs:group.length,eligibleHoldout:later.length,reviewSampleReady:later.length===50,
   baseline:metrics(later,'baseline'),candidate:metrics(later,'candidate'),productionEligible:false};
 }
 const enough=holdout.length>=50;
 return {schemaVersion:1,version:'v5.1',cohorts,generatedAt:new Date().toISOString(),
  model:'AI scenario vs research home-win baseline. Website picks are scored separately.',
  sample:{totalScoredBaseline:rows.length,pairedWithPregameAI:paired.length,minimumPairedForReview:200,
   chronologicalHoldout:enough?holdout.length:0},
  overall:{baseline:metrics(rows,'baseline'),pairedBaseline:metrics(paired,'baseline'),
   pairedCandidate:metrics(paired,'candidate'),holdoutBaseline:enough?metrics(holdout,'baseline'):null,
   holdoutCandidate:enough?metrics(holdout,'candidate'):null},
  bySport,rejected,liveModelActivated:false,productionEligible:false,
  independentOutcomeVerification:false,authenticatedProviderFeatures:false,
  gates:{timestampAndIdentity:'enforced',pairedSampleSufficient:enough,
   independentProviderAudit:false,chronologicalOutOfSampleAudit:false,
   modelPromotionApproved:false},
  note:'Metrics are exploratory single-source outcome assertions, not audited independent accuracy. AI reviews select descriptive scenarios; promotion is prohibited until outside evidence and prospective validation pass.'};
}
function main(){
 const report=evaluate(read('stage3/pregame-predictions.json',[]),
  read('stage3/verified-outcomes.json',[]),E.reviewRows(read('ai/game-reviews.json',{reviews:[]})),
  read('stage3/game-index.json',{games:[]}).games);
 mkdirSync(root+'ai',{recursive:true});
 writeFileSync(root+'ai/shadow-evaluation.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({version:report.version,paired:report.sample.pairedWithPregameAI,
  independentlyAudited:report.independentOutcomeVerification,liveModelActivated:false}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
export {metrics,candidate,evaluate};
