'use strict';
/* Fixed exploratory factor competition; no market inputs or production mutation. */
function family(label){
 const l=String(label).toLowerCase();
 if(/market|odds|kalshi|probability|favorite|betting/.test(l))return null;
 if(/injur|availability|lineup|personnel|starter|rotation|workload|fatigue|rest/.test(l))return "personnel";
 if(/opponent.adjust|opponent quality|strength of schedule/.test(l))return "opponent";
 if(/pressure|pass rush|coverage|tactical|scheme|matchup|wrestl|grappl|takedown|serve|return|pitch|goalie|goaltend|pressing|transition/.test(l))return "matchup";
 if(/defen|allowed|prevent|conced/.test(l))return "defense";
 if(/scor|offen|attack|shoot|shot|chance|striking|efficien|batting/.test(l))return "offense";
 if(/home|away|venue|surface|ballpark/.test(l))return "conditions";
 if(/form|record|recent|ranking|career|head.to.head/.test(l))return "form";
 return null;
}

function predict(p,now){
 const ts=Date.parse,ids=(p?.sides||[]).map(x=>x.id);
 if(!p?.id||!p.scope||!p.gameId||!p.modelVersion||!['top','matchup'].includes(p.kind)||ids.length!==2||ids.some(x=>typeof x!=='string'||!x)||ids[0]===ids[1]||!ids.includes(p.winnerId)||!Number.isFinite(ts(p.capturedAt))||!Number.isFinite(ts(p.kickoff))||ts(p.capturedAt)>now||now>=ts(p.kickoff))return null;
 const groups={};
 for(const f of p.factors||[]){const k=family(f.label);if(!k||!ids.includes(f.favors)||!Number.isFinite(f.strength)||f.strength<=0)continue;const pair=groups[k]||=[0,0],i=ids.indexOf(f.favors);pair[i]=Math.max(pair[i],f.strength);}
 const entries=Object.entries(groups),total=entries.reduce((s,[,a])=>s+a[0]+a[1],0);
 const variants=[['family-capped-v1',{}],['matchup-personnel-v1',{matchup:1.5,personnel:1.5,opponent:1.25,form:.65}],['defense-opponent-v1',{defense:1.5,opponent:1.5,form:.65}]];
 const candidates=variants.map(([policy,weights])=>{const edge=entries.reduce((s,[k,a])=>s+(a[0]-a[1])*(weights[k]??1),0);const supported=entries.length>=2&&total>0&&Math.abs(edge)>1e-8;return {policy,supported,pick:supported?ids[edge>0?0:1]:p.winnerId,edge:supported?edge/total:null};});
 return {id:'factor-competition-v1|'+p.id,predictionId:p.id,scope:p.scope,kind:p.kind,gameId:p.gameId,modelVersion:p.modelVersion,kickoff:p.kickoff,originalCapturedAt:p.capturedAt,capturedAt:new Date(now).toISOString(),baseline:p.winnerId,groups,candidates};
}

