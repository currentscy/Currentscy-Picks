'use strict';
// v5.1 compares the actual first recorded matchup pick with independently
// time-stamped alternatives. It never creates a historical challenger.
const fs=require('node:fs'),path=require('node:path'),C=require('./unified-competition-v4535.cjs');
const E=require('./ai-review-evidence.cjs');
const SPORTS=['nfl','nba','ncaa','ncaab','nhl','mlb','ufc','soccer','tennis'];
const aliases={'ncaa-football':'ncaa','ncaa-basketball':'ncaab','soccer-england':'soccer:eng.1','soccer-spain':'soccer:esp.1','soccer-italy':'soccer:ita.1','soccer-germany':'soccer:ger.1','soccer-france':'soccer:fra.1','soccer-ucl':'soccer:uefa.champions','soccer-uel':'soccer:uefa.europa','soccer-mls':'soccer:usa.1','soccer-mexico':'soccer:mex.1'};
const ts=s=>typeof s==='string'?Date.parse(s):NaN;
const finite=Number.isFinite;
function index(rows,key,signature){
 const unique=new Map(),conflicts=new Set();
 for(const row of rows){
  const k=key(row);if(!k||conflicts.has(k))continue;
  const old=unique.get(k);
  if(old&&signature(old)!==signature(row)){unique.delete(k);conflicts.add(k)}
  else if(!old)unique.set(k,row);
 }
 return unique;
}
function fixture(p){
 if(!p?.id||p.kind!=='matchup'||!p.modelVersion||!p.gameId||p.competitionShadow||p.researchOnly||p.productionEligible===false||p.marketComparison||p.marketProbability!=null||p.nflEvidence?.market||p.soccerEvidence?.market||
    !SPORTS.includes(p.scope?.split(':')[0])||p.scope==='soccer:all'||!Array.isArray(p.sides)||p.sides.length!==2)return null;
 const away=p.sides.find(x=>x.side==='away')?.id,home=p.sides.find(x=>x.side==='home')?.id;
 if(!away||!home||away===home||(![away,home].includes(p.winnerId)&&!(p.scope.startsWith('soccer:')&&p.winnerId==='draw')))return null;
 if(!(ts(p.capturedAt)<ts(p.kickoff)))return null;
 return {away,home,scope:p.scope,id:p.gameId,kick:ts(p.kickoff),key:[p.scope,p.gameId,ts(p.kickoff)].join('|')};
}
function reviewKey(r){
 const e=r?.evidence;
 if(!e||!e.sport||!e.gameId||r.status!=='reviewed'||!['Gemini','Groq'].includes(r.provider)||
    r.gameKey!==e.gameKey||r.gameKey!==e.sport+':'+e.gameId||r.sport!==e.sport||String(r.gameId)!==String(e.gameId)||
    ts(r.kickoff)!==ts(e.kickoff)||!(ts(r.reviewedAt)<ts(e.kickoff)))return null;
 return [aliases[e.sport]||e.sport,e.gameId,ts(e.kickoff)].join('|');
}
function aiPick(r,f){
 const e=r.evidence,scenario=r.analysis?.scenario,q=e.projection;
 if(e.away?.id!==f.away||e.home?.id!==f.home||!q||!['baseline','defensive'].includes(scenario))return null;
 const [a,h]=scenario==='defensive'?[q.defensive?.away,q.defensive?.home]:[q.awayScore,q.homeScore];
 if(![a,h].every(v=>finite(v)&&v>=0))return null;
 return a===h?f.scope.startsWith('soccer:')?'draw':null:a>h?f.away:f.home;
}
function stats(rows){
 const n=rows.length,baselineHits=rows.filter(x=>x.base).length,candidateHits=rows.filter(x=>x.challenger).length;
 return {n,baselineHits,candidateHits,improvement:n?(candidateHits-baselineHits)/n:null,
  wins:rows.filter(x=>x.challenger&&!x.base).length,losses:rows.filter(x=>!x.challenger&&x.base).length};
}
function compare(rows){
 const ordered=rows.slice().sort((a,b)=>a.kick-b.kick||a.cap-b.cap);
 const first=ordered.slice(0,150),ready=first.length===150?Math.max(...first.map(x=>x.observed)):Infinity;
 // A later kickoff alone is insufficient. Both selections must postdate
 // the availability of every result in the development block.
 const later=ordered.slice(150).filter(x=>x.cap>ready).slice(0,50);
 const development=stats(first),holdout=stats(later),paired=stats(ordered);
 const better=x=>x.improvement>=.02&&x.wins>x.losses;
 const state=holdout.n<50?'insufficient-pairs':better(development)&&better(holdout)?'independent-review-required':'retain-current';
 return {paired,development,holdout,state,productionEligible:false};
}
function evaluate(predictions,results,reviews,captures,now=Date.now()){
 const groups=new Map(),pool=new Map(),out=Object.fromEntries(SPORTS.map(sp=>[sp,{recorded:0,graded:0,hits:0,latestCapture:null,versions:{},challengers:[]}]));
 const finals=index(results,x=>x?.id,x=>[x.status,x.actualOutcome,x.actualWinnerId].join('|'));
 const models=index(captures,x=>x?.predictionId,x=>JSON.stringify(x));
 const ai=new Map();
 for(const r of reviews){
  const key=reviewKey(r);if(!key||ts(r.reviewedAt)>now)continue;
  const list=ai.get(key)||[];list.push(r);ai.set(key,list);
 }
 for(const p of predictions){
  const f=fixture(p);if(!f||ts(p.capturedAt)>now)continue;
  const old=pool.get(f.key);
  if(!old||ts(p.capturedAt)<ts(old.p.capturedAt))pool.set(f.key,{f,p});
  else if(ts(p.capturedAt)===ts(old.p.capturedAt)&&(p.id!==old.p.id||p.winnerId!==old.p.winnerId||p.modelVersion!==old.p.modelVersion||f.away!==old.f.away||f.home!==old.f.home))old.conflict=true;
 }
 for(const {f,p,conflict} of pool.values()){
  if(conflict)continue;
  const sport=f.scope.split(':')[0],v=out[sport],version=p.modelVersion;
  if(!/^[a-z0-9][a-z0-9._+\-/:]{0,119}$/i.test(version)||Object.hasOwn(Object.prototype,version))continue;
  v.recorded++;v.versions[version]=(v.versions[version]||0)+1;
  if(!v.latestCapture||ts(v.latestCapture)<ts(p.capturedAt))v.latestCapture=p.capturedAt;
  const r=finals.get(p.id),observed=ts(r?.observedAt),actual=r?.actualOutcome==='draw'?'draw':r?.actualWinnerId;
  if(!r||!['hit','miss'].includes(r.status)||!finite(observed)||observed<f.kick||observed>now||
    (actual==='draw'?!f.scope.startsWith('soccer:')||r.actualWinnerId&&r.actualWinnerId!=='draw':![f.away,f.home].includes(actual)||r.actualOutcome&&r.actualOutcome!==actual)||
    (actual===p.winnerId)!==(r.status==='hit'))continue;
  v.graded++;v.hits+=Number(actual===p.winnerId);
  function add(name,at,pick){
   const key=[f.scope,version,name].join('|'),group=groups.get(key)||{sport,scope:f.scope,modelVersion:version,name,rows:[]};
   group.rows.push({kick:f.kick,cap:Math.min(ts(p.capturedAt),at),observed,base:actual===p.winnerId,challenger:actual===pick});
   groups.set(key,group);
  }
  const rows=(ai.get(f.key)||[]).sort((a,b)=>ts(b.reviewedAt)-ts(a.reviewedAt));
  if(rows.length){
   const latest=rows[0],pick=aiPick(latest,f);
   if(pick&&rows.every(r=>ts(r.reviewedAt)!==ts(latest.reviewedAt)||aiPick(r,f)===pick&&r.provider===latest.provider))
    add('AI scenario · '+latest.provider,ts(latest.reviewedAt),pick);
  }
  const c=models.get(p.id),at=ts(c?.capturedAt);
  // Replay the exact frozen inputs to verify the saved alternative, never
  // score postgame reconstructions or a fall-through to the incumbent.
  if(c&&at<=now&&at<f.kick&&JSON.stringify(C.predict(p,at))===JSON.stringify(c)){
   for(const choice of c.candidates)if(choice.supported)add(choice.policy,at,choice.pick);
  }
 }
 for(const {sport,rows,...meta} of groups.values())out[sport].challengers.push({...meta,...compare(rows)});
 for(const v of Object.values(out))v.challengers.sort((a,b)=>b.paired.n-a.paired.n||a.name.localeCompare(b.name));
 return {version:'v5.1',asOf:new Date(now).toISOString(),sports:out,productionChanged:false,
  requirements:{development:150,holdout:50,minimumAccuracyGain:.02,independentReview:true},
  note:'First recorded matchup pick per fixture. Comparisons stay separate by competition, recorded model and alternative. AI selects a score scenario. No automatic model changes.'};
}
function build(root,now=Date.now()){
 const ledger=path.join(root,'research-ledger');
 function read(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return fallback}}
 const scan=folder=>fs.existsSync(folder)?fs.readdirSync(folder,{withFileTypes:true}).flatMap(x=>{
  const file=path.join(folder,x.name);return x.isDirectory()?scan(file):x.name.endsWith('.json')?read(file,[]):[];
 }):[];
 return evaluate(scan(path.join(ledger,'pick-audit/predictions')).filter(p=>p?.kind==='matchup'),
  scan(path.join(ledger,'pick-audit/results')),E.reviewRows(read(path.join(ledger,'ai/game-reviews.json'),{})),
  read(path.join(ledger,'unified-competition/captures.json'),[]),now);
}
module.exports={evaluate,build,compare,SPORTS};
