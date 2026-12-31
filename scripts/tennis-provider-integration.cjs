/* Provider integration: use existing ESPN rows, sample-only research, gated charting, read-only Kalshi. */
'use strict';
const {providers}=require('../ai-core/tennis-provider-registry.js'),DAY=86400000;
const key=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N} ]/gu,' ').trim().split(/\s+/).sort().join(' ');
const pair=a=>a.map(key).sort().join('|');
function espn(health,rows,now){return {id:'espn',status:['atp','wta'].every(t=>health[t]?.dailyOK&&health[t].successfulRanges>0)?'connected':'degraded',tours:Object.fromEntries(['atp','wta'].map(t=>{const x=rows.filter(r=>r.id?.startsWith('tennis/'+t+':')),final=x.filter(r=>r.completed&&!r.exceptional);return [t,{rankingCount:health[t]?.rankingCount||0,upcoming:x.filter(r=>!r.completed&&r.stamp>now&&r.stamp<=now+14*DAY).length,finals:final.length,withSurface:final.filter(r=>!!r.surface).length,withServeStats:final.filter(r=>r.stats?.length===2&&r.stats.every(s=>Number.isFinite(s?.firstServe))).length}]}))}}
function csv(s){let rows=[],row=[],v='',q=false;for(let i=0;i<s.length;i++){const c=s[i];if(c==='"'){if(q&&s[i+1]==='"'){v+='"';i++}else q=!q}else if(c===','&&!q){row.push(v);v=''}else if(c==='\n'&&!q){row.push(v.replace(/\r$/,''));rows.push(row);row=[];v=''}else v+=c}if(q)throw Error('Unclosed CSV quote');if(v||row.length){row.push(v.replace(/\r$/,''));rows.push(row)}const h=(rows.shift()||[]).map(x=>x.replace(/^\uFEFF/,''));if(!['match_id','tour','match_date','winner_id','loser_id','outcome','surface','winner_elo_pre','loser_elo_pre'].every(k=>h.includes(k)))throw Error('Unexpected sample schema');return rows.filter(r=>r.length===h.length).map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]])))}
function sampleReport(rows,now){const map=new Map(),bad=new Set(),num=x=>x==null||String(x).trim()===''?NaN:Number(x);for(const r of rows){const t=Date.parse(r.match_date+'T00:00:00Z'),tour=String(r.tour).toLowerCase();if(!['atp','wta','itf'].includes(tour)||!r.match_id||!r.winner_id||!r.loser_id||r.winner_id===r.loser_id||r.outcome!=='COMPLETED'||!Number.isFinite(t)||t>=now-2*DAY)continue;const x={tour,t,surface:r.surface,w:num(r.winner_elo_pre),l:num(r.loser_elo_pre),ws:num(r.winner_surface_elo_pre),ls:num(r.loser_surface_elo_pre),winner:r.winner_id,loser:r.loser_id};if(map.has(r.match_id)&&JSON.stringify(map.get(r.match_id))!==JSON.stringify(x))bad.add(r.match_id);else map.set(r.match_id,x)}
 const groups={};let usable=0;for(const [id,r] of map){if(bad.has(id))continue;usable++;if(![r.w,r.l,r.ws,r.ls].every(Number.isFinite)||![r.w,r.l,r.ws,r.ls].every(v=>v>0&&v<4000))continue;const p=1/(1+10**((r.l-r.w)/400)),q=(p+1/(1+10**((r.ls-r.ws)/400)))/2,g=groups[r.tour]??={n:0,overallHits:0,blendHits:0,overallBrier:0,blendBrier:0};g.n++;g.overallHits+=p>.5?1:p===.5?.5:0;g.blendHits+=q>.5?1:q===.5?.5:0;g.overallBrier+=(1-p)**2;g.blendBrier+=(1-q)**2}for(const g of Object.values(groups)){g.overallBrier/=g.n;g.blendBrier/=g.n}return {id:'tennisdataset',status:'sample-research',source:providers[1].sample,license:providers[1].license,observedAt:new Date(now).toISOString(),rows:rows.length,usable,conflicts:bad.size,groups,productionChanged:false,limitations:'Free 30-day sample; provider pre-match Elo claimed, not independently reconstructed; no raw data or odds retained; not live training.'}}
