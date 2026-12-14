/* Phase 10.10: prospective comparisons against canonical website forecasts.
 * Shadow only. Preserve first capture, settle exact corroborated final, never modify a pick.
 */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../research-ledger/ncaa');
const VERSION='ncaa-fbs-prospective-v1',finite=Number.isFinite,ts=Date.parse;
function read(file,fallback=null){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(_){return fallback}}
function write(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value)+'\n')}
function capture(g,p,c,now){
 const id=String(g?.id||''),kick=ts(g?.date),a=String(g?.competitors?.find(x=>x.homeAway==='away')?.team?.id||''),h=String(g?.competitors?.find(x=>x.homeAway==='home')?.team?.id||'');
 if(!/^\d+$/.test(id)||!a||!h||a===h||!finite(kick)||now>=kick||!c||c.gameId!==id||c.awayId!==a||c.homeId!==h||ts(c.kickoff)!==kick||!finite(ts(c.generatedAt))||ts(c.generatedAt)>now||now-ts(c.generatedAt)>48*3600000||!finite(ts(c.trainingCutoff))||ts(c.trainingCutoff)>now-86400000)return null;
 if(!p||![p.awayScore,p.homeScore,p.rankScore,c.homeProbability,c.margin].every(finite)||Math.min(p.awayScore,p.homeScore)<0||p.awayScore===p.homeScore||p.rankScore<.5||p.rankScore>1||c.homeProbability<0||c.homeProbability>1)return null;
 const side=p.homeScore>p.awayScore?'home':'away',team=g.competitors.find(x=>x.homeAway===side)?.team;
 if(!team||((p.winnerId!=null&&String(p.winnerId)!==String(team.id))||(p.winnerId==null&&p.winner!==team.displayName)))return null;
 return {version:VERSION,gameId:id,kickoff:new Date(kick).toISOString(),awayId:a,homeId:h,capturedAt:new Date(now).toISOString(),
  baseline:{modelVersion:String(p.modelVersion||p.version||'canonical-website'),awayScore:p.awayScore,homeScore:p.homeScore,margin:p.homeScore-p.awayScore,homeProbability:side==='home'?p.rankScore:1-p.rankScore,probabilityKind:'website rankScore proxy'},
  candidate:{name:c.candidate,margin:c.margin,homeProbability:c.homeProbability,weights:c.weights,calibrator:c.calibrator,trainingCutoff:c.trainingCutoff,generatedAt:c.generatedAt,researchQualified:c.researchQualified===true},
  productionChanged:false};
}
function settle(c,g){
 if(!c||!g||g.state!=='final'||!['official_or_cfbd','espn_same_upstream'].includes(g.verification)||g.awayId!==c.awayId||g.homeId!==c.homeId||ts(g.kickoff)!==ts(c.kickoff)||!finite(ts(c.capturedAt))||ts(c.capturedAt)>=ts(c.kickoff)||!Array.isArray(g.scores)||g.scores.length!==2||!g.scores.every(x=>Number.isInteger(x)&&x>=0)||g.scores[0]===g.scores[1])return null;
 return {...c,actualMargin:g.scores[1]-g.scores[0]};
}
function metrics(rows,key){
 if(!rows.length)return {games:0,accuracy:null,marginMae:null,brier:null};
 let hits=0,err=0,brier=0;
 for(const r of rows){const x=r[key],y=Number(r.actualMargin>0);hits+=Number(x.homeProbability!==.5&&Number(x.homeProbability>.5)===y);err+=Math.abs(x.margin-r.actualMargin);brier+=(x.homeProbability-y)**2}
 return {games:rows.length,accuracy:hits/rows.length,marginMae:err/rows.length,brier:brier/rows.length};
}
function gate(rows){
 const qualified=rows.filter(r=>r.candidate.researchQualified===true);
 // One candidate family at a time; no retrospective qualification of old captures.
 const names=[...new Set(qualified.map(r=>r.candidate.name))];
 const cohort=names.length===1?qualified:[];
 const b=metrics(cohort,'baseline'),c=metrics(cohort,'candidate');
 const passes=cohort.length>=100&&c.accuracy>=b.accuracy&&c.marginMae<=b.marginMae&&c.brier<=.98*b.brier;
 return {state:'shadow_only',prospectiveThresholdMet:passes,productionEnabled:false,baseline:b,candidate:c,reason:'Website rankScore is not verified calibrated probability; exact browser parity and explicit promotion policy required. Missing or failed evidence retains existing model.'};
}
function run(games,forecasts,now=Date.now()){
 const fixtures=read(path.join(root,'fbs-prospective-fixtures.json'),{}),dir=path.join(root,'fbs-prospective-captures');
 fs.mkdirSync(dir,{recursive:true});let paired=0,created=0;
 if(fixtures.version===VERSION&&fixtures.sourceReady===true){
  for(const g of games||[]){const id=String(g.id),c=capture(g,forecasts?.[id],fixtures.fixtures?.[id],now);if(!c)continue;paired++;
   const file=path.join(dir,id+'.json');if(!fs.existsSync(file)){write(file,c);created++}
  }
 }
 const ledger=read(path.join(root,'fbs-unified-season.json'),{}),all=fs.readdirSync(dir).filter(x=>/^\d+\.json$/.test(x)).map(x=>read(path.join(dir,x))).filter(Boolean);
 const settled=all.map(c=>settle(c,ledger.games?.[c.gameId])).filter(Boolean);
 const report={version:VERSION,generatedAt:new Date(now).toISOString(),mode:'shadow_only',productionChanged:false,paired,created,captures:all.length,settled:settled.length,
  baseline:metrics(settled,'baseline'),candidate:metrics(settled,'candidate'),gate:gate(settled),
  fixtureSourceReady:fixtures.sourceReady===true,selectedCandidate:fixtures.selectedCandidate||null};
 write(path.join(root,'fbs-prospective-status.json'),report);return report;
}
module.exports={capture,settle,metrics,gate,run};
