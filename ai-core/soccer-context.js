/* Context-aware soccer goals: conservative provisional factors, replayable inputs, no calibrated claim. */
(function(root){'use strict';
const VERSION='soccer-v4.6.11-context-v2',ADAPTER='soccer-context-v2',finite=Number.isFinite,ts=Date.parse,cap=(x,l,h)=>Math.max(l,Math.min(h,x)),DAY=86400000;
const weights=Object.freeze({attack:.85,defense:.25,form:1,venue:1,rest:1,domesticForm:1,tournamentForm:1,tournamentLoad:1,leagueStrength:1,draw:1});
const deps=()=>root.CurrentscyFactorPolicy||(typeof require==='function'?require('./factor-policy.js'):null);
const side=o=>['home','away','draw'].sort((a,b)=>o[b]-o[a])[0];
// Competition-local regulation profile. A physical match contributes once;
 // no other competition, unverified score, future result or ambiguous pair.
function competitionProfile(records,targetPath,cutoff){
 const cut=typeof cutoff==='number'?cutoff:ts(cutoff);
 if(!(records instanceof Map)||!/^soccer\/[a-z0-9_.-]+$/.test(targetPath||'')||targetPath==='soccer/all'||!finite(cut))return null;
 const groups=new Map();
 for(const [id,rows] of records)for(const r of rows||[]){
  if(r.sourcePath!==targetPath||r.regulationVerified!==true||!r.gameId||!finite(ts(r.date))||ts(r.date)>=cut||!String(id)||!r.opponentId||String(id)===String(r.opponentId)||!['home','away'].includes(r.venue)||![r.scored,r.allowed].every(v=>Number.isInteger(v)&&v>=0))continue;
  const k=String(r.gameId),g=groups.get(k)||new Map(),key=String(id)+'|'+r.venue;const x={id:String(id),opp:String(r.opponentId),at:ts(r.date),venue:r.venue,scored:r.scored,allowed:r.allowed,neutral:r.neutralSite};
  if(g.has(key)&&JSON.stringify(g.get(key))!==JSON.stringify(x))g.set('conflict',null);else g.set(key,x);groups.set(k,g);
 }
 const games=[];for(const [key,g] of groups){
  if(g.size!==2||g.has('conflict'))continue;const a=[...g.values()].find(r=>r.venue==='away'),h=[...g.values()].find(r=>r.venue==='home');
  if(!a||!h||a.id!==h.opp||h.id!==a.opp||a.at!==h.at||a.scored!==h.allowed||h.scored!==a.allowed||a.neutral!==h.neutral)continue;
  // Domestic league home/away labels measure the ordinary designated-side effect even if the provider omits the neutral-site flag. Cups and international fixtures need explicit non-neutral proof.
  const venueKind=a.neutral===false?'confirmed':a.neutral!==true&&domesticPath(targetPath)?'designated-domestic':null;
  games.push({key,at:a.at,a:a.scored,h:h.scored,venue:!!venueKind,venueKind});
 }
 games.sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key));
 const n=games.length,mean=(rs,f)=>rs.length?rs.reduce((v,r)=>v+f(r),0)/rs.length:null,total=mean(games,r=>r.a+r.h),variance=total===null?null:mean(games,r=>(r.a+r.h-total)**2);
 const venue=games.filter(r=>r.venue), split=venue.length-20,train=venue.slice(0,Math.max(0,split)),hold=venue.slice(Math.max(0,split)),fit=rs=>{const avg=mean(rs,r=>(r.a+r.h)/2);return avg>0?cap((mean(rs,r=>r.h-r.a)/(2*avg)*rs.length+.08*40)/(rs.length+40),-.15,.15):.08};
 // Test only the venue component against the previous fixed venue prior, on a later pre-kickoff score sample. Full forecast calibration stays separate.
 const baseMean=mean(train,r=>(r.a+r.h)/2),candidate=fit(train),loss=(rs,e)=>mean(rs,r=>(r.a-baseMean*(1-e))**2+(r.h-baseMean*(1+e))**2),baseLoss=baseMean>0?loss(hold,.08):null,nextLoss=baseMean>0?loss(hold,candidate):null;
 const eligible=train.length>=60&&hold.length===20&&train.at(-1).at<hold[0].at&&baseLoss>0&&nextLoss<=baseLoss*.98;
 const edge=eligible?fit(venue):.08;
 return {competition:targetPath.slice(7),games:n,venueGames:venue.length,confirmedVenueGames:venue.filter(r=>r.venueKind==='confirmed').length,designatedDomesticGames:venue.filter(r=>r.venueKind==='designated-domestic').length,meanGoals:total,goalVariance:variance,drawRate:mean(games,r=>+(r.a===r.h)),homeGoals:mean(venue,r=>r.h),awayGoals:mean(venue,r=>r.a),lastObserved:n?new Date(games.at(-1).at).toISOString():null,venuePolicy:eligible?'local-historical-venue-gate':'default-venue-prior',awayVenueFactor:1-edge,homeVenueFactor:1+edge,venueEvidence:{train:train.length,holdout:hold.length,baselineLoss:baseLoss,candidateLoss:nextLoss}};
}
function distribution(a,h,draw=1,omitDraw=false){
 const poisson=x=>{const p=[Math.exp(-x)];for(let i=1;i<=16;i++)p.push(p[i-1]*x/i);return p},ap=poisson(a),hp=poisson(h),rho=omitDraw?0:-.04*cap(draw,.95,1.05);
 const out={away:0,home:0,draw:0},cells=[];let total=0,mode=-1,modeAway=0,modeHome=0;
 for(let i=0;i<ap.length;i++)for(let j=0;j<hp.length;j++){let f=i===0&&j===0?1-a*h*rho:i===0&&j===1?1+a*rho:i===1&&j===0?1+h*rho:i===1&&j===1?1-rho:1;const p=ap[i]*hp[j]*Math.max(.01,f),s=i>j?'away':i<j?'home':'draw';out[s]+=p;total+=p;cells.push({i,j,p,s});if(p>mode){mode=p;modeAway=i;modeHome=j}}
 for(const k of Object.keys(out))out[k]/=total;const chosen=side(out),best=cells.filter(x=>x.s===chosen).sort((x,y)=>y.p-x.p)[0];
 return {...out,side:chosen,awayScore:best.i,homeScore:best.j,modeAway,modeHome};
}
// Fixed shared-goal challenger: marginal means remain a,h. Positive
// dependence is a hypothesis to test, not a measured league correlation.
// Anchor the score cells to the frozen three-way probabilities; only
// the relative change from the independent reference modifies 1X2.
function scoreDistribution(a,h,base,shared=false){
 const K=['away','home','draw'],capScore=20;
 if(![a,h].every(x=>finite(x)&&x>=.15&&x<=4.8)||!K.every(k=>finite(base?.[k])&&base[k]>=0&&base[k]<=1)||Math.abs(K.reduce((s,k)=>s+base[k],0)-1)>1e-6)return null;
 const lambda=shared?Math.min(.15,.10*Math.min(a,h)):0;
 const poisson=x=>{const p=[Math.exp(-x)];for(let i=1;i<=capScore;i++)p.push(p[i-1]*x/i);return p};
 const a0=poisson(a),h0=poisson(h),ap=poisson(a-lambda),hp=poisson(h-lambda),sp=poisson(lambda),mass={away:0,home:0,draw:0},cells=[];
 for(let i=0;i<=capScore;i++)for(let j=0;j<=capScore;j++){const k=i>j?'away':i<j?'home':'draw';mass[k]+=a0[i]*h0[j];let v=0;for(let s=0;s<=Math.min(i,j);s++)v+=sp[s]*ap[i-s]*hp[j-s];cells.push({a:i,h:j,k,p:v})}
 let total=0;for(const c of cells){c.p*=base[c.k]/mass[c.k];total+=c.p}
 if(!finite(total)||total<=0)return null;
 const out={away:0,home:0,draw:0};let mode=null;for(const c of cells){c.p/=total;out[c.k]+=c.p;if(!mode||c.p>mode.p)mode=c}
 const chosen=side(out),representative=cells.filter(c=>c.k===chosen).reduce((x,y)=>y.p>x.p?y:x);
 return {...out,side:chosen,modeAway:mode.a,modeHome:mode.h,modeProbability:mode.p,awayScore:representative.a,homeScore:representative.h,sharedLambda:lambda,cells};
}
function validInput(x){return !!x&&[x.away,x.home].every(a=>Array.isArray(a)&&a.length===9&&a.every(v=>finite(v)&&v>0))&&[x.layerAway,x.layerHome].every(v=>finite(v)&&Math.abs(v)<=2)&&[x.domesticAway,x.domesticHome,x.leagueEdge].every(v=>finite(v)&&Math.abs(v)<=.03)&&[x.tournamentAway??0,x.tournamentHome??0].every(v=>finite(v)&&Math.abs(v)<=.03)&&[x.loadAway??0,x.loadHome??0].every(v=>finite(v)&&v>=-.015&&v<=0)&&typeof x.restVerified==='boolean'}
function predict(x,override={},omit=null){
 if(!validInput(x))return null;
 const omitted=k=>Array.isArray(omit)?omit.includes(k):omit===k;
 const w=Object.fromEntries(Object.entries(weights).map(([k,v])=>[k,omitted(k)?0:cap(finite(override[k])?override[k]:v,v*.95,v*1.05)]));
 const goal=(t,layer,form,bridge,tournament=0,load=0)=>{const attack=cap(1+w.attack*(t[1]-1),.4,2.4),def=cap(1+w.defense*(t[2]*t[6]*t[7]-1),.90,1.10),trend=cap(1+w.form*(t[4]-1),.85,1.15),venue=cap(1+w.venue*(t[3]*t[5]-1),.75,1.25),rest=x.restVerified?cap(1+w.rest*(t[8]-1),.98,1.02):1;return cap(cap(t[0]*attack*def*trend*venue*cap(rest*(1+cap(load*w.tournamentLoad,-.015,0)),.98,1.02)*(1+cap(form*w.domesticForm+tournament*w.tournamentForm,-.03,.03))*(1+cap(bridge*w.leagueStrength,-.02,.02)),.15,4.8)+layer,.15,4.8)};
 const awayXg=goal(x.away,x.layerAway,x.domesticAway,x.leagueEdge,x.tournamentAway,x.loadAway),homeXg=goal(x.home,x.layerHome,x.domesticHome,-x.leagueEdge,x.tournamentHome,x.loadHome),o=distribution(awayXg,homeXg,w.draw,omitted('draw')),stress=distribution(cap(awayXg+(o.side==='away'?-.2:.2),.15,4.8),cap(homeXg+(o.side==='home'?-.2:.2),.15,4.8),w.draw,omitted('draw'));
 return {...o,awayXg,homeXg,rankScore:o[o.side],sensitivityFloor:stress[o.side],weights:w};
}
const domesticPath=p=>/^soccer\/[a-z]{3}(?:\.w|\.ncaa\.[mw])?\.\d+$/.test(p||'');
const cupPaths=new Set(['eng.fa','eng.league_cup','esp.copa_del_rey','ita.coppa_italia','ger.dfb_pokal','fra.coupe_de_france','usa.open','mex.copa','concacaf.champions','concacaf.leagues','fifa.club','uefa.super_cup'].map(p=>'soccer/'+p));
const clubContinental=p=>/^soccer\/(?:uefa\.(?:champions|europa|europa\.conf|wchampions|super_cup)|conmebol\.(?:libertadores|sudamericana|recopa)|concacaf\.(?:champions|leagues)|fifa\.(?:club|cwc|intercontinental(?:_cup)?)|afc\.champions(?:\.[a-z0-9_]+)?|caf\.champions(?:\.[a-z0-9_]+)?)$/.test(p||'');
const tournamentPath=p=>clubContinental(p)||cupPaths.has(p)||/^soccer\/[a-z]{3}\.(?:[a-z0-9_]*cup[a-z0-9_]*|[a-z0-9_]*copa[a-z0-9_]*|[a-z0-9_]*pokal[a-z0-9_]*|taca(?:\.[a-z0-9_]+)?)$/.test(p||'')&&!/^soccer\/(?:fifa|afc|caf)\./.test(p||'');
function tournamentContext(form,pool,id,cut,targetPath,fixtureId){
 const valid=r=>r&&r.gameId&&String(r.gameId)!==String(fixtureId)&&finite(ts(r.date))&&ts(r.date)<cut&&tournamentPath(r.sourcePath)&&r.sourcePath!==targetPath&&Number.isInteger(r.scored)&&Number.isInteger(r.allowed)&&r.scored>=0&&r.allowed>=0;
 const unique=new Map(),bad=new Set();for(const r of form.get(id)||[]){if(!valid(r))continue;const key=String(r.gameId),old=unique.get(key);if(old&&(old.scored!==r.scored||old.allowed!==r.allowed||old.sourcePath!==r.sourcePath))bad.add(key);else if(!old)unique.set(key,r)}
 const rs=[...unique].filter(([k])=>!bad.has(k)).map(([,r])=>r).sort((a,b)=>ts(b.date)-ts(a.date));
 // Compare tournament opponents within the same competition; no raw domestic/European rating mixing.
 const recent=rs.filter(r=>ts(r.date)>=cut-60*DAY).slice(0,6),eligible=recent.filter(r=>r.regulationVerified===true);let adjusted=0,opponentN=0;
 for(const r of eligible){const opp=(pool?.get(String(r.opponentId))||[]).filter(q=>q.sourcePath===r.sourcePath&&q.regulationVerified===true&&finite(ts(q.date))&&ts(q.date)<ts(r.date)&&Number.isInteger(q.scored)&&Number.isInteger(q.allowed)&&q.scored>=0&&q.allowed>=0);const distinct=[...new Map(opp.filter(q=>q.gameId).map(q=>[String(q.gameId),q])).values()].sort((a,b)=>ts(b.date)-ts(a.date)).slice(0,8);const n=distinct.length;let adjust=0;if(n>=3){adjust=cap(distinct.reduce((s,q)=>s+q.scored-q.allowed,0)/(n+5),-1,1)*.35;opponentN++}adjusted+=cap(r.scored-r.allowed,-3,3)+adjust}
 // Small shrinkage toward neutral; a lone result is never a form signal. Workload uses older fixtures only to avoid counting the latest fixture twice as rest.
 const all=(form.get(id)||[]).filter(r=>r.gameId&&String(r.gameId)!==String(fixtureId)&&finite(ts(r.date))&&ts(r.date)<cut),latest=Math.max(-Infinity,...all.map(r=>ts(r.date))),additional=rs.filter(r=>ts(r.date)>=cut-8*DAY&&ts(r.date)<latest).length;
 return {value:eligible.length>=2?cap(.025*adjusted/(eligible.length+5),-.03,.03):0,load:-Math.min(.015,.005*additional),n:eligible.length,opponentN,additional,competitions:[...new Set(rs.map(r=>r.sourcePath))]};
}
function domesticRows(rows,id,cut,targetPath){
 return (rows.get(id)||[]).filter(r=>finite(ts(r.date))&&ts(r.date)<cut&&domesticPath(r.sourcePath)&&r.sourcePath!==targetPath&&finite(r.scored)&&finite(r.allowed)&&r.scored>=0&&r.allowed>=0);
}
function domesticIdentity(rows,id,cut,targetPath){
 const counts=new Map();for(const r of domesticRows(rows,id,cut,targetPath))counts.set(r.sourcePath,(counts.get(r.sourcePath)||0)+1);
 const supported=[...counts].filter(([,n])=>n>=3);return supported.length===1?supported[0][0]:null;
}
function context(records,form,pool,teams,g,now,targetPath){
 const cut=Math.min(now,ts(g.date)),a=String(g.competitors?.find(c=>c.homeAway==='away')?.team?.id||''),h=String(g.competitors?.find(c=>c.homeAway==='home')?.team?.id||''),continental=clubContinental(targetPath);
 const neutral={domesticAway:0,domesticHome:0,leagueEdge:0,tournamentAway:0,tournamentHome:0,loadAway:0,loadHome:0,coverage:{away:0,home:0,awayLeague:null,homeLeague:null,bridgeAway:0,bridgeHome:0}};
 if(!finite(cut)||!a||!h||!form)return neutral;
 const ta=tournamentContext(form,pool,a,cut,targetPath,g.id),th=tournamentContext(form,pool,h,cut,targetPath,g.id),tournaments={tournamentAway:domesticPath(targetPath)?ta.value:0,tournamentHome:domesticPath(targetPath)?th.value:0,loadAway:ta.load,loadHome:th.load},tournamentCoverage={awayTournament:ta,homeTournament:th};
 if(!continental)return {...neutral,...tournaments,coverage:{...neutral.coverage,...tournamentCoverage}};
 const la=domesticIdentity(form,a,cut,targetPath),lh=domesticIdentity(form,h,cut,targetPath);
 // Domestic raw scores are never compared across leagues. Evaluate each club against its own domestic baseline.
 const metric=(id,league)=>{const rs=domesticRows(form,id,cut,targetPath).filter(r=>r.sourcePath===league).sort((x,y)=>ts(y.date)-ts(x.date)).slice(0,16);if(!league||rs.length<8)return {value:0,n:rs.length,opponentN:0};const norm=r=>{const opp=teams.get(String(r.opponentId));return (r.scored/cap(opp?.defense||1,.65,1.55)-r.allowed/cap(opp?.attack||1,.65,1.55))},mean=x=>x.reduce((n,r)=>n+norm(r),0)/x.length,recent=rs.slice(0,4),older=rs.slice(4),value=cap(.015*(mean(recent)-mean(older)),-.03,.03);return {value,n:rs.length,opponentN:rs.filter(r=>teams.has(String(r.opponentId))).length}};
 const av=metric(a,la),hv=metric(h,lh);
 // League-strength bridge: historical head-to-head continental evidence between identified domestic leagues only.
 const labels=new Map();for(const id of pool?.keys()||[]) {const l=domesticIdentity(pool,id,cut,targetPath);if(l)labels.set(id,l)}
 const bridge=league=>{const games=new Map(),clubs=new Set();for(const [id,rs] of records){if(labels.get(id)!==league)continue;for(const r of rs){const other=labels.get(String(r.opponentId));if(!other||other===league||!r.gameId||!finite(ts(r.date))||ts(r.date)>=cut||games.has(r.gameId))continue;games.set(r.gameId,cap(r.scored-r.allowed,-3,3));clubs.add(id)}}return {n:games.size,clubs:clubs.size,value:games.size>=6&&clubs.size>=3?[...games.values()].reduce((s,v)=>s+v,0)/(games.size+12):null}};
 const ba=la?bridge(la):{n:0,value:null},bh=lh?bridge(lh):{n:0,value:null};
 return {...tournaments,domesticAway:av.value,domesticHome:hv.value,leagueEdge:la&&lh&&la!==lh&&finite(ba.value)&&finite(bh.value)?cap(.015*(ba.value-bh.value),-.02,.02):0,coverage:{...tournamentCoverage,away:av.n,home:hv.n,awayOpponentN:av.opponentN,homeOpponentN:hv.opponentN,awayLeague:la,homeLeague:lh,bridgeAway:ba.n,bridgeHome:bh.n}};
}
function active(config,league,now){
 const v=config?.profiles?.[league],P=deps();return config?.adapter===ADAPTER&&v?.league===league&&Object.hasOwn(weights,v.factor)&&[.95,.975,1.025,1.05].includes(v.multiplier)&&v.validation?.metric==='three-way-brier-relative-v1'&&v.validation.holdoutMetrics?.accuracyDelta>=0&&v.validation.holdoutMetrics?.draws>=5&&v.validation.holdoutMetrics?.drawDelta>=0&&v.validation.holdoutMetrics?.errorDelta<=0&&P?.valid(config,v,now)?v:null;
}
function pairs(predictions,results,now){
 const by=new Map(),bad=new Set();for(const r of results||[]){const old=by.get(r.id);if(old&&(old.actualOutcome!==r.actualOutcome||JSON.stringify(old.actual)!==JSON.stringify(r.actual)))bad.add(r.id);else by.set(r.id,r)}
 const out=[],seen=new Set();for(const p of [...(predictions||[])].sort((a,b)=>ts(a.capturedAt)-ts(b.capturedAt))){const x=p.soccerContextLearning,r=by.get(p.id),l=p.scope?.split(':')[1],kick=ts(p.kickoff),at=ts(p.capturedAt),a=p.sides?.find(s=>s.side==='away')?.id,h=p.sides?.find(s=>s.side==='home')?.id,key=l+'|'+p.gameId+'|'+kick;
 if(p.kind!=='matchup'||p.modelVersion!==VERSION||x?.adapter!==ADAPTER||x.league!==l||String(x.gameId)!==String(p.gameId)||ts(x.kickoff)!==kick||!finite(ts(x.capturedAt))||ts(x.capturedAt)>at||!(at<kick)||!a||!h||a===h||x.awayId!==a||x.homeId!==h||!r||bad.has(p.id)||seen.has(key)||r.regulationVerified!==true||!['hit','miss'].includes(r.status)||!finite(ts(r.observedAt))||ts(r.observedAt)<kick||ts(r.observedAt)>now||!String(r.source||'').startsWith('https://site.api.espn.com/apis/site/v2/sports/soccer/'+l+'/')||![r.actual?.[a],r.actual?.[h]].every(v=>Number.isInteger(v)&&v>=0))continue;
 const actual=r.actual[a]===r.actual[h]?'draw':r.actual[a]>r.actual[h]?'away':'home',id=s=>s==='draw'?'draw':s==='away'?a:h,b=predict(x.input),q=x.activationId&&Object.hasOwn(weights,x.factor)&&[.95,.975,1.025,1.05].includes(x.multiplier)?predict(x.input,{[x.factor]:weights[x.factor]*x.multiplier}):b;
 if(!b||!q||r.actualOutcome!==id(actual)||p.winnerId!==id(q.side)||(r.status==='hit')!==(q.side===actual)||p.projected?.[a]!==q.awayScore||p.projected?.[h]!==q.homeScore||!['away','home','draw'].every(k=>finite(p.outcomeModel?.[k])&&Math.abs(p.outcomeModel[k]-q[k])<1e-10))continue;
 seen.add(key);out.push({id:p.id,league:l,input:x.input,actual,actualA:r.actual[a],actualH:r.actual[h],kick,at,observed:ts(r.observedAt),activationId:x.activationId||null})
 }return out.sort((a,b)=>a.kick-b.kick||a.id.localeCompare(b.id))
}
function observed(x,f){return f==='domesticForm'?Math.abs(x.domesticAway)+Math.abs(x.domesticHome)>0:f==='tournamentForm'?Math.abs(x.tournamentAway??0)+Math.abs(x.tournamentHome??0)>0:f==='tournamentLoad'?Math.abs(x.loadAway??0)+Math.abs(x.loadHome??0)>0:f==='leagueStrength'?Math.abs(x.leagueEdge)>0:f==='rest'?x.restVerified:f==='form'?x.away[4]!==1||x.home[4]!==1:true}
function metrics(rows,f,m){let n=0,b=0,c=0,bl=0,cl=0,bd=0,cd=0,draws=0,be=0,ce=0;for(const r of rows){const p=predict(r.input),q=predict(r.input,{[f]:weights[f]*m});if(!p||!q)continue;const loss=o=>['away','home','draw'].reduce((n,k)=>n+(o[k]-Number(r.actual===k))**2,0),err=o=>Math.abs(o.awayScore-r.actualA)+Math.abs(o.homeScore-r.actualH);n++;b+=+(p.side===r.actual);c+=+(q.side===r.actual);bl+=loss(p);cl+=loss(q);be+=err(p);ce+=err(q);if(r.actual==='draw'){draws++;bd+=+(p.side==='draw');cd+=+(q.side==='draw')}}return {n,baselineHits:b,candidateHits:c,accuracyDelta:n?(c-b)/n:null,delta:n&&bl>1e-12?(bl-cl)/bl:null,draws,drawDelta:cd-bd,errorDelta:ce-be,baselineBrier:n?bl/n:null,candidateBrier:n?cl/n:null}}
function report(predictions,results,prior,now){
 const P=deps(),rows=pairs(predictions,results,now),profiles={};for(const l of [...new Set(['eng.1','esp.1','ita.1','ger.1','fra.1','uefa.champions','uefa.europa','usa.1','mex.1',...rows.map(r=>r.league)])]){
 const old=prior?.adapter===ADAPTER?prior.profiles?.[l]:null,all=rows.filter(r=>r.league===l),base={league:l,state:'hold',multiplier:1};
 if(old?.state==='rolled_back'){profiles[l]=old;continue}if(old?.state==='active'){const v=active({schemaVersion:1,adapter:ADAPTER,generatedAt:new Date(now).toISOString(),profiles:{[l]:old}},l,now);if(v){const monitor=metrics(all.filter(r=>r.activationId===v.activationId).slice(-50),v.factor,v.multiplier);profiles[l]=monitor.n>=50&&(monitor.delta<-.03||monitor.accuracyDelta<-.03||monitor.drawDelta<0||monitor.errorDelta>0)?{...v,state:'rolled_back',monitor}:{...v,monitor};continue}profiles[l]={...base,reason:'Invalid prior policy'};continue}
 const cutoff=old?.validation?.holdout>=50?ts(old.validation.lastResultAt):-Infinity,available=all.filter(r=>!r.activationId&&r.at>cutoff),trials=[];
 for(const f of Object.keys(weights))for(const {multiplier:m} of P.candidateWeights({[f]:weights[f]},[f])){const eligible=available.filter(r=>observed(r.input,f)),train=eligible.slice(0,100);trials.push({f,m,eligible,train,tm:metrics(train,f,m)})}
 const counts=Object.fromEntries(Object.keys(weights).map(f=>[f,Math.max(0,...trials.filter(t=>t.f===f).map(t=>t.eligible.length))])),best=trials.filter(t=>t.tm.n===100&&t.tm.delta>0&&t.tm.accuracyDelta>=0&&t.tm.drawDelta>=0&&t.tm.errorDelta<=0).sort((a,b)=>b.tm.delta-a.tm.delta||Math.abs(a.m-1)-Math.abs(b.m-1))[0],pin=old?.candidate&&old.validation?.holdout<50?old:null,pinned=pin&&trials.find(t=>t.f===pin.factor&&t.m===pin.multiplier&&JSON.stringify(t.train.map(r=>r.id))===JSON.stringify(pin.validation.trainIds));
 if(pin&&!pinned){profiles[l]={...pin,state:'hold',reason:'Pinned training changed; no promotion'};continue}const b=pinned||best;if(!b){profiles[l]={...base,counts,validation:old?.validation||null,reason:'Awaiting training evidence'};continue}
 const ready=pin?ts(pin.validation.trainingReadyAt):Math.max(...trials.flatMap(t=>t.train.map(r=>r.observed))),hold=b.eligible.filter(r=>r.at>ready&&r.kick>ready).slice(0,50),hm=metrics(hold,b.f,b.m),validation={metric:'three-way-brier-relative-v1',train:b.tm.n,holdout:hm.n,trainingDelta:b.tm.delta,delta:hm.delta,equalCoverage:true,productionParity:true,trainMetrics:b.tm,holdoutMetrics:hm,trainIds:b.train.map(r=>r.id),holdoutIds:hold.map(r=>r.id),trainingReadyAt:new Date(ready).toISOString(),lastResultAt:hold.length?new Date(Math.max(...hold.map(r=>r.observed))).toISOString():null};const v={...base,counts,factor:b.f,multiplier:b.m,candidate:true,validation,reason:'Awaiting independent holdout'};
 if(hm.n===50){if(hm.delta>=.05&&hm.accuracyDelta>=0&&hm.drawDelta>=0&&hm.draws>=5&&hm.errorDelta<=0){v.state='active';v.activationId=ADAPTER+'|'+l+'|'+new Date(now).toISOString();v.activatedAt=new Date(now).toISOString();v.reason='Independent holdout passed'}else v.reason='Holdout failed; new evidence required'}profiles[l]=v;
 }return {schemaVersion:1,adapter:ADAPTER,generatedAt:new Date(now).toISOString(),profiles,note:'League-specific three-outcome Brier validation; no probability calibration claim.'};
}
function ablate(x,factor,override={}){return Object.hasOwn(weights,factor)?predict(x,override,factor):null;}
const api={VERSION,ADAPTER,weights,competitionProfile,distribution,scoreDistribution,predict,ablate,context,active,pairs,metrics,report};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySoccerContext=api;
})(typeof window!=='undefined'?window:globalThis);
