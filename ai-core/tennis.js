/* V4.1.5 tennis evidence, shadow forecasting and evaluation. No synthetic stats. */
(function(root){
'use strict';
const VERSION='4.1.7-tennis-3',DAY=86400000;
const finite=x=>typeof x==='number'&&Number.isFinite(x),num=x=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x))?Number(x):null;
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const id=x=>String(x?.athlete?.id||x?.team?.id||x?.id||'');
// Bracket placeholders may have distinct synthetic athlete IDs.
function confirmedPair(ids,names){
 if(!Array.isArray(ids)||!Array.isArray(names)||ids.length!==2||names.length!==2)return false;
 const invalid=/^(?:t[\s.]*b[\s.]*[da]\.?|to be (?:determined|announced|confirmed)|unknown(?: player)?|bye|qualifier(?:\s*\d+)?|winner(?:\s+of\b.*|\s*\d+)?|loser(?:\s+of\b.*|\s*\d+)?|player\s*[12]|pending|alternate(?:\s*\d+)?|n\/a|[-–—]+)$/i;
 const clean=s=>typeof s==='string'?s.trim().replace(/\s+/g,' '):'';
 const keys=ids.map(x=>String(x??'').trim()),labels=names.map(clean);
 return keys.every(x=>x&&!/^(?:0|-1|null|undefined|tbd|tba)$/i.test(x))&&keys[0]!==keys[1]&&labels.every(x=>x&&/\p{L}/u.test(x)&&!invalid.test(x))&&labels[0].toLowerCase()!==labels[1].toLowerCase();
}
const text=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const surface=x=>{const s=String(typeof x==='object'?x?.name||x?.description||'':x||'').toLowerCase();return /\b(clay|terre)\b/.test(s)?'Clay':/\b(grass|gazon|herbe)\b/.test(s)?'Grass':/\b(hard|dur)\b/.test(s)?'Hard':/\b(carpet|moquette)\b/.test(s)?'Carpet':null};
const statNames={firstServe:['firstServePointsWon','firstServePointsWonPct','firstServePointsWonPercentage'],secondServe:['secondServePointsWon','secondServePointsWonPct','secondServePointsWonPercentage'],hold:['serviceGamesWonPct','serviceGamesWonPercentage','serviceGamesHeldPct'],return:['returnGamesWonPct','returnGamesWonPercentage'],breakConvert:['breakPointsConverted','breakPointsWon','breakPointsConvertedPct'],breakSave:['breakPointsSaved','breakPointsSavedPct']};
function rate(v){if(typeof v==='string'){const m=v.trim().match(/^(\d+)\s*[/\-]\s*(\d+)$/);if(m&&+m[2]>0&&+m[1]<=+m[2])return +m[1]/+m[2];if(/^\d+(\.\d+)?%$/.test(v.trim())){const n=parseFloat(v)/100;return n<=1?n:null}}return null}
function stats(c){const o={};for(const [key,names] of Object.entries(statNames)){const s=(Array.isArray(c.statistics)?c.statistics:[]).find(v=>names.includes(v.name)||names.includes(v.abbreviation));if(!s)continue;const v=rate(s.displayValue??s.value);if(v!==null)o[key]=v;else if(/Pct|Percentage/.test(s.name||'')){const n=num(s.value);if(n!==null&&n>=0&&n<=100)o[key]=n/100}}// Additional verified metrics are deliberately excluded from the baseline feature list.
 const extra={firstIn:['firstServePercentage','firstServePct','firstServesInPct','firstServeInPercentage','firstServeInPct'],servePoints:['servicePointsWon','servicePointsWonPct','servicePointsWonPercentage','totalServicePointsWon'],returnPoints:['returnPointsWon','returnPointsWonPct','returnPointsWonPercentage','totalReturnPointsWon'],firstReturn:['firstServeReturnPointsWon','firstServeReturnPointsWonPct','firstServeReturnPointsWonPercentage'],secondReturn:['secondServeReturnPointsWon','secondServeReturnPointsWonPct','secondServeReturnPointsWonPercentage']};
 for(const [k,aliases] of Object.entries(extra)){const s=(Array.isArray(c.statistics)?c.statistics:[]).find(v=>aliases.includes(v.name)||aliases.includes(v.abbreviation));if(!s)continue;const v=rate(s.displayValue??s.value);if(v!==null)o[k]=v;else if(/Pct|Percentage/.test(s.name||'')){const n=num(s.value);if(n!==null&&n>=0&&n<=100)o[k]=n/100}}
 return o}
function rank(c){const v=num(c.curatedRank?.current);return v!==null&&v>0?v:null}
function competitions(e){return [...(e.competitions||[]),...(e.groupings||[]).flatMap(g=>g.competitions||[])]}
// Recent ESPN singles payloads omit athlete.gender. Require a matching
// league, tournament, competition and both athlete UIDs in that case.
function verifiedTour(board,path,e,c){
 const tour=path==='tennis/atp'?'atp':path==='tennis/wta'?'wta':null;
 if(!tour)return null;
 const atp=tour==='atp',uid=atp?'s:850~l:851':'s:850~l:900',singles=atp?'mens-singles':'womens-singles';
 const expected=atp?['male','m','men']:['female','f','women'];
 const genders=c.competitors.map(x=>String(x.athlete?.gender?.name||x.athlete?.gender||'').toLowerCase());
 if(genders.some(g=>g&&!expected.includes(g))||c.type?.slug&&c.type.slug!==singles)return null;
 const leagues=Array.isArray(board.leagues)?board.leagues:[];
 if(leagues.some(l=>l?.slug&&l.slug!==tour||l?.uid&&l.uid!==uid))return null;
 if(genders.every(g=>expected.includes(g)))return tour;
 return leagues.some(l=>l?.slug===tour&&l.uid===uid)&&e.id&&e.uid===uid+'~e:'+e.id&&
  c.type?.slug===singles&&c.uid===e.uid+'~c:'+c.id&&c.competitors.every(x=>
   x.type==='athlete'&&String(x.id)===id(x)&&x.uid===uid+'~a:'+id(x))?tour:null;
}
function normalize(board,path,source){const out=[];for(const e of board.events||[])for(const c of competitions(e)){
 const cs=c.competitors||[],stamp=Date.parse(c.date||c.startDate||e.date),ids=cs.map(id),names=cs.map(x=>x.athlete?.displayName||x.athlete?.fullName||'');
 if(!c.id||cs.length!==2||!cs.every(x=>x.athlete)||!confirmedPair(ids,names)||!finite(stamp))continue;
 const state=c.status?.type||{},desc=[state.name,state.description,state.detail,state.shortDetail].join(' ');
 const status=matchStatus(desc,state),exceptional=['retired','walkover','withdrawn','abandoned','cancelled','defaulted'].includes(status),schedulePending=['postponed','suspended','delayed','live'].includes(status);
 const winner=state.completed&&!exceptional&&cs.filter(x=>x.winner===true).length===1?cs.findIndex(x=>x.winner===true):null;
 const sets=cs.map(x=>(x.linescores||[]).map(s=>num(s.value??s.displayValue)));
 const format=num(c.format?.regulation?.periods??c.bestOf),tourVerified=verifiedTour(board,path,e,c);
 out.push({id:path+':'+c.id,stamp,ids,names,tourVerified,winner,completed:!!state.completed,exceptional,status,schedulePending,actualStart:explicitTime(c.actualStartDate),actualEnd:explicitTime(c.actualEndDate),sets,seeds:cs.map(rank),ranks:[null,null],eventId:String(e.id||''),stats:cs.map(stats),surface:surface(c.surface||c.venue?.surface||e.surface||e.venue?.surface),tier:typeof e.tournament?.level==='string'?e.tournament.level:null,tournament:e.name||null,bestOf:[3,5].includes(format)?format:null,source});
 }return out.map(officialMetadata)}

