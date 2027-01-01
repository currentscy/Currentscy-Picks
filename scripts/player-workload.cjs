const finite=Number.isFinite;
const metrics={passYds:'passAtt',passCmp:'passAtt',rushYds:'rushAtt',recYds:'targets',receptions:'targets',pts:'minutes',reb:'minutes',ast:'minutes',threes:'minutes',pra:'minutes'};
const metric=p=>metrics[p.metric]||null;
function value(s,k){return k==='pra'&&['pts','reb','ast'].every(x=>finite(s?.[x]))?s.pts+s.reb+s.ast:s?.[k]}
function expected(p,team){const key=metric(p),rows=(team?.games||[]).filter(g=>Date.parse(g.date)<Date.parse(p.date)).slice().sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,12).flatMap(g=>{const s=g.players?.find(x=>String(x.id)===String(p.playerId))?.stats;return finite(value(s,p.metric))&&finite(s?.[key])?[s]:[]}).slice(0,10);if(!key||rows.length<5)return null;
 const production=rows.reduce((a,s)=>a+value(s,p.metric),0)/rows.length,work=rows.reduce((a,s)=>a+s[key],0)/rows.length,extras={};
 for(const k of ['passAtt','passCmp','rushAtt','targets','receptions','minutes','fga','fta','threeAtt']){const x=rows.map(s=>s[k]).filter(finite);if(x.length>=5)extras[k]={mean:x.reduce((a,b)=>a+b,0)/x.length,n:x.length}}
 return {metric:key,expected:work,production,efficiency:work>0?production/work:null,n:rows.length,extras,source:'Pregame ESPN historical mean, not guaranteed workload'}}
function compare(p,s){const k=metric(p),actual=s?.[k],prod=value(s,p.metric),pre=p.workloadExpectation,out={metric:k,actual:finite(actual)?actual:null,expected:pre?.metric===k&&finite(pre.expected)?pre.expected:null,production:finite(prod)?prod:null,expectedProduction:pre?.production??null,actualEfficiency:finite(actual)&&actual>0&&finite(prod)?prod/actual:null,expectedEfficiency:pre?.efficiency??null,extras:{},cause:'not established'};
 for(const [key,x] of Object.entries(pre?.extras||{}))if(finite(s?.[key]))out.extras[key]={actual:s[key],expected:x.mean,n:x.n};
 if(out.expected>0&&finite(out.actual))out.workloadChange=out.actual/out.expected-1;
 if(out.expectedEfficiency>0&&finite(out.actualEfficiency))out.efficiencyChange=out.actualEfficiency/out.expectedEfficiency-1;
 if(finite(out.workloadChange)&&finite(out.efficiencyChange)){const sign=p.direction==='under'?-1:1,w=sign*out.workloadChange,e=sign*out.efficiencyChange;out.pattern=w<-.2&&e>=-.1?'opportunity shortfall':e<-.2&&w>=-.1?'efficiency shortfall':w<-.2&&e<-.2?'both adverse':w>.2&&e>=-.1?'opportunity advantage':e>.2&&w>=-.1?'efficiency advantage':'mixed or modest changes'}return out}