function evaluate(captures,predictions,results,now){
 const ts=Date.parse,ps=new Map(predictions.map(p=>[p.id,p])),rs=new Map(),conflicts=new Set();
 for(const r of results){const x=rs.get(r.id);if(x&&(x.status!==r.status||x.actualWinnerId!==r.actualWinnerId||x.actualOutcome!==r.actualOutcome))conflicts.add(r.id);else rs.set(r.id,r);}
 const groups={},seen=new Set();let invalid=0;
 for(const c of [...captures].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt)||String(a.id).localeCompare(String(b.id)))){
 const p=ps.get(c.predictionId),at=ts(c.capturedAt),expected=p&&Number.isFinite(at)&&at<=now?predict(p,at):null;
 if(!expected||JSON.stringify(expected)!==JSON.stringify(c)){invalid++;continue;}
 const key=[c.scope,c.kind,c.modelVersion].join('|'),fixture=key+'|'+c.gameId+'|'+c.kickoff;if(seen.has(fixture))continue;seen.add(fixture);
 const r=rs.get(c.predictionId),actual=r?.actualOutcome==='draw'?'draw':r?.actualWinnerId;
 const valid=!!r&&!conflicts.has(r.id)&&['hit','miss'].includes(r.status)&&Number.isFinite(ts(r.observedAt))&&ts(r.observedAt)>=ts(c.kickoff)&&ts(r.observedAt)<=now&&[...p.sides.map(s=>s.id),'draw'].includes(actual)&&((actual===c.baseline)===(r.status==='hit'));
 for(const v of c.candidates){const k=key+'|'+v.policy,g=groups[k]||={scope:c.scope,kind:c.kind,modelVersion:c.modelVersion,policy:v.policy,captured:0,supported:0,changed:0,pending:0,ungraded:0,rows:[]};g.captured++;g.supported+=Number(v.supported);g.changed+=Number(v.pick!==c.baseline);if(!valid){g[ts(c.kickoff)>now?'pending':'ungraded']++;continue;}if(v.supported)g.rows.push({kickoff:c.kickoff,baseline:c.baseline===actual,candidate:v.pick===actual,changed:v.pick!==c.baseline});}
 }
 const stats=rows=>{const n=rows.length,b=rows.filter(x=>x.baseline).length,c=rows.filter(x=>x.candidate).length;return {n,baselineHits:b,candidateHits:c,baselineAccuracy:n?b/n:null,candidateAccuracy:n?c/n:null,delta:n?(c-b)/n:null,changed:rows.filter(x=>x.changed).length,challengerOnlyWins:rows.filter(x=>x.candidate&&!x.baseline).length,baselineOnlyWins:rows.filter(x=>x.baseline&&!x.candidate).length};};
 for(const g of Object.values(groups)){const rows=g.rows.sort((a,b)=>ts(a.kickoff)-ts(b.kickoff)),cut=rows[Math.floor(rows.length*2/3)]?.kickoff.slice(0,10);g.paired=stats(rows);g.early=stats(rows.filter(x=>x.kickoff.slice(0,10)<cut));g.later=stats(rows.filter(x=>x.kickoff.slice(0,10)>=cut));g.state=!g.supported?'missing_evidence':!g.changed?'no_selection_difference':!g.paired.n?'awaiting_verified_finals':'shadow_comparison';g.productionEligible=false;delete g.rows;}
 return {groups,invalidCaptures:invalid,conflictingResults:conflicts.size,productionChanged:false,limitations:['Fixed descriptive alternatives, not exact production-engine replays','Only archived displayed factor subset; absent data not inferred','No market features or probability estimates','Chronological descriptive partitions, not a promotion test; no automatic model mutation']};
}
module.exports={family,predict,evaluate};
if(require.main===module){
 const fs=require('node:fs'),path=require('node:path'),A=require('./pick-audit.cjs'),root=path.join(__dirname,'../research-ledger'),dir=path.join(root,'unified-competition');
 const scan=folder=>fs.existsSync(folder)?fs.readdirSync(folder,{withFileTypes:true}).flatMap(x=>x.isDirectory()?scan(path.join(folder,x.name)):x.name.endsWith('.json')?[A.read(path.join(folder,x.name),[])].flat().filter(Boolean):[]):[];
 const now=Date.now(),predictions=scan(path.join(A.root,'predictions')),results=scan(path.join(A.root,'results')),file=path.join(dir,'captures.json'),captures=A.read(file,[]),seen=new Set(captures.map(c=>c.id));let added=0;
 for(const p of predictions){const c=predict(p,now);if(c&&!seen.has(c.id)){captures.push(c);seen.add(c.id);added++;}}
 A.write(file,captures);const report={version:'V4.5.3.5-factor-competition-v1',generatedAt:new Date(now).toISOString(),added,captures:captures.length,...evaluate(captures,predictions,results,now)};A.write(path.join(dir,'report.json'),report);console.log(JSON.stringify({added,captures:captures.length,groups:Object.keys(report.groups).length,invalid:report.invalidCaptures}));
}
