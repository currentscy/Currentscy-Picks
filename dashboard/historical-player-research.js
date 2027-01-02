/* Observed sport-specific player research from existing completed match summaries.
 * Read-only: uses already fetched, identity-checked completed summaries.
 * Shared workload evidence is used by existing player rankings; no new picks or market input. */
(function(root){'use strict';
const T=root.CurrentscyTacticalIntelligence||(typeof require==='function'?require('../ai-core/tactical-intelligence.js'):null),ts=Date.parse,finite=Number.isFinite;
const I=root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('../ai-core/player-intelligence-v647.js'):null);
const configs={nfl:{},ncaa:{
  passYds:[200,'200+ passing yards',['yds','yards','passingyards'],/pass/],
  rushYds:[50,'50+ rushing yards',['yds','yards','rushingyards'],/rush/],
  recYds:[50,'50+ receiving yards',['yds','yards','receivingyards'],/receiv/],
  receptions:[3,'3+ receptions',['rec','receptions'],/receiv/],
  passAtt:[25,'25+ pass attempts',[]],rushAtt:[10,'10+ carries',[]],targets:[5,'5+ targets',[]],
  passTD:[1,'1+ passing touchdowns',['td','touchdowns','passingtd','passingtouchdowns'],/pass/],
  rushTD:[1,'1+ rushing touchdowns',['td','touchdowns','rushingtd','rushingtouchdowns'],/rush/],
  recTD:[1,'1+ receiving touchdowns',['td','touchdowns','receivingtd','receivingtouchdowns'],/receiv/]
 },nba:{},ncaab:{
  pts:[10,'10+ points',['pts','points']],reb:[4,'4+ rebounds',['reb','rebounds','totalrebounds']],
  ast:[2,'2+ assists',['ast','assists']],turnovers:[2,'2+ turnovers',['to','tov','turnovers']],
  stl:[1,'1+ steals',['stl','steals']],blk:[1,'1+ blocks',['blk','blocks']],
  fga:[10,'10+ field goal attempts',[]],fta:[4,'4+ free throw attempts',[]],threeAtt:[3,'3+ three-point attempts',[]]
 },mlb:{
  hits:[1,'1+ hits',['h','hits'],/bat|hitting/],runs:[1,'1+ runs',['r','runs'],/bat|hitting/],
  rbi:[1,'1+ RBI',['rbi','runsbattedin'],/bat|hitting/],homeRuns:[1,'1+ home runs',['hr','homeruns'],/bat|hitting/],
  strikeouts:[5,'5+ pitching strikeouts',['k','so','strikeouts'],/pitch/]
 },soccer:{shots:[2,'2+ shots',['sh','shots','totalshots']],shotsOnTarget:[1,'1+ shots on target',['sot','shotsontarget','shotsongoal']],goals:[1,'1+ goals',['g','goals','goal']],assists:[1,'1+ assists',['a','ast','assists','assist']]},nhl:{goals:[1,'1+ goals',['g','goals']],assists:[1,'1+ assists',['a','ast','assists']],points:[1,'1+ points',['p','pts','points']],shots:[2,'2+ shots on goal',['s','sog','shots','shotsongoal']],blocks:[1,'1+ blocked shots',['bs','blk','blocks','blockedshots']],saves:[20,'20+ saves',['sv','saves']]}},norm=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,''),escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function count(v){if(v===null||v===undefined||typeof v==='boolean'||!/^\d+$/.test(String(v).trim()))return null;const n=Number(v);return Number.isSafeInteger(n)?n:null}
