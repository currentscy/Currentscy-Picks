/* Fixture intelligence: observed formation/manager/usage, conditional attack-defense matchups.
   No formation implies a pressing system, no unknown injuries or pitch conditions inferred. */
(function(root){'use strict';
const VERSION='soccer-tactical-interactions-v2',ts=Date.parse,finite=Number.isFinite,keys=['xg','shots','sot','corners','possession','ppda','pressures','counterShots','setPieceXg','crosses','tackles','interceptions','clearances','saves'];
const E=()=>root.CurrentscySoccerEvidence||(typeof require==='function'?require('../dashboard/soccer-evidence.js'):null);
const num=x=>(typeof x==='number'||typeof x==='string'&&/^[+-]?\d+(?:\.\d+)?$/.test(x.trim()))&&finite(Number(x))?Number(x):null;
function roster(summary,id){const rs=(summary?.rosters||[]).filter(r=>String(r.team?.id)===String(id));return rs.length===1?rs[0]:null}
function personnel(summary,id){
 const r=roster(summary,id);if(!r)return null;
 const c=r.coach||r.manager||r.headCoach,coach=c?.id?{id:String(c.id),name:String(c.displayName||c.fullName||c.name||'')}:null;
 const starters=(r.roster||[]).filter(p=>p.starter===true).map(p=>({id:String(p.athlete?.id||''),position:String(p.position?.abbreviation||p.position?.name||p.position?.displayName||''),place:p.formationPlace??null}));
 const formation=typeof r.formation==='string'&&/^\d(?:-\d){1,4}$/.test(r.formation)&&r.formation.split('-').reduce((s,n)=>s+Number(n),0)===10?r.formation:null;
 return {coach,formation,starters:starters.length===11&&starters.every(p=>p.id)&&new Set(starters.map(p=>p.id)).size===11?starters:null}
}
function environment(summary,g,at){if(!E().identity(summary,g)||ts(at)>=ts(g.date)||!finite(ts(at)))return null;const v=summary.gameInfo?.venue||{},c=summary.header.competitions[0],w=summary.gameInfo?.weather||c.weather||{};return {venueId:v.id?String(v.id):null,venueName:v.fullName||null,neutral:c.neutralSite===true?true:c.neutralSite===false?false:null,surface:typeof v.surface==='string'?v.surface:null,roof:typeof v.roof==='string'?v.roof:null,weather:typeof w.description==='string'?w.description:null,temperature:num(w.temperature),windSpeed:num(w.windSpeed),windUnit:typeof w.windUnit==='string'?w.windUnit:null}}
// Require explicit period scores and verify they reconcile to regulation totals.
function scoreState(summary,id){
 const cs=summary?.header?.competitions?.[0]?.competitors||[],own=cs.find(x=>String(x.team?.id||x.id)===String(id)),opp=cs.find(x=>x!==own);
 if(cs.length!==2||!own||!opp)return null;
 const halves=c=>{const ls=c.linescores;if(!Array.isArray(ls)||ls.length!==2)return null;const v=ls.map(x=>num(x.value??x.displayValue));const total=num(typeof c.score==='object'?c.score?.value??c.score?.displayValue:c.score);return v.every(x=>Number.isInteger(x)&&x>=0)&&total===v[0]+v[1]?v:null};
 const a=halves(own),b=halves(opp);if(!a||!b)return null;
 return {state:a[0]>b[0]?'leading':a[0]<b[0]?'trailing':'level',firstFor:a[0],firstAgainst:b[0],secondFor:a[1],secondAgainst:b[1]}
}
function observedPlayers(summary,id){const r=roster(summary,id);return (r?.roster||[]).filter(p=>p.starter===true&&p.athlete?.id).map(p=>{const stats=p.stats||[],get=names=>{const v=stats.find(x=>names.includes(String(x.name||'').toLowerCase()));return num(v?.value??v?.displayValue)};return {id:String(p.athlete.id),minutes:get(['minutesplayed','minutes']),shots:get(['shotsontarget']),tackles:get(['tackles','totaltackles']),interceptions:get(['interceptions']),clearances:get(['clearances'])}}).filter(p=>p.minutes>=60&&p.minutes<=90)}
// One verified historical event per sample. Conflicting source records
// contribute neither player activity nor tactical formation evidence.
function distinctHistory(rows,cut=Infinity){
 const by=new Map(),bad=new Set();for(const r of rows||[]){const at=ts(r?.date),id=String(r?.gameId||'');if(!id||!finite(at)||at>=cut)continue;const old=by.get(id);if(old&&JSON.stringify(old)!==JSON.stringify(r))bad.add(id);else if(!old)by.set(id,r)}
 return [...by].filter(([id])=>!bad.has(id)).map(([,r])=>r).sort((a,b)=>ts(b.date)-ts(a.date));
}
function playerProfiles(rows,cut=Infinity){const groups={};for(const r of distinctHistory(rows,cut)){const seen=new Map(),bad=new Set();for(const p of r.players||[]){if(!p?.id||!finite(p.minutes)||p.minutes<60||p.minutes>90)continue;const id=String(p.id),old=seen.get(id);if(old&&JSON.stringify(old)!==JSON.stringify(p))bad.add(id);else if(!old)seen.set(id,p)}for(const [id,p] of seen)if(!bad.has(id))(groups[id]??=[]).push(p)};return Object.fromEntries(Object.entries(groups).flatMap(([id,rs])=>{const a=rs.filter(x=>finite(x.shots)&&x.shots>=0),d=rs.filter(x=>[x.tackles,x.interceptions,x.clearances].every(v=>finite(v)&&v>=0));if(a.length<3&&d.length<3)return [];const rate=(xs,fn)=>xs.reduce((s,x)=>s+fn(x)*90/x.minutes,0)/xs.length;return [[id,{n:rs.length,attack:a.length>=3?Math.min(1,rate(a,x=>x.shots)/3):null,defense:d.length>=3?Math.min(1,rate(d,x=>x.tackles+x.interceptions+x.clearances)/10):null,source:'ESPN observed starter activity; proxy not direct duel success',attackN:a.length,defenseN:d.length}]]}))}
function snapshot(summary,g,id,at,target){
 const stats=E().historical(summary,g,id,at,target);if(!stats)return null;
 const s=E().sides(g),other=String(s.away.id)===String(id)?s.home.id:s.away.id;
 const conflicting=(E().lineupConflict?.(summary,g)!==false);
 return {...stats,own:conflicting?null:personnel(summary,id),opponent:conflicting?null:personnel(summary,other),scoreState:scoreState(summary,id),players:conflicting?[]:observedPlayers(summary,id)};
}
const style=r=>{const p=r?.stats?.possession;if(!finite(p)||p<0||p>100)return null;return p>=55?'possession-heavy':p<=45?'low-possession':'balanced'};
function profile(rows,current,kick,cut=ts(kick)){
 const rs=distinctHistory(rows,Math.min(ts(kick),cut));
 const coach=current?.coach?.id,matched=coach?rs.filter(r=>r.own?.coach?.id===coach):[],base=coach?matched:rs,formation=current?.formation,formed=formation?base.filter(r=>r.own?.formation===formation):[];
 const stable=formed.length>=3?formed:base,scope=formed.length>=3?(coach?'same-coach-and-formation':'same-formation-coach-unknown'):coach?'same-reported-coach':'team-history-coach-unknown';
 const styles=stable.map(style).filter(Boolean),counts=Object.fromEntries(['possession-heavy','low-possession','balanced'].map(k=>[k,styles.filter(x=>x===k).length])),rank=Object.keys(counts).sort((a,b)=>counts[b]-counts[a]);
 const dominant=styles.length>=3&&counts[rank[0]]/styles.length>=.6?rank[0]:null;
 const usage={};for(const p of current?.starters||[]){const known=stable.filter(r=>r.own?.starters),n=known.filter(r=>r.own.starters.some(x=>x.id===p.id)).length;if(known.length>=3)usage[p.id]={starts:n,observedMatches:known.length,position:p.position}}
 const bins={};for(const r of stable){const f=r.opponent?.formation,p=r.against?.possession,oppStyle=finite(p)&&p>=0&&p<=100?p>=55?'possession-heavy':p<=45?'low-possession':'balanced':null;for(const k of [f?'formation:'+f:null,oppStyle?'style:'+oppStyle:null].filter(Boolean))(bins[k]??=[]).push(r)}
 const compare=rows=>Object.fromEntries(keys.flatMap(k=>{const a=rows.filter(r=>finite(r.stats?.[k])&&finite(r.against?.[k]));return a.length>=3?[[k,{for:a.reduce((s,r)=>s+r.stats[k],0)/a.length,against:a.reduce((s,r)=>s+r.against[k],0)/a.length,n:a.length}]]:[]}));
 // Counter-response cohorts are disjoint and use only known opponent
 // formation/possession categories; unknown styles never count as "other".
 const shotCounter={};for(const key of Object.keys(bins)){
  const type=key.split(':')[0]+':',own=bins[key],elsewhere=Object.entries(bins).filter(([k])=>k.startsWith(type)&&k!==key).flatMap(([,rows])=>rows);
  const paired=rs=>{const v=rs.filter(r=>[r.stats?.sot,r.against?.sot].every(x=>finite(x)&&x>=0&&x<=40));return v.length>=3?{n:v.length,for:v.reduce((n,r)=>n+r.stats.sot,0)/v.length,against:v.reduce((n,r)=>n+r.against.sot,0)/v.length}:null};
  const matched=paired(own),other=paired(elsewhere);
  if(matched&&other)shotCounter[key]={matched,other};
 }
 const stateRows=stable.map(r=>r.scoreState).filter(x=>x&&['leading','trailing','level'].includes(x.state)&&['firstFor','firstAgainst','secondFor','secondAgainst'].every(k=>Number.isInteger(x[k])&&x[k]>=0));const stateStats=rs=>({n:rs.length,firstFor:rs.reduce((s,r)=>s+r.firstFor,0),firstAgainst:rs.reduce((s,r)=>s+r.firstAgainst,0),secondFor:rs.reduce((s,r)=>s+r.secondFor,0),secondAgainst:rs.reduce((s,r)=>s+r.secondAgainst,0)});const gameStates={all:stateStats(stateRows),...Object.fromEntries(['leading','trailing','level'].map(k=>[k,stateStats(stateRows.filter(r=>r.state===k))]))};
 return {gameStates,shotCounter,scope,n:stable.length,coach:current?.coach||null,formation:formation||null,dominantStyle:dominant,styleN:styles.length,usage,baseline:compare(stable),splits:Object.fromEntries(Object.entries(bins).filter(([,r])=>r.length>=3).map(([k,r])=>[k,compare(r)]))};
}
function matchup(a,h){const out=[];for(const [side,p,o] of [['away',a,h],['home',h,a]]){for(const key of [o.formation?'formation:'+o.formation:null,o.dominantStyle?'style:'+o.dominantStyle:null].filter(Boolean)){const own=p.splits[key];if(!own)continue;for(const metric of ['xg','sot','counterShots','setPieceXg','crosses']){const x=own[metric],b=p.baseline[metric],d=o.baseline[metric];if(!x||!b||!d)continue;out.push({side,condition:key,metric,n:x.n,opponentN:d.n,attackRelative:x.for-b.for,defenseRelative:x.against-b.against,opponentAllows:d.against,scope:p.scope})}}}return out}
// Nonoverlapping opponent-condition cohorts. Only same-league observations
// supplied by the verified collector; never treat absent xG as zero.
function conditionalSide(rows,current,opponent,cut){
 const base=distinctHistory(rows,cut).filter(r=>!current?.coach?.id||r.own?.coach?.id===current.coach.id);
 const shaped=current?.formation?base.filter(r=>r.own?.formation===current.formation):base;
 const eligible=shaped.filter(r=>[r.stats?.xg,r.against?.xg].every(v=>finite(v)&&v>=0&&v<=10));
 const oppStyle=r=>{const p=r.against?.possession;return finite(p)&&p>=0&&p<=100?p>=55?'possession-heavy':p<=45?'low-possession':'balanced':null};
 const conditions=[opponent?.formation?['formation',opponent.formation,r=>r.opponent?.formation||null]:null,opponent?.dominantStyle&&opponent.styleN>=3?['style',opponent.dominantStyle,oppStyle]:null].filter(Boolean);
 for(const [kind,value,read] of conditions){
  const matched=eligible.filter(r=>read(r)===value),other=eligible.filter(r=>read(r)&&read(r)!==value);
  if(matched.length<3||other.length<3)continue;
  const summarize=rs=>({n:rs.length,for:rs.reduce((s,r)=>s+r.stats.xg,0)/rs.length,against:rs.reduce((s,r)=>s+r.against.xg,0)/rs.length});
  return {condition:kind+':'+value,matched:summarize(matched),other:summarize(other)};
 }
 return null;
}
function conditionalProbability(trace,base,league){
 const keys=['away','home','draw'],ok=x=>x&&Number.isInteger(x.n)&&x.n>=3&&x.n<=8&&[x.for,x.against].every(v=>finite(v)&&v>=0&&v<=10);
 if(trace?.version!=='same-league-conditional-xg-v1'||trace.league!==league||!keys.every(k=>finite(base?.[k])&&base[k]>=0&&base[k]<=1)||Math.abs(keys.reduce((s,k)=>s+base[k],0)-1)>1e-6)return null;
 const edge=x=>{if(!x||!ok(x.matched)||!ok(x.other)||x.matched.n+x.other.n>8)return null;const n=Math.min(x.matched.n,x.other.n),w=n/(n+10),cap=v=>Math.max(-.3,Math.min(.3,v*w));return {a:cap(x.matched.for-x.other.for),d:cap(x.matched.against-x.other.against)}};
 const a=edge(trace.away),h=edge(trace.home);if(!a||!h)return null;
 const delta=((a.a+h.d)-(h.a+a.d))/2,weights={away:base.away*Math.exp(.25*delta),home:base.home*Math.exp(-.25*delta),draw:base.draw},sum=keys.reduce((s,k)=>s+weights[k],0);
 return Object.fromEntries(keys.map(k=>[k,weights[k]/sum]));
}
// Keep recent observed coaching spells separate, even if a manager returns.
const fullXI=xs=>Array.isArray(xs)&&xs.length===11&&xs.every(x=>x?.id)&&new Set(xs.map(x=>String(x.id))).size===11;
function personnelKey(p){
 return JSON.stringify([p?.coach?.id||null,p?.formation||null,fullXI(p?.starters)?p.starters.map(x=>[String(x.id),String(x.position||'')]).sort((a,b)=>a[0].localeCompare(b[0])):null]);
}
function coachingSide(rows,current,cut){
 const recent=distinctHistory(rows,cut).slice(0,10),coach=current?.coach?.id||null,spell=[];
 if(coach)for(const r of recent){if(r.own?.coach?.id!==coach)break;spell.push(r)}
 const earlier=recent[spell.length],boundary=coach&&earlier?.own?.coach?.id&&earlier.own.coach.id!==coach?'different-reported-coach':coach&&earlier?'unknown-coach':null;
 const formations={};for(const r of spell)if(r.own?.formation)formations[r.own.formation]=(formations[r.own.formation]||0)+1;
 const formation=current?.formation||null,xi=fullXI(current?.starters)?new Set(current.starters.map(x=>String(x.id))):null;
 const comparable=spell.slice(0,8).filter(r=>formation&&r.own?.formation===formation&&xi&&fullXI(r.own?.starters)&&[r.stats?.xg,r.against?.xg].every(v=>finite(v)&&v>=0&&v<=10)).map(r=>({overlap:r.own.starters.filter(p=>xi.has(String(p.id))).length,for:r.stats.xg,against:r.against.xg}));
 const high=comparable.filter(x=>x.overlap>=8),low=comparable.filter(x=>x.overlap<=7);
 const mean=rs=>({n:rs.length,for:rs.reduce((s,x)=>s+x.for,0)/rs.length,against:rs.reduce((s,x)=>s+x.against,0)/rs.length});
 const pair=high.length>=3&&low.length>=3?{matched:mean(high),other:mean(low)}:null;
 const windows=Object.fromEntries([3,5,10].filter(n=>spell.length>=n).map(n=>{const rows=spell.slice(0,n),completed=rows.filter(r=>r.scoreState&&['leading','trailing','level'].includes(r.scoreState.state)&&['firstFor','firstAgainst','secondFor','secondAgainst'].every(k=>Number.isInteger(r.scoreState[k])&&r.scoreState[k]>=0)),formationCounts={};for(const r of rows)if(r.own?.formation)formationCounts[r.own.formation]=(formationCounts[r.own.formation]||0)+1;const lead=completed.filter(r=>r.scoreState.state==='leading'),trail=completed.filter(r=>r.scoreState.state==='trailing'),wins=rs=>rs.filter(r=>r.scoreState.firstFor+r.scoreState.secondFor>r.scoreState.firstAgainst+r.scoreState.secondAgainst).length;return [n,{sample:n,formationCounts,scoreStateSample:completed.length,leadProtection:lead.length?{n:lead.length,wins:wins(lead)}:null,deficitRecovery:trail.length?{n:trail.length,wins:wins(trail)}:null}]}));
 return {coachId:coach,formation,reportedXI:!!xi,windows,observedSpellGames:spell.length,boundary,formations,comparableXI:comparable.length,meanOverlap:comparable.length?comparable.reduce((s,x)=>s+x.overlap,0)/comparable.length:null,continuity:pair};
}
function coachingProbability(trace,base,league){
 if(trace?.version!=='coach-lineup-continuity-v1'||trace.league!==league||![trace.away,trace.home].every(x=>x?.coachId&&x.formation&&x.reportedXI===true&&x.observedSpellGames>=6&&x.continuity))return null;
 return conditionalProbability({version:'same-league-conditional-xg-v1',league,away:trace.away.continuity,home:trace.home.continuity},base,league);
}
function build(summary,g,history,at,league=null){if(!E().identity(summary,g)||!finite(ts(at))||ts(at)>=ts(g.date)||(E().lineupConflict?.(summary,g)!==false))return null;const s=E().sides(g),a=profile(history.away,personnel(summary,s.away.id),g.date,ts(at)),h=profile(history.home,personnel(summary,s.home.id),g.date,ts(at));return {version:VERSION,gameId:String(g.id),kickoff:g.date,observedAt:at,awayId:String(s.away.id),homeId:String(s.home.id),away:a,home:h,interactions:matchup(a,h),...(league?{coachingContext:{version:'coach-lineup-continuity-v1',league,awayKey:personnelKey(personnel(summary,s.away.id)),homeKey:personnelKey(personnel(summary,s.home.id)),away:coachingSide(history.away,personnel(summary,s.away.id),ts(at)),home:coachingSide(history.home,personnel(summary,s.home.id),ts(at))},leagueConditional:{version:'same-league-conditional-xg-v1',league,away:conditionalSide(history.away,personnel(summary,s.away.id),h,ts(at)),home:conditionalSide(history.home,personnel(summary,s.home.id),a,ts(at))}}:{}),environment:environment(summary,g,at),productionChanged:false,limitations:'Observed formation and possession categories are not proof of pressing, individual marking or coaching instructions. Interaction estimates are research-only pending chronological validation.'}}
// Two-stage conditional scoreline distribution: second-half scoring depends on
// the simulated halftime state. Missing state observations shrink to neutral.
function simulate(t,base,{allowTeamContext=false}={}){
 const coachVerified=!!(t?.away?.coach?.id&&t?.home?.coach?.id);
 const scoped=p=>p?.coach?.id||['team-history-coach-unknown','same-formation-coach-unknown'].includes(p?.scope);
 if(!coachVerified&&(!allowTeamContext||!scoped(t?.away)||!scoped(t?.home))||![base?.awayXg,base?.homeXg].every(x=>finite(x)&&x>0))return null;
 const a=t.away.gameStates,h=t.home.gameStates;
 const metrics=['n','firstFor','firstAgainst','secondFor','secondAgainst'],states=['leading','trailing','level'];
 const ok=x=>x&&Number.isInteger(x.n)&&x.n>=0&&x.n<=10&&metrics.slice(1).every(k=>Number.isInteger(x[k])&&x[k]>=0&&x[k]<=20*x.n);
 if(![a,h].every(x=>x&&['all',...states].every(k=>ok(x[k]))&&x.all.n>=5&&metrics.every(m=>states.reduce((n,k)=>n+x[k][m],0)===x.all[m])&&states.filter(k=>x[k].n>=3).length>=2&&x.leading.firstFor-x.leading.firstAgainst>=x.leading.n&&x.trailing.firstAgainst-x.trailing.firstFor>=x.trailing.n&&x.level.firstFor===x.level.firstAgainst))return null;
 const cap=(x,l,u)=>Math.max(l,Math.min(u,x)),poisson=x=>{const p=[Math.exp(-x)];for(let i=1;i<=18;i++)p.push(p[i-1]*x/i);const sum=p.reduce((s,v)=>s+v,0);return p.map(v=>v/sum)};
 const relative=(x,k,metric)=>{const q=x[k],all=x.all;if(q.n<3)return 1;const avg=(all[metric]+5*.7)/(all.n+5),rate=(q[metric]+10*avg)/(q.n+10);return cap(rate/avg,.65,1.45)};
 const first=(x,forKey,againstKey)=>{const f=x.all[forKey],s=x.all[againstKey];return (f+5)/(f+s+10)};
 const af=cap((first(a,'firstFor','secondFor')+first(h,'firstAgainst','secondAgainst'))/2,.35,.65),hf=cap((first(h,'firstFor','secondFor')+first(a,'firstAgainst','secondAgainst'))/2,.35,.65);
 const ap=poisson(base.awayXg*af),hp=poisson(base.homeXg*hf),out={away:0,home:0,draw:0},cache={},scenarios={};
 for(let i=0;i<ap.length;i++)for(let j=0;j<hp.length;j++){
  const as=i>j?'leading':i<j?'trailing':'level',hs=j>i?'leading':j<i?'trailing':'level',w=ap[i]*hp[j];
  const ag=base.awayXg*(1-af)*Math.sqrt(relative(a,as,'secondFor')*relative(h,hs,'secondAgainst')),hg=base.homeXg*(1-hf)*Math.sqrt(relative(h,hs,'secondFor')*relative(a,as,'secondAgainst'));
  const [aq,hq]=cache[as]??(cache[as]=[poisson(ag),poisson(hg)]);
  const q=scenarios[as]??(scenarios[as]={halftimeProbability:0,secondHalfAway:ag,secondHalfHome:hg});q.halftimeProbability+=w;
  for(let k=0;k<aq.length;k++)for(let l=0;l<hq.length;l++)out[i+k>j+l?'away':i+k<j+l?'home':'draw']+=w*aq[k]*hq[l];
 }
 return {...out,scenarios,method:coachVerified?'coach-conditioned halftime state simulation':'observed-team halftime state simulation; coach attribution unverified',coachVerified,productionChanged:false}
}
const api={VERSION,personnel,environment,scoreState,snapshot,profile,matchup,build,simulate,playerProfiles,distinctHistory,conditionalSide,conditionalProbability,personnelKey,coachingSide,coachingProbability};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySoccerTactics=api;
})(typeof window!=='undefined'?window:globalThis);
