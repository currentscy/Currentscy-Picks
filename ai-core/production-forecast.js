/* V4.8.15 — Public consumers use the already validated production forecast.
 * The caller's sport engine owns activation and evidence gating. This boundary
 * must never select a nested research baseline or promote a challenger.
 */
(function(root){'use strict';
function production(p){
 return !!p&&typeof p==='object'&&!Array.isArray(p)&&!p.marketComparison&&!p.recoverySelection?.marketSide&&!p.soccerHybrid?.parts?.some?.(x=>x.name==='market')&&!p.competitionShadow&&!p.researchOnly&&!p.shadowOnly&&p.productionEligible!==false;
}
function eligible(sport,p){return production(p)&&(sport!=='ufc'||p.eligible===true)}
function forBoard(sport,forecasts){
 return Object.fromEntries(Object.entries(forecasts||{}).filter(([,p])=>eligible(sport,p)));
}
const ANALYSIS_REVISION='v6.9-phase3-universal-r1';
const cleanId=x=>x==null?'':String(x).trim();
function pair(ids){return Array.isArray(ids)&&ids.length===2&&ids.every(x=>cleanId(x)&&!/^(?:0|-1|null|undefined|tbd|tba)$/i.test(cleanId(x)))&&cleanId(ids[0])!==cleanId(ids[1])?ids.map(cleanId):null}
function identity(g){
 const cs=g?.competitors;if(!Array.isArray(cs)||cs.length!==2||['away','home'].some(s=>cs.filter(c=>c.homeAway===s).length!==1))return null;
 const ids=pair(['away','home'].map(s=>cs.find(c=>c.homeAway===s)?.team?.id));
 return ids?{awayId:ids[0],homeId:ids[1]}:null;
}
function actualScope(scope,g){
 if(scope==='soccer:all')return /^soccer\/[a-z0-9]+(?:[._][a-z0-9]+)*$/.test(g?.sourcePath||'')?'soccer:'+g.sourcePath.slice(7):null;
 if(scope?.startsWith('soccer:')&&g?.sourcePath&&g.sourcePath!=='soccer/'+scope.slice(7))return null;
 return scope;
}
function fixtureKey(scope,g){
 const expected=actualScope(scope,g);if(!expected)return null;
 const k=Date.parse(g?.date),i=identity(g),ids=scope==='tennis'?pair(g?.competitors?.map(c=>c.team?.id)):i?[i.awayId,i.homeId]:null;
 return cleanId(g?.id)&&Number.isFinite(k)&&ids?JSON.stringify([expected,cleanId(g.id),k,...ids]):null;
}
function sameFixture(a,b,scope='team'){
 const key=fixtureKey(scope,a);return !!key&&key===fixtureKey(scope,b)&&(!a.sourcePath||!b.sourcePath||a.sourcePath===b.sourcePath);
}
function playerIdentity(g,playerId,teamId){
 const i=g?.competitors?identity(g):g&&pair([g.awayId,g.homeId])?{awayId:cleanId(g.awayId),homeId:cleanId(g.homeId)}:null,id=cleanId(playerId),team=cleanId(teamId);
 return i&&id&&[i.awayId,i.homeId].includes(team)?{playerId:id,teamId:team}:null;
}
function checkpoint(scope,g,p,at){
 const key=fixtureKey(scope,g),k=Date.parse(g?.date),capture=typeof at==='number'?at:Date.parse(at);
 if(!key||!eligible(scope,p)||!Number.isFinite(capture)||capture>=k||p.gameId!=null&&cleanId(p.gameId)!==cleanId(g.id)||p.kickoff!=null&&Date.parse(p.kickoff)!==k)return null;
 const i=identity(g);if(p.winnerId!=null&&String(p.winnerId)!=='draw'&&i&&![i.awayId,i.homeId].includes(String(p.winnerId)))return null;
 if(p.productionFixture&&p.productionFixture!==key||p.capturedAt!=null&&(!Number.isFinite(Date.parse(p.capturedAt))||Date.parse(p.capturedAt)>capture))return null;
 return {...p,productionFixture:key,capturedAt:p.capturedAt||new Date(capture).toISOString()};
}
function frozen(entry,g,now=Date.now(),scope=null){
 const k=Date.parse(g?.date),eg=entry?.game,p=entry?.forecast,recorded=entry?.capturedAt??p?.capturedAt,at=Date.parse(recorded);
 if(!eligible(scope,p)||!sameFixture(eg,g)||String(entry.id??eg.id)!==String(g.id)||Date.parse(entry.date??eg.date)!==k||!Number.isFinite(at)||at>=k||at>now||/cancel|postpon|abandon|suspend/i.test(g.status||''))return null;
 const i=identity(g);
 if(p.gameId!=null&&String(p.gameId)!==String(g.id)||p.kickoff!=null&&Date.parse(p.kickoff)!==k||p.capturedAt!=null&&(!Number.isFinite(Date.parse(p.capturedAt))||Date.parse(p.capturedAt)>at)||p.winnerId!=null&&String(p.winnerId)!=='draw'&&![i.awayId,i.homeId].includes(String(p.winnerId))||scope&&p.productionFixture&&p.productionFixture!==fixtureKey(scope,g))return null;
 return {...p,capturedAt:recorded};
}
function archiveRows(scope,g,rows,now=Date.now(),kinds=['matchup','top']){
 const i=identity(g),k=Date.parse(g?.date);if(!i||!Number.isFinite(k))return [];
 return (rows||[]).filter(x=>x.scope===scope&&kinds.includes(x.kind)&&production(x)&&String(x.gameId)===String(g.id)&&Date.parse(x.kickoff)===k&&Number.isFinite(Date.parse(x.capturedAt))&&Date.parse(x.capturedAt)<k&&Date.parse(x.capturedAt)<=now&&x.sides?.length===2&&x.sides.some(y=>y.side==='away'&&String(y.id)===i.awayId)&&x.sides.some(y=>y.side==='home'&&String(y.id)===i.homeId)&&(!x.productionFixture||x.productionFixture===fixtureKey(scope,g))&&(!x.sourcePath||!g.sourcePath||x.sourcePath===g.sourcePath)&&(!scope.startsWith('soccer:')||!x.sourcePath||x.sourcePath==='soccer/'+actualScope(scope,g)?.split(':')[1])&&(x.winnerId==null||[i.awayId,i.homeId,'draw'].includes(String(x.winnerId))));
}
function resolve(scope,g,{boards=[],archive=null,current=null,started=false,now=Date.now()}={}){
 if(!fixtureKey(scope,g))return null;
 const saved=fromBoards(boards,g,now,scope);
 if(saved)return {...saved,archived:true};
 if(eligible(scope,archive)&&(!archive.productionFixture||archive.productionFixture===fixtureKey(scope,g)))return archive;
 if(started||now>=Date.parse(g.date)||g.completed||/cancel|postpon|abandon|suspend|final|complete/i.test(g.status||'')||!eligible(scope,current)||current.productionFixture&&current.productionFixture!==fixtureKey(scope,g))return null;
 return current;
}
function currentAnalysis(scope,g,p,now=Date.now()){
 const at=Date.parse(p?.capturedAt),kick=Date.parse(g?.date),key=fixtureKey(scope,g);
 if(!key||!eligible(scope,p)||p.analysisRevision!==ANALYSIS_REVISION||p.productionFixture!==key||!Number.isFinite(at)||at>now||at>=kick||now>=kick||g.completed||/cancel|postpon|abandon|suspend|final|complete/i.test(g.status||''))return null;
 return checkpoint(scope,g,p,at);
}
function boxingEntry(p,f,now=Date.now()){
 const at=Date.parse(p?.asOf),ids=pair(f?.ids),rapid=pair(f?.rapidIds);
 return production(p)&&f?.verified===true&&ids&&rapid&&pair(p.rapidIds)?.every((id,i)=>id===rapid[i])&&p.fixtureId===f.id&&p.rapidId===f.rapidId&&p.start===f.start&&Number.isFinite(at)&&at<f.start&&at<=now&&pair(p.ids)?.every((id,i)=>id===ids[i])?p:null;
}
// Return the first exact saved checkpoint in caller-defined authority order.
function fromBoards(boards,g,now=Date.now(),scope=null){
 for(const b of boards||[]){if(scope&&b?.scope&&b.scope!==scope)continue;for(const e of b?.entries||[]){const p=frozen(e,g,now,scope);if(p)return p}}return null;
}
function tennisEntry(e,g,now=Date.now()){
 const p=e?.model,t=p?.target,k=Date.parse(g?.date),at=Date.parse(p?.asOf),ids=pair((g?.competitors||[]).map(x=>String(x.team?.id??'')))||[];
 if(!production(p)||!t||String(e.matchId)!==String(g?.id)||String(p.matchId)!==String(g?.id)||String(t.id)!==String(g?.id)||!Number.isFinite(k)||e.stamp!==k||t.stamp!==k||!Number.isFinite(at)||at>=k||at>now||ids.length!==2||!ids.every(Boolean)||ids[0]===ids[1]||![e.ids,t.ids].every(v=>Array.isArray(v)&&v.length===2&&v.every((id,i)=>String(id)===ids[i]))||![0,1].includes(p.winner)||e.winner!==t.names?.[p.winner])return null;
 return p;
}
// A script is a read-only explanation of the exact authoritative score, never
// a second forecast. A contradictory frozen record remains intact for audit.
const SCRIPT_VERSION='shared-game-script-v1';
const TEAM_SPORTS=new Set(['nfl','nba','ncaa','ncaab','nhl','mlb','soccer']);
function scoreScript(scope,g,p){
 const sport=String(scope||'').split(':')[0],key=fixtureKey(scope,g),ids=identity(g);
 if(!TEAM_SPORTS.has(sport)||!key||!ids||!production(p)||p.contextOnly===true||p.gameId!=null&&String(p.gameId)!==String(g.id)||p.kickoff!=null&&Date.parse(p.kickoff)!==Date.parse(g.date)||p.productionFixture&&p.productionFixture!==key||![p.awayScore,p.homeScore].every(x=>Number.isSafeInteger(x)&&x>=0))return null;
 const a=p.awayScore,h=p.homeScore,side=a===h?'draw':a>h?'away':'home';
 if(side==='draw'&&!['soccer','nfl'].includes(sport))return null;
 const expected=side==='draw'?null:ids[side+'Id'],teams=g.competitors.map(c=>({side:c.homeAway,id:String(c.team.id),name:c.team.displayName||c.team.name||c.team.shortDisplayName||c.team.abbreviation||''}));
 const declared=cleanId(p.winnerId),name=cleanId(p.winner),winning=teams.find(t=>t.side===side);
 const aliases=side==='draw'?['draw','tie','tied']:g.competitors.filter(c=>c.homeAway===side).flatMap(c=>[c.team.displayName,c.team.name,c.team.shortDisplayName,c.team.abbreviation].filter(Boolean).map(x=>String(x).trim().toLowerCase()));
 if(declared&&(side==='draw'?!['draw','tie'].includes(declared.toLowerCase()):declared!==expected))return null;
 if(name&&!aliases.includes(name.toLowerCase()))return null;
 const unit=['soccer','nhl'].includes(sport)?'goals':sport==='mlb'?'runs':'points',margin=a-h;
 const score={away:a,home:h,total:a+h,margin};
 const comparison=p.comparison||{},drivers=[];
 if([comparison.awayScored,comparison.homeAllowed].every(Number.isFinite))drivers.push(teams.find(t=>t.side==='away').name+' scored '+comparison.awayScored.toFixed(1)+' per game; opponent allowed '+comparison.homeAllowed.toFixed(1)+'.');
 if([comparison.homeScored,comparison.awayAllowed].every(Number.isFinite))drivers.push(teams.find(t=>t.side==='home').name+' scored '+comparison.homeScored.toFixed(1)+' per game; opponent allowed '+comparison.awayAllowed.toFixed(1)+'.');
 const close={nfl:7,ncaa:7,nba:8,ncaab:8,soccer:1,nhl:1,mlb:1}[sport];
 const scenario=side==='draw'?'Even final score scenario.':winning.name+' is projected to finish ahead by '+Math.abs(margin)+' '+unit.replace(/s$/,Math.abs(margin)===1?'':'s')+'. '+(Math.abs(margin)<=close?'Competitive score-margin scenario.':'Wider score-margin scenario; timing of a lead is not established.');
 return {policy:SCRIPT_VERSION,scope:actualScope(scope,g),fixtureKey:key,gameId:String(g.id),kickoff:g.date,...ids,score,winnerSide:side,winnerId:expected,winner:winning?.name||'Draw',unit,scenario,drivers,source:p.modelVersion||p.version||p.method||'existing production forecast'};
}
function scriptMatches(a,b){
 return !!(a&&b&&a.policy===SCRIPT_VERSION&&b.policy===SCRIPT_VERSION&&a.fixtureKey===b.fixtureKey&&a.scope===b.scope&&a.winnerSide===b.winnerSide&&a.score?.away===b.score?.away&&a.score?.home===b.score?.home);
}
function tennisScript(g,p){
 const ids=pair((g?.competitors||[]).map(x=>String(x.team?.id??''))),t=p?.target,key=fixtureKey('tennis',g);
 if(!production(p)||!key||!ids||!t||String(t.id)!==String(g.id)||t.stamp!==Date.parse(g.date)||!Array.isArray(t.ids)||t.ids.length!==2||t.ids.some((v,i)=>String(v)!==ids[i])||![0,1].includes(p.winner))return null;
 const n=t.bestOf,seq=Array.isArray(p.sets)?p.sets.slice():[],need=Math.ceil(n/2);
 if(![3,5].includes(n)||!seq.length||seq.some(x=>![0,1].includes(x))||seq.filter(x=>x===p.winner).length!==need||seq.filter(x=>x!==p.winner).length>=need||seq.at(-1)!==p.winner)return {winner:t.names?.[p.winner]||'Verified player',scenario:'Winner model available; supported exact set score unavailable.'};
 return {winner:t.names?.[p.winner]||'Verified player',scenario:'Projected set sequence: '+seq.map((x,i)=>'Set '+(i+1)+': '+(t.names?.[x]||'Player '+(x+1))).join(' · ')+'. Exact game scores remain separate and require evidence.'};
}
// Keep different checkpoints and richer evidence accessible without changing the official pick.
function comparisons(primary,entries){
 if(!primary)return [];
 const signature=p=>JSON.stringify([p.winner,p.winnerId,p.awayScore,p.homeScore,p.modelVersion||p.version,p.capturedAt,p.scorePilot,p.scoreIntegrity,p.ncaaOffense,p.soccerIntelligence,p.nflIntelligence,p.eventSimulation,p.periodModel,p.contextualApplication,p.analysisRevision,p.scoreResponse,p.outcomeModel]);
 const seen=new Set([signature(primary)]),out=[];
 for(const e of entries||[]){const p=e?.forecast;if(!p||!Number.isFinite(p.awayScore)||!Number.isFinite(p.homeScore)||p.awayScore<0||p.homeScore<0)continue;const k=signature(p);if(seen.has(k))continue;seen.add(k);out.push(e)}
 return out;
}
// A fresh, exactly matched second-source final can quarantine a conflicting
// input. No duplicate history rows are created, and unavailable data is neutral.
function independentHistoryCheck(report,e,scope,now=Date.now()){
 const primary=scope==='nba'?report?.providers?.balldontlie:scope.startsWith('soccer:')?report?.providers?.['api-football']:['nhl','mlb'].includes(scope)?report?.providers?.[scope+'-native']:null,at=Date.parse(report?.generatedAt);
 if(report?.version!=='provider-verification-v452'||!Number.isFinite(at)||at>now||now-at>6*3600000)return 'unknown';
 const cs=e?.competitions?.[0]?.competitors||[],a=cs.find(x=>x.homeAway==='away'),h=cs.find(x=>x.homeAway==='home'),kick=Date.parse(e?.date);
 if(cs.length!==2||!a?.team?.id||!h?.team?.id||String(a.team.id)===String(h.team.id)||!e.id||!Number.isFinite(kick)||kick>=now)return 'unknown';
 const providers=[primary,...(scope==='nba'?[report?.providers?.sportsgameodds]:scope.startsWith('soccer:')?[report?.providers?.highlightly,report?.providers?.sportstats,report?.providers?.sportscore]:[])];
 let verified=false;
 for(const provider of providers){
 if(provider?.credentialResponseVerified!==true||!Array.isArray(provider.finalEvidence))continue;
 const rows=provider.finalEvidence.filter(r=>(scope==='nba'||r.scope===scope)&&String(r.eventId)===String(e.id)&&Date.parse(r.kickoff)===kick&&r.awayId===String(a.team.id)&&r.homeId===String(h.team.id));
 if(rows.length!==1)continue;
 const r=rows[0],seen=Date.parse(r.observedAt),scores=[r.awayScore,r.homeScore];
 if(!r.providerGameId||!Number.isFinite(seen)||seen<kick||seen>now||now-seen>6*3600000||!scores.every(x=>Number.isSafeInteger(x)&&x>=0)||!scope.startsWith('soccer:')&&scores[0]===scores[1])continue;
 if(Number(a.score)!==scores[0]||Number(h.score)!==scores[1])return 'conflict';verified=true;
 }
 return verified?'verified':'unknown';
}
function nbaHistoryCheck(report,e,now=Date.now()){return independentHistoryCheck(report,e,'nba',now)}
const api={SCRIPT_VERSION,scoreScript,scriptMatches,tennisScript,nbaHistoryCheck,independentHistoryCheck,ANALYSIS_REVISION,currentAnalysis,actualScope,eligible,forBoard,identity,fixtureKey,sameFixture,playerIdentity,checkpoint,frozen,fromBoards,archiveRows,resolve,tennisEntry,boxingEntry,comparisons};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyProductionForecast=api;
})(typeof window!=='undefined'?window:globalThis);