function measured(key,v){
 if(['passYds','rushYds','recYds'].includes(key)&&/^-\d+$/.test(String(v))&&Number.isSafeInteger(Number(v)))return Number(v);
 return count(v);
}
function positiveTime(v){if(typeof v==='boolean'||v===null||v===undefined)return false;const s=String(v).trim(),clock=s.match(/^(\d+):(\d{2})$/);return clock?+clock[2]<60&&(+clock[1]>0||+clock[2]>0):/^\d+(?:\.\d+)?$/.test(s)&&+s>0}
function time(v){if(v==null||typeof v==='boolean'||typeof v==='symbol')return null;const s=String(v).trim(),m=s.match(/^(\d+):(\d{2})$/);return m?+m[2]<60?+m[1]+ +m[2]/60:null:/^\d+(?:\.\d+)?$/.test(s)?Number(s):null}
function opportunitySpec(sport,category){
 const spec={};
 if(sport==='nhl')spec.iceTime=['toi','timeonice','min','minutes'];
 if(['soccer','nba','ncaab'].includes(sport))spec.minutes=['min','minutes','minutesplayed'];
 if(['nba','ncaab'].includes(sport)){spec.fga=['fga','fieldgoalsattempted','fg'];spec.threeAtt=['3pa','threepointfieldgoalsattempted','3pt'];spec.fta=['fta','freethrowsattempted','ft']}
 if(['nfl','ncaa'].includes(sport)){if(/pass/.test(category))spec.passAtt=['att','passingattempts','catt','completionspassingattempts'];if(/rush/.test(category))spec.rushAtt=['car','att','rushingattempts','carries'];if(/receiv/.test(category))spec.targets=['tgts','tgt','targets','receivingtargets']}
 if(sport==='mlb'){if(/bat|hit/.test(category)){spec.plateAppearances=['pa','plateappearances'];spec.atBats=['ab','atbats']}if(/pitch/.test(category))spec.pitchCount=['pc','pitches','pitchcount','pcst','pitchcountstrikes']}
 return spec
}
function opportunityValue(key,v){if(['minutes','iceTime'].includes(key))return time(v);if(v==null||typeof v==='symbol')return null;const str=String(v).trim(),pair=str.match(/^(\d+)[-\/](\d+)$/);
 if(pair&&['passAtt','fga','threeAtt','fta'].includes(key))return +pair[1]<=+pair[2]?count(pair[2]):null;
 if(pair&&key==='pitchCount')return +pair[2]<=+pair[1]?count(pair[1]):null;return count(v)}
const CONFLICT=Symbol('conflicting provider value');
function metrics(group,row){const values=new Map(),raw=row.stats||row.statistics||[];function put(key,value){const k=norm(key);if(k){const old=values.get(k);if(old===undefined)values.set(k,value);else if(String(old)!==String(value))values.set(k,CONFLICT)}}
 if(Array.isArray(raw))raw.forEach((v,i)=>{if(v&&typeof v==='object'){for(const k of [v.name,v.abbreviation,v.label])put(k,v.displayValue??v.value)}else for(const k of [group.keys?.[i],group.labels?.[i],group.names?.[i]])put(k,v)});return values}
