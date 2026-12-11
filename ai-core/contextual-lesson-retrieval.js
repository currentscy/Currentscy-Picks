/* Stage 2 phase 4: exact pregame retrieval, advisory only. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CurrentscyContextualLessons=api;})(typeof window==='object'?window:globalThis,function(){
'use strict';
const VERSION='stage2-phase4-v1',finite=Number.isFinite,ts=Date.parse,norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const DAY=86400000,MAX_AGE=7*DAY,MAX_LESSON_AGE=90*DAY;
function target(scope,g,p,now=Date.now()){
 const sides=(g?.competitors||[]).map(x=>({id:String(x.team?.id||''),name:x.team?.displayName,side:x.homeAway})),winner=sides.find(x=>p?.winnerId!=null?x.id===String(p.winnerId):x.name===p?.winner);
 if(!winner||sides.length!==2||!sides.every(x=>x.id)||new Set(sides.map(x=>x.id)).size!==2||!finite(ts(g.date))||now>=ts(g.date))return null;
 const factors=(p.factors||p.features||[]).filter(f=>f.label&&finite(f.value)&&finite(f.weight)).map(f=>({label:String(f.label).slice(0,80),direction:f.value>0?0:1,weight:Math.abs(f.value*f.weight)})).filter(f=>f.weight>0).sort((a,b)=>b.weight-a.weight).slice(0,6).map(f=>({label:f.label,favors:sides[f.direction]?.id,strength:+f.weight.toFixed(4)}));
 const a=sides.find(s=>s.side==='away'),h=sides.find(s=>s.side==='home'),c=p.comparison||{},soc=p.soccerIntelligence;
 if(a&&h&&!factors.length){const add=(label,d)=>{if(finite(d)&&Math.abs(d)>.00001)factors.push({label,favors:d>0?h.id:a.id,strength:+Math.abs(d).toFixed(4)})};
 if(scope==='nfl'&&p.nflIntelligence)for(const f of p.nflIntelligence.factors||[])add(f.label,f.edge);
 if(soc){add('Projected goal advantage',soc.homeXg-soc.awayXg);add('Opponent-adjusted attack',soc.homeAttack-soc.awayAttack);add('Opponent-adjusted defense',soc.awayDefense-soc.homeDefense);}
 add('Recent scoring advantage',c.homeScored-c.awayScored);add('Recent defensive advantage',c.awayAllowed-c.homeAllowed);add('Rest advantage',c.homeRest-c.awayRest);}
 return {scope,sport:scope.split(':')[0],gameId:String(g.id),kickoff:g.date,capturedAt:new Date(now).toISOString(),modelVersion:String(p.version||p.modelVersion||'website-v4.2.9'),sides,winnerId:winner.id,factors,projected:a&&h&&finite(p.awayScore)&&finite(p.homeScore)?{[a.id]:p.awayScore,[h.id]:p.homeScore}:null,nflIntelligence:p.nflIntelligence};
}
function retrieve(memory,p,now=Date.now(),packet=null){
 const base={version:VERSION,status:'no_match',memoryGeneratedAt:memory?.generatedAt||null,retrievedAt:new Date(now).toISOString(),gameId:p?.gameId||null,scope:p?.scope||null,modelVersion:p?.modelVersion||null,lessons:[],automaticModelChange:false};
 const cut=ts(p?.capturedAt),kick=ts(p?.kickoff),at=ts(memory?.generatedAt);
 if(!p?.gameId||!p?.modelVersion||!finite(cut)||!finite(kick)||cut>now||now>=kick||cut>=kick||p.sides?.length!==2||new Set(p.sides.map(x=>x.id)).size!==2||!p.sides.some(x=>x.id===p.winnerId))return {...base,status:'invalid_target'};
 if(memory?.version!=='stage2-phase3-v1'||memory.activeModelChanged!==false||!finite(at)||at>now||now-at>MAX_AGE||!Array.isArray(memory.lessons))return {...base,status:'memory_unavailable_or_stale'};
 const signals=[];
 for(const f of (p.factors||[]).slice(0,6))if(f.favors===p.winnerId&&finite(f.strength)&&f.strength>0)signals.push({key:norm(f.label),origin:'archived_forecast_factor',at:p.capturedAt});
 if(p.scope==='nfl'&&['nfl-unified-overlap-v1','nfl-hybrid-team-v1'].includes(p.nflIntelligence?.tacticalPolicy))for(const f of (p.nflIntelligence.factors||[]).slice(0,6)){if(!finite(f.edge)||Math.abs(f.edge)<.00001)continue;const side=p.sides.find(s=>s.side===(f.edge>0?'home':'away'));if(side?.id===p.winnerId)signals.push({key:norm(f.label),origin:'production_tactical_trace',at:p.capturedAt});}
 const pt=ts(packet?.capturedAt);
 if(packet?.productionChanged===false&&packet.scope===p.scope&&String(packet.gameId)===String(p.gameId)&&ts(packet.kickoff)===kick&&finite(pt)&&pt<=now&&pt<kick&&pt>=cut&&now-pt<=2*DAY&&packet.baseline?.id===p.id&&packet.baseline.modelVersion===p.modelVersion&&packet.baseline.winnerId===p.winnerId&&ts(packet.baseline.capturedAt)===cut&&packet.sides?.length===2&&p.sides.every(s=>packet.sides.some(t=>t.id===s.id&&t.side===s.side))){
 for(const f of (packet.metrics||[]).filter(x=>finite(x.edge)&&Math.abs(x.edge)>.025).sort((a,b)=>Math.abs(b.edge)-Math.abs(a.edge)).slice(0,4)){const side=p.sides.find(s=>s.side===(f.edge>0?'away':'home'));if(side?.id===p.winnerId)signals.push({key:norm(f.label),origin:'advisory_snapshot',at:packet.capturedAt,packetId:packet.id});}}
 for(const l of memory.lessons){const t=l.trigger,first=ts(l.firstObservedAt),last=ts(l.lastObservedAt);if(l.status!=='unvalidated_hypothesis'||l.active!==false||l.automaticModelChange!==false||l.validation?.status!=='not_tested'||!t||t.scope!==p.scope||t.sport!==p.scope.split(':')[0]||t.modelVersion!==p.modelVersion||t.selectionClass!==(p.playerId?'player':'team')||t.relationship!=='signal_favors_selected_side'||!finite(first)||!finite(last)||first>at||last>at||first>now||last>now||now-last>MAX_LESSON_AGE||!Number.isInteger(l.independentFixtures)||l.independentFixtures<1||!Array.isArray(l.examples)||!l.examples.length||l.examples.some(x=>String(x.gameId)===String(p.gameId)||!finite(ts(x.kickoff))||!finite(ts(x.capturedAt))||!finite(ts(x.resultObservedAt))||!finite(ts(x.diagnosedAt))||ts(x.capturedAt)>=ts(x.kickoff)||ts(x.kickoff)>ts(x.resultObservedAt)||ts(x.resultObservedAt)>ts(x.diagnosedAt)||ts(x.diagnosedAt)>at||ts(x.diagnosedAt)>=kick))continue;
 const s=signals.find(x=>x.key===t.signalKey&&x.origin===t.signalOrigin);if(!s)continue;
 base.lessons.push({lessonId:l.id,diagnosticKey:t.diagnosticKey,signalLabel:t.signalLabel,signalOrigin:t.signalOrigin,observedMetric:t.observedMetric,signalObservedAt:s.at,packetId:s.packetId||null,independentFixtures:l.independentFixtures,sourceDiagnosisId:l.examples[0].diagnosisId,requiresFeatureMapping:l.testPlan?.requiresFeatureMapping===true,status:'research_only',question:'Recheck this exact pregame feature against comparable independent fixtures; do not alter the forecast.'});}
 base.lessons.sort((a,b)=>b.independentFixtures-a.independentFixtures||a.lessonId.localeCompare(b.lessonId));base.lessons=base.lessons.slice(0,3);base.status=base.lessons.length?'matched_research_only':'no_match';return base;
}
// Phase 5 fixed experimental scenario. Preserve the canonical prediction and
// original confidence. Only exact mapped production features may enter a
// numerical trial; advisory and mismatched metrics remain questions for AI.
const APPLICATION_VERSION='stage2-phase5-v1';
function application(memory,p,now=Date.now(),packet=null){
 const trace=retrieve(memory,p,now,packet),base={version:APPLICATION_VERSION,scope:p?.scope||null,gameId:p?.gameId||null,modelVersion:p?.modelVersion||null,capturedAt:new Date(now).toISOString(),status:trace.status,lessonIds:trace.lessons.map(x=>x.lessonId),reviewQuestions:[],shadow:null,productionChanged:false,automaticModelChange:false};
 if(!trace.lessons.length)return base;
 base.reviewQuestions=trace.lessons.map(x=>({lessonId:x.lessonId,signalLabel:x.signalLabel,signalOrigin:x.signalOrigin,observedMetric:x.observedMetric,independentFixtures:x.independentFixtures,sourceDiagnosisId:x.sourceDiagnosisId,requiresFeatureMapping:x.requiresFeatureMapping,question:'Recheck whether this archived feature is adequate in the current matchup. Treat the historical observation as an unvalidated hypothesis, not proof of an error or a reason to change the winner.'}));
 const eligible=trace.lessons.filter(x=>!x.requiresFeatureMapping&&x.signalOrigin==='archived_forecast_factor'&&norm(x.signalLabel)===norm(x.observedMetric));
 if(!eligible.length)return {...base,status:'reasoning_only_mapping_required'};
 const away=p.sides.find(x=>x.side==='away'),home=p.sides.find(x=>x.side==='home'),a=p.projected?.[away?.id],h=p.projected?.[home?.id],winner=a>h?away?.id:h>a?home?.id:null;
 if(!away||!home||![a,h].every(x=>finite(x)&&x>=0&&x<=250)||winner!==p.winnerId||!['nba','ncaab','nfl','ncaa','nhl','mlb','soccer'].includes(p.scope.split(':')[0]))return {...base,status:'reasoning_only_no_score_mapping'};
 // Predeclared conservative sensitivity test, not a learned effect estimate.
 // Shrink the selected-side margin by 5%, capped at one point per side
 // (0.05 goals for soccer/hockey). No stacking of correlated lessons.
 const sport=p.scope.split(':')[0],cap=['soccer','nhl'].includes(sport)?.05:sport==='mlb'?.15:1,d=(a-h),shift=Math.sign(d)*Math.min(Math.abs(d)*.025,cap),candidate=[a-shift,h+shift];
 if(Math.abs(shift)<1e-9)return {...base,status:'reasoning_only_no_score_effect'};
 const x=eligible[0];
 return {...base,status:'shadow_candidate',shadow:{policy:'contextual-margin-shrink-5pct-v1',lessonId:x.lessonId,sourceDiagnosisId:x.sourceDiagnosisId,signalLabel:x.signalLabel,signalOrigin:x.signalOrigin,baselineExpected:[a,h],candidateExpected:candidate,baselineWinnerId:p.winnerId,candidateWinnerId:candidate[0]>candidate[1]?away.id:home.id,awayId:away.id,homeId:home.id,marginShrink:.05,perSideCap:cap,rankScoreUnchanged:true,calibrated:false,active:false}};
}
const PRODUCTION_VERSION='stage2-phase6-v1';
function activate(p,t,a,policy,now=Date.now()){
 const s=a?.shadow,at=ts(policy?.generatedAt),expiry=ts(policy?.expiresAt),kick=ts(t?.kickoff);
 if(!p||!t||!s||!['nba','ncaab','nhl','mlb'].includes(t.scope)||p.productionLearning?.chosen==='candidate'||p.ncaaOffense||p.scoreIntegrity||p.soccerIntelligence||p.scoreChallenger||p.scoreChallenger453||p.scorePilot||!finite(kick)||now>=kick||policy?.version!==PRODUCTION_VERSION||!finite(at)||at>now||!finite(expiry)||expiry!==at+48*3600000||now>=expiry)return p;
 const entry=policy.entries?.[[t.scope,t.modelVersion,s.lessonId].join('|')],valid=m=>m&&Number.isInteger(m.n)&&m.n>=20&&finite(m.relativeImprovement)&&m.relativeImprovement>=.02&&finite(m.baselineMarginMAE)&&finite(m.candidateMarginMAE)&&m.candidateMarginMAE<=m.baselineMarginMAE+1e-9&&Number.isInteger(m.wins)&&Number.isInteger(m.losses)&&m.wins>m.losses&&m.parity===true&&finite(m.baselineRoundedMAE)&&finite(m.candidateRoundedMAE)&&m.candidateRoundedMAE<=m.baselineRoundedMAE+1e-9;
 if(!a.reviewQuestions?.some(q=>q.lessonId===s.lessonId&&q.independentFixtures>=5&&q.requiresFeatureMapping===false)||entry?.state!=='active_score_only'||entry.policy!==s.policy||entry.scoreOnly!==true||entry.scope!==t.scope||entry.modelVersion!==t.modelVersion||entry.lessonId!==s.lessonId||entry.sourceMissFixtures<5||entry.unverified!==0||!valid(entry.training)||!valid(entry.holdout)||!finite(ts(entry.validationEndedAt))||ts(entry.validationEndedAt)>at||!entry.monitoring||!Number.isInteger(entry.monitoring.n)||entry.monitoring.n<0||entry.monitoring.n>=10&&(![entry.monitoring.relativeImprovement,entry.monitoring.baselineMarginMAE,entry.monitoring.candidateMarginMAE,entry.monitoring.baselineRoundedMAE,entry.monitoring.candidateRoundedMAE].every(finite)||entry.monitoring.relativeImprovement<0||entry.monitoring.candidateMarginMAE>entry.monitoring.baselineMarginMAE+1e-9||entry.monitoring.candidateRoundedMAE>entry.monitoring.baselineRoundedMAE+1e-9))return p;
 if(s.baselineExpected[0]!==p.awayScore||s.baselineExpected[1]!==p.homeScore)return p;
 const [away,home]=s.candidateExpected.map(Math.round),winner=away>home?s.awayId:home>away?s.homeId:null;
 if(winner!==t.winnerId)return p;
 const trace={version:PRODUCTION_VERSION,policy:s.policy,lessonId:s.lessonId,scope:t.scope,modelVersion:t.modelVersion,gameId:t.gameId,kickoff:t.kickoff,appliedAt:new Date(now).toISOString(),policyGeneratedAt:policy.generatedAt,validationEndedAt:entry.validationEndedAt,awayId:s.awayId,homeId:s.homeId,baselineExpected:s.baselineExpected,candidateExpected:s.candidateExpected,rankScoreUnchanged:true,productionChanged:away!==p.awayScore||home!==p.homeScore,expectedScoreChanged:true};
 return {...p,awayScore:away,homeScore:home,expectedAwayScore:s.candidateExpected[0],expectedHomeScore:s.candidateExpected[1],margin:Math.abs(away-home),contextualProduction:trace};
}
return {VERSION,APPLICATION_VERSION,PRODUCTION_VERSION,target,retrieve,application,activate};
});