const ROLE_VERSION='role-production-v1',ts=Date.parse,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),sum=a=>a.reduce((n,x)=>n+x,0);
const I=require('../ai-core/player-intelligence-v647.js'),R=require('./role-workload-cohort.cjs');
const roleKey=(sport,metric,trend)=>[sport,metric,trend].join('|');
function roleTrial(sport,p,now){
 const workload=metric(p),r=p.roleEvidence,cap=ts(p.date),x=p.matchupInputs,values=x?.values?.slice(0,10);
 if(!['nfl','nba'].includes(sport)||!workload||!p.playerId||!p.teamId||!p.gameId||!finite(cap)||!finite(now)||now>=cap||x?.available!==true||x.roleChanged!==true||p.questionable||p.questionableThisWeek||
  r?.policy!=='matched-workload-role-v1'||r.sport!==sport||String(r.gameId)!==String(p.gameId)||String(r.playerId)!==String(p.playerId)||String(r.teamId)!==String(p.teamId)||ts(r.kickoff)!==cap||r.metric!==workload||!['expanding','declining'].includes(r.trend))return null;
 if(!Array.isArray(values)||values.length<8||!values.every(v=>finite(v)&&v>=0))return null;
 const rows=I.cleanRows(x.datedValues,p.metric,p.gameId,p.date,now).slice(0,values.length);
 if(rows.length!==values.length||rows.some((q,i)=>q.value!==values[i]||!finite(q.workload)||q.workload<0||q.workload===0&&q.value!==0||sport==='nba'&&q.workload===0))return null;
 const recent=rows.slice(0,5),prior=rows.slice(5),work=a=>sum(a.map(x=>x.workload)),production=a=>sum(a.map(x=>x.value)),recentWork=work(recent)/recent.length,priorWork=work(prior)/prior.length;
 if(!(priorWork>0&&recentWork>0)||work(rows)<(sport==='nba'?80:15))return null;
 const ratio=recentWork/priorWork,trend=ratio>=1.25?'expanding':ratio<=.8?'declining':null;
 if(trend!==r.trend)return null;
 const baselineMean=production(rows)/rows.length,incumbentMean=(production(rows)+production(recent))/(rows.length+recent.length),efficiency=production(rows)/work(rows),expectedWorkload=clamp(recentWork,.75*work(rows)/rows.length,1.25*work(rows)/rows.length);
 if(!(baselineMean>0&&incumbentMean>0&&efficiency>0))return null;
 const trialMean=expectedWorkload*efficiency;
 return {version:ROLE_VERSION,sport,gameId:String(p.gameId),playerId:String(p.playerId),teamId:String(p.teamId),metric:p.metric,workload,trend,sample:rows.length,recentSample:5,recentMean:production(recent)/5,baselineMean,incumbentMean,trialMean,recentWork,priorWork,expectedWorkload,efficiency,capturedAt:new Date(now).toISOString(),kickoff:new Date(cap).toISOString()};
}
function validRoleTrial(b,p){
 const t=p?.roleProduction,cap=ts(b?.capturedAt),kick=ts(b?.kickoff);
 if(t?.version!==ROLE_VERSION||t.sport!==b.sport||t.gameId!==String(b.gameId)||t.playerId!==String(p.playerId)||t.teamId!==String(p.teamId)||![b.awayId,b.homeId].includes(String(p.teamId))||
  t.metric!==p.metric||t.workload!==metric(p)||ts(t.capturedAt)!==cap||ts(t.kickoff)!==kick||!(cap<kick)||!Number.isInteger(t.sample)||t.sample<8||t.sample>10||t.recentSample!==5||
  ![t.recentMean,t.baselineMean,t.incumbentMean,t.trialMean,t.recentWork,t.priorWork,t.expectedWorkload,t.efficiency].every(v=>finite(v)&&v>=0)||!(t.baselineMean>0&&t.incumbentMean>0&&t.recentWork>0&&t.priorWork>0&&t.efficiency>0))return false;
 const trend=t.recentWork/t.priorWork>=1.25?'expanding':t.recentWork/t.priorWork<=.8?'declining':null,bw=(t.recentWork*5+t.priorWork*(t.sample-5))/t.sample,expected=clamp(t.recentWork,.75*bw,1.25*bw),close=(a,b)=>Math.abs(a-b)<1e-8;
 return !!trend&&t.trend===trend&&close(t.expectedWorkload,expected)&&close(t.efficiency,t.baselineMean/bw)&&close(t.trialMean,t.efficiency*expected)&&close(t.incumbentMean,(t.baselineMean*t.sample+t.recentMean*5)/(t.sample+5));
}
function rolePass(m,min){return Number.isSafeInteger(m?.games)&&m.games>=min&&Number.isSafeInteger(m.observations)&&m.observations>=Math.max(50,m.games)&&[m.baselineError,m.incumbentError,m.candidateError].every(v=>finite(v)&&v>=0)&&m.baselineError>0&&m.incumbentError>0&&[m.gainOverBaseline,m.gainOverIncumbent].every(v=>finite(v)&&v>=.05&&v<=1)&&Math.abs(m.gainOverBaseline-(m.baselineError-m.candidateError)/m.baselineError)<1e-8&&Math.abs(m.gainOverIncumbent-(m.incumbentError-m.candidateError)/m.incumbentError)<1e-8}
function qualifiedRole(t,report,now){
 const at=ts(report?.generatedAt),v=report?.policies?.[roleKey(t.sport,t.metric,t.trend)],frozen=ts(v?.frozenAt),qualified=ts(v?.qualifiedAt),kick=ts(t.kickoff);
 if(report?.version!==ROLE_VERSION||!finite(at)||!finite(kick)||!finite(now)||now>=kick||at>now||now-at>72*3600000||v?.version!==R.VERSION||v.state!=='advisory-qualified'||!finite(frozen)||!finite(qualified)||frozen>=qualified||qualified>at||!rolePass(v.train,30)||!rolePass(v.holdout,20)||!rolePass(v.forward,30))return null;
 return {policy:ROLE_VERSION,expected:t.trialMean,qualifiedAt:v.qualifiedAt,reportAt:report.generatedAt};
}
function roleRows(sport,g,candidates,legs,now,report){
 const ids=['away','home'].map(s=>String(g.competitors?.find(x=>x.homeAway===s)?.team?.id||''));if(ids.some(x=>!x)||ids[0]===ids[1])return [];
 const seen=new Set(),out=[],used=new Set(legs.map(p=>p.key));
 for(const p of candidates.slice().sort((a,b)=>String(a.teamId).localeCompare(String(b.teamId))||String(a.playerId).localeCompare(String(b.playerId))||String(a.metric).localeCompare(String(b.metric)))){
  if(String(p.gameId)!==String(g.id)||ts(p.date)!==ts(g.date)||!ids.includes(String(p.teamId)))continue;
  const t=roleTrial(sport,p,now);if(!t)continue;
  const id=[p.teamId,p.playerId,p.metric].join('|'),line=I.METRICS[sport]?.[p.metric]?.[0],key=[g.id,p.playerId,p.metric,line,'over'].join(':');
  if(!line||seen.has(id)||used.has(key))continue;
  seen.add(id);const q=qualifiedRole(t,report,now);
  out.push({key,playerId:t.playerId,teamId:t.teamId,name:p.name,position:p.position,metric:p.metric,line,direction:'over',label:'Independent role production research',evidenceType:'role-production-validation',roleProduction:t,scriptMargin:finite(p.matchupInputs?.margin)?p.matchupInputs.margin:null,...(q?{roleProductionForecast:q}:{})});
 }
 return ids.flatMap(id=>out.filter(x=>x.teamId===id).slice(0,24));
}
function roleReport(boards,results,previous,now){
 const V=require('../dashboard/matchup-board.js'),A=require('../dashboard/market-access.js'),base='https://site.api.espn.com/apis/site/v2/sports/',routes={nfl:'football/nfl',nba:'basketball/nba'};
 const unique=rows=>{const m=new Map(),bad=new Set();for(const x of rows||[]){if(!x?.id)continue;if(m.has(x.id)&&JSON.stringify(m.get(x.id))!==JSON.stringify(x))bad.add(x.id);else m.set(x.id,x)}for(const k of bad)m.delete(k);return m};
 const rs=unique(results),first=new Map(),bad=new Set(),groups={},coverage={captured:0,graded:0,qualifiedCaptured:0};
 for(const b of unique(boards).values()){
  const at=ts(b.capturedAt),kick=ts(b.kickoff),g={id:b.gameId,date:b.kickoff,competitors:['away','home'].map(homeAway=>({homeAway,team:{id:b[homeAway+'Id']}}))};
  if(!routes[b.sport]||b.sportsOnly!==true||b.personnelVerified!==true||!finite(at)||at>now||!V.valid(b,b.sport,g,at)||!A.eligibleForLearning(b))continue;
  for(const p of b.playerIntelligenceResearch||[]){
   if(p.evidenceType!=='role-production-validation'||!validRoleTrial(b,p)||!A.eligibleForLearning(p)||p.key!==[b.gameId,p.playerId,p.metric,p.line,'over'].join(':'))continue;
   const k=[b.sport,b.gameId,kick,p.teamId,p.playerId,p.metric].join('|'),old=first.get(k);
   if(!old||at<old.at){first.set(k,{b,p,at,kick});bad.delete(k)}else if(at===old.at&&JSON.stringify(old.p)!==JSON.stringify(p))bad.add(k);
  }
 }
 for(const [k,{b,p,at,kick}] of first){
  if(bad.has(k))continue;coverage.captured++;if(p.roleProductionForecast)coverage.qualifiedCaptured++;
  const r=rs.get(b.id),observed=ts(r?.observedAt),matches=(r?.playerIntelligenceResearch||[]).filter(x=>x.key===p.key),q=matches[0],seen=ts(q?.observedAt);
  if(r?.sport!==b.sport||r.gameId!==b.gameId||r.source!==base+routes[b.sport]+'/summary?event='+b.gameId||!A.eligibleForLearning(r)||matches.length!==1||q.marketSettlement!==false||!I.validValue(p.metric,q.actual)||!A.eligibleForLearning(q)||!(kick<seen&&seen<=observed&&observed<=now)||q.status!==(q.actual>=p.line?'hit':'miss'))continue;
  const t=p.roleProduction,scope=roleKey(b.sport,p.metric,t.trend),fixture=[b.sport,b.gameId,kick].join('|'),e=v=>Math.abs(q.actual-v)/t.baselineMean,m=groups[scope]??=new Map(),row=m.get(fixture)||{id:fixture,gameId:b.gameId,kickoff:b.kickoff,capturedAt:b.capturedAt,observedAt:r.observedAt,rows:[]};
  if(at<ts(row.capturedAt))row.capturedAt=b.capturedAt;if(observed>ts(row.observedAt))row.observedAt=r.observedAt;row.rows.push({base:e(t.baselineMean),incumbent:e(t.incumbentMean),candidate:e(t.trialMean)});m.set(fixture,row);coverage.graded++;
 }
 const policies={};for(const [k,v] of Object.entries(groups))policies[k]=R.gate([...v.values()],previous?.version===ROLE_VERSION?previous.policies?.[k]:null,now);
 for(const [k,v] of Object.entries(previous?.version===ROLE_VERSION?previous.policies||{}:{}))if(!policies[k]&&['prospective','advisory-qualified','rejected','rolled_back'].includes(v.state))policies[k]=R.gate([],v,now);
 return {version:ROLE_VERSION,generatedAt:new Date(now).toISOString(),coverage,policies,productionChanged:false};
}
module.exports={metric,expected,compare,roleTrial,validRoleTrial,roleRows,roleReport,qualifiedRole,ROLE_VERSION};