// Match-reported role, not a player's generic roster position.
function soccerRole(value){const v=norm(value);if(/^(g|gk|goalkeeper)$/.test(v))return 'goalkeeper';if(/^(f|fw|st|cf|lw|rw|fwd|forward|striker|centerforward|winger|leftwing|rightwing)$/.test(v))return 'attack';if(/^(d|df|cb|lb|rb|def|lwb|rwb|defender|centerback|leftback|rightback|wingback)$/.test(v))return 'defense';if(/^(m|mf|cm|dm|am|mid|lm|rm|midfielder|centralmidfielder|defensivemidfielder|attackingmidfielder|leftmidfielder|rightmidfielder)$/.test(v))return 'midfield';return null}
function soccerFormation(v){return typeof v==='string'&&/^\d(?:-\d){1,4}$/.test(v)&&v.split('-').every(n=>+n>0)&&v.split('-').reduce((n,x)=>n+ +x,0)===10?v:null}
function readGame(scope,event,summary,teamId,cutoff){const sport=String(scope).split(':')[0],config=configs[sport],c=event?.competitions?.[0],id=String(event?.id||''),kickoff=c?.date||event?.date;
 if(!config||!T||!T.route(scope)||!id||!finite(cutoff)||!finite(ts(kickoff))||ts(kickoff)>=cutoff||!c||!(c.status?.type?.completed===true||event.status?.type?.completed===true))return null;
 const sides=(c.competitors||[]).map(x=>({id:String(x.team?.id||''),side:x.homeAway})),fixture={scope,gameId:id,eventId:id,kickoff,sides},matched=T.identity(fixture,summary,true);
 if(!matched||c.status?.type?.completed===false||event.status?.type?.completed===false||!sides.some(x=>x.id===String(teamId))||ts(matched.date||matched.startDate)>=cutoff||[c.status?.type,event.status?.type,matched.status?.type].some(s=>/cancel|abandon|postpon|suspend|forfeit|walkover|retir|disqual/i.test([s?.name,s?.detail,s?.description].join(' '))))return null;
 // Schedule and summary may both claim completion but disagree on the final.
 // A concrete contradiction is not a missing score and invalidates this history.
 if(matched.competitors.some(x=>{const y=c.competitors.find(q=>q.homeAway===x.homeAway&&String(q.team?.id)===String(x.team?.id));const a=count(x.score),b=count(y?.score);return a!==null&&b!==null&&a!==b}))return null;
 // An athlete ID cannot belong to both participants in one physical fixture.
 // Include roster and box representations before merging any individual stats.
 const owner=new Map(),ambiguous=new Set(),participants=new Set(sides.map(x=>x.id)),record=(team,row)=>{const pid=String((row.athlete||row.player)?.id||'');if(!participants.has(team)||!pid)return;if(owner.has(pid)&&owner.get(pid)!==team)ambiguous.add(pid);else owner.set(pid,team)};
 for(const b of summary.boxscore?.players||[])for(const group of b.statistics||[])for(const row of group.athletes||[])record(String(b.team?.id),row);
 if(sport==='soccer')for(const b of summary.rosters||[])for(const row of b.roster||[])record(String(b.team?.id),row);
 const nameIdentity=n=>String(n).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const players=new Map();function absorb(row,group={},matchRoster=false){const a=row.athlete||row.player||{},pid=String(a.id||''),name=a.displayName||a.fullName||'',pos=String(a.position?.abbreviation||row.position?.abbreviation||row.position?.displayName||''),category=norm(group.name||group.displayName||group.type);
  if(!pid||!name||ambiguous.has(pid)||row.didNotPlay===true||row.dnp===true||row.active===false||/did not play|dnp|inactive/i.test(String(row.status?.name||row.status||'')))return;
  const goalie=sport==='nhl'&&(/^(g|gk|goalie|goaltender)$/i.test(pos)||/goalie|goaltend/.test(category)),v=metrics(group,row),m=players.get(pid)||{id:pid,name,goalie:null,participated:false,values:{},opportunities:{},position:pos,started:null,conflicts:new Set()};
  if(nameIdentity(m.name)!==nameIdentity(name)){m.invalid=true;players.set(pid,m);return}
  if(m.goalie!==null&&m.goalie!==goalie){m.invalid=true;players.set(pid,m);return}m.goalie=goalie;
  if(pos&&m.position&&pos!==m.position)m.conflicts.add('position');else if(pos)m.position=pos;
  if(sport==='soccer'&&matchRoster&&row.starter===true){const roles=[row.position?.abbreviation,row.position?.displayName,row.position?.name].map(soccerRole).filter(Boolean);if(new Set(roles).size>1||m.matchRole&&roles.some(r=>r!==m.matchRole))m.conflicts.add('matchRole');else if(roles.length)m.matchRole=roles[0]}
  const starter=typeof row.starter==='boolean'?row.starter:/^starters?$/.test(category)?true:/^bench$/.test(category)?false:null;
  if(starter!==null){if(m.started!==null&&m.started!==starter)m.conflicts.add('started');else m.started=starter}
  for(const [key,aliases] of Object.entries(opportunitySpec(sport,category))){
   if(aliases.some(k=>v.get(k)===CONFLICT)){m.conflicts.add(key);continue}
   const vals=aliases.filter(k=>v.has(k)).map(k=>opportunityValue(key,v.get(k))).filter(finite);
   if(vals.length){if(vals.some(n=>n!==vals[0])||(Object.hasOwn(m.opportunities,key)&&m.opportunities[key]!==vals[0]))m.conflicts.add(key);else m.opportunities[key]=vals[0];if(vals.some(n=>n>0))m.participated=true}
  }
  if(row.starter===true||row.subbedIn===true||row.substituteIn===true||['toi','timeonice','min','minutes','minutesplayed'].some(k=>positiveTime(v.get(k))))m.participated=true;
  for(const [key,[,,aliases,section]] of Object.entries(config)){if(section&&!section.test(category))continue;if(sport==='nhl'&&(goalie?key!=='saves':key==='saves')||sport==='soccer'&&/goalkeep|goaltend/.test(category))continue;if(aliases.some(k=>v.get(k)===CONFLICT)){m.conflicts.add(key);continue}const vals=aliases.filter(k=>v.has(k)).map(k=>measured(key,v.get(k))).filter(x=>x!==null);if(!vals.length)continue;if(vals.some(n=>n!==vals[0])||(Object.hasOwn(m.values,key)&&m.values[key]!==vals[0]))m.conflicts.add(key);else m.values[key]=vals[0];if(vals.some(n=>n>0))m.participated=true}
  players.set(pid,m)
 }
 for(const b of summary.boxscore?.players||[])if(String(b.team?.id)===String(teamId))for(const group of b.statistics||[])for(const row of group.athletes||[])absorb(row,group);
 if(sport==='soccer')for(const b of summary.rosters||[])if(String(b.team?.id)===String(teamId))for(const row of b.roster||[])absorb(row,{},true);
 const rows=[...players.values()].filter(p=>!p.invalid&&p.participated).map(p=>({id:p.id,name:p.name,position:p.conflicts.has('position')?'':p.position,started:p.conflicts.has('started')?null:p.started,...(p.started===true&&!p.conflicts.has('started')&&!p.conflicts.has('matchRole')&&p.matchRole?{matchRole:p.matchRole}:{}),values:Object.fromEntries(Object.entries(p.values).filter(([k])=>!p.conflicts.has(k))),opportunities:Object.fromEntries(Object.entries(p.opportunities).filter(([k])=>!p.conflicts.has(k)))})).filter(p=>Object.keys(p.values).length||Object.keys(p.opportunities).length||p.started===true).sort((a,b)=>a.id.localeCompare(b.id));
 const rosters=(summary.rosters||[]).filter(x=>String(x.team?.id)===String(teamId)),xi=rosters.length===1?(rosters[0].roster||[]).filter(x=>x.starter===true):[],formation=sport==='soccer'&&xi.length===11&&new Set(xi.map(x=>String(x.athlete?.id||''))).size===11&&xi.every(x=>x.athlete?.id&&!ambiguous.has(String(x.athlete.id)))&&soccerFormation(rosters[0].formation)?rosters[0].formation:null;
 const sameScore=matched.competitors.every(x=>{const y=c.competitors.find(q=>q.homeAway===x.homeAway&&String(q.team?.id)===String(x.team?.id));return y&&/^\d+$/.test(String(x.score??''))&&String(x.score)===String(y.score)}),flow=T.scoreFlow(scope,matched)||(sameScore?T.scoreFlow(scope,c):null);
 const regulationVerified=sport==='soccer'&&![c.status?.type,event.status?.type,matched.status?.type].some(s=>/extra.time|after.extra|penalt|shootout|aet|status_final_(et|pk)|\b(?:ET|PK|PSO)\b/i.test([s?.name,s?.description,s?.detail,s?.shortDetail].join(' ')))&&!matched.competitors?.some(q=>Number(q.shootoutScore)>0);
 return rows.length?{...(sport==='soccer'?{regulationVerified,...(regulationVerified&&sameScore&&/^\d+$/.test(String(matched.competitors.find(x=>String(x.team?.id)===String(teamId))?.score??''))?{teamGoals:Number(matched.competitors.find(x=>String(x.team?.id)===String(teamId)).score)}:{})}:{}),scope,eventId:id,teamId:String(teamId),opponentId:sides.find(s=>s.id!==String(teamId))?.id,kickoff:new Date(ts(kickoff)).toISOString(),source:T.BASE+T.route(scope)+'/summary?event='+encodeURIComponent(id),players:rows,observedAt:new Date(cutoff).toISOString(),...(flow?{flow}:{}),...(formation?{formation}:{})}:null
}
function verifiedGames(scope,teamId,games,cutoff){const config=configs[String(scope).split(':')[0]],seen=new Map(),conflicts=new Set();if(!config||!T||!T.route(scope)||!finite(cutoff))return [];
 for(const g of games||[]){if(!g||g.scope!==scope||g.teamId!==String(teamId)||!g.eventId||!finite(ts(g.kickoff))||ts(g.kickoff)>=cutoff||g.observedAt!=null&&!(ts(g.observedAt)<=cutoff&&ts(g.observedAt)>ts(g.kickoff))||g.source!==T.BASE+T.route(scope)+'/summary?event='+encodeURIComponent(g.eventId)||!Array.isArray(g.players))continue;const old=seen.get(g.eventId);if(old&&JSON.stringify(old)!==JSON.stringify(g))conflicts.add(g.eventId);else if(!old)seen.set(g.eventId,g)}
 const valid=[...seen.values()].filter(g=>!conflicts.has(g.eventId)),times=new Map();for(const g of valid)times.set(ts(g.kickoff),(times.get(ts(g.kickoff))||0)+1);
 return valid.filter(g=>times.get(ts(g.kickoff))===1).sort((a,b)=>ts(b.kickoff)-ts(a.kickoff)||a.eventId.localeCompare(b.eventId)).slice(0,15)
}
const roleMetrics={nfl:['passAtt','rushAtt','targets'],ncaa:['passAtt','rushAtt','targets'],nba:['minutes','fga','threeAtt','fta'],ncaab:['minutes','fga','threeAtt','fta'],nhl:['iceTime'],soccer:['minutes','starts'],mlb:['plateAppearances','atBats','pitchCount']};
function roles(scope,teamId,games,forecast){
 if(!I||!forecast)return [];
 const sport=String(scope).split(':')[0],sample=verifiedGames(scope,teamId,games,Math.min(forecast.now,ts(forecast.date))),players=new Map();
 for(const g of sample){for(const p of g.players){if(!p?.id||!p.name||g.players.filter(x=>x.id===p.id).length!==1)continue;const x=players.get(p.id)||{id:p.id,name:p.name,position:p.position,rows:[]};x.rows.push({gameId:g.eventId,date:g.kickoff,...p.opportunities,started:p.started,starts:typeof p.started==='boolean'?Number(p.started):null});players.set(p.id,x)}}
 const out=[];for(const x of players.values()){const metrics=(roleMetrics[sport]||[]).filter(k=>x.rows.filter(r=>finite(r[k])).length>=5);if(!metrics.length)continue;const preferred=sport==='mlb'&&metrics.includes('pitchCount')?'pitchCount':/^(WR|TE)$/i.test(x.position)&&metrics.includes('targets')?'targets':metrics[0];
 const role=I.roleProfile({sport,playerId:x.id,teamId,gameId:forecast.id,kickoff:forecast.date,now:forecast.now,position:x.position,metric:preferred,rows:x.rows,secondary:metrics});
 if(role)out.push({name:x.name,position:x.position,role})}
 return out.sort((a,b)=>Number(b.role.changed)-Number(a.role.changed)||(b.role.sample||0)-(a.role.sample||0)||a.name.localeCompare(b.name))
}
function summarize(scope,teamId,games,cutoff,forecast=null){const config=configs[String(scope).split(':')[0]];if(!config)return [];
 const sample=verifiedGames(scope,teamId,games,cutoff),observed=new Map(),byRole=new Map(roles(scope,teamId,games,forecast).map(p=>[p.role.playerId,p.role]));

 for(const g of sample){const ids=new Set();for(const p of g.players){if(!p?.id||!p.name||ids.has(p.id)||g.players.filter(x=>x.id===p.id).length!==1)continue;ids.add(p.id);for(const [metric,[threshold,label]] of Object.entries(config)){const n=measured(metric,p.values?.[metric]??(config[metric][2].length===0?p.opportunities?.[metric]:undefined));if(n===null)continue;const key=p.id+'|'+metric,entry=observed.get(key)||{playerId:p.id,name:p.name,metric,label,threshold,values:[],rows:[]};entry.values.push(n);entry.rows.push({gameId:g.eventId,date:g.kickoff,value:n,workload:p.opportunities?.[I?.workloadKey(scope,metric)]});observed.set(key,entry)}}}
 return [...observed.values()].filter(p=>p.values.length>=5).map(({values,rows,...p})=>({...p,...(byRole.has(p.playerId)?{roleEvidence:byRole.get(p.playerId)}:{}),...(forecast&&I?{intelligence:I.analyze({sport:scope,metric:p.metric,line:p.threshold,gameId:forecast.id,playerId:p.playerId,teamId,kickoff:forecast.date,now:forecast.now,roleStable:byRole.get(p.playerId)?.stable===true,rows})}:{}),n:values.length,hits:values.filter(v=>v>=p.threshold).length,average:values.reduce((a,b)=>a+b,0)/values.length})).sort((a,b)=>b.hits/b.n-a.hits/a.n||b.n-a.n||b.average-a.average||a.playerId.localeCompare(b.playerId))
}
function renderThresholds(x){
 if(!I?.ladderValid(x))return '';
 const lines=x.milestones,fmt=v=>(100*v).toFixed(1)+'%',d=x.distribution,w=x.workloadConversion;
 if(!lines.length)return '';
 const exposure={passAtt:'pass attempt',rushAtt:'carry',targets:'target',minutes:'minute',iceTime:'minute on ice',pitchCount:'pitch',plateAppearances:'plate appearance'};
 const workload=w&&finite(w.perOpportunity)&&w.n>=8&&exposure[w.metric]?'<p>Observed production per '+escape(exposure[w.metric])+': '+escape(w.perOpportunity.toFixed(2))+' across '+escape(w.n)+' matched appearances.'+(w.lower&&w.upper?' At or below '+escape(w.cut.toFixed(1))+' opportunities: '+escape(w.lower.hits)+'/'+escape(w.lower.n)+' reached the selected milestone; above: '+escape(w.upper.hits)+'/'+escape(w.upper.n)+'.':'')+'</p>':'';
 return '<details class="cp-fold"><summary>Milestone distribution · '+escape(x.sample)+' appearances</summary><p>Unvalidated statistical estimates, not selections or confirmed lineup predictions. Historical 95% hit-rate interval for the selected line: '+escape(fmt(x.historicalInterval[0]))+'–'+escape(fmt(x.historicalInterval[1]))+'.</p>'+
  (d&&[d.q1,d.median,d.q3].every(finite)?'<p>Observed middle 50%: '+escape(d.q1)+'–'+escape(d.q3)+' · median '+escape(d.median)+'</p>':'')+workload+
  lines.map(r=>'<p>'+escape(r.line)+'+ · '+escape(r.hits)+'/'+escape(x.sample)+' observed · '+escape(fmt(r.enhanced.yes))+' model estimate · '+escape(fmt(r.stress))+' conservative estimate</p>').join('')+'</details>';
}
function render(data,scope,fixture,now=Date.now(),current=null){const sport=String(scope).split(':')[0],config=configs[sport],cut=Math.min(now,ts(fixture?.date));if(!config||!finite(cut))return '';let body='';
 if(data?.status==='ready'&&data.researchScope===scope&&data.researchKickoff===fixture.date&&data.researchGameId===String(fixture.id)){const teams=(fixture.competitors||[]).map(t=>({id:String(t.team?.id||''),name:t.team?.displayName||t.team?.name||'',side:t.homeAway}));if(teams.length===2&&teams.every(t=>t.id)&&teams[0].id!==teams[1].id)body=teams.map(t=>{const team=(data.teams||[]).find(x=>x.teamId===t.id),rows=summarize(scope,t.id,team?.research,cut,{id:fixture.id,date:fixture.date,now});return '<h3>'+escape(t.name)+'</h3>'+Object.entries(config).map(([metric,[,label]])=>{const subset=rows.filter(x=>x.metric===metric).slice(0,3);return subset.length?'<h4>'+escape(label)+'</h4>'+subset.map(p=>'<div class="player-projection"><div><strong>'+escape(p.name)+'</strong><small>'+escape(p.hits)+'/'+escape(p.n)+' recorded appearances · '+escape(Math.round(100*p.hits/p.n))+'% observed</small>'+'</div><div class="projection-value">Avg '+escape(p.average.toFixed(1))+'</div></div>'+renderThresholds(p.intelligence)).join(''):''}).join('')+renderRoles(roles(scope,t.id,team?.research,{id:fixture.id,date:fixture.date,now}),verifiedGames(scope,t.id,team?.research,cut),sport==='soccer'&&current?.lineupFixture?.id===String(fixture.id)&&current.lineupFixture.date===fixture.date&&current.lineupFixture.participants===(fixture.competitors||[]).map(c=>c.homeAway+':'+String(c.team?.id)).sort().join('|')&&ts(current?.lineupAt)<=now&&ts(current?.lineupAt)<ts(fixture.date)?current.lineups?.[t.side]:null)+(rows.length||!Object.keys(config).length?'':'<p class="muted">Insufficient identity-verified player appearances.</p>')}).join('')}
 return '<section class="panel"><h2>'+ (Object.keys(config).length?'Observed player milestones':'Observed player roles')+'</h2><p class="note">Completed ESPN box scores only · up to 15 prior team games · at least five explicit appearances per statistic. Observed frequencies are not forecast probabilities, confirmed starters, or market picks.</p>'+(body||'<p class="muted">Verified historical player evidence is loading or unavailable.</p>')+'</section>'
}
function renderRoles(rows,games,current){const formations=games.filter(g=>g.formation).slice(0,5).map(g=>g.formation),formation=formations.length?'<p class="note">Most recent recorded starting formation: '+escape(formations[0])+(formations.some(f=>f!==formations[0])?' · prior formation changed':'')+' (historical, not a confirmed upcoming lineup).</p>':'';
 const currentShape=current?.players?.length===11&&/^\d(?:-\d){1,4}$/.test(current.formation||'')?'<p class="note">Reported starting formation: '+escape(current.formation)+(formations.length&&formations[0]!==current.formation?' · change from last recorded formation':'')+'</p>':'';
 return formation+currentShape+(rows.length?'<h4>Observed role and workload</h4>'+rows.slice(0,12).map(({name,role:r})=>'<div class="player-projection"><div><strong>'+escape(name)+'</strong><small>'+escape(r.functionalRole)+' · '+escape(r.trend)+(r.lineup?.changed?' · starter participation changed':'')+'</small></div><div class="projection-value">'+(r.sample?escape(r.recent.toFixed(1))+' vs '+escape(r.prior.toFixed(1)):'—')+'</div></div>').join(''):'<p class="muted">Insufficient verified role history.</p>')}