async function sample(fetcher=fetch,now=Date.now()){const r=await fetcher(providers[1].sample,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP '+r.status);const s=await r.text();if(s.length>4e6)throw Error('Sample exceeds size limit');const rows=csv(s);if(!rows.length)throw Error('Empty sample');return sampleReport(rows,now)}
function sackmann(){return {id:'sackmann',status:'rights-gated',source:providers[2].source,license:providers[2].license,reason:'Noncommercial and ShareAlike obligations; no authorization for production use established. Original ATP/WTA repositories unavailable during check. No data downloaded or mixed.'}}
function kalshi(discovery,rows,now){const at=Date.parse(discovery?.observedAt),fresh=Number.isFinite(at)&&at<=now&&now-at<6*3600000;const matches=[],ambiguous=[];if(fresh)for(const f of discovery.matches||[]){const t=Date.parse(f.start);if(!Array.isArray(f.playerNames)||f.playerNames.length!==2||!f.playerNames.every(x=>key(x).split(' ').length>=2)||!Number.isFinite(t)||t<=now||t>now+14*DAY)continue;const tour=/^ATP/.test(f.tour)?'atp':/^WTA/.test(f.tour)?'wta':null;if(!tour)continue;const found=rows.filter(r=>r.id?.startsWith('tennis/'+tour+':')&&!r.completed&&!r.exceptional&&r.stamp>now&&Math.abs(r.stamp-t)<=2*3600000&&r.names?.length===2&&pair(r.names)===pair(f.playerNames));if(found.length===1)matches.push({fixtureId:found[0].id,eventTicker:f.id,observedAt:discovery.observedAt,source:f.sourceURL,timeDifferenceMinutes:Math.abs(found[0].stamp-t)/60000});else if(found.length>1)ambiguous.push(f.id)}
 const counts=new Map();for(const m of matches)counts.set(m.fixtureId,(counts.get(m.fixtureId)||0)+1);return {id:'kalshi',status:fresh?'connected-discovery':'stale-or-unavailable',discovered:fresh?(discovery.matches||[]).length:0,matched:matches.filter(m=>counts.get(m.fixtureId)===1),ambiguous:ambiguous.length+matches.filter(m=>counts.get(m.fixtureId)>1).length,productionChanged:false,limitations:'Independent schedule cross-check only; not a win probability or settlement source.'}}
// API-Tennis supplies match-level rates in its fixture response. The existing
// ESPN and lower-tour models consume the same reconciled evidence only; no
// provider odds, point-by-point payloads, images or external predictions persist.
const API_TENNIS='https://api.api-tennis.com/tennis/',MAX_ROWS=768;
const validRate=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
const digits=v=>(typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v.trim()))&&Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):null;
const words=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L} ]/gu,' ').trim().split(/\s+/).filter(Boolean);
function samePlayer(short,full){const a=words(short),b=words(full);if(a.length<2||b.length<2)return false;return a.join(' ')===b.join(' ')||(a[0].length===1&&b[0].startsWith(a[0])&&a.slice(1).join(' ')===b.slice(1).join(' '))}
function apiRate(s){const n=digits(s.stat_won),d=digits(s.stat_total);if(s.stat_won!=null||s.stat_total!=null)return n!==null&&d!==null&&d>0&&n<=d?n/d:null;const m=String(s.stat_value??'').trim().match(/^(\d+(?:\.\d+)?)%$/);return m&&+m[1]<=100?+m[1]/100:null}
const RATE_NAMES=Object.freeze({'1st serve points won':'firstServe','first serve points won':'firstServe','2nd serve points won':'secondServe','second serve points won':'secondServe','1st serve in':'firstIn','1st serve':'firstIn','first serve in':'firstIn','service points won':'servePoints','total service points won':'servePoints','return points won':'returnPoints','total return points won':'returnPoints','1st return points won':'firstReturn','2nd return points won':'secondReturn','break points converted':'breakConvert','break points saved':'breakSave','service games won':'hold','return games won':'return'});
function apiTennisRows(body,now){
 if(Number(body?.success)!==1||!Array.isArray(body.result))throw Error('API-Tennis returned unsuccessful or invalid fixture response');
 const rows=new Map(),bad=new Set(),at=new Date(now).toISOString();
 for(const x of body.result){
  const type=String(x.event_type_type||'').toLowerCase(),gender=/\bwta\b|\bwomen\b/.test(type)?'wta':/\batp\b|\bmen\b/.test(type)?'atp':null,level=/itf/.test(type)?'itf':/challenger|wta\s*125/.test(type)?'challenger':null;
  if(!gender||!type.includes('singles')||type.includes('doubles')||String(x.event_status).toLowerCase()!=='finished')continue;
  const id=String(x.event_key??''),ids=[x.first_player_key,x.second_player_key].map(v=>String(v??'')),names=[x.event_first_player,x.event_second_player],time=String(x.event_time||''),stamp=/^\d{2}:\d{2}(?::\d{2})?$/.test(time)?Date.parse(x.event_date+'T'+time+(time.length===5?':00':'')+'Z'):NaN,winner=x.event_winner==='First Player'?0:x.event_winner==='Second Player'?1:null;
  if(!/^\d+$/.test(id)||!ids.every(v=>/^\d+$/.test(v)&&v!=='0')||ids[0]===ids[1]||!names.every(v=>words(v).length>=2)||!Number.isFinite(stamp)||stamp>=now-2*DAY||stamp<now-120*DAY||winner===null)continue;
  const s=Array.isArray(x.scores)?x.scores.slice().sort((a,b)=>Number(a.score_set)-Number(b.score_set)):[];
  if(s.length<2||s.length>5||s.some((v,i)=>digits(v.score_set)!==i+1||digits(v.score_first)===null||digits(v.score_second)===null||digits(v.score_first)===digits(v.score_second)))continue;
  const sets=[s.map(v=>digits(v.score_first)),s.map(v=>digits(v.score_second))],wins=sets.map((a,i)=>a.filter((v,j)=>v>sets[1-i][j]).length);
  if(wins[winner]<2||wins[winner]<=wins[1-winner]||String(x.event_final_result||'').replace(/\s/g,'')!==wins.join('-'))continue;
  const stats=[{},{}],conflicts=[new Set(),new Set()];
  for(const v of Array.isArray(x.statistics)?x.statistics:[]){
   if(String(v.stat_period).toLowerCase()!=='match')continue;
   const i=ids.indexOf(String(v.player_key)),k=RATE_NAMES[String(v.stat_name||'').toLowerCase().trim()],rate=apiRate(v);
   if(i<0||!k||!validRate(rate)||conflicts[i].has(k))continue;
   if(validRate(stats[i][k])&&Math.abs(stats[i][k]-rate)>.03){delete stats[i][k];conflicts[i].add(k);continue}stats[i][k]=rate;
  }
  if(!stats.some(v=>Object.keys(v).length))continue;
  const row={id,ids,names,gender,level,qualifying:String(x.event_qualification).toLowerCase()==='true',stamp,winner,sets,stats,observedAt:at},old=rows.get(id);
  if(old&&JSON.stringify(old)!==JSON.stringify(row))bad.add(id);else rows.set(id,row);
 }
 return [...rows.values()].filter(x=>!bad.has(x.id));
}
async function apiTennis(key,prior,now,fetcher=fetch,workerToken=null){
 const old=prior?.schemaVersion===1?(prior.rows||[]).filter(x=>x.stamp>=now-120*DAY&&Date.parse(x.observedAt)<=now):[],last=Date.parse(prior?.attemptedAt);
 if(!key&&!workerToken)return {schemaVersion:1,attemptedAt:prior?.attemptedAt||null,status:'unconfigured',rows:old,requests:0};
 if(Number.isFinite(last)&&last<=now&&now-last<20*3600000)return {...prior,rows:old,requests:0};
 const day=t=>new Date(t).toISOString().slice(0,10),url=new URL(key?API_TENNIS:'https://currentscy-picks-api.johnnybawmie.workers.dev/internal/providers/api-tennis');
 const params={date_start:day(now-5*DAY),date_stop:day(now-2*DAY)};
 url.search=new URLSearchParams(key?{...params,method:'get_fixtures',APIkey:key,timezone:'UTC'}:params);
 const attemptedAt=new Date(now).toISOString(),source=key?'direct':'worker',failure=(status,httpStatus=null)=>({schemaVersion:1,attemptedAt,status,httpStatus,source,rows:old,requests:1,conflicts:prior?.conflicts||[]});
 let r;try{r=await fetcher(url.toString(),{redirect:'error',signal:AbortSignal.timeout(25000),headers:{Accept:'application/json',...(key?{}:{Authorization:'Bearer '+workerToken})}})}catch(e){return failure(e?.name==='TimeoutError'?'timeout':'network-unavailable')}
 if([401,403].includes(r.status))return failure('authorization-blocked',r.status);
 if([402,429].includes(r.status))return failure('quota-or-plan-limited',r.status);
 if(!r.ok)return failure('upstream-unavailable',r.status);
 let parsed,fresh;try{const payload=await r.text();if(payload.length>16e6)return failure('oversized-payload');parsed=JSON.parse(payload);if(!key)parsed=parsed.data;
 if(Number(parsed?.success)!==1){
  // Classify explicit vendor failures without persisting error bodies or credentials.
  const msg=[parsed?.error,parsed?.message,parsed?.result?.error,parsed?.result?.message].filter(x=>typeof x==='string').join(' ').slice(0,1000);
  if(/quota|rate.limit|request.limit|too many requests|subscription|plan|credit|payment/i.test(msg))return failure('quota-or-plan-limited',r.status);
  if(/invalid.*(key|token)|expired.*(key|token)|unauthori[sz]ed|access denied|authentication/i.test(msg))return failure('authorization-blocked',r.status);
  return failure('provider-rejected-payload',r.status);
 }
 fresh=apiTennisRows(parsed,now)}catch{return failure('invalid-payload',r.status)}
 const by=new Map(old.map(x=>[x.id,x])),bad=new Set(prior?.conflicts||[]);
 for(const x of fresh){const p=by.get(x.id);if(p&&(JSON.stringify([p.ids,p.names,p.stamp,p.winner,p.sets])!==JSON.stringify([x.ids,x.names,x.stamp,x.winner,x.sets])||p.stats.some((s,i)=>Object.keys(s).some(k=>validRate(x.stats[i][k])&&Math.abs(s[k]-x.stats[i][k])>.03)))){bad.add(x.id);by.delete(x.id)}else if(!bad.has(x.id))by.set(x.id,p?{...x,stats:x.stats.map((s,i)=>({...s,...p.stats[i]}))}:x)}
 return {schemaVersion:1,attemptedAt,status:'retrieved',source,requests:1,retrievedFixtures:parsed.result.length,rows:[...by.values()].filter(x=>!bad.has(x.id)).sort((a,b)=>b.stamp-a.stamp).slice(0,MAX_ROWS),conflicts:[...bad].slice(-MAX_ROWS)};
}
function applyApiTennis(rows,cache,now){
 const count={candidates:0,matched:0,filled:0,conflicts:0},proposals=new Map(),blocked=new Set(),joined=new Map(),reverse=new Map();
 const eligible=(rows||[]).filter(r=>r.completed&&!r.exceptional&&[0,1].includes(r.winner)&&Number.isFinite(r.stamp)&&r.stamp<now-2*DAY&&r.ids?.length===2&&r.names?.length===2);
 const gender=r=>r.gender||r.tourVerified||r.id?.match(/^(?:tennis|valuebetennis)\/(atp|wta):/)?.[1],level=r=>r.providerTour||(/challenger|wta\s*125/i.test(r.tier||'')?'challenger':/itf|futures/i.test(r.tier||'')?'itf':null);
 const setKey=(s,w)=>s?.length===2&&s.every(v=>Array.isArray(v)&&v.length>=2&&v.every(Number.isInteger))?JSON.stringify([s[w],s[1-w]]):null;
 for(const p of cache?.rows||[]){count.candidates++;if(!Number.isFinite(p.stamp)||p.stamp>=now-2*DAY||!Number.isFinite(Date.parse(p.observedAt))||Date.parse(p.observedAt)>now||p.stamp<now-120*DAY)continue;
  const proof=setKey(p.sets,p.winner);if(!proof)continue;
  const candidates=eligible.filter(r=>gender(r)===p.gender&&Math.abs(r.stamp-p.stamp)<DAY&&(p.level===level(r)||!p.level&&!level(r))&&setKey(r.sets,r.winner)===proof&&samePlayer(p.names[p.winner],r.names[r.winner])&&samePlayer(p.names[1-p.winner],r.names[1-r.winner]));
  if(candidates.length!==1)continue;
  const r=candidates[0],aligned=r.winner===p.winner?p.stats:p.stats.slice().reverse(),mapping=r.winner===p.winner?p.ids:p.ids.slice().reverse();
  if(proposals.has(r.id)&&proposals.get(r.id).source!==p.id){blocked.add(r.id);continue}
  for(let i=0;i<2;i++){const k=p.gender+':'+mapping[i],v=String(r.ids[i]);if(!joined.has(k))joined.set(k,new Set());joined.get(k).add(v);if(!reverse.has(v))reverse.set(v,new Set());reverse.get(v).add(k)}
  proposals.set(r.id,{r,aligned,mapping,source:p.id,gender:p.gender});
 }
 for(const [id,{r,aligned,mapping,gender:g}] of proposals){if(blocked.has(id)||mapping.some((v,i)=>joined.get(g+':'+v)?.size!==1||reverse.get(String(r.ids[i]))?.size!==1)||aligned.some((s,i)=>Object.keys(s).some(k=>validRate(r.stats?.[i]?.[k])&&Math.abs(r.stats[i][k]-s[k])>.03))){count.conflicts++;continue}
  count.matched++;let fill=0;r.stats=r.ids.map((_,i)=>{const s={...r.stats?.[i]};for(const [k,v] of Object.entries(aligned[i]))if(validRate(v)&&!validRate(s[k])){s[k]=v;fill++}return s});if(fill)count.filled++;
 }
 return count;
}
module.exports={espn,csv,sampleReport,sample,sackmann,kalshi,apiTennis,apiTennisRows,applyApiTennis};