function explicitTime(value){const t=typeof value==='string'?Date.parse(value):NaN;return finite(t)?t:null}
function matchStatus(desc,state={}){
 const s=String(desc||'');
 if(/walk[\s_-]*over|\bw\/o\b/i.test(s))return 'walkover';
 if(/withdraw/i.test(s))return 'withdrawn';
 if(/retir/i.test(s))return 'retired';
 if(/abandon/i.test(s))return 'abandoned';
 if(/cancel/i.test(s))return 'cancelled';
 if(/default|disqualif/i.test(s))return 'defaulted';
 if(/postpon/i.test(s))return 'postponed';
 if(/suspend/i.test(s))return 'suspended';
 if(/delay/i.test(s))return 'delayed';
 if(state.completed)return 'completed';
 if(state.state==='in'||/in.progress|in.play|live/i.test(s))return 'live';
 return 'scheduled';
}
function matchIntelligence(target,rows,now,embargo=0){
 const cutoff=Math.min(target.stamp,now)-embargo, unique=new Map(),bad=new Set();
 const tour=target.id?.match(/^tennis\/(atp|wta):/)?.[1]||target.providerGender;
 for(const r of rows||[]){
  if(!r?.id||r.id===target.id||!finite(r.stamp)||r.stamp>=cutoff||r.ids?.length!==2||r.ids[0]===r.ids[1]||!r.ids.some(id=>target.ids.includes(id)))continue;
  const rt=r.id.match(/^tennis\/(atp|wta):/)?.[1]||r.providerGender||r.tourVerified;
  if(tour&&rt&&tour!==rt)continue;
  if(!r.completed&&!['retired','walkover','withdrawn','cancelled','abandoned','defaulted'].includes(r.status))continue;
  if(finite(r.actualEnd)&&r.actualEnd>cutoff)continue;
  const old=unique.get(r.id);
  if(old&&(old.stamp!==r.stamp||!old.ids.every(id=>r.ids.includes(id))||!!old.exceptional!==!!r.exceptional||old.ids[old.winner]!==r.ids[r.winner]))bad.add(r.id);else unique.set(r.id,r);
 }
 const players=target.ids.map(id=>{
  const list=[...unique.values()].filter(r=>!bad.has(r.id)&&r.ids.includes(id)).sort((a,b)=>a.stamp-b.stamp);
  const played=list.filter(r=>r.completed&&!r.exceptional&&[0,1].includes(r.winner)||r.status==='retired'&&r.sets?.[0]?.some((v,j)=>finite(v)&&finite(r.sets?.[1]?.[j])&&v+r.sets[1][j]>0));
  const last=played.at(-1),recent=played.filter(r=>r.stamp>=cutoff-7*DAY),recent14=played.filter(r=>r.stamp>=cutoff-14*DAY);
  const sets=recent.map(r=>{const a=r.sets?.[0],b=r.sets?.[1];return a?.length&&a.length===b?.length&&a.every((v,j)=>validSet(v,b[j],eventFormat(r)))?{sets:a.length,games:a.reduce((s,v,j)=>s+v+b[j],0)}:null});
  const durations=recent.map(r=>finite(r.actualStart)&&finite(r.actualEnd)&&r.actualStart>=r.stamp-DAY&&r.actualEnd>r.actualStart&&r.actualEnd<=cutoff&&r.actualEnd-r.actualStart<=12*3600000?Math.round((r.actualEnd-r.actualStart)/60000):null);
  const lastEnd=last&&finite(last.actualEnd)&&last.actualEnd>=last.stamp-DAY&&last.actualEnd<=cutoff?last.actualEnd:null;
  const nextStart=target.stamp;
  return {id,observedMatches7:recent.length,observedMatches14:recent14.length,observedSets7:sets.some(Boolean)?sets.filter(Boolean).reduce((s,v)=>s+v.sets,0):null,observedGames7:sets.some(Boolean)?sets.filter(Boolean).reduce((s,v)=>s+v.games,0):null,setCoverage7:sets.filter(Boolean).length,observedMinutes7:durations.some(finite)?durations.filter(finite).reduce((s,v)=>s+v,0):null,durationCoverage7:durations.filter(finite).length,lastPlayed:last?.stamp??null,recoveryHours:lastEnd!==null?Math.round((nextStart-lastEnd)/3600000*10)/10:null,startGapHours:last?Math.round((nextStart-last.stamp)/3600000*10)/10:null,recentExceptions:list.filter(r=>r.exceptional&&r.stamp>=cutoff-14*DAY).slice(-3).map(r=>({status:r.status||'exceptional',stamp:r.stamp})),historyObserved:played.length};
 });
 return {version:1,capturedAt:new Date(now).toISOString(),stamp:target.stamp,ids:target.ids.slice(),players,calendarComplete:false,notes:'Observed singles only; counts are lower bounds. Start gap is not recovery. Minutes require explicit actual start/end. No inferred injury or fatigue.'};
}
function postMatchIntelligence(f,o,now){
 if(!settlementMatch(f,o,now))return null;
 const actual=f.target.ids.indexOf(o.actualWinner),exceptional=o.exceptional===true,valid=[0,1].includes(actual)&&!exceptional;
 const factors=(f.features||[]).filter(x=>finite(x.value)&&finite(x.weight)&&x.weight>0).sort((a,b)=>Math.abs(b.value*b.weight)-Math.abs(a.value*a.weight));
 const label=x=>({label:x.label,contribution:Math.round(x.value*x.weight*1000)/1000});
 const a=o.actualSets?.[o.ids.indexOf(f.target.ids[0])],b=o.actualSets?.[o.ids.indexOf(f.target.ids[1])];
 const completedSets=Array.isArray(a)&&Array.isArray(b)?a.map((v,j)=>validSet(v,b[j],eventFormat(f.target))?v>b[j]?0:1:null):[];
 const first=completedSets[0],deciding=completedSets.length===f.target.bestOf&&completedSets.every(x=>x!==null);
 const statComparison={};for(const k of ['firstServe','secondServe','hold','return','breakConvert','breakSave']){const x=o.actualStats?.[o.ids.indexOf(f.target.ids[0])]?.[k],y=o.actualStats?.[o.ids.indexOf(f.target.ids[1])]?.[k];if(finite(x)&&finite(y))statComparison[k]=[x,y]}
 return {forecastId:f.forecastId,ids:f.target.ids,stamp:o.stamp,originalStamp:f.target.stamp,observedAt:o.observedAt,source:o.source,status:exceptional?(o.status||'exceptional'):valid?(f.winner===actual?'hit':'miss'):'unverified',actualWinner:valid?actual:null,predictedWinner:f.winner,shiftHours:(o.stamp-f.target.stamp)/3600000,firstSetWinner:first??null,decidingSet:deciding,actualSets:completedSets,actualStats:statComparison,supportingFactors:valid?factors.filter(x=>x.value*(actual===0?1:-1)>0).slice(0,3).map(label):[],contraryFactors:valid?factors.filter(x=>x.value*(actual===0?1:-1)<0).slice(0,3).map(label):[],interpretation:exceptional?'Exceptional outcome excluded from winner learning.':'Factor alignment and observed match evidence are descriptive, not proven causes.'};
}

