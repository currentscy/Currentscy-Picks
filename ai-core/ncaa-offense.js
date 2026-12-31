/* NCAA offense phase 1: verified shared football efficiency, bounded live integration. */
(function(root){'use strict';
const VERSION='ncaa-offense-phase1-v1',QB_VERSION='ncaa-offense-phase2-v1',RB_VERSION='ncaa-offense-phase3-v1',SDV_VERSION='ncaa-sdv-efficiency-v1',CFBD_VERSION='ncaa-cfbd-efficiency-v1',finite=Number.isFinite,ts=Date.parse,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),T=()=>root.CurrentscyTacticalIntelligence||(typeof require==='function'?require('./tactical-intelligence.js'):null);
function sides(g){const c=g?.competitors||[],a=c.find(x=>x.homeAway==='away')?.team,h=c.find(x=>x.homeAway==='home')?.team;return c.length===2&&a?.id&&h?.id&&String(a.id)!==String(h.id)?[{id:String(a.id),side:'away',name:a.displayName},{id:String(h.id),side:'home',name:h.displayName}]:null}
const season=t=>new Date(t).getUTCFullYear()-(new Date(t).getUTCMonth()<7?1:0);
function historical(g,summary,now=Date.now(),official=null){const s=sides(g),k=ts(g?.date);if(!s||!g.id||!finite(k)||!finite(now)||k>=now)return null;const x={scope:'ncaa',gameId:String(g.id),eventId:String(g.id),kickoff:g.date,sides:s},t=T(),verified=t?.identity(x,summary,true);if(!verified||!s.every(y=>{const a=g.competitors.find(c=>String(c.team?.id)===y.id),b=verified.competitors.find(c=>String(c.team?.id)===y.id);return a?.score!=null&&b?.score!=null&&String(a.score).trim()!==''&&String(b.score).trim()!==''&&Number.isInteger(+a.score)&&+a.score>=0&&+a.score===+b.score}))return null;
 if(!s.every(y=>summary.boxscore?.teams?.filter(z=>String(z.team?.id)===y.id).length===1))return null;
 const row=t.historical(x,summary,now);if(!row)return null;
 const officialGame=officialEvidence(g,official,now);const runners=Object.fromEntries(s.map(y=>[y.id,rushingBox(summary,y.id)]));let verifiedRoles=0;for(const y of s){const box=runners[y.id],v=officialGame?.sides?.[y.side];if(!box||!v)continue;for(const back of box.backs){const matches=v.runners?.filter(x=>x.nameKey===norm(back.name)&&x.carries===back.carries&&x.yards===back.yards)||[];if(matches.length===1&&['RB','FB'].includes(matches[0].position)){back.role='position_verified';back.officialRole=true;verifiedRoles++;}}}
 return {...row,official:officialGame?{contestId:officialGame.contestId,verifiedRoles,thirdDown:Object.fromEntries(s.flatMap(y=>{const v=officialGame.sides[y.side]?.stats?.third;return validCount(v)?[[y.id,v]]:[]})),observedAt:official.generatedAt,credit:official.credit}:null,scores:Object.fromEntries(s.map(y=>[y.id,+g.competitors.find(c=>String(c.team?.id)===y.id).score])),quarterbacks:Object.fromEntries(s.map(y=>[y.id,passingBox(summary,y.id,row.values[y.id])])),receivingRoles:Object.fromEntries(s.map(y=>[y.id,receivingRoles(summary,y.id)])),runners};
}
// Only explicit athlete IDs and labeled passing box-score columns. No name matching,
 // inferred pressure splits, or substitution of missing values with zero.
const norm=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const receiverRole=x=>({wr:'WR',widereceiver:'WR',te:'TE',tightend:'TE',rb:'OTHER',runningback:'OTHER',fb:'OTHER',fullback:'OTHER',hb:'OTHER',halfback:'OTHER',qb:'OTHER',quarterback:'OTHER'}[norm(x)]||null);
// ESPN same-game athlete identity, with explicit roster/box position only.
function receivingRoles(summary,id){
 const map={},bad=new Set(),add=(pid,pos)=>{const role=receiverRole(pos);if(!pid||!role)return;if(map[pid]&&map[pid]!==role)bad.add(pid);else map[pid]=role};
 const groups=(summary?.boxscore?.players||[]).filter(x=>String(x.team?.id)===String(id));
 if(groups.length===1)for(const section of groups[0].statistics||[])if(norm(section.name||section.displayName)==='receiving')for(const row of section.athletes||[])if(!row.didNotPlay&&!row.dnp&&!row.inactive)add(String(row.athlete?.id||''),row.athlete?.position?.abbreviation||row.athlete?.position?.name);
 for(const group of (summary?.rosters||[]).filter(x=>String(x.team?.id)===String(id)))for(const row of group.roster||[])add(String(row.athlete?.id||''),row.position?.abbreviation||row.athlete?.position?.abbreviation||row.position?.name);
 for(const id of bad)map[id]='CONFLICT';return map;
}
function integer(x){return /^\d+$/.test(String(x??'').trim())&&Number.isSafeInteger(+x)?+x:null}
function officialEvidence(g,snapshot,now){
 const k=ts(g?.date),at=ts(snapshot?.generatedAt),s=sides(g);
 if(!s||snapshot?.version!=='ncaa-official-stats-v1'||snapshot.season!==season(k)||!finite(at)||at>now||now-at>7*86400000||k>=at)return null;
 const match=x=>{if(!x||!/^\d{4}-\d{2}-\d{2}$/.test(x.date||'')||Math.abs(ts(x.date+'T12:00:00Z')-k)>36*3600000||x.espnGameId&&String(x.espnGameId)!==String(g.id))return false;
 for(const y of s){const v=x.sides?.[y.side],c=g.competitors.find(c=>String(c.team?.id)===y.id),names=[c?.team?.school,c?.team?.location,c?.team?.displayName,c?.team?.shortDisplayName].map(norm).filter(Boolean);if(!v||!names.includes(norm(v.name))||v.score!==+c.score)return false;}
 return !x.sides.away.ncaaTeamId||!x.sides.home.ncaaTeamId||x.sides.away.ncaaTeamId!==x.sides.home.ncaaTeamId;};
 const direct=snapshot.games?.[String(g.id)];if(direct)return match(direct)?direct:null;
 // No fuzzy team-name matching or guessed event IDs: only unique same-day
 // exact two-sided school aliases and final scores for unmapped NCAA contests.
 const matches=Object.entries(snapshot.games||{}).filter(([key,x])=>key.startsWith('ncaa:')&&match(x));return matches.length===1?matches[0][1]:null;
}
function passingBox(summary,id,teamValues={}){
 const groups=(summary?.boxscore?.players||[]).filter(x=>String(x.team?.id)===String(id));if(groups.length!==1)return null;
 const sections=(groups[0].statistics||[]).filter(x=>norm(x.name||x.displayName)==='passing');if(sections.length!==1)return null;
 const section=sections[0],labels=section.keys?.length?section.keys:section.labels||[],rows=[],ids=new Set();
 for(const r of section.athletes||[]){if(r.didNotPlay===true||r.dnp===true||r.inactive===true)continue;const a=r.athlete||{},pid=String(a.id||'');if(!pid||ids.has(pid)||!Array.isArray(r.stats))return null;ids.add(pid);
  const v={id:pid,name:a.displayName||a.fullName||pid,position:norm(a.position?.abbreviation||a.position?.name)};
  for(let i=0;i<r.stats.length;i++){const k=norm(labels[i]),z=r.stats[i],n=integer(z);
   if(['catt','cmpatt','compatt','completionsattempts','completionspassingattempts'].includes(k)){const m=String(z).trim().match(/^(\d+)\s*\/\s*(\d+)$/);if(m){v.cmp=+m[1];v.att=+m[2];}}
   else if(['cmp','comp','completions','passingcompletions'].includes(k))v.cmp=n;
   else if(['att','attempts','passingattempts','passatt'].includes(k))v.att=n;
   else if(['yds','yards','passingyards','passyds','passyards'].includes(k))v.yards=n;
   else if(['td','tds','touchdowns','passingtouchdowns','passtd'].includes(k))v.td=n;
   else if(['int','ints','interceptions','passinginterceptions'].includes(k))v.int=n;
   else if(['sacks','sack','sackstaken','sacks-yardslost','sacksyardslost'].map(norm).includes(k)){const m=String(z).trim().match(/^(\d+)(?:-\d+)?$/);v.sacks=m?+m[1]:null;}
  }
  if(!Number.isInteger(v.att)||v.att<0||v.att>100)return null;if(v.att===0)continue;
  if(!Number.isInteger(v.cmp)||v.cmp<0||v.cmp>v.att||!Number.isInteger(v.yards)||v.yards>1500)return null;
  if(v.int!=null&&v.int>v.att-v.cmp)v.int=null;if(v.td!=null&&v.td>v.cmp)v.td=null;
  rows.push(v);
 }
 if(!rows.length)return null;const total=rows.reduce((n,x)=>n+x.att,0);if(total<1||total>100)return null;
 const ranked=rows.sort((a,b)=>b.att-a.att||a.id.localeCompare(b.id)),q=ranked[0];
 if(q.att<10||q.att/total<.70||ranked[1]?.att===q.att||q.position&&!['qb','quarterback'].includes(q.position))return {total,primary:null};
 // Team sacks are NOT attributed to a particular passer.
 return {total,teamYards:rows.reduce((n,x)=>n+x.yards,0),primary:{...q,share:q.att/total},teamSacks:Number.isInteger(teamValues.sacks)&&teamValues.sacks>=0?teamValues.sacks:null};
}
function qbProfile(id,history){
 const rows=history.filter(x=>x.ids?.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,5);
 const sample=rows.map(x=>({gameId:x.id,...x.quarterbacks?.[id]})),q=sample[0]?.primary;
 if(!q||sample[1]?.primary?.id!==q.id)return {eligible:false,reason:'Recent primary passer continuity not verified',games:sample.length};
 const same=sample.filter(x=>x.primary?.id===q.id),recent=same.slice(0,2),prior=same.slice(2);
 if(prior.length<1||recent.reduce((n,x)=>n+x.primary.att,0)<30||prior.reduce((n,x)=>n+x.primary.att,0)<(prior.length===1?20:30))return {eligible:false,reason:'Insufficient same-passer current-season comparison',playerId:q.id,games:same.length};
 const sum=(xs,k)=>xs.reduce((n,x)=>n+x.primary[k],0),rate=(xs,k)=>xs.every(x=>finite(x.primary[k]))?sum(xs,k)/sum(xs,'att'):null,teamRate=xs=>xs.reduce((n,x)=>n+x.teamYards,0)/xs.reduce((n,x)=>n+x.total,0);
 const terms=[],add=(key,a,b,scale,sign=1)=>{if(finite(a)&&finite(b))terms.push({key,recent:a,prior:b,edge:clamp((a-b)*sign/scale,-1,1)})};
 // Remove the same-game team passing trend from QB yards/attempt; the Phase 1
 // team efficiency vote has already used passing production.
 const a=rate(recent,'yards'),b=rate(prior,'yards'),teamRecent=teamRate(recent),teamPrior=teamRate(prior);
 if([a,b,teamRecent,teamPrior].every(finite))terms.push({key:'passingEfficiencyResidual',recent:a,prior:b,teamRecent,teamPrior,edge:clamp(((a-b)-(teamRecent-teamPrior))/3,-1,1)});
 add('completionRate',rate(recent,'cmp'),rate(prior,'cmp'),.15);
 add('interceptionRate',rate(recent,'int'),rate(prior,'int'),.06,-1);
 // Sack avoidance is a protection/execution proxy, not performance under pressure.
 const sackRate=xs=>xs.every(x=>finite(x.primary.sacks))?sum(xs,'sacks')/(sum(xs,'att')+sum(xs,'sacks')):null;
 add('individualSackRate',sackRate(recent),sackRate(prior),.10,-1);
 const teamSack=xs=>xs.every(x=>finite(x.teamSacks))?xs.reduce((n,x)=>n+x.teamSacks,0)/xs.reduce((n,x)=>n+x.total+x.teamSacks,0):null;
 const protection={recent:teamSack(recent),prior:teamSack(prior),scope:'Team sacks per attempt-plus-sack; not individual pressure attribution'};
 const reliability=(same.length/(same.length+5))*(Math.min(...recent.map(x=>x.primary.share)))*.65*(prior.length===1?.35:1); // starter/availability unconfirmed
 // One fixed QB budget: correlated accuracy and efficiency share a suballocation.
 const by=k=>terms.find(x=>x.key===k)?.edge||0,edge=.20*by('passingEfficiencyResidual')+.30*by('completionRate')+.35*by('interceptionRate')+.15*by('individualSackRate');
 return {eligible:terms.some(x=>x.key!=='passingEfficiencyResidual'),playerId:q.id,name:q.name,role:'Recent primary passer; current starter and injury availability not confirmed',games:same.length,sampleTier:prior.length===1?'limited_same_passer':'standard_same_passer',recentGames:recent.map(x=>x.gameId),priorGames:prior.map(x=>x.gameId),attempts:[sum(recent,'att'),sum(prior,'att')],terms,protection,reliability,edge,passingTdRate:{recent:rate(recent,'td'),prior:rate(prior,'td')},limitations:['Exact pressure splits, throw timing, coverage reads and scramble attribution unavailable from this feed']};
}
function quarterback(g,history,now,feedback){
 const s=sides(g),away=qbProfile(s[0].id,history),home=qbProfile(s[1].id,history),I=root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('./player-intelligence-v647.js'):null);
 for(const [i,q] of [away,home].entries()){if(!q.playerId)continue;const id=s[i].id,rows=history.flatMap(x=>{const r=x.quarterbacks?.[id]?.primary;return r?.id===q.playerId?[{gameId:x.id,date:x.kickoff,passAtt:r.att}]:[]});const role=I?.roleProfile({sport:'ncaa',gameId:g.id,kickoff:g.date,now,teamId:id,playerId:q.playerId,position:'QB',metric:'passAtt',rows});if(role?.sample)q.roleEvidence=role}
 const eligible=away.eligible||home.eligible,coverage=away.eligible&&home.eligible?'paired':eligible?'one_side':'unavailable';
 const x=feedback?.quarterback,valid=feedback?.version==='ncaa-qb-feedback-v1'&&finite(ts(feedback.generatedAt))&&ts(feedback.generatedAt)<=now&&now-ts(feedback.generatedAt)<=7*86400000&&x&&Number.isInteger(x.games)&&x.games>0&&finite(x.weight)&&x.weight>=.75&&x.weight<=1.25&&finite(ts(x.latestResultAt))&&ts(x.latestResultAt)<=ts(feedback.generatedAt);
 const weight=valid?x.weight:1,sideEdge=x=>x.eligible?x.edge*x.reliability:0,adjustment=eligible?clamp((sideEdge(away)-sideEdge(home))*.25*weight*(coverage==='one_side'?.5:1),-.25,.25):0;
 return {policy:QB_VERSION,eligible,coverage,active:eligible&&Math.abs(adjustment)>1e-9,away,home,adjustment,weight,feedbackGames:valid?x.games:0,feedbackResultAt:valid?x.latestResultAt:null,source:'Identity-checked ESPN final college passing box scores from shared summary cache'};
}
// Labeled box-score rushing and receiving columns; unknown positions are explicitly
// workload proxies, never confirmed running backs. Exclude all observed passers.
function rushingBox(summary,id){
 const groups=(summary?.boxscore?.players||[]).filter(x=>String(x.team?.id)===String(id));if(groups.length!==1)return null;
 const sections=groups[0].statistics||[],rushing=sections.filter(x=>norm(x.name||x.displayName)==='rushing'),passing=sections.filter(x=>norm(x.name||x.displayName)==='passing');
 if(rushing.length!==1||passing.length!==1)return null;
 const passers=new Set((passing[0].athletes||[]).map(x=>String(x.athlete?.id||'')).filter(Boolean));
 if(!passers.size)return null;
 const positionMap=new Map(),conflicts=new Set();
 for(const a of (summary.rosters||[]).filter(x=>String(x.team?.id)===String(id)).flatMap(x=>x.roster||[])){const pid=String(a.athlete?.id||''),pos=norm(a.position?.abbreviation||a.athlete?.position?.abbreviation||a.position?.name);if(!pid||!pos)continue;if(positionMap.has(pid)&&positionMap.get(pid)!==pos)conflicts.add(pid);else positionMap.set(pid,pos);}
 const signed=x=>/^-?\d+$/.test(String(x??'').trim())&&Number.isSafeInteger(+x)?+x:null;
 const read=(section,kind)=>{const labels=section.keys?.length?section.keys:section.labels||[],out=[],seen=new Set();for(const row of section.athletes||[]){if(row.didNotPlay===true||row.dnp===true||row.inactive===true)continue;const a=row.athlete||{},pid=String(a.id||'');if(!pid||seen.has(pid)||!Array.isArray(row.stats))return null;seen.add(pid);const boxPos=norm(a.position?.abbreviation||a.position?.name),rosterPos=positionMap.get(pid),position=conflicts.has(pid)||boxPos&&rosterPos&&boxPos!==rosterPos?'conflicting':boxPos||rosterPos||'',v={id:pid,name:a.displayName||a.fullName||pid,position};
 for(let i=0;i<row.stats.length;i++){const k=norm(labels[i]),z=row.stats[i];if(kind==='rush'&&['car','carries','rushingattempts','rushatt','att','attempts'].includes(k))v.carries=integer(z);
 else if(kind==='rec'&&['rec','receptions','catches'].includes(k))v.receptions=integer(z);
 else if(['yds','yards',kind==='rush'?'rushingyards':'receivingyards',kind==='rush'?'rushyds':'recyds'].includes(k))v.yards=signed(z);
 else if(kind==='rush'&&['td','tds','touchdowns','rushingtouchdowns'].includes(k))v.td=integer(z);
 else if(kind==='rec'&&['tgt','tgts','targets','receivingtargets'].includes(k))v.targets=integer(z);}
 const count=kind==='rush'?v.carries:v.receptions;if(!Number.isInteger(count)||count>100||!Number.isInteger(v.yards)||Math.abs(v.yards)>1000)return null;out.push(v);}return out;};
 const rows=read(rushing[0],'rush');if(!rows?.length)return null;
 const total=rows.reduce((n,x)=>n+x.carries,0),yards=rows.reduce((n,x)=>n+x.yards,0);if(total<1||total>100)return null;
 const receivers=sections.filter(x=>norm(x.name||x.displayName)==='receiving'),rec=receivers.length===1?read(receivers[0],'rec'):null;
 const candidates=rows.filter(x=>x.carries>0&&!passers.has(x.id)&&(['rb','hb','fb','runningback','halfback','fullback'].includes(x.position)||!x.position&&x.carries/total>=.35));
 const backs=candidates.map(x=>({...x,role:x.position?'position_verified':'non_passer_rushing_role_proxy',share:x.carries/total,receiving:rec?rec.find(y=>y.id===x.id)||null:null}));
 return {total,yards,backs,receivingAvailable:!!rec};
}
function rbProfile(id,history){
 const rows=history.filter(x=>x.ids?.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,5),sample=rows.map(x=>({gameId:x.id,...x.runners?.[id]}));
 if(!sample[0]?.backs||!sample[1]?.backs)return {eligible:false,reason:'Recent verified rushing rows unavailable',games:sample.length};
 // Include committee backs with stable roles; fixed suballocation by recent carries.
 const candidates=sample[0].backs.filter(x=>x.carries>=6&&sample[1].backs.some(y=>y.id===x.id&&y.carries>=6)).sort((a,b)=>b.carries-a.carries).slice(0,3),players=[];
 for(const candidate of candidates){const same=sample.flatMap(x=>{const p=x.backs?.find(y=>y.id===candidate.id&&y.role===candidate.role);return p?[{...x,player:p}]:[]}),recent=same.slice(0,2),prior=same.slice(2);
 if(recent.length!==2||recent[0].gameId!==sample[0].gameId||recent[1].gameId!==sample[1].gameId||prior.length<1)continue;
 const sum=(xs,k)=>xs.reduce((n,x)=>n+x.player[k],0),rc=sum(recent,'carries'),pc=sum(prior,'carries');if(rc<15||pc<(prior.length===1?10:15))continue;
 const rate=xs=>sum(xs,'yards')/sum(xs,'carries'),teamRate=xs=>xs.reduce((n,x)=>n+x.yards,0)/xs.reduce((n,x)=>n+x.total,0),share=xs=>sum(xs,'carries')/xs.reduce((n,x)=>n+x.total,0);
 const recentYpc=rate(recent),priorYpc=rate(prior),teamRecent=teamRate(recent),teamPrior=teamRate(prior),residual=clamp(((recentYpc-priorYpc)-(teamRecent-teamPrior))/3,-1,1);
 const sr=share(recent),sp=share(prior),workload=clamp((sr-sp)/.25,-1,1);
 // Workload alone does not create an advantage: it scales the relative efficiency signal.
 const edge=clamp(residual*(.8+.2*workload),-1,1),reliability=same.length/(same.length+5)*.65*(prior.length===1?.35:1)*(candidate.role==='position_verified'?1:.5);
 const receiving=xs=>xs.every(x=>x.player.receiving)?{receptions:xs.reduce((n,x)=>n+x.player.receiving.receptions,0),yards:xs.reduce((n,x)=>n+x.player.receiving.yards,0),targets:xs.every(x=>finite(x.player.receiving.targets))?xs.reduce((n,x)=>n+x.player.receiving.targets,0):null}:null;
 players.push({playerId:candidate.id,name:candidate.name,role:candidate.role,games:same.length,recentGames:recent.map(x=>x.gameId),priorGames:prior.map(x=>x.gameId),carries:[rc,pc],yardsPerCarry:[recentYpc,priorYpc],teamYardsPerCarry:[teamRecent,teamPrior],carryShare:[sr,sp],workloadChange:workload,efficiencyResidual:residual,receiving:{recent:receiving(recent),prior:receiving(prior)},reliability,edge});
 }
 if(!players.length)return {eligible:false,reason:'No consistent runner with adequate same-team carry samples',games:sample.length};
 const total=players.reduce((n,x)=>n+x.carries[0],0),edge=players.reduce((n,x)=>n+x.edge*x.reliability*x.carries[0]/total,0);
 return {eligible:true,players,edge,scope:'Observed rushing roles, not current starters or injury confirmation; receiving usage descriptive',limitations:['No verified yards before/after contact, missed tackles, route assignments, blocking attribution or exact designed-QB-run splits']};
}
function runningBack(g,history,now,feedback){
 const s=sides(g),away=rbProfile(s[0].id,history),home=rbProfile(s[1].id,history),I=root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('./player-intelligence-v647.js'):null);
 for(const [i,side] of [away,home].entries())for(const q of side.players||[]){const id=s[i].id,rows=history.flatMap(x=>{const r=x.runners?.[id]?.backs?.filter(b=>b.id===q.playerId)||[];return r.length===1?[{gameId:x.id,date:x.kickoff,rushAtt:r[0].carries,targets:r[0].receiving?.targets}]:[]});const role=I?.roleProfile({sport:'ncaa',gameId:g.id,kickoff:g.date,now,teamId:id,playerId:q.playerId,position:'RB',metric:'rushAtt',rows,secondary:['targets']});if(role?.sample)q.roleEvidence=role}
 const eligible=away.eligible||home.eligible,coverage=away.eligible&&home.eligible?'paired':eligible?'one_side':'unavailable',x=feedback?.runningBack;
 const valid=feedback?.version==='ncaa-qb-feedback-v1'&&finite(ts(feedback.generatedAt))&&ts(feedback.generatedAt)<=now&&now-ts(feedback.generatedAt)<=7*86400000&&x&&Number.isInteger(x.games)&&x.games>0&&finite(x.weight)&&x.weight>=.75&&x.weight<=1.25&&finite(ts(x.latestResultAt))&&ts(x.latestResultAt)<=ts(feedback.generatedAt);
 const weight=valid?x.weight:1,adjustment=eligible?clamp(((away.eligible?away.edge:0)-(home.eligible?home.edge:0))*.25*weight*(coverage==='one_side'?.5:1),-.25,.25):0;
 return {policy:RB_VERSION,eligible,coverage,active:eligible&&Math.abs(adjustment)>1e-9,away,home,adjustment,weight,feedbackGames:valid?x.games:0,feedbackResultAt:valid?x.latestResultAt:null,source:'Identity-checked ESPN final college rushing/receiving box scores from shared cache'};
}
// Separate denominators and paired minimum samples; never treat missing stats as zero.
function validCount(v){return Array.isArray(v)&&v.length===2&&v.every(Number.isInteger)&&v[0]>=0&&v[1]>0&&v[1]<=50&&v[0]<=v[1]}
function pairedRate(rows,key,den,min,limit=1){
 const valid=x=>Number.isInteger(x?.[den])&&x[den]>0&&x[den]<=x.n&&finite(x[key])&&Math.abs(x[key])<=limit*x[den]&&(limit!==1||Number.isInteger(x[key])&&x[key]>=0);
 const xs=rows.filter(r=>valid(r.a)&&valid(r.b));if(xs.length<3)return null;
 const sum=(z,k)=>xs.reduce((n,r)=>n+r[z][k],0),a=sum('a',den),b=sum('b',den);
 return Math.min(a,b)>=min?{for:sum('a',key)/a,against:sum('b',key)/b,games:xs.length,sample:[a,b]}:null;
}
function officialThird(g,history,now){
 const s=sides(g),side=id=>{const xs=history.filter(r=>r.ids.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,5).filter(r=>finite(ts(r.official?.observedAt))&&ts(r.official.observedAt)<=now&&now-ts(r.official.observedAt)<=7*86400000&&ts(r.official.observedAt)>ts(r.kickoff)).map(r=>({a:r.official.thirdDown?.[id],b:r.official.thirdDown?.[r.ids.find(k=>k!==id)]})).filter(r=>validCount(r.a)&&validCount(r.b));
 if(xs.length<3)return null;const sum=(k,i)=>xs.reduce((n,r)=>n+r[k][i],0),a=sum('a',1),b=sum('b',1);return Math.min(a,b)>=25?{for:sum('a',0)/a,against:sum('b',0)/b,games:xs.length,sample:[a,b]}:null};
 const away=side(s[0].id),home=side(s[1].id);return away&&home?{eligible:true,away,home,edge:clamp(((away.for+home.against)-(home.for+away.against))/.25,-1,1),definition:'Actual NCAA-origin third-down conversions'}:{eligible:false,away,home};
}
// Stable observed target recipients, not WR1/WR2, routes, or starting status.
function targetResidual(rows,role=null){
 const xs=rows.filter(r=>{const x=r.a,p=Object.values(x.players||{}),total=p.reduce((n,y)=>n+(Number.isInteger(y.targetN)&&y.targetN>=0?y.targetN:0),0);return Number.isInteger(x.passN)&&x.passN>=15&&x.passN<=x.n&&finite(x.passEpa)&&Math.abs(x.passEpa)<=15*x.passN&&total>=.5*x.passN&&total<=x.passN;});
 if(xs.length<3||xs[0]!==rows[0]||xs[1]!==rows[1])return null;
 const player=(r,id)=>r.a.players?.[id],valid=(r,id)=>{const p=player(r,id),a=receiverRole(p?.position),b=r.roles?.[id];if(role&&(b==='CONFLICT'||a&&b&&a!==b||(a||b)!==role))return false;return p&&Number.isInteger(p.targetN)&&p.targetN>=(role==='TE'?2:3)&&p.targetN<=r.a.passN&&finite(p.epaTarget)&&Math.abs(p.epaTarget)<=15*p.targetN};
 const ids=Object.keys(xs[0].a.players||{}).filter(id=>valid(xs[0],id)&&valid(xs[1],id)).sort((a,b)=>player(xs[0],b).targetN-player(xs[0],a).targetN).slice(0,2),out=[];
 for(const id of ids){const same=xs.filter(r=>valid(r,id)),recent=same.slice(0,2),prior=same.slice(2);if(!prior.length)continue;
 const n=rs=>rs.reduce((v,r)=>v+player(r,id).targetN,0),epa=rs=>rs.reduce((v,r)=>v+player(r,id).epaTarget,0)/n(rs),team=rs=>rs.reduce((v,r)=>v+r.a.passEpa,0)/rs.reduce((v,r)=>v+r.a.passN,0);
 const a=n(recent),b=n(prior);if(a<(role==='TE'?6:10)||b<(role==='TE'?4:8))continue;const share=rs=>n(rs)/rs.reduce((v,r)=>v+r.a.passN,0),recentShare=share(recent),priorShare=share(prior),residual=clamp(((epa(recent)-epa(prior))-(team(recent)-team(prior)))/1.5,-1,1);out.push({playerId:id,role:role||'unclassified_target',recentTargets:a,priorTargets:b,games:same.length,recentShare,priorShare,efficiencyResidual:residual,edge:residual*(role?(.8+.2*clamp((recentShare-priorShare)/.20,-1,1))*Math.min(1,Math.min(a,b)/8):1)*same.length/(same.length+5)*(prior.length===1?.5:1)});}
 if(!out.length)return null;return {edge:out.reduce((n,p)=>n+p.edge*p.recentTargets,0)/out.reduce((n,p)=>n+p.recentTargets,0),players:out,definition:role?'Verified '+role+' same-player target EPA residual; workload share scales efficiency, not another vote':'Observed target EPA trend residual; not route or positional attribution'};
}
// Observed context mix, not play design or route tracking. Estimate how a change
// in the recent mix of pass opportunities affects efficiency against this front.
function passingContext(rows,on,off){
 const cell=(r,z)=>{const t=r[z],a=t.passContexts?.[on],b=t.passContexts?.[off],ok=v=>v&&Number.isInteger(v.n)&&v.n>=0&&v.n<=t.n&&Number.isInteger(v.passN)&&v.passN>=0&&v.passN<=v.n&&finite(v.passEpa)&&Math.abs(v.passEpa)<=15*v.passN;
 if(!ok(a)||!ok(b)||!Number.isInteger(t.passN)||t.passN<1||a.n+b.n>t.n||a.passN+b.passN>t.passN||a.passN+b.passN<.8*t.passN)return null;return {a,b,total:t.passN};};
 const xs=rows.map(r=>({own:cell(r,'a'),opp:cell(r,'b')})).filter(r=>r.own&&r.opp);
 if(xs.length<3||!cell(rows[0],'a')||!cell(rows[0],'b')||!cell(rows[1],'a')||!cell(rows[1],'b'))return null;
 const sum=(rs,z,k,f)=>rs.reduce((n,r)=>n+r[z][k][f],0),cnt=(rs,z,k)=>sum(rs,z,k,'passN'),total=(rs,z)=>cnt(rs,z,'a')+cnt(rs,z,'b'),recent=xs.slice(0,2),prior=xs.slice(2);
 if(Math.min(total(recent,'own'),total(prior,'own'))<25||Math.min(...['own','opp'].flatMap(z=>['a','b'].map(k=>cnt(xs,z,k))))<12)return null;
 const rate=(z,k)=>sum(xs,z,k,'passEpa')/cnt(xs,z,k),baseline=cnt(xs,'own','a')/total(xs,'own'),latest=cnt(recent,'own','a')/total(recent,'own'),coverage=total(xs,'own')/xs.reduce((n,r)=>n+r.own.total,0),reliability=Math.min(cnt(xs,'own','a'),cnt(xs,'own','b'),cnt(xs,'opp','a'),cnt(xs,'opp','b'))/(Math.min(cnt(xs,'own','a'),cnt(xs,'own','b'),cnt(xs,'opp','a'),cnt(xs,'opp','b'))+40)*coverage;
 return {games:xs.length,baselineMix:baseline,recentMix:latest,mixChange:latest-baseline,ownContrast:rate('own','a')-rate('own','b'),allowedContrast:rate('opp','a')-rate('opp','b'),reliability,sample:[cnt(xs,'own','a'),cnt(xs,'own','b'),cnt(xs,'opp','a'),cnt(xs,'opp','b')],coverage};
}
// Match score-state cells within games. No attribution to individual coaches.
function scoreStateProfile(rows,state){
 const cell=(r,z,k)=>{const t=r[z],v=t.scoreStates?.[k];return v&&Number.isInteger(v.n)&&v.n>=1&&v.n<=t.n&&Number.isInteger(v.passN)&&Number.isInteger(v.rushN)&&v.passN>=0&&v.rushN>=0&&v.passN+v.rushN===v.n&&[v.epa,v.passEpa,v.rushEpa].every(finite)&&Math.abs(v.epa)<=15*v.n&&Math.abs(v.passEpa)<=15*v.passN&&Math.abs(v.rushEpa)<=15*v.rushN&&Math.abs(v.epa-v.passEpa-v.rushEpa)<.001?v:null;};
 const pair=(z,k)=>{
 const xs=rows.map(r=>({a:cell(r,z,'earlyClose'),b:cell(r,z,k)})).filter(r=>r.a&&r.b);
 if(xs.length<2||rows.length<3)return null;
 const sum=(z,k)=>xs.reduce((n,r)=>n+r[z][k],0),counts=['a','b'].map(z=>sum(z,'n')),min=Math.min(...counts);
 if(min<30)return null;
 // Two-game tier requires the same 30-play cells, but is heavily shrunk.
 const reliability=min/(min+60)*(xs.length===2?.35:1),rate=(z,k,d)=>sum(z,k)/sum(z,d);
 if(k==='thirdClose')return {games:xs.length,counts,reliability,change:rate('b','epa','n')-rate('a','epa','n')};
 if(Math.min(sum('a','passN'),sum('a','rushN'))<12)return null;
 return {games:xs.length,counts,reliability,baselinePass:rate('a','passN','n'),conditionedPass:rate('b','passN','n'),contrast:rate('a','passEpa','passN')-rate('a','rushEpa','rushN')};};
 const opposite=state==='earlyLead'?'earlyTrail':state==='earlyTrail'?'earlyLead':state,own=pair('a',state),allowed=pair('b',opposite);
 return own?{own,allowed,definition:state==='thirdClose'?'First half versus third quarter, matched close-state cells within each game':'Observed first-half score-state mix, matched cells within each game'}:null;
}
// Actual early close-score play mix avoids treating late desperation passing
// as an offensive identity. Shrink towards a balanced prior and only use
// fully partitioned, current-game matched play counts.
function neutralPassMix(rows){
 const xs=rows.flatMap(r=>{const a=r.a,v=a.scoreStates?.earlyClose;if(!v||!Number.isInteger(v.n)||v.n<8||v.n>a.n||!Number.isInteger(v.passN)||!Number.isInteger(v.rushN)||v.passN<0||v.rushN<0||v.passN+v.rushN!==v.n||!Number.isInteger(a.passN)||!Number.isInteger(a.rushN)||v.passN>a.passN||v.rushN>a.rushN)return [];return [{id:r.id,n:v.n,passes:v.passN}];});
 if(xs.length<3||xs[0].id!==rows[0]?.id||xs[1].id!==rows[1]?.id)return null;
 const count=a=>a.reduce((n,r)=>n+r.n,0),passes=a=>a.reduce((n,r)=>n+r.passes,0),n=count(xs),p=passes(xs),recent=xs.slice(0,2),prior=xs.slice(2);
 if(n<60||Math.min(p,n-p)<15||count(recent)<25||count(prior)<20)return null;
 const observed=.6*passes(recent)/count(recent)+.4*passes(prior)/count(prior),reliability=n/(n+60),share=clamp(.5+(observed-.5)*reliability,.25,.75);
 return {share,observed,reliability,games:xs.length,plays:n,gameIds:xs.map(x=>x.id),source:'Matched first-half close-score pass/rush counts; no future play-call claim'};
}
function sdvProfile(g,history,snapshot,now,feedback,margin=null){
 const s=sides(g),at=ts(snapshot?.generatedAt),valid=snapshot?.version==='ncaa-sdv-v1'&&snapshot.season===season(ts(g.date))&&finite(at)&&at<=now&&now-at<=7*86400000;
 const result={policy:SDV_VERSION,eligible:false,active:false,adjustment:0,credit:'Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; ESPN-derived',observedAt:valid?snapshot.generatedAt:null};
 if(!valid)return result;
 const side=id=>{const rows=history.filter(x=>x.ids.includes(id)).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)).slice(0,5),matched=[];
 for(const r of rows){const v=snapshot.games?.[r.id];if(!v||ts(v.kickoff)!==ts(r.kickoff)||ts(r.kickoff)>=at||v.awayId===v.homeId||![v.awayId,v.homeId].every(k=>r.ids.includes(k))||r.scores?.[v.awayId]!==v.scores?.[0]||r.scores?.[v.homeId]!==v.scores?.[1])continue;
 const a=v.teams?.[id],b=v.teams?.[r.ids.find(x=>x!==id)],ok=x=>x&&Number.isInteger(x.n)&&x.n>=20&&x.n<=150&&finite(x.epa)&&Math.abs(x.epa)<=15*x.n&&Number.isInteger(x.success)&&x.success>=0&&x.success<=x.n;
 if(ok(a)&&ok(b))matched.push({id:r.id,a,b,roles:r.receivingRoles?.[id]||{}});}
 if(matched.length<3)return {games:matched.length,eligible:false};
 const avg=(k,z)=>matched.reduce((n,r)=>n+r[z][k],0)/matched.reduce((n,r)=>n+r[z].n,0);
 const plays=matched.reduce((n,r)=>n+r.a.n,0),allowedPlays=matched.reduce((n,r)=>n+r.b.n,0);
 if(Math.min(plays,allowedPlays)<100)return {games:matched.length,eligible:false};
 return {games:matched.length,eligible:true,ids:matched.map(x=>x.id),plays,allowedPlays,epa:avg('epa','a'),epaAllowed:avg('epa','b'),success:avg('success','a'),successAllowed:avg('success','b'),playerAttributions:matched.reduce((n,r)=>n+Object.keys(r.a.players||{}).length,0),neutralPassMix:neutralPassMix(matched),splits:{passEPA:pairedRate(matched,'passEpa','passN',50,15),rushEPA:pairedRate(matched,'rushEpa','rushN',50,15),sacks:pairedRate(matched,'sacks','passN',50),explosiveRush:pairedRate(matched,'explosiveRush','rushYardsN',40),stuffedRush:pairedRate(matched,'stuffedRush','rushYardsN',40),shortRush:pairedRate(matched,'shortRushSuccess','shortRushN',8),thirdPositiveEPA:pairedRate(matched,'thirdSuccess','thirdN',25)},targetResidual:targetResidual(matched),wideReceiver:targetResidual(matched,'WR'),tightEnd:targetResidual(matched,'TE'),passingContexts:{downDistance:passingContext(matched,'passingDown','standardDown'),fieldPosition:passingContext(matched,'redZone','openField')},scoreStates:Object.fromEntries(['earlyLead','earlyTrail','thirdClose'].map(k=>[k,scoreStateProfile(matched,k)]))};};
 const away=side(s[0].id),home=side(s[1].id);Object.assign(result,{away,home});if(!away.eligible||!home.eligible)return result;
 // The same offensive and opponent defensive quantities feed one shared budget;
 // EPA and success are correlated, not independent additive scoring terms.
 const epa=clamp(((away.epa+home.epaAllowed)-(home.epa+away.epaAllowed))/.8,-1,1),success=clamp(((away.success+home.successAllowed)-(home.success+away.successAllowed))/.25,-1,1),baseEdge=.75*epa+.25*success,n=Math.min(away.games,home.games),x=feedback?.sportsdataverse;
 const components=[],add=(key,share,scale,sign=1)=>{const a=away.splits[key],h=home.splits[key];if(a&&h)components.push({key,share,edge:clamp(sign*((a.for+h.against)-(h.for+a.against))/scale,-1,1)});};
 // Preserve exactly the previous .16 pass/rush budget, but weight each
 // team's own and opposing unit's conditional efficiency by their measured
 // neutral play mix. This is an association, not prediction of play calls.
 const mix=away.neutralPassMix&&home.neutralPassMix&&['passEPA','rushEPA'].every(k=>away.splits[k]&&home.splits[k])?{away:away.neutralPassMix,home:home.neutralPassMix}:null;
 if(mix){
  for(const [key,as,hs] of [['passEPA',mix.away.share,mix.home.share],['rushEPA',1-mix.away.share,1-mix.home.share]]){
   const a=away.splits[key],h=home.splits[key],edge=clamp(2*(as*(a.for+h.against)-hs*(h.for+a.against))/.8,-1,1);
   components.push({key,share:.08,edge,styleWeights:[as,hs],definition:'Observed neutral score-state play mix × opposing unit efficiency'});
  }
 }else{add('passEPA',.08,.8);add('rushEPA',.08,.8);}
 add('explosiveRush',.04,.20);add('thirdPositiveEPA',.03,.25);
 // Phase 6: one shared line/protection budget, with opponent front matchup.
 // Replace the old sack vote; no individual blocker or pressure attribution.
 const lineTerms=[];for(const [key,share,scale,sign] of [['sacks',.04,.15,-1],['stuffedRush',.035,.25,-1],['shortRush',.015,.35,1]]){const a=away.splits[key],h=home.splits[key];if(a&&h)lineTerms.push({key,share,edge:clamp(sign*((a.for+h.against)-(h.for+a.against))/scale,-1,1),samples:[a.sample,h.sample]});}
 const lx=feedback?.offensiveLine,lv=feedback?.version==='ncaa-qb-feedback-v1'&&finite(ts(feedback.generatedAt))&&ts(feedback.generatedAt)<=now&&now-ts(feedback.generatedAt)<=7*86400000&&Number.isInteger(lx?.games)&&lx.games>0&&finite(lx.weight)&&lx.weight>=.75&&lx.weight<=1.25&&finite(ts(lx.latestResultAt))&&ts(lx.latestResultAt)<=ts(feedback.generatedAt),lineWeight=lv?lx.weight:1;
 // Preserve the existing sacks key for consumers; new line metrics share the
 // efficiency budget by replacing a portion of base EPA rather than stacking.
 for(const v of lineTerms)components.push({...v,edge:clamp(v.edge*lineWeight,-1,1),domain:'offensiveLine'});
 // Phase 5 replaces the generic target vote, rather than counting the same plays twice.
 const receiving=[];for(const [key,share] of [['wideReceiver',.02],['tightEnd',.01]]){const a=away[key],h=home[key];if(!a&&!h)continue;const coverage=a&&h?'paired':'one_side',edge=clamp(((a?.edge||0)-(h?.edge||0))*(coverage==='one_side'?.5:1),-1,1),v=feedback?.[key],valid=feedback?.version==='ncaa-qb-feedback-v1'&&finite(ts(feedback.generatedAt))&&ts(feedback.generatedAt)<=now&&now-ts(feedback.generatedAt)<=7*86400000&&Number.isInteger(v?.games)&&v.games>0&&finite(v.weight)&&v.weight>=.75&&v.weight<=1.25&&finite(ts(v.latestResultAt))&&ts(v.latestResultAt)<=ts(feedback.generatedAt),weight=valid?v.weight:1;receiving.push({key,share,edge:clamp(edge*weight,-1,1),coverage,weight,feedbackGames:valid?v.games:0});}
 if(receiving.length)components.push(...receiving);else if(away.targetResidual&&home.targetResidual)components.push({key:'targetResidual',share:.03,edge:clamp(away.targetResidual.edge-home.targetResidual.edge,-1,1)});
 // Choose one context based on pregame mix drift and reliability, never on
 // which gives a preferred winner. Related conditions do not stack.
 const candidates=[];for(const key of ['downDistance','fieldPosition']){const a=away.passingContexts[key],h=home.passingContexts[key];if(!a||!h)continue;const priority=Math.abs(a.mixChange)*a.reliability+Math.abs(h.mixChange)*h.reliability;if(priority<=1e-9)continue;const aShift=a.mixChange*(a.ownContrast+h.allowedContrast)/2*a.reliability,hShift=h.mixChange*(h.ownContrast+a.allowedContrast)/2*h.reliability;candidates.push({key,priority,away:a,home:h,edge:clamp((aShift-hShift)/.20,-1,1)});}
 const chosen=candidates.sort((a,b)=>b.priority-a.priority||a.key.localeCompare(b.key))[0],fx=feedback?.passingContext,fv=feedback?.version==='ncaa-qb-feedback-v1'&&finite(ts(feedback.generatedAt))&&ts(feedback.generatedAt)<=now&&now-ts(feedback.generatedAt)<=7*86400000&&Number.isInteger(fx?.games)&&fx.games>0&&finite(fx.weight)&&fx.weight>=.75&&fx.weight<=1.25&&finite(ts(fx.latestResultAt))&&ts(fx.latestResultAt)<=ts(feedback.generatedAt),contextWeight=fv?fx.weight:1;
 const contextComponent=chosen?{key:'passingContext',share:.04,edge:clamp(chosen.edge*contextWeight,-1,1)}:null;
 // This is a residual mix shift, not a full efficiency estimate. Add a bounded
 // residual by replacing four percent of the remaining baseline vote.
 if(contextComponent){contextComponent.edge=clamp(baseEdge+contextComponent.edge,-1,1);components.push(contextComponent);}
 // Choose one scenario from the frozen baseline margin, not the actual result.
 let situation=null;
 if(finite(margin)){
 const lead=margin>=7?'away':margin<=-7?'home':null,ak=lead==='away'?'earlyLead':lead==='home'?'earlyTrail':'thirdClose',hk=lead==='away'?'earlyTrail':lead==='home'?'earlyLead':'thirdClose';
 const a=away.scoreStates[ak],h=home.scoreStates[hk];
 // If the specific expected state is sparse, use only a separately qualified
 // close-state halftime association, shrunk by projected margin. No inferred play calls.
 const script=!!lead&&!!a&&!!h,aa=script?a:away.scoreStates.thirdClose,hh=script?h:home.scoreStates.thirdClose;
 if(aa||hh){
 const strength=script?Math.min(1,Math.abs(margin)/21):.5*Math.max(.25,1-Math.abs(margin)/35);
 const effect=(x,y)=>{if(!x)return 0;const o=x.own,d=y?.allowed,contrast=script?o.contrast:o.change,other=script?d?.contrast:d?.change,blend=d?Math.min(o.reliability,d.reliability)*.5:0,base=contrast*(o.reliability-blend)+(finite(other)?other*blend:0);return script?(o.conditionedPass-o.baselinePass)*base:base;};
 const coverage=aa&&hh?'paired':'one_side',ar=effect(aa,hh),hr=effect(hh,aa);
 situation={kind:script?'scoreStateMix':'matchedHalftimeResponse',awayState:script?ak:'thirdClose',homeState:script?hk:'thirdClose',baselineMargin:margin,strength,coverage,fallback:!!lead&&!script,away:aa,home:hh,edge:clamp((ar-hr)*strength*(coverage==='one_side'?.5:1)/.40,-1,1)};
 }
 }
 const sx=feedback?.offensiveSituation,sv=feedback?.version==='ncaa-qb-feedback-v1'&&finite(ts(feedback.generatedAt))&&ts(feedback.generatedAt)<=now&&now-ts(feedback.generatedAt)<=7*86400000&&Number.isInteger(sx?.games)&&sx.games>0&&finite(sx.weight)&&sx.weight>=.75&&sx.weight<=1.25&&finite(ts(sx.latestResultAt))&&ts(sx.latestResultAt)<=ts(feedback.generatedAt),situationWeight=sv?sx.weight:1;
 const situationComponent=situation?{key:'offensiveSituation',share:.04,edge:clamp(baseEdge+situation.edge*situationWeight,-1,1)}:null;
 if(situationComponent)components.push(situationComponent);
 const edge=baseEdge*(1-components.reduce((n,v)=>n+v.share,0))+components.reduce((n,v)=>n+v.share*v.edge,0);
 const w=feedback?.version==='ncaa-qb-feedback-v1'&&finite(ts(feedback.generatedAt))&&ts(feedback.generatedAt)<=now&&now-ts(feedback.generatedAt)<=7*86400000&&x?.games>0&&finite(x.weight)&&x.weight>=.75&&x.weight<=1.25&&ts(x.latestResultAt)<=ts(feedback.generatedAt)?x.weight:1;
 return {...result,eligible:true,edge,baseEdge,components,passRushStyle:mix,epaEdge:epa,successEdge:success,weight:w,adjustment:clamp(edge*n/(n+4)*.75*w,-.75,.75),receivingMarginal:Object.fromEntries(receiving.map(v=>[v.key,clamp(edge*n/(n+4)*.75*w,-.75,.75)-clamp((edge-v.share*(v.edge-baseEdge))*n/(n+4)*.75*w,-.75,.75)])),offensiveSituation:situation,situationWeight,situationFeedbackGames:sv?sx.games:0,situationMarginal:situationComponent?clamp(edge*n/(n+4)*.75*w,-.75,.75)-clamp((edge-situationComponent.share*(situationComponent.edge-baseEdge))*n/(n+4)*.75*w,-.75,.75):0,passingContext:chosen||null,contextWeight,contextFeedbackGames:fv?fx.games:0,contextMarginal:contextComponent?clamp(edge*n/(n+4)*.75*w,-.75,.75)-clamp((edge-contextComponent.share*(contextComponent.edge-baseEdge))*n/(n+4)*.75*w,-.75,.75):0,lineTerms,lineWeight,lineFeedbackGames:lv?lx.games:0,lineMarginal:clamp(edge*n/(n+4)*.75*w,-.75,.75)-clamp((edge-components.filter(v=>v.domain==='offensiveLine').reduce((a,v)=>a+v.share*(v.edge-baseEdge),0))*n/(n+4)*.75*w,-.75,.75)};
}
function cfbdProfile(g,history,snapshot,now,feedback){
 const s=sides(g),at=ts(snapshot?.generatedAt),v=snapshot?.fixtures?.[String(g.id)],q={policy:CFBD_VERSION,eligible:false,active:false,adjustment:0,source:'Data provided by CollegeFootballData.com; derived matchup evidence only'};
 if(!s||snapshot?.version!=='ncaa-cfbd-v1'||snapshot.season!==season(ts(g.date))||!finite(at)||at>now||now-at>3*86400000||!v||ts(v.kickoff)!==ts(g.date)||v.awayId!==s[0].id||v.homeId!==s[1].id||!finite(v.edge)||Math.abs(v.edge)>1||v.sample?.length!==2||!v.sample.every(n=>Number.isInteger(n)&&n>=3&&n<=5)||v.historyIds?.length!==2)return q;
 // Require independently collected pregame ESPN final history overlap each side.
 const matched=s.map((t,i)=>new Set(history.filter(r=>r.ids.includes(t.id)&&v.historyIds[i]?.includes(r.id)&&ts(r.kickoff)<at).map(r=>r.id)).size);
 if(matched.some(n=>n<3))return {...q,matched};
 const n=Math.min(...matched),x=feedback?.cfbd,w=feedback?.version==='ncaa-qb-feedback-v1'&&finite(ts(feedback.generatedAt))&&ts(feedback.generatedAt)<=now&&now-ts(feedback.generatedAt)<=7*86400000&&x?.games>0&&finite(x.weight)&&x.weight>=.75&&x.weight<=1.25&&ts(x.latestResultAt)<=ts(feedback.generatedAt)?x.weight:1;
 const lineValid=finite(v.lineEdge)&&Math.abs(v.lineEdge)<=1&&matched.every((m,i)=>m===v.sample[i]),lineWeight=feedback?.offensiveLine?.weight,validLineWeight=feedback?.version==='ncaa-qb-feedback-v1'&&finite(ts(feedback.generatedAt))&&ts(feedback.generatedAt)<=now&&now-ts(feedback.generatedAt)<=7*86400000&&Number.isInteger(feedback.offensiveLine?.games)&&feedback.offensiveLine.games>0&&finite(lineWeight)&&lineWeight>=.75&&lineWeight<=1.25&&finite(ts(feedback.offensiveLine.latestResultAt))&&ts(feedback.offensiveLine.latestResultAt)<=ts(feedback.generatedAt),lineEdge=lineValid?clamp(v.lineEdge*(validLineWeight?lineWeight:1),-1,1):null,edge=lineValid?.90*v.edge+.10*lineEdge:v.edge,score=e=>clamp(e*n/(n+4)*.75*w,-.75,.75);
 return {...q,eligible:true,matched,edge,weight:w,observedAt:snapshot.generatedAt,lineEdge,lineMarginal:score(edge)-score(v.edge),adjustment:score(edge)};
}
function profile(g,history,now=Date.now(),feedback=null,snapshot=null,cfbdSnapshot=null,margin=null){const s=sides(g),k=ts(g?.date),t=T();if(!t||!s||!g.id||!finite(k)||!finite(now)||now>=k)return null;
 const rows=(history||[]).filter(x=>x?.scope==='ncaa'&&x.id!==String(g.id)&&finite(ts(x.kickoff))&&season(ts(x.kickoff))===season(k)&&ts(x.kickoff)<now&&ts(x.kickoff)<ts(x.observedAt)&&ts(x.observedAt)<=now&&ts(x.observedAt)<k);
 const seen=new Map(),bad=new Set();for(const x of rows){const prior=seen.get(x.id);if(prior&&JSON.stringify([prior.ids,prior.values,prior.kickoff,prior.quarterbacks,prior.runners,prior.receivingRoles,prior.scores,prior.official])!==JSON.stringify([x.ids,x.values,x.kickoff,x.quarterbacks,x.runners,x.receivingRoles,x.scores,x.official]))bad.add(x.id);else seen.set(x.id,x);}
 const clean=[...seen.values()].filter(x=>!bad.has(x.id)&&x.source==='https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event='+encodeURIComponent(x.id)),fixture={scope:'ncaa',gameId:String(g.id),eventId:String(g.id),kickoff:g.date,sides:s},aggregates=t.aggregate(fixture,clean,now),metrics=t.compare(fixture,clean,now).filter(x=>['yp','pass','rush'].includes(x.key)&&finite(x.edge)&&x.sample.every(n=>n>=3)&&[x.away,x.home,x.awayAgainst,x.homeAgainst].every(v=>finite(v)&&v>=0&&v<=25));
 // A fixed efficiency budget: pass/rush split is corroboration, never three independent votes.
 const overall=metrics.find(x=>x.key==='yp'),parts=metrics.filter(x=>x.key!=='yp'),mean=v=>v.reduce((a,b)=>a+b,0)/v.length;
 const edge=overall?(parts.length?.8*overall.edge+.2*mean(parts.map(x=>x.edge)):overall.edge):parts.length?mean(parts.map(x=>x.edge)):0;
 const n=metrics.length?Math.min(...metrics.flatMap(x=>x.sample)):0,reliability=n/(n+4),baseAdjustment=clamp(edge*reliability*.75,-.75,.75),third=officialThird(g,clean,now),thirdWeight=third.eligible?.05:0,thirdEstimate=third.eligible?third.edge*Math.min(third.away.games,third.home.games)/(Math.min(third.away.games,third.home.games)+4)*.75:0,teamWeight=feedback?.teamEfficiency?.weight??1,adjustment=clamp(((1-thirdWeight)*baseAdjustment+thirdWeight*thirdEstimate)*teamWeight,-.75,.75);
 const officialRows=clean.filter(x=>x.official&&x.ids.some(id=>s.some(y=>y.id===id))),officialStats={policy:'ncaa-official-stats-v1',thirdDown:third,thirdDownWeight:thirdWeight,thirdDownAdjustment:adjustment-baseAdjustment,matchedGames:officialRows.length,verifiedRoles:officialRows.reduce((n,x)=>n+x.official.verifiedRoles,0),contestIds:officialRows.map(x=>x.official.contestId),credit:'Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; stats.ncaa.org-derived'};
 const qb=quarterback(g,clean,now,feedback),rb=runningBack(g,clean,now,feedback),sdv=sdvProfile(g,clean,snapshot,now,feedback,margin);if(sdv.eligible){sdv.adjustment=.2*(sdv.adjustment-adjustment);sdv.active=Math.abs(sdv.adjustment)>1e-9;}
 const cfbd=cfbdProfile(g,clean,cfbdSnapshot,now,feedback);if(cfbd.eligible){cfbd.adjustment=.1*(cfbd.adjustment-(adjustment+sdv.adjustment));cfbd.active=Math.abs(cfbd.adjustment)>1e-9;}
 return {policy:VERSION,officialStats,quarterback:qb,runningBack:rb,sportsdataverse:sdv,cfbd,gameId:String(g.id),kickoff:new Date(k).toISOString(),capturedAt:new Date(now).toISOString(),awayId:s[0].id,homeId:s[1].id,season:season(k),metrics,profiles:aggregates,eligible:metrics.length>0||third.eligible,edge,adjustment,weight:teamWeight,reliability,conflictingHistory:bad.size,source:'ESPN college-football verified final summaries; shared tactical parser; no extra fetches',limitations:['Team efficiency only; no individual routes, blocking or availability inference','Recent opponents are not identical; provisional matchup contrast, not causal or calibrated']};
}
function cdf(x){const t=1/(1+.2316419*Math.abs(x)),d=.3989422804014327*Math.exp(-x*x/2),v=1-d*(.319381530*t-.356563782*t*t+1.781477937*t**3-1.821255978*t**4+1.330274429*t**5);return x>=0?v:1-v}
// Provisional production scoring: numerical priors, not trained or calibrated
// probabilities. Retain source-relative budgets and outcome-driven weights.
// The score cap is per team, not an additional independent factor.
const SCORING_REVISION='ncaa-active-scoring-v5',GAIN=4,MAX_DELTA=1.5;
const FEEDBACK_POLICIES={teamEfficiency:'ncaa-offense-phase1-team-v1',quarterback:QB_VERSION,runningBack:RB_VERSION,sportsdataverse:SDV_VERSION,cfbd:CFBD_VERSION,wideReceiver:'ncaa-offense-phase5-wideReceiver-v1',tightEnd:'ncaa-offense-phase5-tightEnd-v1',offensiveLine:'ncaa-offense-phase6-line-v1',passingContext:'ncaa-offense-phase7-context-v1',offensiveSituation:'ncaa-offense-phase8-situation-v1'};
const pairOK=v=>Array.isArray(v)&&v.length===2&&v.every(x=>finite(x)&&x>=0&&x<=150);
function qualifyFeedback(raw,g,now){
 const at=ts(raw?.generatedAt),kick=ts(g?.date),out={version:'ncaa-qb-feedback-v1',generatedAt:raw?.generatedAt},accepted={},status={};
 const valid=raw?.version==='ncaa-qb-feedback-v1'&&raw.provenanceVersion==='ncaa-phase9-v1'&&finite(at)&&at<=now&&now-at<=7*86400000&&now<kick;
 for(const [key,policy] of Object.entries(FEEDBACK_POLICIES)){
 const v=raw?.[key],fail=reason=>{status[key]=reason;};
 if(!valid){fail('missing_or_stale_verified_feedback');continue;}
 if(v?.games===0){fail('awaiting_verified_results');continue;}
 if(!Number.isInteger(v?.games)||v.games<1||v.games>60||!finite(v.weight)||v.weight<.75||v.weight>1.25||!finite(v.meanErrorDelta)||!finite(v.meanBaseError)||v.meanBaseError<0||!finite(ts(v.latestResultAt))||ts(v.latestResultAt)>at){fail('invalid_weight');continue;}
 const expected=1+.25*clamp(-v.meanErrorDelta/Math.max(1,v.meanBaseError),-1,1)*v.games/(v.games+10);
 const cohorts=Object.entries(v.cohorts||{});
 const traceOK=([revision,z])=>{const t=z?.latest,obs=ts(t?.observedAt),cap=ts(t?.capturedAt),k=ts(t?.kickoff);
 return Number.isInteger(z?.games)&&z.games>0&&finite(z.meanErrorDelta)&&t?.scoringRevision===revision&&t.policy===policy&&typeof t.predictionId==='string'&&t.predictionId.length>0&&typeof t.gameId==='string'&&t.gameId!==String(g.id)&&/^[a-f0-9]{64}$/.test(t.predictionHash||'')&&/^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/football\/college-football\/scoreboard(?:\?[^#]*)?$/.test(t.source||'')&&finite(cap)&&finite(k)&&finite(obs)&&cap<k&&k<obs&&obs<=at&&obs<kick&&pairOK(t.withoutExpected)&&pairOK(t.combinedExpected)&&t.withoutExpected.some((x,i)=>Math.abs(x-t.combinedExpected[i])>1e-8)&&Array.isArray(t.actual)&&t.actual.length===2&&t.actual.every(x=>Number.isSafeInteger(x)&&x>=0)&&Math.abs(t.withoutError-t.withoutExpected.reduce((n,x,i)=>n+Math.abs(x-t.actual[i]),0)/2)<1e-8&&Math.abs(t.combinedError-t.combinedExpected.reduce((n,x,i)=>n+Math.abs(x-t.actual[i]),0)/2)<1e-8;};
 if(Math.abs(expected-v.weight)>1e-9||!cohorts.length||!cohorts.every(traceOK)||cohorts.reduce((n,[,z])=>n+z.games,0)!==v.games||Math.abs(cohorts.reduce((n,[,z])=>n+z.games*z.meanErrorDelta,0)/v.games-v.meanErrorDelta)>1e-8||Math.max(...cohorts.map(([,z])=>ts(z.latest.observedAt)))!==ts(v.latestResultAt)){fail('unverified_provenance');continue;}
 const latest=cohorts.map(([,z])=>z.latest).sort((a,b)=>ts(b.observedAt)-ts(a.observedAt)||a.predictionId.localeCompare(b.predictionId))[0];
 out[key]=v;accepted[key]={policy,weight:v.weight,games:v.games,feedbackGeneratedAt:raw.generatedAt,latestResultAt:v.latestResultAt,sourcePredictionId:latest.predictionId,sourceGameId:latest.gameId,sourceKickoff:latest.kickoff,sourceCapturedAt:latest.capturedAt,sourceObservedAt:latest.observedAt,sourcePredictionHash:latest.predictionHash,sourceScoringRevision:latest.scoringRevision};status[key]=Math.abs(v.weight-1)>1e-12?'qualified_non_neutral':'qualified_neutral';
 }
 return {feedback:out,accepted,status};
}
const activeDelta=x=>clamp(x*GAIN,-MAX_DELTA,MAX_DELTA);
const pairTerms=q=>({teamEfficiency:q.adjustment*(q.sportsdataverse.eligible?.8:1)*(q.cfbd.eligible?.9:1),quarterback:q.quarterback.adjustment,runningBack:q.runningBack.adjustment,sportsdataverse:q.sportsdataverse.adjustment*(q.cfbd.eligible?.9:1),cfbd:q.cfbd.adjustment});
const pairEngine=()=>root.CurrentscyFootballPairWeights||(typeof require==='function'?require('./football-pair-weights.js'):null);
// Season opponent-adjusted evidence is a separately qualified matchup context.
 // It cannot affect scores or promote the unqualified prospective model.
function defensiveContext(g,snapshot,now=Date.now()){
 const s=sides(g),k=ts(g?.date),at=ts(snapshot?.generatedAt),v=snapshot?.defenseFixtures?.[String(g?.id)],seen=ts(v?.observedAt),sources=[ts(v?.teamProfileAt),ts(v?.adjustedProfileAt)];
 if(!s||!finite(now)||!finite(k)||now>=k||snapshot?.version!=='ncaa-fbs-prospective-v1'||snapshot.season!==season(k)||!finite(at)||at>now||now-at>48*3600000||!v||v.policy!=='ncaa-fbs-defensive-context-v1'||v.scoringEffect!==false||v.gameId!==String(g.id)||ts(v.kickoff)!==k||v.awayId!==s[0].id||v.homeId!==s[1].id||seen!==at||!sources.every(x=>finite(x)&&x<=at&&at-x<=48*3600000))return null;
 const metricSpec={epaPerPlay:[100,false],passEpaPerPlay:[50,false],rushEpaPerPlay:[50,false],sackRate:[50,true],explosivePassRate20Plus:[40,true],explosiveRushRate10Plus:[40,true],stuffedRushRate:[40,true],shortYardageRushConversionRate:[8,true],thirdDownPositiveEpaRate:[25,true],redZoneEpa:[25,false],passingDownEpa:[25,false]};
 const readSide=(x,id)=>{if(!x||x.teamId!==id||!Number.isInteger(x.games)||x.games<3||!Number.isInteger(x.fbsGames)||x.fbsGames<3||!finite(ts(x.latestGameAt))||ts(x.latestGameAt)>=Math.min(...sources))return null;
 const allowed={},adjusted={};for(const [key,[min,rate]] of Object.entries(metricSpec)){const y=x.allowed?.[key];if(y&&finite(y.value)&&(rate?y.value>=0&&y.value<=1:Math.abs(y.value)<=15)&&Number.isInteger(y.sample)&&y.sample>=min&&Number.isInteger(y.games)&&y.games>=3&&y.games<=x.games)allowed[key]={value:y.value,sample:y.sample,games:y.games};}
 for(const [key,min] of Object.entries({overall:100,passing:50,rushing:50})){const y=x.adjusted?.[key];if(y&&finite(y.epaPreventedAboveMean)&&Math.abs(y.epaPreventedAboveMean)<=15&&Number.isInteger(y.sample)&&y.sample>=min)adjusted[key]={epaPreventedAboveMean:y.epaPreventedAboveMean,sample:y.sample};}
 if(!allowed.epaPerPlay||!adjusted.overall)return null;
 const sos=finite(x.scheduleStrength)&&Math.abs(x.scheduleStrength)<=30&&Number.isInteger(x.scheduleStrengthSample)&&x.scheduleStrengthSample>=3&&x.scheduleStrengthSample<=x.fbsGames;
 return {teamId:id,games:x.games,fbsGames:x.fbsGames,latestGameAt:x.latestGameAt,allowed,adjusted,scheduleStrength:sos?x.scheduleStrength:null,scheduleStrengthSample:sos?x.scheduleStrengthSample:0};};
 const away=readSide(v.away,s[0].id),home=readSide(v.home,s[1].id);if(!away||!home)return null;
 return {policy:v.policy,gameId:v.gameId,kickoff:v.kickoff,awayId:v.awayId,homeId:v.homeId,observedAt:v.observedAt,teamProfileAt:v.teamProfileAt,adjustedProfileAt:v.adjustedProfileAt,away,home,scoringEffect:false};
}
// Defensive challenger is a fixed shadow residual, not a production
// scoring adjustment. Use only verified opponent-adjusted season EPA;
// shrink the measured difference by the smaller sample and game count.
function defenseChallenger(g,p,d,now){
 const s=sides(g),kick=ts(g?.date),at=ts(d?.observedAt);
 if(!s||!p||!finite(now)||!finite(kick)||now>=kick||!finite(at)||at>now||now-at>48*3600000||d?.policy!=='ncaa-fbs-defensive-context-v1'||d.scoringEffect!==false||d.gameId!==String(g.id)||ts(d.kickoff)!==kick||d.awayId!==s[0].id||d.homeId!==s[1].id||![p.awayScore,p.homeScore].every(x=>Number.isInteger(x)&&x>=0)||p.awayScore===p.homeScore)return null;
 const a=d.away?.adjusted?.overall,h=d.home?.adjusted?.overall;
 if(![a,h].every(x=>x&&finite(x.epaPreventedAboveMean)&&Math.abs(x.epaPreventedAboveMean)<=15&&Number.isInteger(x.sample)&&x.sample>=100)||![d.away,d.home].every(x=>Number.isInteger(x.fbsGames)&&x.fbsGames>=3))return null;
 const n=Math.min(a.sample,h.sample),games=Math.min(d.away.fbsGames,d.home.fbsGames),reliability=n/(n+200)*games/(games+5),delta=clamp((a.epaPreventedAboveMean-h.epaPreventedAboveMean)*20*reliability,-3,3),away=Math.round(Math.max(0,p.awayScore+delta)),home=Math.round(Math.max(0,p.homeScore-delta));
 return {version:'ncaa-defense-residual-shadow-v1',baseline:{away:p.awayScore,home:p.homeScore,winnerId:s[p.awayScore>p.homeScore?0:1].id},candidate:{away,home,winnerId:away===home?null:s[away>home?0:1].id},samples:n,games,delta,observedAt:d.observedAt,productionChanged:false};
}
function apply(g,p,history,scale,now=Date.now(),feedback=null,snapshot=null,cfbdSnapshot=null,defenseSnapshot=null){
 const verified=qualifyFeedback(feedback,g,now),q=profile(g,history,now,verified.feedback,snapshot,cfbdSnapshot,p?.awayScore-p?.homeScore),s=sides(g);if(!q||!p||![p.awayScore,p.homeScore,p.rankScore].every(finite)||!finite(scale)||scale<=0||p.historySample<3)return p;
 q.defensiveContext=defensiveContext(g,defenseSnapshot,now);q.defenseChallenger=defenseChallenger(g,p,q.defensiveContext,now);
 const base={away:p.awayScore,home:p.homeScore,rank:p.rankScore,modelVersion:p.modelVersion||p.version||'website-v4.2.9'},nominal=q.adjustment+q.quarterback.adjustment+q.runningBack.adjustment+q.sportsdataverse.adjustment+q.cfbd.adjustment,W=pairEngine(),terms=pairTerms(q),selected=W?.choose(feedback?.pairWeights,'ncaa',terms,now,g.date)||null,extra=selected?W.extra(selected,terms):0,delta=activeDelta(nominal+extra);
 if(!(q.eligible||q.quarterback.eligible||q.runningBack.eligible||q.sportsdataverse.eligible||q.cfbd.eligible)||Math.abs(delta)<1e-9)return {...p,ncaaOffense:{...q,scoringRevision:SCORING_REVISION,gain:GAIN,scoreCap:MAX_DELTA,nominalAdjustment:nominal,quarterback:{...q.quarterback,active:false,appliedAdjustment:0},runningBack:{...q.runningBack,active:false,appliedAdjustment:0},sportsdataverse:{...q.sportsdataverse,active:false,appliedAdjustment:0},cfbd:{...q.cfbd,active:false,appliedAdjustment:0},active:false,weightTrace:{version:'ncaa-phase10-v1',status:verified.status,used:{}},baseline:base,combined:{away:base.away,home:base.home,rank:base.rank}}};
 const expected=[Math.max(0,base.away+delta),Math.max(0,base.home-delta)],a=Math.round(expected[0]),h=Math.round(expected[1]),side=a===h?null:a>h?0:1,oldSide=base.away===base.home?null:base.away>base.home?0:1;
 const prior=oldSide===null?.5:oldSide===0?clamp(p.winProbability??p.rankScore,.5,.99):1-clamp(p.winProbability??p.rankScore,.5,.99);
 const oldMargin=base.away-base.home,newMargin=expected[0]-expected[1],awayEstimate=clamp(prior+cdf(newMargin/scale)-cdf(oldMargin/scale),.01,.99);
 const rank=side===null?.5:clamp(side===0?awayEstimate:1-awayEstimate,.5,.99);
 const remove=(term,field,changes={})=>{const adjusted={...terms};for(const [k,v] of Object.entries(changes))adjusted[k]-=v;return activeDelta(nominal-term+(selected?W.extra(selected,adjusted,field?[field]:[]):0));},pack=(t,field,changes)=>{const d=remove(t.adjustment,field,changes);return {...t,appliedAdjustment:delta-d,active:t.active&&Math.abs(delta-d)>1e-9,withoutExpected:[Math.max(0,base.away+d),Math.max(0,base.home-d)],combinedExpected:expected}};
 const qb=pack(q.quarterback,'quarterback'),rb=pack(q.runningBack,'runningBack'),sdv=pack({...q.sportsdataverse,adjustment:terms.sportsdataverse},'sportsdataverse'),cfbd=pack(q.cfbd,'cfbd'),version=cfbd.active?CFBD_VERSION:sdv.active?SDV_VERSION:rb.active?RB_VERSION:qb.active?QB_VERSION:VERSION;
 const roleTrial=(key)=>{const v=q.sportsdataverse.components?.find(x=>x.key===key),term=(q.sportsdataverse.receivingMarginal?.[key]||0)*.2*(q.cfbd.eligible?.9:1);return {...pack({policy:'ncaa-offense-phase5-'+key+'-v1',active:!!v,eligible:!!v,adjustment:term,...v},null,{sportsdataverse:term}),away:q.sportsdataverse.away?.[key]||null,home:q.sportsdataverse.home?.[key]||null};};const receiving={wideReceiver:roleTrial('wideReceiver'),tightEnd:roleTrial('tightEnd')};
 const lineTerm=(q.sportsdataverse.lineMarginal||0)*.2*(q.cfbd.eligible?.9:1)+(q.cfbd.lineMarginal||0)*.1,lineEligible=!!q.sportsdataverse.lineTerms?.length||finite(q.cfbd.lineEdge),line={...pack({policy:'ncaa-offense-phase6-line-v1',eligible:lineEligible,active:lineEligible,adjustment:lineTerm},null,{sportsdataverse:(q.sportsdataverse.lineMarginal||0)*.2*(q.cfbd.eligible?.9:1),cfbd:(q.cfbd.lineMarginal||0)*.1}),cfbdLineEdge:q.cfbd.lineEdge??null,terms:q.sportsdataverse.lineTerms||[],weight:q.sportsdataverse.lineWeight||1,feedbackGames:q.sportsdataverse.lineFeedbackGames||0,definition:'Team protection and rushing-front outcomes, not individual blocking grades or exact pressure rates'};
 const contextTerm=(q.sportsdataverse.contextMarginal||0)*.2*(q.cfbd.eligible?.9:1),contextEligible=!!q.sportsdataverse.passingContext,passingContext={...pack({policy:'ncaa-offense-phase7-context-v1',eligible:contextEligible,active:contextEligible,adjustment:contextTerm},null,{sportsdataverse:contextTerm}),condition:q.sportsdataverse.passingContext||null,weight:q.sportsdataverse.contextWeight||1,feedbackGames:q.sportsdataverse.contextFeedbackGames||0,definition:'Observed pass opportunity context and opponent-adjusted EPA mix shift; not actual route combinations, personnel or play calls'};
 const situationTerm=(q.sportsdataverse.situationMarginal||0)*.2*(q.cfbd.eligible?.9:1),situationEligible=!!q.sportsdataverse.offensiveSituation,offensiveSituation={...pack({policy:'ncaa-offense-phase8-situation-v1',eligible:situationEligible,active:situationEligible,adjustment:situationTerm},null,{sportsdataverse:situationTerm}),scenario:q.sportsdataverse.offensiveSituation||null,weight:q.sportsdataverse.situationWeight||1,feedbackGames:q.sportsdataverse.situationFeedbackGames||0,definition:'Pregame baseline score scenario and observed score-state team tendencies, not individual coaching causality'};
 const teamTerm=q.adjustment*(q.sportsdataverse.eligible?.8:1)*(q.cfbd.eligible?.9:1),teamEfficiency=pack({policy:'ncaa-offense-phase1-team-v1',eligible:q.eligible,active:q.eligible,adjustment:teamTerm},'teamEfficiency');
 // Only disjoint top-level marginal terms: nested WR/TE/line/context belong to source terms.
 const jointTerms={teamEfficiency,quarterback:qb,runningBack:rb,sportsdataverse:sdv,cfbd},jointRemovals=[];const jointKeys=Object.keys(jointTerms).filter(k=>jointTerms[k].active&&finite(jointTerms[k].adjustment));
 for(let i=0;i<jointKeys.length;i++)for(let j=i+1;j<jointKeys.length;j++){const a=jointKeys[i],b=jointKeys[j],d=activeDelta(nominal-jointTerms[a].adjustment-jointTerms[b].adjustment+(selected?W.extra(selected,terms,[a,b]):0));jointRemovals.push({factors:[a,b],withoutExpected:[Math.max(0,base.away+d),Math.max(0,base.home-d)]});}
 const tripleRemovals=[];for(let i=0;i<jointKeys.length;i++)for(let j=i+1;j<jointKeys.length;j++)for(let k=j+1;k<jointKeys.length;k++){const keys=[jointKeys[i],jointKeys[j],jointKeys[k]],d=activeDelta(nominal-keys.reduce((n,key)=>n+jointTerms[key].adjustment,0)+(selected?W.extra(selected,terms,keys):0));tripleRemovals.push({factors:keys,withoutExpected:[Math.max(0,base.away+d),Math.max(0,base.home-d)]});}
 const weightTrace={version:'ncaa-phase10-v1',status:verified.status,used:{}};
 for(const [key,v] of Object.entries(verified.accepted)){if(Math.abs(v.weight-1)<=1e-12)continue;const neutral={...verified.feedback,[key]:{...verified.feedback[key],weight:1}},nq=profile(g,history,now,neutral,snapshot,cfbdSnapshot,p.awayScore-p.homeScore);if(!nq)continue;const d=activeDelta(nq.adjustment+nq.quarterback.adjustment+nq.runningBack.adjustment+nq.sportsdataverse.adjustment+nq.cfbd.adjustment+(selected?W.extra(selected,pairTerms(nq)):0)),withoutWeightExpected=[Math.max(0,base.away+d),Math.max(0,base.home-d)],changed=withoutWeightExpected.some((x,i)=>Math.abs(x-expected[i])>1e-9);weightTrace.used[key]={...v,withoutWeightExpected,combinedExpected:expected,scoreChanged:changed};weightTrace.status[key]=changed?'applied_non_neutral':'qualified_no_score_effect';}
 const trace={...q,...receiving,weightTrace,tripleRemovalPolicy:'ncaa-disjoint-marginal-triple-v1',tripleRemovals,jointRemovalPolicy:'ncaa-disjoint-marginal-replay-v1',jointRemovals,pairWeight:selected?{selected,extra,neutralExpected:[Math.max(0,base.away+activeDelta(nominal)),Math.max(0,base.home-activeDelta(nominal))]}:null,teamEfficiency,offensiveLine:line,passingContext,offensiveSituation,scoringRevision:SCORING_REVISION,gain:GAIN,scoreCap:MAX_DELTA,nominalAdjustment:nominal,quarterback:qb,runningBack:rb,sportsdataverse:sdv,cfbd,combinedAdjustment:delta,active:true,baseline:base,combined:{away:a,home:h,rank,expected},outcome:{away:side===null?.5:side===0?rank:1-rank,home:side===null?.5:side===1?rank:1-rank,calibrated:false},priorPolicy:p.ncaaLearning||null};
 const out={...p,awayScore:a,homeScore:h,expectedAwayScore:expected[0],expectedHomeScore:expected[1],expectedMargin:expected[0]-expected[1],margin:Math.abs(a-h),winner:side===null?'Too close to call':s[side].name,winnerId:side===null?null:s[side].id,rankScore:rank,winProbability:rank,probabilityUncalibrated:true,version,modelVersion:version,ncaaOffense:trace,eventSimulation:null,periodModel:a===base.away&&h===base.home?p.periodModel:null,reason:(p.reason||'')+' · NCAA offense efficiency: '+(delta>=0?'+':'')+delta.toFixed(2)+' away points / '+(-delta).toFixed(2)+' home points before rounding.',method:(p.method||'')+' NCAA bounded team efficiency, QB/RB and verified WR/TE target residuals, team line outcomes, observed passing-context mix and score-state response; uncalibrated.'};
 // Old exact-replay learning traces describe the prior formula, not this forecast.
 delete out.ncaaLearning;delete out.ncaaDailyBaseline;out.ncaaOffense.defenseChallenger=defenseChallenger(g,out,q.defensiveContext,now);return out;
}
const api={VERSION,QB_VERSION,RB_VERSION,SDV_VERSION,CFBD_VERSION,SCORING_REVISION,GAIN,MAX_DELTA,cfbdProfile,sdvProfile,officialEvidence,receivingRoles,passingBox,qbProfile,rushingBox,rbProfile,historical,profile,apply,defensiveContext,defenseChallenger,qualifyFeedback,FEEDBACK_POLICIES};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyNCAAOffense=api;
})(typeof window!=='undefined'?window:globalThis);