// Match-day player research is deliberately limited to these three competitions.
function soccerPlayerScope(scope){return ['soccer:eng.1','soccer:uefa.champions','soccer:fifa.world'].includes(scope)}
// Condition on role/formation only where independently measured opportunity
// actually differs across historical groups. No formation-based multiplier.
function soccerRoleHistory(history,data,lineup,player){
 const reportedRoles=[player.position,player.positionName].map(soccerRole).filter(Boolean),currentRole=new Set(reportedRoles).size===1?reportedRoles[0]:null,currentFormation=soccerFormation(lineup.formation),pairs=history.map((g,i)=>({g,p:data[i]})).filter(x=>x.p?.started===true&&finite(x.p.opportunities?.minutes)&&x.p.opportunities.minutes>=60);
 const groups=(key)=>{const m=new Map();for(const x of pairs){const k=key(x);if(k){if(!m.has(k))m.set(k,[]);m.get(k).push(x)}}return [...m.values()].filter(a=>a.length>=3)};
 const mean=(rows,fn)=>{const v=rows.map(fn).filter(finite);return v.length>=3&&v.length===rows.length?v.reduce((a,b)=>a+b,0)/v.length:null};
 const contrast=(a,b,fn,delta)=>{const x=mean(a,fn),y=mean(b,fn);return finite(x)&&finite(y)&&Math.abs(x-y)>=delta&&Math.abs(x-y)/Math.max(1,x,y)>=.2};
 const material=rows=>rows.some((a,i)=>rows.slice(i+1).some(b=>contrast(a,b,x=>x.p.opportunities.minutes,15)||contrast(a,b,x=>x.p.values?.shots,1)||contrast(a,b,x=>x.p.values?.shotsOnTarget,1)));
 const byRole=material(groups(x=>['goalkeeper','attack','midfield','defense'].includes(x.p.matchRole)?x.p.matchRole:null)),byFormation=material(groups(x=>soccerFormation(x.g.formation)));
 if(!byRole&&!byFormation)return {applied:false,history,data};
 if(byRole&&!currentRole||byFormation&&!currentFormation)return {applied:true,history:[],data:[]};
 const chosen=pairs.filter(x=>(!byRole||x.p.matchRole===currentRole)&&(!byFormation||soccerFormation(x.g.formation)===currentFormation));
 return {applied:true,history:chosen.map(x=>x.g),data:chosen.map(x=>x.p),evidence:{policy:'soccer-observed-role-formation-v1',role:byRole?currentRole:null,formation:byFormation?currentFormation:null,comparableGames:chosen.length,observedGames:pairs.length}};
}
// Soccer: only starters with a measured, stable goal/assist expectation above one.
// No price input, no implied comparison, and no claims of prospective calibration.
function soccerCandidates(scope,g,script,teamGoals,teams,e,now=Date.now()){
 const kick=ts(g?.date),f=e?.lineupFixture,ids=(g?.competitors||[]).map(c=>c.homeAway+':'+String(c.team?.id)).sort().join('|');
 if(!soccerPlayerScope(scope)||(g?.sourcePath&&g.sourcePath!=='soccer/'+scope.slice(7))||!script||script.scope!==scope||script.gameId!==String(g.id)||ts(script.kickoff)!==kick||!(kick>now)||!['away','home'].every(s=>Number.isSafeInteger(script.score?.[s])&&script.score[s]>=0&&(g.competitors||[]).filter(c=>c.homeAway===s&&String(c.team?.id)===script[s+'Id']).length===1)||script.awayId===script.homeId||f?.id!==String(g.id)||ts(f?.date)!==kick||f?.participants!==ids||!(ts(e.lineupAt)<=now&&ts(e.lineupAt)<kick))return [];
 const rows=[];
 for(const side of ['away','home']){
  // A positive fractional xG can coexist with a zero-goal scoreline.
  // The authoritative scoreline decides whether this side can contribute a goal/assist selection.
  if(script.score[side]===0||!finite(teamGoals?.[side])||teamGoals[side]<=0||!Array.isArray(e.lineups?.[side]?.players)||e.lineups[side].players.length!==11||new Set(e.lineups[side].players.map(p=>p.id)).size!==11)continue;
  const teamId=script[side+'Id'],team=teams?.find(t=>String(t.teamId)===teamId),history=verifiedGames(scope,teamId,team?.research,now).filter(r=>r.regulationVerified===true);
  for(const p of e.lineups[side].players){
   let data=history.map(game=>game.players.filter(x=>x.id===String(p.id))).map(x=>x.length===1?x[0]:null);
   if(data.length<8||!data.slice(0,5).every(x=>x?.started===true&&x.opportunities?.minutes>=60))continue;
   const cohort=soccerRoleHistory(history,data,e.lineups[side],p);if(cohort.applied){if(cohort.history.length<8)continue;data=cohort.data}
   for(const metric of ['goals','assists']){
    const values=data.filter(x=>x?.started===true&&finite(x.opportunities?.minutes)&&x.opportunities.minutes>=60).map(x=>x.values?.[metric]);
    if(values.length<8||values.some(v=>!Number.isSafeInteger(v)||v<0)||!data.slice(0,5).every(x=>Number.isSafeInteger(x?.values?.[metric])))continue;
    const mean=values.reduce((s,v,i)=>s+v*(i<5?2:1),0)/(values.length+5),recent=values.slice(0,5).filter(v=>v>=1).length,hit=values.filter(v=>v>=1).length;
    const paired=cohort.history.filter((game,i)=>data[i]?.started===true&&finite(data[i].opportunities?.minutes)&&data[i].opportunities.minutes>=60&&Number.isSafeInteger(data[i].values?.[metric])&&Number.isSafeInteger(game.teamGoals)&&game.teamGoals>=0);
    const averageGoals=paired.length>=8?paired.reduce((s,x)=>s+x.teamGoals,0)/paired.length:null,ratio=finite(averageGoals)&&averageGoals>0?Math.max(.65,Math.min(1.35,teamGoals[side]/averageGoals)):null,baseProbability=(hit+1)/(values.length+2);
    rows.push({playerId:String(p.id),name:p.name,teamId,side,metric,expected:mean,sample:values.length,hits:hit,recentHits:recent,researchProbability:baseProbability,...(cohort.evidence?{roleContext:cohort.evidence}:{}),...(finite(ratio)&&!cohort.applied?{contextTrial:{ratio,expected:mean*ratio,probability:1-Math.pow(1-baseProbability,ratio),sample:paired.length}}:{}),probabilityStatus:'unvalidated research'});
   }
  }
 }
 return rows;
}
function soccerModerate(scope,g,script,teamGoals,teams,e,now=Date.now(),learning=null){
 const M=root.CurrentscyMarginLearning||(typeof require==='function'?require('../ai-core/margin-learning.js'):null);
 const rows=soccerCandidates(scope,g,script,teamGoals,teams,e,now).map(r=>M?.soccerPlayerMode(learning,scope,script.source,r.metric,now)&&r.contextTrial?{...r,expected:r.contextTrial.expected,contextApplied:true}:r).filter(r=>r.expected>1&&r.expected<=teamGoals[r.side]&&r.recentHits>=4&&r.hits/r.sample>=.85);
 // Every projected goal can accommodate at most one scorer and one assister.
 // Bound each category by the projected score AND its aggregate expectation;
 // never impose a fixed match-wide player limit or duplicate a player.
 const used=new Set(),total={},counts={};return rows.sort((a,b)=>b.hits/b.sample-a.hits/a.sample||b.expected-a.expected||a.playerId.localeCompare(b.playerId)).filter(r=>{const k=r.side+'|'+r.metric;if(used.has(r.playerId)||(counts[k]||0)>=script.score[r.side]||(total[k]||0)+r.expected>teamGoals[r.side])return false;total[k]=(total[k]||0)+r.expected;counts[k]=(counts[k]||0)+1;used.add(r.playerId);return true})
}
const api={soccerPlayerScope,soccerCandidates,soccerModerate,count,positiveTime,readGame,verifiedGames,roles,summarize,render};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyHistoricalPlayerResearch=api;
})(typeof window!=='undefined'?window:globalThis);