function eventFormat(m){const t=String(m?.tournament||m?.name||'');if(/\bnext\s*gen\b/i.test(t)&&m?.id?.startsWith('tennis/atp:'))return 'short4';return 'standard'}
function officialMetadata(m){const tournament=String(m?.tournament||m?.name||'');if(m?.id?.startsWith('tennis/wta:')&&/\blimoges\b/i.test(tournament)&&m.stamp>=Date.parse('2026-12-13T00:00Z')&&m.stamp<Date.parse('2026-12-21T00:00Z'))return {...m,bestOf:3,surface:'Hard',surfaceDetail:'Indoor hard',surfaceInferred:false,tier:'WTA 125',metadataSource:'https://www.wtatennis.com/tournaments/1072/limoges/2026/'};if(eventFormat(m)==='short4'&&m.stamp>=Date.parse('2026-12-09T00:00Z')&&m.stamp<Date.parse('2026-12-14T00:00Z'))return {...m,bestOf:5,surface:'Hard',surfaceInferred:false,formatSource:'https://www.nextgenatpfinals.com/en/news/next-gen-atp-finals-2026-rules',metadataSource:'https://www.nextgenatpfinals.com/en/news/next-gen-atp-finals-2026-history-draw-schedule'};return m}
function validSet(a,b,format='standard'){if(format==='short4')return Number.isInteger(a)&&Number.isInteger(b)&&Math.min(a,b)>=0&&Math.max(a,b)===4&&Math.min(a,b)<=3;return finite(a)&&finite(b)&&Number.isInteger(a)&&Number.isInteger(b)&&Math.min(a,b)>=0&&((Math.max(a,b)===6&&Math.min(a,b)<=4)||(Math.max(a,b)===7&&[5,6].includes(Math.min(a,b))))}
function cleanHistory(rows,cutoff){const map=new Map();for(const m of rows||[])if(m&&m.id&&finite(m.stamp)&&m.stamp<cutoff&&!m.exceptional&&m.completed&&[0,1].includes(m.winner)&&m.ids?.length===2&&m.ids[0]!==m.ids[1]&&(!m.names||confirmedPair(m.ids,m.names)))map.set(m.id,m);return [...map.values()].sort((a,b)=>a.stamp-b.stamp||a.id.localeCompare(b.id))}
function historyContext(rows,cutoff){
 const history=cleanHistory(rows,cutoff),rating=new Map(),logs=new Map(),get=i=>rating.get(i)??1500;
 for(const m of history){const [a,b]=m.ids,ra=get(a),rb=get(b),pa=1/(1+10**((rb-ra)/400));for(let k=0;k<2;k++){const key=m.ids[k],other=m.ids[1-k],entry={...m,won:m.winner===k,opponent:other,opponentRating:k?ra:rb,expected:k?1-pa:pa,side:k};if(!logs.has(key))logs.set(key,[]);logs.get(key).push(entry)}const delta=24*(Number(m.winner===0)-pa);rating.set(a,ra+delta);rating.set(b,rb-delta)}
 return {history,rating,logs};
}
// Cycle-local cache only. The exact cutoff interval is derived from all
// source timestamps, including duplicates; no history after cutoff leaks.
function buildCache(rows){
 const stamps=[...new Set((rows||[]).map(r=>r?.stamp).filter(finite))].sort((a,b)=>a-b),cache=new Map(),metrics={hits:0,misses:0};
 function get(source,cutoff){
  if(source!==rows||!finite(cutoff))return historyContext(source,cutoff);
  let lo=0,hi=stamps.length;while(lo<hi){const mid=(lo+hi)>>1;if(stamps[mid]<cutoff)lo=mid+1;else hi=mid}
  if(cache.has(lo)){const v=cache.get(lo);cache.delete(lo);cache.set(lo,v);metrics.hits++;return v}
  metrics.misses++;const v=historyContext(rows,cutoff);cache.set(lo,v);if(cache.size>2)cache.delete(cache.keys().next().value);return v;
 }
 return {get,metrics,clear:()=>cache.clear()};
}
function build(target,rows,now=Date.now(),weights=null,embargo=0,cache=null){
 target=officialMetadata(target);const cutoff=Math.min(target.stamp,now)-embargo,{history,rating,logs}=cache?cache.get(rows,cutoff):historyContext(rows,cutoff),get=i=>rating.get(i)??1500;
 const summaries=target.ids.map((key,k)=>{
  const list=logs.get(key)||[],recent=list.slice(-20),last=recent.at(-1);
  const rateFor=arr=>({n:arr.length,w:arr.filter(x=>x.won).length});
  const same=target.surface?list.filter(x=>x.surface===target.surface).slice(-20):[];
  const matches=recent.map(m=>{const s=m.side,a=m.sets?.[s]||[],b=m.sets?.[1-s]||[];const set=a.map((v,i)=>eventFormat(m)===eventFormat(target)&&validSet(v,b[i],eventFormat(m))?Number(v>b[i]):null);return {...m,set}});
  const stat={};for(const name of Object.keys(statNames)){const values=recent.map(m=>m.stats?.[m.side]?.[name]).filter(finite);stat[name]={value:mean(values),n:values.length}}
  const indexed=Array.from({length:5},(_,i)=>{const a=matches.map(m=>m.set[i]).filter(finite);return {n:a.length,w:a.reduce((s,x)=>s+x,0)}});
  const straight=matches.filter(m=>[3,5].includes(m.bestOf)&&m.set.length===Math.ceil(m.bestOf/2)&&m.set.every(finite));
  const format=matches.filter(m=>[3,5].includes(m.bestOf)&&m.set.length>=Math.ceil(m.bestOf/2)&&m.set.every(finite));
  const dec=format.filter(m=>m.set.length===m.bestOf),comeback=format.filter(m=>m.set[0]===0);
  const I=root.CurrentscyPlayerIntelligence||(typeof require==='function'?require('./player-intelligence-v647.js'):null);
  const roleRows=matches.map(m=>{const a=m.sets?.[m.side]||[],b=m.sets?.[1-m.side]||[],complete=a.length>0&&a.length===b.length&&a.every((x,i)=>validSet(x,b[i],eventFormat(m)));return {gameId:m.id,date:new Date(m.stamp).toISOString(),matchGames:complete?a.reduce((sum,x,i)=>sum+x+b[i],0):null,hold:m.stats?.[m.side]?.hold,return:m.stats?.[m.side]?.return}});
  const roleEvidence=I?.roleProfile({sport:'tennis',gameId:target.id,kickoff:new Date(target.stamp).toISOString(),now,playerId:key,metric:'matchGames',rows:roleRows,secondary:['hold','return']});
  return {id:key,name:target.names[k],...(roleEvidence?{roleEvidence}:{}),setGames:matches.map(m=>m.set.map((v,i)=>finite(v)?{won:v,own:m.sets[m.side][i],opp:m.sets[1-m.side][i]}:null)),n:list.length,rank:finite(target.rankDates?.[k])&&target.rankDates[k]<=now&&now-target.rankDates[k]<=14*DAY?target.worldRanks?.[k]??null:null,seed:target.seeds?.[k]??null,elo:get(key),form:[5,10,20].map(n=>rateFor(recent.slice(-n))),surface:rateFor(same),stat,indexed,rest:last?Math.max(0,(Math.min(target.stamp,now)-last.stamp)/DAY):null,opponentRating:mean(recent.slice(-10).map(m=>m.opponentRating)),adjusted:mean(recent.slice(-10).map(m=>Number(m.won)-m.expected)),similar:rateFor(recent.filter(m=>Math.abs(m.opponentRating-get(target.ids[1-k]))<=100)),h2h:rateFor(list.filter(m=>m.opponent===target.ids[1-k])),straight:{n:format.length,w:straight.filter(m=>m.won).length},deciding:rateFor(dec),comeback:rateFor(comeback),last:last?.stamp??null,workload7:recent.filter(m=>m.stamp>=cutoff-7*DAY).length};
 });
 const [a,b]=summaries,features=[];
 const add=(label,weight,value,reason)=>{if(finite(value))features.push({label,weight,value:clamp(value,-1,1),reason})};
 const diff=(x,y)=>finite(x)&&finite(y)?x-y:null;
 const sr=Object.keys(statNames).filter(k=>a.stat[k].n>=3&&b.stat[k].n>=3).map(k=>a.stat[k].value-b.stat[k].value);
 if(sr.length>=3)add('Serve and return',25,mean(sr)*3,'Historical match-stat averages; sample counts shown');
 if(!target.surfaceInferred&&a.surface.n>=5&&b.surface.n>=5)add('Court surface',20,(a.surface.w/a.surface.n-b.surface.w/b.surface.n),'Same-surface completed matches');
 if(a.form[1].n>=5&&b.form[1].n>=5)add('Opponent-adjusted form',20,diff(a.adjusted,b.adjusted),'Actual wins minus pre-match Elo expectation');
 if(a.similar.n>=5&&b.similar.n>=5)add('Comparable opponent strength',15,a.similar.w/a.similar.n-b.similar.w/b.similar.n,'Opponents within 100 historical Elo points; style not verified');
 if(a.n>=10&&b.n>=10)add('Historical strength',10,(a.elo-b.elo)/250,'Rolling Elo, initialized at 1500');
 if(finite(a.rest)&&finite(b.rest))add('Rest interval',5,clamp((Math.min(a.rest,5)-Math.min(b.rest,5))/5,-1,1),'Days since last observed match; not a medical or fatigue measurement');
 if(a.deciding.n>=3&&b.deciding.n>=3)add('Deciding-set record',5,a.deciding.w/a.deciding.n-b.deciding.w/b.deciding.n,'Completed deciding sets');
 const coverage=features.reduce((s,f)=>s+f.weight,0);
 const coreWeight=coverage,extra=[];
 const small=(label,value,reason)=>{if(finite(value))extra.push({label,weight:Math.min(.5,coreWeight*.028/6),value:clamp(value,-1,1),reason,provisional:true})};
 const rd=(x,y,n)=>x?.n>=n&&y?.n>=n?(x.w+2)/(x.n+4)-(y.w+2)/(y.n+4):null;
 small('Head-to-head',rd(a.h2h,b.h2h,3),'Prior completed direct matchups, shrunk for small samples');
 if(a.rank>0&&b.rank>0)small('Official ranking',Math.tanh(Math.log(b.rank/a.rank)/2),'Dated official singles ranks');
 small('First-set form',rd(a.indexed[0],b.indexed[0],8),'Completed first sets');
 small('Straight-set performance',rd(a.straight,b.straight,8),'Verified match format and completed sets');
 small('Comeback performance',rd(a.comeback,b.comeback,5),'Prior matches after losing the first set');
 if(a.workload7>=2&&b.workload7>=2&&a.n>=10&&b.n>=10)small('Recent workload',Math.tanh((b.workload7-a.workload7)/4),'Observed matches in the prior seven days; provisional workload proxy');
 features.push(...extra);
 const score=featureScore(features,weights);
 const eligible=!target.exceptional&&!target.schedulePending&&a.n>=10&&b.n>=10&&coverage>=50&&features.some(f=>f.label==='Historical strength')&&features.some(f=>f.label==='Court surface'||f.label==='Serve and return')&&finite(score)&&Math.abs(score)>=.08;
 const winner=eligible?(score>0?0:1):null;
 const setEdges=Array.from({length:target.bestOf||3},(_,i)=>{const x=a.indexed[i],y=b.indexed[i];if(winner===null||x.n<5||y.n<5)return null;const edge=.5*score+.5*((x.w+2)/(x.n+4)-(y.w+2)/(y.n+4));return Math.abs(edge)>=.06?edge:null});
 const simulation=simulate(setEdges,target.bestOf,winner),sets=simulation.sets,projected=simulation.projected;
 const setScores=sets.map((side,i)=>{if(side===null||sr.length<3||summaries.some(s=>s.roleEvidence?.trends?.hold?.trend==='declining'||s.roleEvidence?.trends?.return?.trend==='declining'))return null;const own=summaries[side].setGames.map(m=>m[i]).filter(v=>v?.won===1),other=summaries[1-side].setGames.map(m=>m[i]).filter(v=>v?.won===0);if(own.length<8||other.length<8)return null;const modes=list=>{const counts=new Map();for(const x of list)counts.set(x,(counts.get(x)||0)+1);return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))};const x=modes(own.map(v=>[v.own,v.opp].join('–'))),y=modes(other.map(v=>[v.opp,v.own].join('–')));if(!x.length||!y.length||x[0][0]!==y[0][0]||x[0][1]/own.length<.35||y[0][1]/other.length<.35||x[0][1]===x[1]?.[1]||y[0][1]===y[1]?.[1])return null;return side===0?x[0][0]:x[0][0].split('–').reverse().join('–')});
 for(const s of summaries)delete s.setGames;
 return {version:VERSION,forecastId:target.id+'|'+VERSION,matchId:target.id,setScores,simulation:simulation.distribution,asOf:new Date(now).toISOString(),target,summaries,features,coverage,score,winner,sets,projected,historyCount:history.length,matchIntelligence:matchIntelligence(target,rows,now,embargo),supplementalWeight:extra.reduce((n,f)=>n+f.weight,0),calibrated:false};
}
function featureScore(features,weights=null){let total=0,weighted=0;for(const f of features){const w=finite(weights?.[f.label])?f.provisional?clamp(weights[f.label],f.weight*.95,f.weight*1.05):weights[f.label]:f.weight;total+=w;weighted+=w*f.value}return total?weighted/total:null}
function simulate(edges,bestOf,winner){
 const n=bestOf||3,empty=Array(n).fill(null);
 if(winner===null||![3,5].includes(bestOf)||!finite(edges[0])||!finite(edges[1]))return {sets:empty,projected:null,distribution:[]};
 const need=Math.ceil(n/2),paths=[];
 function walk(seq,a,b,mass){if(a===need||b===need){paths.push({seq,a,b,mass,winner:a===need?0:1});return}const edge=edges[seq.length];if(!finite(edge))return;const q=clamp(.5+edge*.45,.1,.9);walk([...seq,0],a+1,b,mass*q);walk([...seq,1],a,b+1,mass*(1-q))}
 if(edges.some(x=>!finite(x))){const sets=edges.map(x=>finite(x)?(x>0?0:1):null);let a=0,b=0;for(let i=0;i<sets.length;i++){if(sets[i]===null)break;if(sets[i]===0)a++;else b++;if(a===need||b===need){if((a===need?0:1)===winner)return {sets:sets.map((v,j)=>j<=i?v:null),projected:a+'–'+b,distribution:[]};return {sets:empty,projected:null,distribution:[]}}}return {sets,projected:null,distribution:[]}}
 walk([],0,0,1);const dist=new Map();for(const x of paths){const k=x.a+'–'+x.b;dist.set(k,(dist.get(k)||0)+x.mass)}const chosen=paths.filter(x=>x.winner===winner).sort((a,b)=>b.mass-a.mass||a.seq.length-b.seq.length)[0];return {sets:chosen?Array.from({length:n},(_,i)=>chosen.seq[i]??null):empty,projected:chosen?chosen.a+'–'+chosen.b:null,distribution:[...dist].map(([score,relativeMass])=>({score,relativeMass})),method:'uncalibrated path weights'};
}
// Display-only scenario from the already captured matchup inputs. Never promote
// it to a ranked forecast, settle it as a pick, or claim calibrated odds.
function scenarioDisplayWeights(distribution){
 const units=distribution.map((x,i)=>({i,raw:x.relativeMass*1000})),rounded=units.map(x=>Math.floor(x.raw));
 let remainder=1000-rounded.reduce((a,b)=>a+b,0);
 const order=units.slice().sort((a,b)=>(b.raw-Math.floor(b.raw))-(a.raw-Math.floor(a.raw))||a.i-b.i);
 for(let i=0;i<remainder&&i<order.length;i++)rounded[order[i].i]++;
 return rounded.map(n=>(n/10).toFixed(1)+'%');
}
function researchProjection(p){
 const t=p?.target,a=p?.summaries?.[0],b=p?.summaries?.[1],n=t?.bestOf;
 if(![3,5].includes(n)||!a||!b||a.n<10||b.n<10||p.coverage<50||!finite(p.score)||!p.features?.some(f=>f.label==='Historical strength')||!p.features.some(f=>f.label==='Court surface'||f.label==='Serve and return'))return null;
 const samples=Array.from({length:n},(_,i)=>[a.indexed?.[i],b.indexed?.[i]]);
 if(samples.some(([x,y],i)=>![x,y].every(v=>v&&Number.isInteger(v.n)&&v.n>=(i<2?8:5)&&Number.isInteger(v.w)&&v.w>=0&&v.w<=v.n)))return null;
 const edges=samples.map(([x,y])=>.5*p.score+.5*((x.w+2)/(x.n+4)-(y.w+2)/(y.n+4)));
 // Use the same set-path computation as the production baseline, but without
 // the ranking threshold: the scenario distribution describes both sides.
 const sim=simulate(edges,n,p.score>=0?0:1);
 if(!sim.distribution?.length)return null;
 const dist=sim.distribution.slice().sort((x,y)=>y.relativeMass-x.relativeMass||x.score.localeCompare(y.score));
 const best=dist[0],second=dist[1],tie=second&&Math.abs(best.relativeMass-second.relativeMass)<1e-9;
 const lead=Math.abs(p.score)<1e-12?null:p.score>0?0:1;
 return {lead,scenario:tie?null:best.score,distribution:dist,sets:edges.map(e=>Math.abs(e)<1e-12?null:e>0?0:1),samples:samples.map(([x,y])=>[x.n,y.n]),calibrated:false,ranked:false};
}
// Predeclared WTA challenger: shrink noisy surface rates and partially
// correlated recent-form factors. Never tune coefficients on the replay
// holdout; this alternative must win prospective competition.
const WTA_SAMPLE_VERSION='tennis-wta-sample-shrink-v1';
function wtaSampleChallenger(base,now){
 const t=base?.target,g=t?.providerGender||t?.id?.match(/^tennis\/(atp|wta):/)?.[1];
 if(g!=='wta'||!finite(now)||Date.parse(base.asOf)!==now||now>=t.stamp||![0,1].includes(base.winner)||!finite(base.score)||base.coverage<50||!Array.isArray(base.features)||base.summaries?.length!==2||!base.summaries.every(s=>s.n>=10)||!base.features.some(f=>f.label==='Court surface')||t.surfaceInferred)return null;
 const [a,b]=base.summaries;
 if(![a,b].every(s=>Number.isInteger(s.surface?.n)&&s.surface.n>=5&&Number.isInteger(s.surface.w)&&s.surface.w>=0&&s.surface.w<=s.surface.n))return null;
 const features=base.features.map(f=>{
  if(f.label==='Court surface')return {...f,value:(a.surface.w+5)/(a.surface.n+10)-(b.surface.w+5)/(b.surface.n+10),reason:'Same-court win rates shrunk toward neutral with ten prior observations'};
  if(['Opponent-adjusted form','Comparable opponent strength'].includes(f.label))return {...f,value:f.value*.5,reason:'Fixed half-strength correlated recent-form signal; independent challenger'};
  return {...f};
 });
 const score=featureScore(features);if(!finite(score)||Math.abs(score)<.08)return null;
 const winner=score>0?0:1,version=base.version+'+'+WTA_SAMPLE_VERSION;
 return {...base,version,forecastId:base.matchId+'|'+version,score,winner,features,projected:null,sets:Array(t.bestOf||3).fill(null),setScores:Array(t.bestOf||3).fill(null),simulation:[],wtaSampleChallenger:{version:WTA_SAMPLE_VERSION,baselineWinner:base.winner,baselineScore:base.score,surfaceSamples:[a.surface.n,b.surface.n]},calibrated:false};
}
function backtest(rows,limit=240,targetFilter=null){
 // Keep verified supplemental history available to the replay engine, but
 // select the evaluation cohort separately. No duplicate or conflicting final.
 const bad=new Set(),seen=new Map();
 for(const m of rows||[]){if(!m?.id||!m.completed||!finite(m.stamp)||m.ids?.length!==2)continue;const sig=JSON.stringify([m.stamp,!!m.exceptional,m.ids[m.winner],m.ids.map((id,i)=>[id,m.sets?.[i]]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);if(seen.has(m.id)&&seen.get(m.id)!==sig)bad.add(m.id);else seen.set(m.id,sig)}
 const ordered=cleanHistory((rows||[]).filter(m=>!bad.has(m?.id)),Infinity),targets=ordered.filter(m=>!targetFilter||targetFilter(m)).slice(-limit),fixtures=[],blockers={};
 for(const m of targets){const p=build({...m,names:m.names||m.ids,worldRanks:[null,null],ranks:[null,null],rankDates:[null,null],seeds:[null,null]},ordered,m.stamp-1,null,2*DAY);if(p.winner!==null)fixtures.push({p,m});else{const reasons=[];if(!p.summaries.every(s=>s.n>=10))reasons.push('insufficient_player_history');if(p.coverage<50)reasons.push('coverage_below_50');if(!p.features.some(f=>f.label==='Historical strength'))reasons.push('missing_historical_strength');if(!p.features.some(f=>f.label==='Court surface'||f.label==='Serve and return'))reasons.push('missing_surface_or_serve');if(!finite(p.score)||Math.abs(p.score)<.08)reasons.push('insufficient_edge');for(const reason of reasons.length?reasons:['other'])blockers[reason]=(blockers[reason]||0)+1}}
 const split=Math.floor(fixtures.length*.65),hold=fixtures.slice(split),boundary=hold[0]?.m.stamp??Infinity,train=fixtures.slice(0,split).filter(x=>x.m.stamp+2*DAY<boundary);
 const accuracy=a=>({n:a.length,correct:a.reduce((s,v)=>s+v.correct,0)});
 const weights={};for(const label of ['Serve and return','Court surface','Opponent-adjusted form','Comparable opponent strength','Historical strength','Rest interval','Deciding-set record',"Head-to-head","Official ranking","First-set form","Straight-set performance","Comeback performance","Recent workload"]){
  const samples=train.flatMap(({p,m})=>p.features.filter(f=>f.label===label&&Math.abs(f.value)>.04).map(f=>({f,correct:Number((f.value>0?0:1)===m.winner)})));
  if(samples.length>=30){const win=samples.reduce((s,x)=>s+x.correct,0);weights[label]=samples[0].f.weight*clamp(.5+2*((win+10)/(samples.length+20)-.5),samples[0].f.provisional?.95:.5,samples[0].f.provisional?1.05:1.5)}
 }
 const baseline=accuracy(hold.map(({p,m})=>({correct:Number(p.winner===m.winner)}))),candidate=accuracy(hold.map(({p,m})=>{const s=featureScore(p.features,weights);return {correct:Number((s>0?0:1)===m.winner)}}));
 const breakdown={},bucket=(k,p,m)=>{const b=breakdown[k]??={n:0,correct:0};b.n++;b.correct+=+(p.winner===m.winner)};
 const wtaChallenger={version:WTA_SAMPLE_VERSION,eligible:0,abstentions:0,baselineHits:0,candidateHits:0,disagreements:0,groups:{},productionEligible:false,method:'Exploratory common-fixture replay; not independent prospective validation'};
 for(const {p,m} of hold){if((p.target.providerGender||p.target.id?.match(/^tennis\/(atp|wta):/)?.[1])!=='wta')continue;const q=wtaSampleChallenger(p,Date.parse(p.asOf));if(!q){wtaChallenger.abstentions++;continue}const group=wtaChallenger.groups[p.target.surface||'Unknown']??={eligible:0,baselineHits:0,candidateHits:0,disagreements:0};for(const z of [wtaChallenger,group]){z.eligible++;z.baselineHits+=+(p.winner===m.winner);z.candidateHits+=+(q.winner===m.winner);z.disagreements+=+(p.winner!==q.winner)}}
 for(const {p,m} of hold){bucket('surface:'+(p.target.surfaceInferred?'Unknown':p.target.surface||'Unknown'),p,m);bucket('tier:'+(p.target.tier||'Unknown'),p,m);bucket('edge:'+(Math.abs(p.score)<.12?'0.08–0.12':Math.abs(p.score)<.2?'0.12–0.20':Math.abs(p.score)<.35?'0.20–0.35':'0.35+'),p,m)}
 return {method:'chronological retrospective replay; 48h result embargo; not prospective accuracy',targetCount:targets.length,historyCount:ordered.length,conflictingFixtures:bad.size,eligible:fixtures.length,blockers,train:train.length,holdout:hold.length,baseline,candidate,weights,holdoutMetrics:evaluate(hold.map(({p})=>p),ordered).overall,breakdown,wtaChallenger,productionEligible:false};
}
// ESPN competition IDs survive schedule changes. Both original and actual start
// must be after capture; identity, source and bounded reschedule are mandatory.
// Shared archive selection for server publication and browser pages.
function fixtureMatches(p,t,now,allowReschedule=true){
 const a=p?.target,at=Date.parse(p?.asOf);
 return !!(a&&t&&p.matchId===t.id&&a.id===t.id&&confirmedPair(a.ids,a.names)&&t.ids?.length===2&&a.ids.every((id,i)=>String(id)===String(t.ids[i]))&&finite(a.stamp)&&finite(t.stamp)&&Math.abs(a.stamp-t.stamp)<=(allowReschedule?3*DAY:0)&&finite(at)&&at<Math.min(a.stamp,t.stamp)&&at<=now);
}
function authoritativeForecast(archive,t,now,allowReschedule=true){
 const P=root.CurrentscyProductionForecast||(typeof require==='function'?require('./production-forecast.js'):null);
 const rows=(archive||[]).filter(p=>P.eligible('tennis',p)&&[0,1].includes(p.winner)&&fixtureMatches(p,t,now,allowReschedule));
 return rows.sort((a,b)=>Date.parse(a.asOf)-Date.parse(b.asOf)||Number(!!b.modelCompetition)-Number(!!a.modelCompetition)||String(a.forecastId).localeCompare(String(b.forecastId)))[0]||null;
}
function settlementMatch(p,o,now){
 const t=p?.target,at=Date.parse(p?.asOf),seen=Date.parse(o?.observedAt),tour=p?.matchId?.match(/^tennis\/(atp|wta):/)?.[1];
 return !!(tour&&t&&t.id===p.matchId&&o?.forecastId===p.forecastId&&o.matchId===p.matchId&&confirmedPair(t.ids,t.names)&&o.ids?.length===2&&new Set(o.ids).size===2&&t.ids.every(id=>o.ids.includes(id))&&finite(t.stamp)&&finite(o.stamp)&&Math.abs(t.stamp-o.stamp)<=3*DAY&&finite(at)&&at<Math.min(t.stamp,o.stamp)&&finite(seen)&&seen>=o.stamp&&seen<=now&&String(o.source||'').startsWith('https://site.api.espn.com/apis/site/v2/sports/tennis/'+tour+'/')&&(o.exceptional===true||o.ids.includes(o.actualWinner)));
}
function calibration(forecasts,results){
 const byId=new Map(results.filter(m=>m.completed&&!m.exceptional&&[0,1].includes(m.winner)).map(m=>[m.id,m])),seen=new Set(),paired=[];
 for(const f of forecasts.filter(x=>x.version===VERSION).sort((a,b)=>a.asOf.localeCompare(b.asOf))){const m=byId.get(f.matchId);if(!m||seen.has(f.matchId)||![0,1].includes(f.winner)||Date.parse(f.asOf)>=m.stamp||f.target?.ids?.length!==2||m.ids?.length!==2||new Set(f.target.ids).size!==2||new Set(m.ids).size!==2||!f.target.ids.every(i=>m.ids.includes(i)))continue;seen.add(f.matchId);paired.push({f,m,correct:Number(f.target.ids[f.winner]===m.ids[m.winner])})}
 paired.sort((a,b)=>a.m.stamp-b.m.stamp);const cut=Math.floor(paired.length*.7),hold=paired.slice(cut),boundary=Math.min(...hold.map(x=>Date.parse(x.f.asOf))),train=paired.slice(0,cut).filter(x=>x.m.stamp+2*DAY<boundary);
 const bands={},key=x=>String(Math.floor(Math.abs(x.f.score)*5)/5);for(const x of train){const k=key(x),b=bands[k]??={n:0,w:0};b.n++;b.w+=x.correct}
 let n=0,brier=0,baseline=0;const prior=(train.reduce((s,x)=>s+x.correct,0)+2)/(train.length+4);
 for(const x of hold){const b=bands[key(x)];if(!b||b.n<30)continue;const q=(b.w+2)/(b.n+4);n++;brier+=(q-x.correct)**2;baseline+=(prior-x.correct)**2}
 return {train:train.length,holdout:hold.length,graded:n,brier:n?brier/n:null,baselineBrier:n?baseline/n:null,bands,productionEligible:false,status:train.length>=100&&n>=50?'review-ready':'collecting'};
}
function evaluate(forecasts,results){const byId=new Map(results.filter(m=>m.completed&&!m.exceptional&&[0,1].includes(m.winner)).map(m=>[m.id,m]));const buckets={},overall={n:0,correct:0,setN:0,setCorrect:0,scoreN:0,scoreCorrect:0};function add(o,f,m){const selected=f.target.ids[f.winner];o.n++;o.correct+=Number(selected===m.ids[m.winner]);const sides=[0,0];let valid=true;for(let i=0;i<Math.min(m.sets?.[0]?.length||0,m.sets?.[1]?.length||0);i++){const x=m.sets[0][i],y=m.sets[1][i];if(!validSet(x,y,eventFormat(m))){valid=false;continue}const actual=m.ids[x>y?0:1];sides[f.target.ids.indexOf(actual)]++;if([0,1].includes(f.sets?.[i])){o.setN++;o.setCorrect+=Number(f.target.ids[f.sets[i]]===actual)}if(f.setScores?.[i]){o.gameScoreN=(o.gameScoreN||0)+1;const score=(f.target.ids[0]===m.ids[0]?[x,y]:[y,x]).join('–');o.gameScoreCorrect=(o.gameScoreCorrect||0)+Number(f.setScores[i]===score)}}const need=[3,5].includes(m.bestOf)?(m.bestOf+1)/2:null,actualSide=f.target.ids.indexOf(m.ids[m.winner]),equalLengths=m.sets?.[0]?.length===m.sets?.[1]?.length; if(valid&&equalLengths&&need!==null&&actualSide>=0&&sides[actualSide]===need&&sides[1-actualSide]<need&&f.projected){o.scoreN++;o.scoreCorrect+=Number(f.projected===sides.join('–'))}}
 const seen=new Set();for(const f of [...forecasts].sort((a,b)=>a.asOf.localeCompare(b.asOf))){const m=byId.get(f.matchId);if(!m||seen.has(f.matchId)||![0,1].includes(f.winner)||Date.parse(f.asOf)>=m.stamp||f.target?.ids?.length!==2||m.ids?.length!==2||new Set(f.target.ids).size!==2||new Set(m.ids).size!==2||!f.target.ids.every(i=>m.ids.includes(i)))continue;seen.add(f.matchId);add(overall,f,m);for(const key of ['surface:'+(f.target.surface||'Unknown'),'tier:'+(f.target.tier||'Unknown'),'edge:'+Math.floor(Math.abs(f.score)*5)/5]){const o=buckets[key]??={n:0,correct:0,setN:0,setCorrect:0,scoreN:0,scoreCorrect:0};add(o,f,m)}}return {overall,buckets,calibrated:false,productionEligible:false}}
const pct=(x,n)=>n?Math.round(x*100)+'% · '+n:'—',record=x=>x.n?x.w+'/'+x.n:'—';
function tacticalPanel(p){
 const q=p?.tactical,at=Date.parse(q?.capturedAt),cutoff=Date.parse(q?.cutoff);
 if(q?.version!=='tennis-tactical-v1'||!finite(at)||at>=p.target.stamp||!finite(cutoff)||cutoff>at-2*DAY||q.players?.length!==2||!q.players.every((v,i)=>v.id===p.target.ids[i]))return '';
 const rec=v=>v?.n?text(v.w+'/'+v.n)+(v.n<5?' · small sample':''):'—';
 const row=(label,a,b)=>'<div class="tennis-row"><b>'+a+'</b><span>'+text(label)+'</span><b>'+b+'</b></div>';
 const [a,b]=q.players,keys=[['recent','Last 20 recorded matches'],['exactCourt','Recorded court category'+(q.court?' · '+q.court:'')],['surface','Broad surface'+(q.surface?' · '+q.surface:'')],['direct','Head-to-head'],['firstSet','First sets won'],['afterWinningFirst','Match wins after winning first set'],['afterLosingFirst','Match wins after losing first set'],['closeSets','Close sets won'],['tiebreaks','Tiebreak sets won'],['deciding','Deciding sets won']];
 const rows=keys.filter(([k])=>a[k]?.n||b[k]?.n).map(([k,label])=>row(label,rec(a[k]),rec(b[k]))).join('');
 const rate=v=>finite(v?.value)&&v.n>=5?(v.value*100).toFixed(1)+'% · '+v.n+' matches · '+text(v.scope):'Insufficient evidence';
 const c=q.opponentContext,validContext=['tennis-opponent-context-v1','tennis-opponent-context-v2'].includes(c?.version)&&c.players?.length===2&&c.players.every((v,i)=>v.id===p.target.ids[i]);
 const residual=v=>finite(v?.value)&&v.n>=5?(v.value>=0?'+':'')+(v.value*100).toFixed(1)+' pts · '+v.n+' matches':'—';
 const context=validContext?'<h3>Opponent quality &amp; tournament context</h3><div class="tennis-table">'+[['adjusted','Opponent-adjusted recent form'],['sameCourt','Same court residual'],['sameTier','Same tournament level'+(c.tier?' · '+c.tier:'')],['comparable','Comparable opponent strength'],['comparableStyle','Comparable serve/return profile']].map(([k,label])=>row(label,residual(c.players[0][k]),residual(c.players[1][k]))).join('')+'</div><p class="tennis-foot">Shrunk wins above historical Elo expectation, not win probabilities. Style comparisons require measured serve and return rates; no subjective style labels.</p>':'';
 const counter=validContext&&Array.isArray(c.matchedCounter)&&c.matchedCounter.length?'<h3>Same-court counter-style response</h3><div class="tennis-table">'+[['servePoints','Serving vs comparable returners'],['returnPoints','Returning vs comparable servers']].filter(([k])=>c.matchedCounter.includes(k)).map(([k,label])=>{const explain=v=>finite(v?.value)&&v.similar?.n>=5&&v.reference?.n>=5?(v.value>=0?'+':'')+(v.value*100).toFixed(1)+' pts · '+v.similar.n+' matched / '+v.reference.n+' reference':'—';return row(label,explain(c.players[0].counterStyle?.[k]),explain(c.players[1].counterStyle?.[k]))}).join('')+'</div><p class="tennis-foot">Sample-shrunk observed changes against similar pre-match opponent rates, not a forecast probability. Included in prospective model competition.</p>':'';
 const stateResponse=validContext&&Array.isArray(c.matchedState)&&c.matchedState.length?'<h3>First-set response vs comparable opponents</h3><div class="tennis-table">'+[['wonFirst','Closing after winning first set'],['lostFirst','Recovery after losing first set']].filter(([k])=>c.matchedState.includes(k)).map(([k,label])=>row(label,rec(c.players[0].firstSetResponse?.[k]),rec(c.players[1].firstSetResponse?.[k]))).join('')+'</div><p class="tennis-foot">Same recorded court and scoring format, comparable pre-match opponent strength. Observed match records, not forecast probabilities.</p>':'';
 const comparable=q.players.every(v=>v.comparableRates)?'<h3>Measured performance against similar opponents</h3><div class="tennis-table">'+row('Serve points vs comparable returners',rate(a.comparableRates.servePoints),rate(b.comparableRates.servePoints))+row('Return points vs comparable servers',rate(a.comparableRates.returnPoints),rate(b.comparableRates.returnPoints))+'</div><p class="tennis-foot">Comparable opponents had pre-match rates within eight percentage points of the current opponent. These are historical observations, not predicted probabilities.</p>':'';
 const direct=[0,1].map(i=>{const list=(q.matchups||[]).filter(x=>x.side===i);return list.length?'<div class="tennis-player-factor"><b>'+text(p.target.names[i])+' serving against '+text(p.target.names[1-i])+'</b>'+list.map(x=>'<span>'+text(x.label)+' · serve '+rate(x.serve)+' / opposing return '+rate(x.return)+'</span>').join('')+'</div>':''}).join('');
 return '<details class="tennis-more prediction-fold" data-pred-fold="tennis-player-tactics"><summary>Player tactical tendencies</summary><div class="tennis-detail-body"><p class="muted">Pre-match observed records · comparable scoring format · 48-hour evidence embargo. Close sets have a margin of at most two games or a tiebreak.</p><div class="tennis-table">'+row('Metric',text(p.target.names[0]),text(p.target.names[1]))+rows+'</div>'+context+comparable+counter+stateResponse+'<h3>Serve vs return matchups</h3>'+(direct||'<p class="muted">Insufficient verified serve and return samples (five per metric required).</p>')+'<p class="muted">Match averages, not point-weighted rates. Qualitative playing style and physical condition are unverified. Tactical comparisons remain research unless independently validated through model competition.</p></div></details>';
}
function scoreCompetitionPanel(p){
 const c=p?.scoreCompetition;if(c?.version!=='tennis-score-competition-v1'||c.capturedAt!==p.asOf||![3,5].includes(c.bestOf)||!c.metrics)return '';
 const labels={baseline:'Baseline',empirical:'Historical score model',serve:'Serve-point model'},line=(key,label,format)=>{const m=c.metrics[key],v=m?.picks?.[m.chosen];if(v===undefined||!labels[m.chosen])return '';const value=format(v);if(value==null)return '';return '<div class="tennis-row"><b>'+text(value)+'</b><span>'+text(label)+'</span><b>'+text(labels[m.chosen]+(m.validated?' · validated':' · research'))+'</b></div>'};
 const side=v=>[0,1].includes(v)?p.target.names[v]:null,score=v=>typeof v==='string'&&/^\d[–-]\d$/.test(v)?v:null,total=v=>finite(v)?v.toFixed(1):null,tie=v=>[0,1].includes(v)?v?'Yes':'No':null;
 const games=c.metrics.total,range=c.models?.[games?.chosen]?.totalRange;
 const rows=line('exact','Exact match set score',score)+line('total','Expected total games',total)+(Array.isArray(range)&&range.length===2&&range.every(finite)?'<p class="tennis-foot">Central 80% model-weight range: '+text(range.join('–'))+' games</p>':'')+line('tiebreak','Any tiebreak',tie)+Array.from({length:c.bestOf},(_,i)=>line('set'+(i+1),'Set '+(i+1)+' winner (if played)',side)+line('games'+(i+1),'Set '+(i+1)+' game score (if played)',score)).join('');
 return rows?'<details class="tennis-more prediction-fold" data-pred-fold="tennis-score-models"><summary>Score &amp; total-games models</summary><div class="tennis-detail-body"><p class="muted">Independent pre-match projections. Each target is evaluated separately; projections need not form a single score path or agree with the match-winner pick.</p><div class="tennis-table">'+rows+'</div><p class="tennis-foot">Scores follow displayed player order. Later sets are conditional on being played. Model weights are not calibrated probabilities. Research values have not passed independent validation.</p></div></details>':'';
}

function matchIntelligencePanel(p,report){
 const current=report?.matchIntelligence?.current?.[p.matchId],post=report?.matchIntelligence?.settled?.[p.matchId];
 const same=x=>x?.ids?.length===2&&p.target.ids.every((id,i)=>id===x.ids[i]);
 const checked=same(current)&&finite(Date.parse(current.observedAt))&&Date.parse(current.observedAt)<=Date.now()&&Date.now()-Date.parse(current.observedAt)<=3*3600000;
 const live=checked?current:null,pre=live?.workload||p.matchIntelligence,after=same(post)&&post.forecastId===p.forecastId?post:null;
 if(!pre&&!after&&!live)return '';
 const v=x=>finite(x)?String(x):'—',pair=(label,a,b)=>'<div class="tennis-row"><b>'+text(v(a))+'</b><span>'+text(label)+'</span><b>'+text(v(b))+'</b></div>';
 let h='';
 if(live){h+='<p class="tennis-foot">Latest reported status: '+text(live.status)+' · '+text(live.observedAt)+(live.stamp!==p.target.stamp?' · schedule changed; original forecast retained':'')+'</p>';if(live.stamp!==p.target.stamp)h+='<p class="tennis-foot">Updated start: '+text(new Date(live.stamp).toISOString())+'</p>'}
 if(pre&&same(pre)&&pre.players?.length===2){const [a,b]=pre.players;const observed=(x,k)=>x.historyObserved?x[k]:null;h+='<p class="tennis-foot">Workload evidence captured '+text(pre.capturedAt)+' · '+(live?.workload?'latest context; original pick unchanged':'original pre-match context')+'</p><div class="tennis-table">'+pair('Observed matches · 7d',observed(a,'observedMatches7'),observed(b,'observedMatches7'))+pair('Observed matches · 14d',observed(a,'observedMatches14'),observed(b,'observedMatches14'))+pair('Observed games · 7d',a.observedGames7,b.observedGames7)+pair('Observed minutes · 7d',a.observedMinutes7,b.observedMinutes7)+pair('Recovery hours (actual end)',a.recoveryHours,b.recoveryHours)+pair('Start-to-start hours',a.startGapHours,b.startGapHours)+'</div><p class="tennis-foot">Game-score coverage: '+text(a.setCoverage7+'/'+a.observedMatches7+' · '+b.setCoverage7+'/'+b.observedMatches7)+'; duration coverage: '+text(a.durationCoverage7+'/'+a.observedMatches7+' · '+b.durationCoverage7+'/'+b.observedMatches7)+'. '+text(pre.notes)+'</p>';const exceptions=pre.players.flatMap((x,i)=>x.recentExceptions.map(e=>p.target.names[i]+': '+e.status+' ('+new Date(e.stamp).toISOString().slice(0,10)+')'));if(exceptions.length)h+='<p class="tennis-foot">Recent reported exceptions: '+text(exceptions.join(' · '))+'</p>'}
 if(after){const actual=after.actualWinner===null?'—':p.target.names[after.actualWinner];h+='<p><b>Post-match review:</b> '+text(after.status)+' · Actual winner: '+text(actual)+'</p>';if(after.supportingFactors.length)h+='<p class="tennis-foot">Factors aligned with result: '+text(after.supportingFactors.map(x=>x.label).join(' · '))+'</p>';if(after.contraryFactors.length)h+='<p class="tennis-foot">Factors opposing result: '+text(after.contraryFactors.map(x=>x.label).join(' · '))+'</p>';if(after.firstSetWinner!==null)h+='<p class="tennis-foot">First set: '+text(p.target.names[after.firstSetWinner])+(after.decidingSet?' · deciding set played':'')+'</p>';for(const [k,x] of Object.entries(after.actualStats||{}))h+='<p class="tennis-foot">'+text(k)+': '+text((x[0]*100).toFixed(1)+'% / '+(x[1]*100).toFixed(1)+'%')+'</p>';h+='<p class="tennis-foot">'+text(after.interpretation)+'</p>'}
 return h?'<details class="tennis-more prediction-fold"><summary>Workload, schedule &amp; match review</summary><div class="tennis-detail-body">'+h+'</div></details>':'';
}

function render(p,report){
 if(!p)return '<section class="score-card tennis-intel"><h2>Match prediction</h2><p class="muted">Checking tennis evidence…</p></section>';
 const [a,b]=p.summaries,w=p.winner,scenario=researchProjection(p),lean=w===null?scenario?.lead:null,win=w===null?(lean!=null?p.target.names[lean]:'No supported lean'):p.target.names[w],name=i=>i===null||i===undefined?'—':p.target.names[i];
 const row=(label,x,y,better=null)=>'<div class="tennis-row"><b class="'+(better===0?'tennis-gold':'')+'">'+text(x)+'</b><span>'+text(label)+'</span><b class="'+(better===1?'tennis-gold':'')+'">'+text(y)+'</b></div>';
 const cmp=(label,x,y,format=String,highlight=true)=>finite(x)||finite(y)?row(label,finite(x)?format(x):'—',finite(y)?format(y):'—',highlight&&finite(x)&&finite(y)&&x!==y?x>y?0:1:null):'';
 const rates=(label,x,y)=>x.n||y.n?row(label,record(x),record(y),x.n&&y.n&&x.w/x.n!==y.w/y.n?(x.w/x.n>y.w/y.n?0:1):null):'';
 const statLabels=['1st serve points won','2nd serve points won','Service games held','Return games won','Break points converted','Break points saved'];
 const statRows=Object.keys(statNames).map((k,i)=>{const x=a.stat[k],y=b.stat[k];return x.n||y.n?row(statLabels[i],pct(x.value,x.n),pct(y.value,y.n),x.n>=3&&y.n>=3&&x.value!==y.value?(x.value>y.value?0:1):null):''});
 const displayWeights=scenario?scenarioDisplayWeights(scenario.distribution):[];
 const scenarioRows=scenario?'<p class="muted">Exploratory set model · separate from ranked picks. Historical set samples: '+text(scenario.samples.map((v,i)=>'S'+(i+1)+' '+v.join('/')).join(' · '))+'</p><div class="tennis-table">'+scenario.distribution.map((x,i)=>'<div class="tennis-scenario-row"><b>'+text(x.score)+'</b><div class="tennis-scenario-track"><span style="width:'+text((x.relativeMass*100).toFixed(2))+'%"></span></div><strong>'+text(displayWeights[i])+'</strong></div>').join('')+'</div><p class="muted">Uncalibrated relative scenario weights, not verified probabilities or exact game scores.</p>':'';
 const setNames=p.sets.every(s=>s==null)?(scenario?scenarioRows:'<p class="muted">Set projections unavailable — insufficient format-matched evidence.</p>'):p.sets.map((s,i)=>{if(s===null&&i>=Math.ceil((p.target.bestOf||3)/2))return '';return '<div class="tennis-set"><span>Set '+(i+1)+(i>=Math.ceil((p.target.bestOf||3)/2)?' *':'')+'</span><b>'+text(name(s))+'</b><strong>'+text(p.setScores?.[i]||'—')+'</strong></div>'}).join('');
 const signed=f=>f.value*(w===0?1:-1),byWeight=(x,y)=>Math.abs(y.value*y.weight)-Math.abs(x.value*x.weight);
 const strengths=w===null?[]:p.features.filter(f=>signed(f)>0).sort(byWeight),risks=w===null?[]:p.features.filter(f=>signed(f)<0).sort(byWeight);
 const readable={'Serve and return':'Stronger serve/return numbers','Court surface':'Better record on this surface','Opponent-adjusted form':'Better form after adjusting for opponents','Comparable opponent strength':'More wins against comparable opposition','Historical strength':'Higher historical Elo','Rest interval':'More recovery time','Deciding-set record':'Better deciding-set record'};
 const why=strengths.slice(0,2).map(f=>readable[f.label]||f.label).join(' · '),risk=risks.slice(0,2).map(f=>readable[f.label]||f.label).join(' · ');
 const measured=p.features.filter(f=>finite(f.value)&&f.value!==0&&finite(f.weight)&&f.weight>0).sort(byWeight);const compareSide=i=>measured.filter(f=>i===0?f.value>0:f.value<0).slice(0,2).map(f=>f.label).join(' · ');const comparison=w===null?'<div class="tennis-player-factor"><b>'+text(a.name)+'</b><span>'+text(compareSide(0)||'No measured advantage in available factors')+'</span></div><div class="tennis-player-factor"><b>'+text(b.name)+'</b><span>'+text(compareSide(1)||'No measured advantage in available factors')+'</span></div>':'';
 const mainRows=(finite(a.rank)||finite(b.rank)?row('Tour singles rank',a.rank??'—',b.rank??'—',finite(a.rank)&&finite(b.rank)&&a.rank!==b.rank?(a.rank<b.rank?0:1):null):'')+rates('Last 5',a.form[0],b.form[0])+rates('Last 10',a.form[1],b.form[1])+cmp('Historical Elo',a.elo,b.elo,Math.round)+rates('Surface wins',a.surface,b.surface)+rates('Head-to-head',a.h2h,b.h2h)+rates('Deciding sets',a.deciding,b.deciding)+statRows.slice(0,2).join('');
 const roleText=s=>s.roleEvidence?.sample>=8?s.roleEvidence.trend+' games per match':'Insufficient matched evidence';
 const extraRows=(a.roleEvidence?.sample||b.roleEvidence?.sample?row('Observed match workload',roleText(a),roleText(b)):'')+(finite(a.seed)||finite(b.seed)?row('Tournament seed',a.seed??'—',b.seed??'—'):'')+rates('Last 20 observed',a.form[2],b.form[2])+cmp('Opponent Elo · last 10',a.opponentRating,b.opponentRating,Math.round,false)+rates('Comparable opponents',a.similar,b.similar)+rates('Straight-set wins',a.straight,b.straight)+rates('Comebacks',a.comeback,b.comeback)+cmp('Days since last recorded match',a.rest,b.rest,x=>x.toFixed(1),false);
 const blockers=[a.n<10||b.n<10?'At least 10 recorded matches per player required':null,p.coverage<50?'Measured coverage below 50%':null,!p.features.some(f=>f.label==='Court surface'||f.label==='Serve and return')?'Verified surface history or serve/return evidence missing':null,!finite(p.score)||Math.abs(p.score)<.08?'Measured edge below selection threshold':null].filter(Boolean);
 const missing=[!p.target.surface?'Court surface':null,!p.target.tier?'Tournament level':null,...statLabels.filter((_,i)=>!statRows[i]),!a.h2h.n&&!b.h2h.n?'Head-to-head history':null,!finite(a.rank)||!finite(b.rank)?'Tour singles rankings':null,'Injury / physical condition','Playing style'].filter(Boolean);
 const replay=report?.backtest?.[p.matchId?.startsWith('tennis/atp:')?'atp':'wta'];const r=report?.overall,acc=(x,y)=>y?x+'/'+y:'—';
 const segments=['surface:'+(p.target.surface||'Unknown'),'tier:'+(p.target.tier||'Unknown'),'edge:'+Math.floor(Math.abs(p.score)*5)/5].map(k=>{const v=report?.buckets?.[k];return v?.n?k+' '+v.correct+'/'+v.n:null}).filter(Boolean).join(' · ');
 const competition=p.modelCompetition,modelNames={baseline:'Baseline model',format:'Format-aware model',integrated:'Surface and serve model',factor:'Adaptive factor model',individual:'Individual surface model',opponentContext:'Opponent-context model'},modelNote=competition?.version==='tennis-model-competition-v1'&&modelNames[competition.chosen]?'<p class="tennis-foot">Selected model: '+text(modelNames[competition.chosen])+' · '+(competition.chosen==='baseline'?'Validated challenger not selected':'Independent paired holdout passed')+'</p>':'';
 const sourceTime=new Date(p.asOf),time=Number.isFinite(+sourceTime)?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/Los_Angeles',timeZoneName:'short'}).format(sourceTime):'—';
 return '<section class="score-card tennis-intel tennis-prediction"><h2>Match prediction</h2><div class="tennis-winner"><span>'+text(w===null?'Model lean':'Potential winner')+'</span><strong>'+text(win)+'</strong></div><div class="tennis-kpis"><div><small>Projected sets</small><b>'+text(p.projected||(scenario?.scenario?scenario.scenario+'*':'—'))+'</b></div><div><small>Model edge</small><b>'+(finite(p.score)&&p.coverage>0?(Math.abs(p.score)*100).toFixed(1)+'/100':'—')+'</b></div><div><small>Data coverage</small><b>'+p.coverage+'%</b></div></div>'+'<p class="tennis-foot">Not a probability · Set scores in player order'+(p.sets.some((s,i)=>s!==null&&i>=Math.ceil((p.target.bestOf||3)/2))?' · * If needed':'')+'</p>'+(scenario&&!p.projected?'<p class="tennis-foot">* Exploratory set outcome, not a ranked forecast.</p>':'')+(w===null?'<p class="tennis-foot tennis-pick-status">Not a ranked pick'+(lean!=null&&Math.abs(p.score)<.08?' · close matchup':'')+'</p>':'')+(w===null&&blockers.length?'<p class="tennis-foot">Not selected: '+text(blockers.join(' · '))+'</p>':'')+modelNote+'</section>'+
 '<section class="score-card tennis-intel tennis-comparison"><h2>Key matchup factors</h2><div class="tennis-read"><div><b>Edge</b><span>'+text(p.formatProduction?(p.formatProduction.method==='serve-point-scoring'?'Format-aware serve and return scoring':'Format-matched set-history simulation')+(p.formatProduction.baseline.winner!==w?' · differs from previous model':' · agrees with previous model'):why||(finite(p.score)&&Math.abs(p.score)<.08?'Measured edge below selection threshold':'Insufficient evidence for a qualifying pick'))+'</span></div><div><b>Risk</b><span>'+text(p.formatProduction?'Uncalibrated simulation · prior-model comparison tracked':risk||(w===null?'Not a ranked pick; review available evidence below':'Unmeasured matchup factors'))+'</span></div>'+comparison+'</div><p class="tennis-foot">'+text((p.target.surfaceDetail||p.target.surface||'Surface unverified')+(p.target.surfaceInferred?' (inferred)':''))+'</p></section>'+
 '<details class="tennis-more prediction-fold" data-pred-fold="tennis-stats"><summary>Full stats &amp; set projections</summary><div class="tennis-detail-body">'+setNames+'<div class="tennis-table">'+row('Metric',a.name,b.name)+mainRows+extraRows+statRows.slice(2).join('')+'</div><details class="tennis-technical"><summary>Technical notes &amp; sources</summary><div class="tennis-technical-body"><p><b>Data gaps:</b> '+text(missing.join(' · '))+'</p><p><b>Historical samples:</b> '+a.n+' / '+b.n+' players · '+p.historyCount+' total matches</p><p>Win probability: unavailable until calibrated. Historical Elo is a rolling rating, not an official rank. Match-stat averages use observed match samples, not point totals. Rest is not a fatigue diagnosis.</p><p>ESPN completed matches; metadata source: Valuebetennis (CC BY 4.0, <a href="https://www.valuebetennis.com/en/donnees.htm" target="_blank" rel="noopener">source</a>) · '+text(time)+' · Model '+text(p.version||VERSION)+'</p><p>'+(p.formatProduction?'Prior model factors (reference only): ':'')+text(p.features.map(f=>f.label+(f.provisional?' (small provisional influence)':'')+': '+f.reason).join(' · '))+'</p>'+(replay&&Number.isFinite(replay.holdout)?'<p><b>Backtest:</b> '+text(replay.holdout)+' chronological holdout matches · baseline '+text(acc(replay.baseline?.correct,replay.baseline?.n))+' · candidate '+text(acc(replay.candidate?.correct,replay.candidate?.n))+' · shadow only.</p>':'')+'</div></details></div></details>'+scoreCompetitionPanel(p)+tacticalPanel(p)+matchIntelligencePanel(p,report);
}
const api={VERSION,matchStatus,matchIntelligence,postMatchIntelligence,officialMetadata,eventFormat,confirmedPair,normalize,build,buildCache,evaluate,render,surface,rank,stats,cleanHistory,featureScore,simulate,researchProjection,scenarioDisplayWeights,backtest,wtaSampleChallenger,WTA_SAMPLE_VERSION,calibration,settlementMatch,fixtureMatches,authoritativeForecast,tacticalPanel,scoreCompetitionPanel};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscyTennis=api;
})(typeof window!=='undefined'?window:globalThis);
