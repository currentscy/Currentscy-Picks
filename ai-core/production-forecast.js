/* V4.8.15 — Public consumers use the already validated production forecast.
 * The caller's sport engine owns activation and evidence gating. This boundary
 * must never select a nested research baseline or promote a challenger.
 */
(function(root){'use strict';
function production(p){
 return !!p&&typeof p==='object'&&!Array.isArray(p)&&!p.marketComparison&&!p.marketIntelligence&&!p.flowSignals&&!p.moneyFlow&&!p.marketReview&&!p.modelIncludesMarket&&!p.upsetMarket&&!p.recoverySelection?.marketSide&&!p.soccerHybrid?.parts?.some?.(x=>x.name==='market')&&!p.competitionShadow&&!p.researchOnly&&!p.shadowOnly&&p.productionEligible!==false;
}
function eligible(sport,p){return production(p)&&(sport!=='ufc'||p.eligible===true)}
function forBoard(sport,forecasts){
 return Object.fromEntries(Object.entries(forecasts||{}).filter(([,p])=>eligible(sport,p)));
}
const ANALYSIS_REVISION='v6.9-phase3-universal-r1';
const cleanId=x=>x==null?'':String(x).trim();
const validId=x=>!!cleanId(x)&&!/^(?:0|-1|null|undefined|tbd|tba|unknown|unavailable|n\/a)$/i.test(cleanId(x));
function pair(ids){return Array.isArray(ids)&&ids.length===2&&ids.every(validId)&&cleanId(ids[0])!==cleanId(ids[1])?ids.map(cleanId):null}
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
 return i&&validId(id)&&[i.awayId,i.homeId].includes(team)?{playerId:id,teamId:team}:null;
}
// The same supplied provenance guard is used by visible forecasts and newly
// captured audit records. Missing legacy fields are not invented.
function suppliedProvenance(scope,g,p,at){
 const key=fixtureKey(scope,g),k=Date.parse(g?.date),actual=actualScope(scope,g),i=identity(g);
 if(!key||!p||!Number.isFinite(at)||p.productionFixture&&p.productionFixture!==key||p.gameId!=null&&cleanId(p.gameId)!==cleanId(g.id)||p.kickoff!=null&&Date.parse(p.kickoff)!==k)return false;
 if(p.capturedAt!=null){const captured=Date.parse(p.capturedAt);if(!Number.isFinite(captured)||captured>at||captured>=k)return false;}
 if(p.scope!=null&&actual!=='team'&&p.scope!==actual&&p.scope!==scope)return false;
 if(p.sourcePath!=null&&(g.sourcePath&&p.sourcePath!==g.sourcePath||actual?.startsWith('soccer:')&&p.sourcePath!=='soccer/'+actual.slice(7)))return false;
 if(p.eventId!=null&&g.sourceEventId!=null&&cleanId(p.eventId)!==cleanId(g.sourceEventId))return false;
 if(p.sides!=null&&(!i||!Array.isArray(p.sides)||p.sides.length!==2||p.sides.filter(s=>s?.side==='away'&&cleanId(s.id)===i.awayId).length!==1||p.sides.filter(s=>s?.side==='home'&&cleanId(s.id)===i.homeId).length!==1))return false;
 const winner=cleanId(p.winnerId);if(winner==='draw')return actual==='team'||actual==='nfl'||actual==='ufc'||actual?.startsWith('soccer:');
 return p.winnerId==null||!!i&&[i.awayId,i.homeId].includes(winner);
}
function checkpoint(scope,g,p,at){
 const key=fixtureKey(scope,g),k=Date.parse(g?.date),capture=typeof at==='number'?at:Date.parse(at);
 if(!eligible(scope,p)||!Number.isFinite(capture)||capture>=k||!suppliedProvenance(scope,g,p,capture))return null;
 return {...p,productionFixture:key,capturedAt:p.capturedAt||new Date(capture).toISOString()};
}
// A cached candidate can have a valid event ID yet describe an older kickoff or
// different participant set. Enforce supplied provenance at the common boundary.
function fixtureProvenance(scope,g,p,now){
 return eligible(scope,p)&&suppliedProvenance(scope,g,p,now);
}
// Do not let a reused event ID overwrite a different scheduled fixture in a
// ranked board. Identical duplicates collapse; ambiguous identities quarantine.
function boardCandidates(scope,games,forecasts,now){
 const seen=new Map(),conflicts=new Set();
 for(const g of games||[]){const id=cleanId(g?.id),key=fixtureKey(scope,g);if(!id)continue;
  if(!key||seen.has(id)&&seen.get(id).key!==key){conflicts.add(id);continue;}
  if(!seen.has(id))seen.set(id,{key,g});
 }
 const rows=[],checked={};
 for(const [id,{g}] of seen){if(conflicts.has(id))continue;const p=checkpoint(scope,g,forecasts?.[id],now);if(p){rows.push(g);Object.defineProperty(checked,id,{value:p,enumerable:true,configurable:true,writable:true});}}
 return {games:rows,forecasts:checked};
}
function frozen(entry,g,now=Date.now(),scope=null){
 const k=Date.parse(g?.date),eg=entry?.game,p=entry?.forecast,recorded=entry?.capturedAt??p?.capturedAt,at=Date.parse(recorded);
 if(!eligible(scope,p)||!sameFixture(eg,g,scope||'team')||String(entry.id??eg.id)!==String(g.id)||Date.parse(entry.date??eg.date)!==k||!Number.isFinite(at)||at>=k||at>now||/cancel|postpon|abandon|suspend/i.test(g.status||''))return null;
 const check=scope||p.scope||'team';
 // Legacy callers may omit scope even when the saved record carries a
 // production key. For scoped calls, preserve the exact key requirement.
 const metadata=!scope&&!p.scope&&p.productionFixture?{...p,productionFixture:null}:p;
 if(!suppliedProvenance(check,g,metadata,at))return null;
 return {...p,capturedAt:recorded};
}
function archiveRows(scope,g,rows,now=Date.now(),kinds=['matchup','top']){
 const i=identity(g),k=Date.parse(g?.date);if(!i||!Number.isFinite(k))return [];
 return (Array.isArray(rows)?rows:[]).filter(x=>x&&x.scope===scope&&kinds.includes(x.kind)&&production(x)&&String(x.gameId)===String(g.id)&&Date.parse(x.kickoff)===k&&Number.isFinite(Date.parse(x.capturedAt))&&x.sides?.length===2&&suppliedProvenance(scope,g,x,now));
}
function resolve(scope,g,{boards=[],archive=null,current=null,started=false,now=Date.now()}={}){
 if(!fixtureKey(scope,g))return null;
 const saved=fromBoards(boards,g,now,scope);
 if(saved)return {...saved,archived:true};
 if(fixtureProvenance(scope,g,archive,now))return archive;
 if(started||now>=Date.parse(g.date)||g.completed||/cancel|postpon|abandon|suspend|final|complete/i.test(g.status||'')||!fixtureProvenance(scope,g,current,now))return null;
 return current;
}
function currentAnalysis(scope,g,p,now=Date.now()){
 const at=Date.parse(p?.capturedAt),kick=Date.parse(g?.date),key=fixtureKey(scope,g);
 if(!key||!eligible(scope,p)||p.analysisRevision!==ANALYSIS_REVISION||p.productionFixture!==key||!Number.isFinite(at)||at>now||at>=kick||now>=kick||g.completed||/cancel|postpon|abandon|suspend|final|complete/i.test(g.status||''))return null;
 return checkpoint(scope,g,p,at);
}
// Presentation uses ONE latest verified pregame snapshot. The original resolve()
// remains untouched for published boards and official settlement. Never select
// a shadow forecast or evidence recorded after kickoff.
function presentation(scope,g,{boards=[],archive=null,current=null,revised=null,started=false,now=Date.now()}={}){
 const original=resolve(scope,g,{boards,archive,current,started,now});
 if(!TEAM_SPORTS.has(String(scope||'').split(':')[0]))return original;
 const kick=Date.parse(g?.date),closed=started||now>=kick||g?.completed||/cancel|postpon|abandon|suspend|final|complete/i.test(g?.status||'');
 if(/cancel|postpon|abandon|suspend/i.test(g?.status||''))return original;
 const savedRevision=revised?.archived===true&&revised.analysisRevision===ANALYSIS_REVISION&&revised.productionFixture===fixtureKey(scope,g)&&Date.parse(revised.capturedAt)<=now?checkpoint(scope,g,revised,revised.capturedAt):null;
 const activeRevision=!closed?currentAnalysis(scope,g,current,now):null;
 const latest=[activeRevision,savedRevision].filter(q=>q&&scoreScript(scope,g,q)).sort((a,b)=>Date.parse(b.capturedAt)-Date.parse(a.capturedAt))[0];
 if(!latest||(original&&Number.isFinite(Date.parse(original.capturedAt))&&Date.parse(original.capturedAt)>Date.parse(latest.capturedAt)))return original;
 return {...latest,presentationRevision:true};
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
// Matchup explanation and compact player expectations use only authenticated-by-identity
// sports evidence. They do not modify the frozen score or select a market contract.
const SCRIPT_METRICS={passYds:'passing yards',passCmp:'completions',passAtt:'pass attempts',rushYds:'rushing yards',rushAtt:'carries',recYds:'receiving yards',receptions:'receptions',targets:'targets',pts:'points',reb:'rebounds',ast:'assists',pra:'points + rebounds + assists',fga:'shot attempts',threeAtt:'three-point attempts',threes:'three-pointers',stl:'steals',blk:'blocks'};
const scriptAt=(v,script,now)=>Number.isFinite(Date.parse(v))&&Date.parse(v)<=now&&Date.parse(v)<Date.parse(script.kickoff);
// Use the same identity-bound tactical archive for the other team sports.
// Comparisons express plausible responses, never an asserted coach decision.
function otherSchemeStory(script,packet,now){
 const sport=String(script?.scope||'').split(':')[0],T=root.CurrentscyTacticalIntelligence||(typeof require==='function'?require('./tactical-intelligence.js'):null);
 if(!['ncaa','ncaab','nhl','mlb','soccer'].includes(sport)||!T?.valid(packet,{scope:script.scope,gameId:script.gameId,kickoff:script.kickoff,sides:[{side:'away',id:script.awayId},{side:'home',id:script.homeId}]},now))return [];
 const rows=packet.metrics||[],fmt=v=>Number(v.toFixed(1)),pct=v=>fmt(v*100)+'%',name=side=>packet.sides.find(x=>x.side===side)?.name||side;
 return ['away','home'].flatMap(side=>{
  const foe=side==='away'?'home':'away',team=name(side),opp=name(foe),out=[];
  const get=(key,lo,hi)=>{const rs=rows.filter(r=>r.key===key),r=rs[0];if(rs.length!==1||r.sample?.length!==2||!r.sample.every(n=>Number.isInteger(n)&&n>=3)||![r[side],r[foe+'Against']].every(n=>Number.isFinite(n)&&n>=lo&&n<=hi))return null;return [r[side],r[foe+'Against']]};
  if(sport==='ncaa'){
   const rush=get('rush',0,15),pass=get('pass',0,25),sacks=get('sacks',0,15),third=get('third',0,1);
   if(rush&&rush[0]>=3.8&&rush[1]>=4.2)out.push(team+' has room to establish the run ('+fmt(rush[0])+' yards per carry against '+fmt(rush[1])+' allowed by '+opp+').');
   else if(rush&&rush[1]<=3.7)out.push(opp+' has held opponents to '+fmt(rush[1])+' yards per carry, potentially forcing '+team+' to rely more on passing.');
   if(sacks&&sacks[1]>=2.5&&sacks[0]>=2)out.push(opp+' has generated '+fmt(sacks[1])+' sacks per game, so quicker throws may help '+team+' protect its quarterback.');
   else if(pass)out.push(team+' averages '+fmt(pass[0])+' yards per pass attempt against '+fmt(pass[1])+' allowed by '+opp+'.');
   if(!out.length&&third)out.push(team+' converts '+pct(third[0])+' of third downs against '+pct(third[1])+' allowed, making sustained drives a key matchup.');
  }else if(sport==='ncaab'){
   const shooting=get('efg',0,1),reb=get('orb',0,40),turn=get('to',0,40),pace=get('pace',40,150);
   if(shooting)out.push(team+' shoots at '+pct(shooting[0])+' effective accuracy against '+pct(shooting[1])+' allowed by '+opp+'; '+(shooting[1]<shooting[0]-.025?'creating cleaner looks could be important.':'shot quality could support its scoring.')); 
   if(reb&&reb[0]>=10&&reb[1]>=10)out.push(team+' could generate second chances on the glass, where '+opp+' has allowed '+fmt(reb[1])+' offensive rebounds per game.');
   else if(turn&&turn[0]>=12&&turn[1]>=12)out.push(opp+' has forced '+fmt(turn[1])+' turnovers per game, so ball security matters for '+team+'.');
   else if(pace&&Math.abs(pace[0]-pace[1])>=5)out.push(opp+' may try to '+(pace[0]>pace[1]?'slow the tempo':'push the tempo')+' given the contrast in recent possession counts.');
  }else if(sport==='nhl'){
   const shots=get('shots',0,80),pp=get('pp',0,1);
   if(shots)out.push(team+' averages '+fmt(shots[0])+' shots on goal against '+fmt(shots[1])+' allowed by '+opp+'; '+(shots[1]<shots[0]-3?'creating space against the defense may be difficult.':'sustained zone pressure could help generate chances.'));
   if(pp)out.push(team+' converts '+pct(pp[0])+' of power plays against '+pct(pp[1])+' allowed by '+opp+', making penalties a potential swing factor.');
  }else if(sport==='mlb'){
   const hits=get('hits',0,35),walks=get('walks',0,20),hr=get('hr',0,12);
   if(hits)out.push(team+' averages '+fmt(hits[0])+' hits against '+fmt(hits[1])+' allowed by '+opp+'; '+(hits[1]<hits[0]-1?'the lineup may need to manufacture runs.':'getting runners on base could create scoring chances.'));
   if(walks&&walks[0]>=3&&walks[1]>=3)out.push('Patient at-bats could matter, with '+opp+' allowing '+fmt(walks[1])+' walks per game.');
   else if(hr)out.push(team+' has averaged '+fmt(hr[0])+' home runs against '+fmt(hr[1])+' allowed by '+opp+'.');
  }else{
   const xg=get('xg',0,10),sot=get('sot',0,30),counter=get('counter',0,30),set=get('setxg',0,10);
   const xi=packet.sourceLineups?.[side],shape=xi?.formation,shapeParts=typeof shape==='string'&&/^\d(?:-\d){1,4}$/.test(shape)?shape.split('-').map(Number):[];
   const validXI=xi?.status==='source-reported XI'&&scriptAt(xi.observedAt,script,now)&&Date.parse(xi.observedAt)<=Date.parse(packet.capturedAt)&&xi.players?.length===11&&xi.players.every(p=>p.id&&p.name)&&new Set(xi.players.map(p=>String(p.id))).size===11&&!xi.players.some(p=>packet.sourceLineups?.[foe]?.players?.some(q=>String(q.id)===String(p.id)))&&shapeParts.reduce((s,v)=>s+v,0)===10;
   if(xg)out.push(team+(validXI?' (reported '+shape+')':'')+' has created '+fmt(xg[0])+' expected goals per match against '+fmt(xg[1])+' allowed by '+opp+'; '+(xg[1]<xg[0]-.25?'breaking down the defense may be difficult.':'its chance creation could find openings.'));
   else if(sot)out.push(team+(validXI?' (reported '+shape+')':'')+' averages '+fmt(sot[0])+' shots on target against '+fmt(sot[1])+' allowed by '+opp+'; '+(sot[1]<sot[0]-.75?'the opposing defense could restrict clear chances.':'getting shots through the defense could be important.'));
   if(counter&&counter[0]>=1&&counter[1]>=1)out.push('Transitions could be important: '+opp+' has allowed '+fmt(counter[1])+' counterattack shots per match.');
   else if(set&&set[0]>=.2&&set[1]>=.2)out.push('Set pieces are another plausible route to chances against '+opp+'.');
  }
  return out.length?[out.slice(0,2).join(' ')]:[];
 });
}
function schemeScript(script,packet,now=Date.now()){
 if(script&&!['nfl','nba'].includes(script.scope))return otherSchemeStory(script,packet,now);
 if(!script||!['nfl','nba'].includes(script.scope)||!packet||packet.scope!==script.scope||String(packet.gameId)!==script.gameId||Date.parse(packet.kickoff)!==Date.parse(script.kickoff)||!scriptAt(packet.capturedAt,script,now)||packet.sides?.length!==2||!['away','home'].every(side=>packet.sides.filter(x=>x.side===side&&String(x.id)===script[side+'Id']).length===1))return [];
 const finite=Number.isFinite,rows=Array.isArray(packet.metrics)?packet.metrics:[],get=(key,side,lo,hi)=>{const matching=rows.filter(r=>r.key===key);if(matching.length!==1)return null;const r=matching[0],opp=side==='away'?'home':'away',a=r[side],d=r[opp+'Against'];return [a,d].every(v=>finite(v)&&v>=lo&&v<=hi)&&Array.isArray(r.sample)&&r.sample.length===2&&r.sample.every(n=>Number.isInteger(n)&&n>=3)?[a,d]:null};
 const dec=(x,n=2)=>x.toFixed(n),pct=x=>(x*100).toFixed(1)+'%',name=side=>packet.sides.find(x=>x.side===side)?.name||side;
 return ['away','home'].map(side=>{const foe=side==='away'?'home':'away',out=[],pair=(key,label,lo,hi,fmt=dec)=>{const v=get(key,side,lo,hi);if(v)out.push(label+' '+fmt(v[0])+' vs '+name(foe)+' allows '+fmt(v[1]));return v};
 if(script.scope==='nfl'){
  const qb=packet.reportedQb?.[side],q=qb?.id&&typeof qb.name==='string'&&qb.depthStatus?.includes('reported QB1')&&scriptAt(qb.observedAt,script,now)?qb.name+(qb.availabilityConcern?' (availability concern)':' (reported QB1)'):null;
  const pass=get('epaDropback',side,-2,2),rush=get('rush',side,0,15);
  if(pass)out.push('passing attack '+dec(pass[0])+' EPA/dropback faces '+dec(pass[1])+' allowed');
  if(rush)out.push((rush[1]>=4.2&&rush[0]>=3.8?'run support looks plausible':rush[1]<=3.7?'a tougher run front may limit rushing':'run game')+' ('+dec(rush[0],1)+' yards/carry vs '+dec(rush[1],1)+' allowed)');
  if(!pass)pair('pass','pass yards/attempt',0,25,x=>dec(x,1));
  if(!rush)pair('epaRush','rushing EPA/play',-2,2);
  const hit=get('qbHitRate',side,0,1),blitz=get('blitzRate',side,0,1),play=get('playActionRate',side,0,1);
  if(hit)out.push('protection '+(hit[1]-hit[0]>=.03?'may need quicker developing plays under pressure':hit[0]-hit[1]>=.03?'faces a lower opposing hit rate':'faces a comparable hit rate')+' ('+pct(hit[0])+' suffered vs '+pct(hit[1])+' generated)');else if(blitz)out.push('opposing blitz use '+pct(blitz[1]));
  if(play)out.push('play-action '+pct(play[0])+' vs '+pct(play[1])+' faced by defense');
  return out.length||q?name(side)+(q?' with '+q:'')+': '+(out.length?out.join('; '):'scheme sample unavailable'):null;
 }
 pair('ortg','points per 100 possessions',50,180,x=>dec(x,1));
 const shooting=get('efg',side,0,1);if(shooting)out.push('shot efficiency '+pct(shooting[0])+' faces '+pct(shooting[1])+' allowed');
 const d=packet.basketballLineupContext,v=d?.sides?.[side],zoneLabels={rim:'rim attempts',short:'short-range shots',mid:'midrange shots',three:'three-pointers'};
 const zones=d?.version==='basketball-lineup-context-v1'&&d.scope==='nba'&&String(d.gameId)===script.gameId&&Date.parse(d.kickoff)===Date.parse(script.kickoff)&&d.productionChanged===false&&scriptAt(d.observedAt,script,now)&&Date.parse(d.observedAt)<=Date.parse(packet.capturedAt)&&v?.teamId===script[side+'Id']&&v.opponentId===script[foe+'Id']?(v.shotMatchups||[]).filter(x=>zoneLabels[x.zone]&&[x.ownFgPct,x.opponentAllowedFgPct,x.ownAttemptShare].every(n=>finite(n)&&n>=0&&n<=1)&&x.ownGames>=3&&x.opponentGames>=3&&x.ownAttempts>=15&&x.opponentAttempts>=15).sort((a,b)=>b.ownAttemptShare-a.ownAttemptShare):[];
 if(zones.length){const z=zones[0];out.push('likely shot profile '+zoneLabels[z.zone]+' ('+pct(z.ownAttemptShare)+' of attempts, '+pct(z.ownFgPct)+' converted vs '+pct(z.opponentAllowedFgPct)+' allowed)')}
 else pair('three','three-point accuracy',0,100,x=>dec(x,1)+'%');
 if(out.length<3)pair('orb','offensive rebounds/game',0,40,x=>dec(x,1));
 const pace=get('pace',side,50,150);if(pace)out.push((Math.abs(pace[0]-pace[1])>=5?'tempo contrast ':'pace ')+dec(pace[0],1)+' vs '+dec(pace[1],1)+' opponent-game possessions');
 return out.length?name(side)+': '+out.join('; '):null;
 }).filter(Boolean);
}
// Reuse the identity-bound pregame defensive personnel evidence already archived
// with the player research. Never infer a sack prediction or individual assignment.
function scriptDefenders(script,boards,packet,now=Date.now()){
 if(script?.scope!=='nfl')return {};
 const candidates={away:[],home:[]};
 for(const b of boards||[]){
  if(!b||b.sport!=='nfl'||String(b.gameId)!==script.gameId||b.awayId!==script.awayId||b.homeId!==script.homeId||Date.parse(b.kickoff)!==Date.parse(script.kickoff)||b.personnelVerified!==true||!scriptAt(b.capturedAt,script,now))continue;
  for(const l of b.legs||[]){
   const d=l.defensivePersonnel,k=d?.binding,side=l.teamId===script.awayId?'away':l.teamId===script.homeId?'home':null;
   if(!side||!k||String(k.gameId)!==script.gameId||String(k.playerId)!==String(l.playerId)||k.teamId!==l.teamId||k.opponentId!==script[(side==='away'?'home':'away')+'Id']||k.metric!==l.metric||Date.parse(k.kickoff)!==Date.parse(script.kickoff)||!scriptAt(d.observedAt,script,now)||!scriptAt(d.evidenceObservedAt,script,now)||Date.parse(d.evidenceObservedAt)>Date.parse(d.observedAt)||Date.parse(d.observedAt)>Date.parse(b.capturedAt)||now-Date.parse(d.observedAt)>36*3600000)continue;
   const foe=side==='away'?'home':'away',personnel=packet?.personnel?.sides?.[foe],injuries=personnel?.teamId===k.opponentId&&scriptAt(packet.personnel.observedAt,script,now)?personnel.injuries||[]:[];
   for(const r of d.rotation||[]){
    const f=r.front;
    if(!r.id||typeof r.name!=='string'||!r.name.trim()||r.availability!=='not ruled out'||!/^(?:not listed|active|healthy)$/i.test(r.status||'')||injuries.some(x=>String(x.id)===String(r.id)&&/out|inactive|doubtful|questionable|reserve|suspend/i.test(x.status||''))||!Number.isInteger(f?.pressuresGames)||f.pressuresGames<3||!Number.isFinite(f.pressures)||f.pressures<=0||!Number.isFinite(f.sacks)||f.sacks<0||!Number.isFinite(r.workload?.recentMeanShare)||r.workload.recentMeanShare<.2)continue;
    candidates[side].push({name:r.name,id:String(r.id),pressures:f.pressures,sacks:f.sacks,games:f.pressuresGames,observedAt:d.observedAt});
   }
  }
 }
 return Object.fromEntries(['away','home'].flatMap(side=>{const rows=candidates[side],latest=Math.max(...rows.map(x=>Date.parse(x.observedAt)));const best=rows.filter(x=>Date.parse(x.observedAt)===latest).sort((a,b)=>b.pressures-a.pressures||b.sacks-a.sacks||a.id.localeCompare(b.id))[0];return best?[[side,best]]:[]}));
}
// Turn the exact same verified tactical packet and model-matched player
// projections into a short conditional game plan, not another forecast.
function scenarioStory(script,packet,players,now=Date.now(),defenders={}){
 if(script&&!['nfl','nba'].includes(script.scope))return otherSchemeStory(script,packet,now);
 if(!schemeScript(script,packet,now).length)return [];
 const rows=Array.isArray(packet.metrics)?packet.metrics:[],metric=(key,side,lo,hi)=>{
  const found=rows.filter(r=>r.key===key),opp=side==='away'?'home':'away';if(found.length!==1)return null;
  const r=found[0],v=[r[side],r[opp+'Against']];return v.every(n=>Number.isFinite(n)&&n>=lo&&n<=hi)&&r.sample?.length===2&&r.sample.every(n=>Number.isInteger(n)&&n>=3)?v:null;
 };
 const name=side=>packet.sides.find(x=>x.side===side)?.name||side,nameFor=(side,keys)=>(players||[]).find(x=>x.teamId===script[side+'Id']&&keys.includes(x.metric)&&Number.isFinite(x.projected)&&x.projected>0);
 const subject=(x,otherwise)=>x?.name||otherwise,projected=x=>x.name+' ('+x.projected.toFixed(1)+' '+x.label+' projected)',poss=x=>x+(x.endsWith('s')?'’':'’s');
 
 return ['away','home'].map(side=>{
  const foe=side==='away'?'home':'away',team=name(side),opp=name(foe),out=[];
  if(script.scope==='nfl'){
   const q=packet.reportedQb?.[side],qb=q?.id&&q.name&&q.depthStatus?.includes('reported QB1')&&scriptAt(q.observedAt,script,now)&&!q.availabilityConcern?q.name:subject(nameFor(side,['passYds','passCmp','passAtt']),'the quarterback');
   const runner=nameFor(side,['rushYds','rushAtt']),receiver=nameFor(side,['recYds','receptions','targets']),rush=metric('rush',side,0,15),pass=metric('epaDropback',side,-2,2),hit=metric('qbHitRate',side,0,1);
   if(rush&&rush[0]>=3.8&&rush[1]>=4.2)out.push(team+' can lean on '+(runner?projected(runner):'the ground game')+' against '+poss(opp)+' more permissive run defense, easing the burden on '+qb+'.');
   else if(rush&&rush[1]<=3.7)out.push(poss(opp)+' strong run front may limit '+poss(team)+' '+(runner?projected(runner):'rushing attack')+', making effective passing more important.');
   else if(rush)out.push(poss(team)+' run game faces a closely matched front; sustained drives may depend on balancing the run and pass.');
   if(hit&&hit[1]-hit[0]>=.03)out.push(poss(opp)+' pass rush could disrupt '+qb+', so quick-developing throws'+(receiver?' involving '+projected(receiver):'')+' are a plausible counter.');
   else if(pass&&pass[1]>=.06)out.push(qb+' has an opening against '+poss(opp)+' less efficient pass defense'+(receiver?', with '+projected(receiver)+' a relevant receiving option':'')+'.');
   else if(pass&&pass[1]<=0)out.push(poss(opp)+' measured pass defense may make sustained passing gains harder'+(receiver?' for '+projected(receiver):'')+'.');
   else if(pass&&receiver)out.push(projected(receiver)+' is a relevant target if '+team+' needs to move the ball through the air.');
   if(!out.length&&pass)out.push(poss(team)+' passing efficiency and the opposing pass defense point to a competitive passing matchup.');
   const play=metric('playActionRate',side,0,1);if(out.length<2&&play&&play[0]>=.25)out.push(team+' frequently uses play action, a plausible way to keep the opposing defense uncertain.');
   const defender=defenders[side];if(defender)out.push(defender.name+' ('+defender.pressures+' recorded pressures, '+defender.sacks+' sacks) is another protection concern.');
   return out.join(' ');
  }
  const scorer=nameFor(side,['pts','fga','pra']),creator=nameFor(side,['ast']),rebounder=nameFor(side,['reb']),d=packet.basketballLineupContext,v=d?.sides?.[side],zones={rim:'at the rim',short:'from short range',mid:'from midrange',three:'from beyond the arc'};
  const z=d?.version==='basketball-lineup-context-v1'&&d.scope==='nba'&&String(d.gameId)===script.gameId&&Date.parse(d.kickoff)===Date.parse(script.kickoff)&&d.productionChanged===false&&scriptAt(d.observedAt,script,now)&&Date.parse(d.observedAt)<=Date.parse(packet.capturedAt)&&v?.teamId===script[side+'Id']&&v.opponentId===script[foe+'Id']?(v.shotMatchups||[]).filter(x=>zones[x.zone]&&[x.ownFgPct,x.opponentAllowedFgPct,x.ownAttemptShare].every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&x.ownGames>=3&&x.opponentGames>=3&&x.ownAttempts>=15&&x.opponentAttempts>=15).sort((a,b)=>b.ownAttemptShare-a.ownAttemptShare)[0]:null;
  if(z)out.push(team+' tends to attack '+zones[z.zone]+', where '+poss(opp)+' defense '+(z.opponentAllowedFgPct>=z.ownFgPct-.025?'offers a plausible scoring opening':'has allowed fewer conversions than '+team+' typically makes')+(scorer?'; '+scorer.name+' is a key contributor in the matched scoring projection':'')+'.');
  else {const e=metric('efg',side,0,1);if(e)out.push(poss(team)+' scoring prospects '+(e[1]>=e[0]-.015?'benefit from a comparatively permissive opposing shot defense':'face resistance from '+poss(opp)+' shot defense')+(scorer?', with '+scorer.name+' carrying a meaningful scoring expectation':'')+'.');}
  const pace=metric('pace',side,50,150);if(pace&&Math.abs(pace[0]-pace[1])>=5)out.push(opp+' may try to '+(pace[0]>pace[1]?'slow possessions and reduce transition opportunities':'push the tempo and create more possessions')+'; the contrast in pace matters for scoring volume.');
  if(creator)out.push(creator.name+' can help create looks'+(rebounder?' while '+rebounder.name+' contests the glass':'')+'.');
  return out.join(' ');
 }).filter(Boolean);
}
// A generated plan can only order existing, identity-bound sports statements.
// Exact score and fixture gating prevents a stale AI review from replacing a newer model.
function reviewedStory(script,review,now=Date.now()){
 const e=review?.evidence?.scriptReview,order=review?.analysis?.scriptOrder;
 if(!scriptMatches(script,e?.script)||e.script.awayId!==script.awayId||e.script.homeId!==script.homeId||e.script.gameId!==script.gameId||Date.parse(e.script.kickoff)!==Date.parse(script.kickoff)||e.policy!=='grounded-scenario-order-v1'||!['Gemini','Groq'].includes(review?.provider)||review.status!=='reviewed'||!scriptAt(review.reviewedAt,script,now)||!Array.isArray(e.facts)||!Array.isArray(order)||order.length<2||order.length>7||new Set(order).size!==order.length)return [];
 const by=new Map(e.facts.map(x=>[x.id,x]));
 if(by.size!==e.facts.length||order.some(id=>!by.has(id)||typeof by.get(id).text!=='string'||!by.get(id).text.trim()||by.get(id).text.length>650)||!['away','home'].every(side=>order.some(id=>by.get(id).side===side)))return [];
 return order.map(id=>by.get(id).text);
}
function scriptPlayerRows(script,board,now=Date.now()){
 if(!script||!board||!scriptMatches(board.scriptContext,script)||board.sport!==script.scope||String(board.gameId)!==script.gameId||board.awayId!==script.awayId||board.homeId!==script.homeId||Date.parse(board.kickoff)!==Date.parse(script.kickoff)||board.personnelVerified!==true||!scriptAt(board.capturedAt,script,now))return [];
 const finite=Number.isFinite,ids=[script.awayId,script.homeId],I=root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('./player-intelligence-v647.js'):null),rows=[];
 const add=(x,projected,form,history,source)=>{if(!validId(x?.playerId)||!ids.includes(String(x.teamId))||typeof x.name!=='string'||!x.name.trim()||!SCRIPT_METRICS[x.metric]||!Number.isInteger(history?.n)||history.n<5||history.n>40||!finite(history.mean)||history.mean<0||!finite(form?.mean)||form.mean<0||!Number.isInteger(form.n)||form.n<3||form.n>history.n)return;
  rows.push({playerId:String(x.playerId),teamId:String(x.teamId),name:x.name,metric:x.metric,label:SCRIPT_METRICS[x.metric],mean:history.mean,recent:form.mean,sample:history.n,recentSample:form.n,projected:finite(projected)&&projected>=0?projected:null,source})};
 if(board.scriptPlayerProfiles?.policy==='pregame-player-profile-v1'&&scriptMatches(board.scriptPlayerProfiles.script,script)&&board.scriptPlayerProfiles.capturedAt===board.capturedAt){
  for(const x of board.scriptPlayerProfiles.rows||[])if(x?.scriptMargin===(x.teamId===script.awayId?script.score.margin:-script.score.margin))add(x,x.projected,{n:x.recentSample,mean:x.recent},{n:x.sample,mean:x.mean},x.forecastKind==='qualified-role-production'?'qualified role model':'matchup model');
 }
 for(const x of [...(board.legs||[]),...(board.playerIntelligenceResearch||[])]){
  const v=x?.intelligence,w=v?.chronologicalForm?.windows;if(!v||v.sport!==script.scope||String(v.gameId)!==script.gameId||Date.parse(v.kickoff)!==Date.parse(script.kickoff)||String(v.playerId)!==String(x.playerId)||String(v.teamId)!==String(x.teamId)||v.metric!==x.metric||v.availabilityVerified!==true||v.roleStable!==true||!scriptAt(v.capturedAt,script,now)||Date.parse(v.capturedAt)>Date.parse(board.capturedAt)||!I?.probabilitySummaryValid(v))continue;
  const projected=v.contextVerified===true&&(board.legs?.includes(x)||x.evidenceType==='script-validation')?x.context?.projectedMean:null;
  add(x,projected,w?.[5]||w?.[3],{n:v.sample,mean:v.distribution?.mean},projected==null?'historical form':'matchup model');
 }
 const unique=new Map(),conflicting=new Set(),owners=new Map();
 for(const x of rows){const k=x.playerId+'|'+x.metric,identity=x.teamId+'|'+x.name;if(owners.has(x.playerId)&&owners.get(x.playerId)!==identity)conflicting.add(x.playerId);else owners.set(x.playerId,identity);const prev=unique.get(k);if(!prev||prev.projected==null&&x.projected!=null||prev.projected===x.projected&&x.sample>prev.sample)unique.set(k,x)}
 const categories=script.scope==='nfl'?[['passYds','passCmp','passAtt'],['rushYds','rushAtt'],['recYds','receptions','targets']]:[['pts','fga','pra'],['ast'],['reb'],['threeAtt','threes']];
 return ids.flatMap(id=>{const available=[...unique.values()].filter(x=>x.teamId===id&&!conflicting.has(x.playerId)),selected=[],players=new Set();
  for(const metrics of categories){const x=available.filter(x=>metrics.includes(x.metric)&&!players.has(x.playerId)).sort((a,b)=>Number(b.projected!=null)-Number(a.projected!=null)||metrics.indexOf(a.metric)-metrics.indexOf(b.metric)||b.mean-a.mean||b.sample-a.sample||a.playerId.localeCompare(b.playerId))[0];if(x){selected.push(x);players.add(x.playerId)}if(selected.length===3)break}
  return selected;
 });
}
// Capture compact means from the same evaluated player engine, apart from the
// stricter probability tiers. A player profile is not a qualified wager or probability.
function captureScriptPlayers(pool,script,now,forecastFor){
 if(!script||!['nfl','nba'].includes(script.scope)||!Number.isFinite(now)||now>=Date.parse(script.kickoff))return null;
 const rows=[],seen=new Set(),owners=new Map(),conflicts=new Set(),candidates=[];
 for(const p of pool||[]){
  const bind=playerIdentity({awayId:script.awayId,homeId:script.homeId},p?.playerId,p?.teamId);
  if(!bind||typeof p.name!=='string'||!p.name.trim()||String(p.gameId)!==script.gameId||Date.parse(p.date)!==Date.parse(script.kickoff))continue;
  const owner=bind.teamId+'|'+p.name.trim().replace(/\s+/g,' ').toLowerCase();
  if(owners.has(bind.playerId)&&owners.get(bind.playerId)!==owner)conflicts.add(bind.playerId);
  else owners.set(bind.playerId,owner);
  candidates.push({p,bind});
 }
 for(const {p,bind} of candidates){const k=bind.playerId+'|'+p.metric,team=bind.teamId,margin=team===script.awayId?script.score.margin:-script.score.margin;
  if(conflicts.has(bind.playerId)||seen.has(k)||p.matchupInputs?.margin!==margin||!SCRIPT_METRICS[p.metric]||!Number.isFinite(p.context?.projectedMean)||p.context.projectedMean<0)continue;
  const x=forecastFor(p),form=x?.chronologicalForm?.windows?.[5];if(!x?.availabilityVerified||!x.roleStable||!x.contextVerified||!Number.isInteger(x.sample)||x.sample<8||!form||!Number.isFinite(form.mean)||!Number.isFinite(x.distribution?.mean))continue;
  // Results supplied by the player model retain their binding and chronology;
  // legacy caller-bound callback records may omit metadata.
  if(x.playerId!=null&&cleanId(x.playerId)!==bind.playerId||x.teamId!=null&&cleanId(x.teamId)!==team||x.gameId!=null&&String(x.gameId)!==script.gameId||x.sport!=null&&x.sport!==script.scope||x.metric!=null&&x.metric!==p.metric||x.kickoff!=null&&Date.parse(x.kickoff)!==Date.parse(script.kickoff)||x.capturedAt!=null&&!scriptAt(x.capturedAt,script,now))continue;
  seen.add(k);rows.push({playerId:bind.playerId,teamId:team,name:p.name,metric:p.metric,mean:x.distribution.mean,recent:form.mean,sample:x.sample,recentSample:form.n,projected:p.context.projectedMean,scriptMargin:margin});
 }
 return {policy:'pregame-player-profile-v1',script,capturedAt:new Date(now).toISOString(),rows:[script.awayId,script.homeId].flatMap(id=>rows.filter(r=>r.teamId===id).slice(0,12))};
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
 const rows=provider.finalEvidence.filter(r=>r&&(r.scope===scope||scope==='nba'&&r.scope==null)&&String(r.eventId)===String(e.id));
 if(rows.length!==1)continue;
 const r=rows[0],seen=Date.parse(r.observedAt),scores=[r.awayScore,r.homeScore];
 // Older reports must also satisfy one-to-one source-to-fixture identity.
 if(Date.parse(r.kickoff)!==kick||r.awayId!==String(a.team.id)||r.homeId!==String(h.team.id)||!r.providerGameId||provider.finalEvidence.filter(x=>x&&String(x.providerGameId)===String(r.providerGameId)).length!==1||!Number.isFinite(seen)||seen<kick||seen>now||now-seen>6*3600000||!scores.every(x=>Number.isSafeInteger(x)&&x>=0)||!scope.startsWith('soccer:')&&scores[0]===scores[1])continue;
 const actual=[a.score,h.score].map(x=>typeof x==='number'?x:typeof x==='string'&&/^\d{1,4}$/.test(x)?Number(x):null);
 if(!actual.every(x=>Number.isSafeInteger(x)&&x>=0))continue;
 if(actual[0]!==scores[0]||actual[1]!==scores[1])return 'conflict';verified=true;
 }
 return verified?'verified':'unknown';
}
function nbaHistoryCheck(report,e,now=Date.now()){return independentHistoryCheck(report,e,'nba',now)}
const api={SCRIPT_VERSION,scoreScript,scriptMatches,schemeScript,scenarioStory,scriptDefenders,reviewedStory,scriptPlayerRows,captureScriptPlayers,tennisScript,nbaHistoryCheck,independentHistoryCheck,ANALYSIS_REVISION,currentAnalysis,actualScope,eligible,forBoard,validId,identity,fixtureKey,sameFixture,playerIdentity,suppliedProvenance,checkpoint,boardCandidates,frozen,fromBoards,archiveRows,resolve,presentation,tennisEntry,boxingEntry,comparisons};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyProductionForecast=api;
})(typeof window!=='undefined'?window:globalThis);
