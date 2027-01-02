/* Read-only Cito integration. Secret is injected only into this process. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),DAY=86400000,BASE='https://api.citoapi.com/api/v1',ROOT=path.join(__dirname,'../research-ledger/tennis'),SOURCE='https://citoapi.com/docs/api/tennis/batch/';
const name=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L} ]/gu,' ').trim().replace(/\s+/g,' ');
const pair=a=>a.map(name).sort().join('|'),court=v=>/hard/i.test(v||'')?'Hard':/clay/i.test(v||'')?'Clay':/grass/i.test(v||'')?'Grass':/carpet/i.test(v||'')?'Carpet':null,day=t=>new Date(t).toISOString().slice(0,10);
const read=(p,d)=>{try{return JSON.parse(fs.readFileSync(path.join(ROOT,p),'utf8'))}catch(e){if(e.code==='ENOENT')return d;throw e}};
const write=(p,v)=>{fs.mkdirSync(ROOT,{recursive:true});fs.writeFileSync(path.join(ROOT,p),JSON.stringify(v)+'\n')};
function ratio(n,d){return Number.isInteger(n)&&Number.isInteger(d)&&d>0&&n>=0&&n<=d?n/d:null}
function pct(v){return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100?v/100:null}
function rates(s){if(!s||typeof s!=='object')return {};const first=s.first_serves_in,played=s.serve_points??s.service_points_played,values={firstIn:ratio(first,played),servePoints:Number.isInteger(s.first_serves_won??s.first_serve_points_won)&&Number.isInteger(s.second_serves_won??s.second_serve_points_won)?ratio((s.first_serves_won??s.first_serve_points_won)+(s.second_serves_won??s.second_serve_points_won),played):null,returnPoints:ratio(s.return_points_won,s.return_points_played),firstReturn:ratio(s.first_serve_return_points_won,s.first_serve_return_points_played),secondReturn:ratio(s.second_serve_return_points_won,s.second_serve_return_points_played),firstServe:ratio(s.first_serves_won??s.first_serve_points_won,first)??pct(s.first_serve_won_pct??s.first_serve_win_pct),secondServe:ratio(s.second_serves_won??s.second_serve_points_won,Number.isInteger(played)&&Number.isInteger(first)?played-first:null)??pct(s.second_serve_won_pct??s.second_serve_win_pct),breakSave:ratio(s.break_points_saved,s.break_points_faced),breakConvert:ratio(s.break_points_converted,s.break_point_opportunities),hold:ratio(s.service_games_won,s.service_games_played),return:ratio(s.return_games_won,s.return_games_played)};return Object.fromEntries(Object.entries(values).filter(([,v])=>v!==null))}
function reconcile(items,primary,now,diagnostics={}){
 const count=k=>diagnostics[k]=(diagnostics[k]||0)+1;
 const index=new Map(),out={},conflicts=new Set();for(const r of primary){if(!r.completed||r.exceptional||![0,1].includes(r.winner)||r.stamp>=now-2*DAY||r.stamp<now-120*DAY||r.names?.length!==2)continue;const k=pair(r.names);if(!index.has(k))index.set(k,[]);index.get(k).push(r)}
 for(const x of items){const tour=String(x.tour||'').toLowerCase(),t=Date.parse(x.match_date+'T00:00:00Z'),wn=x.winner?.name,ln=x.loser?.name;const wid=String(x.winner_id??x.winner?.id??''),lid=String(x.loser_id??x.loser?.id??''),mid=x.id??x.match_id;if(!['atp','wta'].includes(tour)||String(x.status).toUpperCase()!=='COMPLETED'||String(x.outcome).toUpperCase()!=='COMPLETED'||x.stats_available!==true||x.is_doubles===true||x.winner_partner_id||x.loser_partner_id||!wid||!lid||wid===lid||!mid||!wn||!ln||name(wn)===name(ln)||!Number.isFinite(t)||t>=now-2*DAY||t<now-120*DAY){count('invalid-or-ineligible');continue}
 const candidates=(index.get(pair([wn,ln]))||[]).filter(r=>(r.id.startsWith('tennis/'+tour+':')||r.id.startsWith('valuebetennis/'+tour+':'))&&Math.abs(t-r.stamp)<DAY&&name(r.names[r.winner])===name(wn));if(candidates.length!==1){count(candidates.length?'ambiguous':'no-pair-date-winner');continue}const check=candidates[0],a=court(check.surface),b=court(x.surface),score=String(x.score||'').trim().split(/\s+/).map(v=>v.match(/^(\d+)[-:](\d+)(?:\(\d+\))?$/));const sets=check.sets?.[check.winner],opp=check.sets?.[1-check.winner];const scoreMatch=Array.isArray(sets)&&sets.length>=2&&score.length===sets.length&&score.every((m,i)=>m&&Number(m[1])===sets[i]&&Number(m[2])===opp?.[i]);if(a&&b&&a!==b){count('surface-conflict');continue}if(!(a&&b)&&!scoreMatch){count('missing-surface-and-score');continue}const found=candidates;
 const r=found[0],w=rates({...x.stats?.winner,...x.point_stats?.winner}),l=rates({...x.stats?.loser,...x.point_stats?.loser});if(!Object.keys(w).length||!Object.keys(l).length){count('no-usable-rates');continue}count('matched');
 if(w.return===undefined&&Number.isFinite(l.hold))w.return=1-l.hold;if(l.return===undefined&&Number.isFinite(w.hold))l.return=1-w.hold;
 const row={id:r.id,ids:r.ids,stamp:r.stamp,winner:r.winner,stats:r.winner===0?[w,l]:[l,w],sourceMatchId:String(mid),observedAt:new Date(now).toISOString()};if(out[r.id]&&JSON.stringify(out[r.id])!==JSON.stringify(row))conflicts.add(r.id);else out[r.id]=row
 }for(const k of conflicts)delete out[k];return out
}
// Compact source evidence only, for reconciliation against transient full
// history. Retain at most 512 recent complete score/rate records; no raw payloads.
const CANDIDATE_LIMIT=512;
function candidates(items,prior,now){
 const F=require('../ai-core/tennis-sources.js'),by=new Map(),bad=new Set(prior?.conflicts||[]),valid=x=>Number.isFinite(x)&&x>=0&&x<=1;
 for(const x of prior?.rows||[]){if(x.stamp>=now-120*DAY&&Date.parse(x.observedAt)<=now&&!bad.has(x.id))by.set(x.id,x)}
 for(const x of items||[]){
  const tour=String(x.tour||'').toLowerCase(),stamp=Date.parse(x.match_date+'T00:00:00Z'),id=String(x.id??x.match_id??''),ids=[x.winner_id??x.winner?.id,x.loser_id??x.loser?.id].map(v=>String(v??'')),names=[x.winner?.name,x.loser?.name];
  if(!['atp','wta'].includes(tour)||!id||!ids.every(Boolean)||ids[0]===ids[1]||!names.every(n=>name(n).includes(' '))||name(names[0])===name(names[1])||String(x.status).toUpperCase()!=='COMPLETED'||String(x.outcome).toUpperCase()!=='COMPLETED'||x.stats_available!==true||x.is_doubles===true||x.winner_partner_id||x.loser_partner_id||x.date_is_tournament_start===true||!Number.isFinite(stamp)||stamp>=now-2*DAY||stamp<now-120*DAY)continue;
  const sets=F.completedSets(String(x.score||''),0)?.sets;if(!sets)continue;
  const stats=['winner','loser'].map(k=>rates({...x.stats?.[k],...x.point_stats?.[k]}));if(!stats.every(s=>Object.values(s).filter(valid).length>=3))continue;
  const key=tour+':'+id,row={id:key,sourceMatchId:id,tour,stamp,ids,names,sets,surface:court(x.surface),stats,observedAt:new Date(now).toISOString()},old=by.get(key);
  if(bad.has(key))continue;
  if(old&&(old.stamp!==stamp||old.ids.join('|')!==ids.join('|')||pair(old.names)!==pair(names)||JSON.stringify(old.sets)!==JSON.stringify(sets)||old.surface&&row.surface&&old.surface!==row.surface||old.stats.some((s,i)=>Object.keys(s).some(k=>valid(stats[i][k])&&Math.abs(s[k]-stats[i][k])>.03)))){bad.add(key);by.delete(key);continue}
  by.set(key,old?{...old,surface:old.surface||row.surface,stats:stats.map((s,i)=>({...s,...old.stats[i]}))}:row);
 }
 return {schemaVersion:1,observedAt:new Date(now).toISOString(),rows:[...by.values()].filter(x=>!bad.has(x.id)).sort((a,b)=>b.stamp-a.stamp||a.id.localeCompare(b.id)).slice(0,CANDIDATE_LIMIT),conflicts:[...bad].sort().slice(-CANDIDATE_LIMIT)};
}
function applyCandidates(rows,cache,now){
 const index=new Map(),bad=new Set(cache?.conflicts||[]),proposals=new Map(),conflict=new Set(),counts={candidates:0,matched:0,filled:0,ambiguous:0,conflicting:0};
 for(const r of rows||[]){const tour=r.id?.match(/^(?:tennis|valuebetennis)\/(atp|wta):/)?.[1];if(!tour||!r.completed||r.exceptional||![0,1].includes(r.winner)||!Number.isFinite(r.stamp)||r.stamp>=now-2*DAY||r.stamp<now-120*DAY||r.names?.length!==2||r.ids?.length!==2)continue;const k=tour+'|'+pair(r.names);(index.get(k)||index.set(k,[]).get(k)).push(r)}
 for(const x of cache?.rows||[]){counts.candidates++;const at=Date.parse(x.observedAt);if(bad.has(x.id)||!Number.isFinite(at)||at<x.stamp||at>now||x.stamp>=now-2*DAY||x.stamp<now-120*DAY)continue;
  const opts=(index.get(x.tour+'|'+pair(x.names))||[]).filter(r=>Math.abs(r.stamp-x.stamp)<DAY);if(opts.length!==1){counts.ambiguous+=+(opts.length>1);continue}const r=opts[0];
  if(name(r.names[r.winner])!==name(x.names[0])||JSON.stringify([r.sets?.[r.winner],r.sets?.[1-r.winner]])!==JSON.stringify(x.sets)||court(r.surface)&&x.surface&&court(r.surface)!==x.surface)continue;
  const stats=r.winner===0?x.stats:x.stats.slice().reverse(),old=proposals.get(r.id);if(old&&old.source!==x.id){conflict.add(r.id);continue}proposals.set(r.id,{r,stats,source:x.id});
 }
 for(const [id,{r,stats}] of proposals){if(conflict.has(id))continue;const keys=require('../ai-core/tennis-serve-return.js').KEYS;const valid=v=>Number.isFinite(v)&&v>=0&&v<=1;
  if(stats.some((s,i)=>keys.some(k=>valid(s[k])&&valid(r.stats?.[i]?.[k])&&Math.abs(s[k]-r.stats[i][k])>.03))){conflict.add(id);continue}
  counts.matched++;let filled=0;r.stats=r.ids.map((_,i)=>{const s={...r.stats?.[i]};for(const k of keys)if(!valid(s[k])&&valid(stats[i][k])){s[k]=stats[i][k];filled++}return s});if(filled)counts.filled++;
 }
 counts.conflicting=conflict.size;return counts;
}
function validMatched(x,now){const at=Date.parse(x?.observedAt);return !!x&&Number.isFinite(x.stamp)&&x.stamp<now&&Number.isFinite(at)&&at>=x.stamp&&at<=now&&[0,1].includes(x.winner)&&Array.isArray(x.ids)&&x.ids.length===2&&x.ids.every(id=>typeof id==='string'&&id.trim())&&x.ids[0]!==x.ids[1]&&Array.isArray(x.stats)&&x.stats.length===2&&x.stats.every(s=>s&&typeof s==='object'&&!Array.isArray(s))}
function apply(rows,cache,now,archive=false){
 const at=Date.parse(cache?.observedAt),ttl=(archive?120:2)*DAY;
 if(!Number.isFinite(at)||at>now||now-at>ttl||cache.schemaVersion!==1)return 0;
 let n=0;const conflicts=new Set(cache.conflicts||[]);
 for(const r of rows){const x=cache.matches?.[r.id],observed=Date.parse(x?.observedAt);
  if(!validMatched(x,now)||conflicts.has(r.id)||x.id!=null&&x.id!==r.id||!r.completed||r.exceptional||r.stamp!==x.stamp||r.winner!==x.winner||r.ids?.length!==2||!r.ids.every((id,i)=>id===x.ids[i])||observed>at||now-observed>ttl)continue;
  let changed=false;r.stats=r.ids.map((_,i)=>{const s={...r.stats?.[i]};for(const [k,v] of Object.entries(x.stats[i]))if(['firstServe','secondServe','hold','return','breakSave','breakConvert','firstIn','servePoints','returnPoints','firstReturn','secondReturn'].includes(k)&&Number.isFinite(v)&&v>=0&&v<=1&&!Number.isFinite(s[k])){s[k]=v;changed=true}return s});if(changed)n++;
 }return n
}
// Merge only newly observed measured fields; their observation time must
// never inherit the earlier timestamp of a partial historical record.
function mergeServeArchive(old,matches,now){
 const merged={},conflicts=new Set(old?.conflicts||[]);
 for(const [id,x] of Object.entries(old?.matches||{}))if(!conflicts.has(id)&&validMatched(x,now)&&x.stamp>=now-120*DAY)merged[id]=x;
 for(const [id,x] of Object.entries(matches||{})){
  if(conflicts.has(id)||!validMatched(x,now)||x.stamp<now-120*DAY)continue;
  const p=merged[id];
  if(p&&(p.stamp!==x.stamp||p.winner!==x.winner||p.ids.some((v,i)=>v!==x.ids[i])||p.stats.some((s,i)=>Object.keys(s).some(k=>Number.isFinite(s[k])&&Number.isFinite(x.stats[i]?.[k])&&Math.abs(s[k]-x.stats[i][k])>.03)))){delete merged[id];conflicts.add(id);continue}
  if(!p){merged[id]=x;continue;}
  let added=false;const stats=p.stats.map((oldStats,i)=>{const row={...oldStats};for(const [k,v] of Object.entries(x.stats[i]))if(Number.isFinite(v)&&v>=0&&v<=1&&!Number.isFinite(row[k])){row[k]=v;added=true;}return row;});
  if(added)merged[id]={...p,stats,observedAt:new Date(Math.max(Date.parse(p.observedAt),Date.parse(x.observedAt))).toISOString()};
 }
 return {matches:Object.fromEntries(Object.entries(merged).sort((a,b)=>b[1].stamp-a[1].stamp).slice(0,5000)),conflicts:[...conflicts].slice(-5000)};
}
async function request(route,key,fetcher=fetch){try{const r=await fetcher(BASE+route,{headers:{'x-api-key':key},signal:AbortSignal.timeout(20000),redirect:'error'});const raw=r.headers?.get('X-Cito-Credits-Remaining'),remaining=raw!=null&&/^\d+$/.test(raw)?Number(raw):null;if(!r.ok)return {status:r.status,remaining};const v=await r.json();return {status:r.status,body:v,remaining}}catch{return {status:0}}}
function planTargets(rows,cache,now){
 const upcoming=rows.filter(r=>!r.completed&&!r.exceptional&&r.id?.startsWith('tennis/')&&r.stamp>now&&r.stamp<=now+14*DAY).sort((a,b)=>a.stamp-b.stamp),seen=new Set(),out=[];
 for(const r of upcoming)for(let i=0;i<2;i++){const id=r.ids[i],tour=r.id.split('/')[1].split(':')[0];if(seen.has(tour+':'+id)||!name(r.names[i]).includes(' '))continue;seen.add(tour+':'+id);const h=rows.filter(x=>x.completed&&!x.exceptional&&x.stamp<now-2*DAY&&x.stamp>=now-120*DAY&&x.ids?.includes(id));const n=h.filter(x=>{const j=x.ids.indexOf(id),v=cache?.matches?.[x.id];const c=v&&v.ids?.[j]===id&&Date.parse(v.observedAt)<=now&&now-Date.parse(v.observedAt)<2*DAY?v.stats?.[j]:null;return Object.keys({...x.stats?.[j],...c}).length>=3}).length;if(n<5)out.push({id,name:r.names[i],tour,known:n,stamp:r.stamp});}
 return out.sort((a,b)=>a.stamp-b.stamp||a.known-b.known).slice(0,4)
}
// Target Cito's existing authorized player endpoints at ITF/Challenger
// participants before their next scheduled match. Names are search hints only;
// retained results still need frozen fixture and independent corroboration.
function planLowerTargets(tracked,anchors,now,limit=2,priorCoverage=null){
 const bad=new Set(tracked?.conflicts||[]),badResults=new Set(anchors?.conflicts||[]),requests=anchors?.targetRequests||{},key=(g,n)=>g+'|'+name(n).split(' ').sort().join(' '),history=new Map(),seen=new Map();
 for(const r of anchors?.rows||[]){if(badResults.has(r.id)||!['atp','wta'].includes(r.gender)||!Number.isFinite(r.stamp)||r.stamp>=now-2*DAY||r.stamp<now-120*DAY||!(Date.parse(r.observedAt)<=now)||!r.names?.every(n=>name(n).includes(' '))||r.names.length!==2)continue;
  for(let i=0;i<2;i++){const k=key(r.gender,r.names[i]),op=key(r.gender,r.names[1-i]);(history.get(k)||history.set(k,new Set()).get(k)).add(op)}
 }
 for(const f of Object.values(tracked?.fixtures||{})){if(bad.has(f.id)||!['itf','challenger'].includes(f.tour)||!['atp','wta'].includes(f.gender)||!Number.isFinite(f.stamp)||f.stamp<=now||f.stamp>now+14*DAY||!(Date.parse(f.firstSeen)<f.stamp)||f.ids?.length!==2||f.names?.length!==2)continue;
  for(let i=0;i<2;i++){const id=f.gender+':'+f.ids[i],n=f.names[i],k=key(f.gender,n),known=history.get(k)?.size||0,last=Date.parse(requests[id]?.at),cooldown=requests[id]?.rows>0?7*DAY:2*DAY;
   if(!name(n).includes(' ')||Number.isFinite(last)&&now-last<cooldown)continue;
   const prior=(priorCoverage?.coverage||[]).find(r=>r.matchId==='live-tennis:'+f.id&&r.stamp===f.stamp&&r.providerGender===f.gender&&r.providerIds?.length===2&&r.providerIds.every((v,j)=>v===f.ids[j]));const proof=prior?.anchorProgress?.[i],other=prior?.anchorProgress?.[1-i],linked=proof&&!proof.ambiguous&&proof.distinctOpponents>=2;
   // Name-matched Cito rows are not confirmed Live Tennis identities. Do not
   // stop retrieving evidence because five unlinked name matches exist.
   if(prior?.modelEligible===true||proof?.ambiguous||(!prior&&known>=5)||linked&&known>=3&&prior?.state!=='insufficient-model-evidence')continue;
   const partnerLinked=other&&!other.ambiguous&&other.distinctOpponents>=2;
   const t={id,name:n,tour:f.gender,known,stamp:f.stamp,lowerTour:f.tour,last:Number.isFinite(last)?last:0,proofPriority:linked?2:proof?.distinctOpponents===1?0:1,partnerLinked:!!partnerLinked};
   if(!seen.has(id)||seen.get(id).stamp>t.stamp)seen.set(id,t)
  }
 }
 return [...seen.values()].sort((a,b)=>Number(a.lowerTour!=='itf')-Number(b.lowerTour!=='itf')||a.proofPriority-b.proofPriority||Number(b.partnerLinked)-Number(a.partnerLinked)||a.last-b.last||a.known-b.known||a.stamp-b.stamp||a.id.localeCompare(b.id)).slice(0,limit);
}
function resolvePlayer(body,target){if(body?.success===false||!Array.isArray(body?.items)||body.has_next===true)return null;const key=s=>name(s).split(' ').sort().join(' '),ids=[...new Set(body.items.filter(x=>[x.full_name,x.legal_name,x.name,[x.first_name,x.last_name].filter(Boolean).join(' ')].filter(Boolean).some(n=>key(n)===key(target.name))&&String(x.tour||String(x.id||x.player_id||'').split('_')[0]).toLowerCase()===target.tour).map(x=>String(x.id??x.player_id??'')).filter(x=>new RegExp('^'+target.tour+'_[A-Za-z0-9_-]+$').test(x)))];return ids.length===1?ids[0]:null}
async function main(){const now=Date.now(),today=day(now),key=process.env.CITO_API_KEY,prior=read('cito-health.json',{});if(!key){console.log('Cito secret unavailable; no requests made');process.exitCode=1;return}if(prior.day===today&&prior.revision==='v5'){console.log('Cito daily run already recorded; skipping');return}
 const sameDay=prior.day===today,health={schemaVersion:1,revision:'v5',day:today,observedAt:new Date(now).toISOString(),requests:0,creditsRemaining:sameDay?prior.creditsRemaining??undefined:undefined,tennis:sameDay?prior.tennis||[]:[],ufc:prior.ufc||null,rawResearchRetained:0},items=[];
 // One page per tour; rotate recent dates to gather broader evidence without extra credits.
 const offset=3+(new Date(now).getUTCDate()%5),start=day(now-(offset+1)*DAY),end=day(now-offset*DAY);
 outer: for(const tour of (sameDay?[]:['ATP','WTA']))for(let page=1;page<=2;page++){const q=await request('/tennis/matches?'+new URLSearchParams({tour,date_start:start,date_end:end,page_size:'100',include:'stats',page:String(page)}),key);health.requests++;if(q.remaining!==null&&q.remaining!==undefined)health.creditsRemaining=q.remaining;const a=q.body?.items??q.body?.data;health.tennis.push({tour,page,status:q.status,schemaValid:Array.isArray(a)&&q.body?.success===true,rows:Array.isArray(a)?a.length:0,withStats:Array.isArray(a)?a.filter(x=>x.stats_available===true).length:0,hasNext:q.body?.has_next===true});if(Array.isArray(a)&&q.body?.success===true)items.push(...a);if([401,429].includes(q.status)||health.creditsRemaining<=50)break outer;if(q.status!==200||!q.body?.has_next)break}
 // One entitlement probe only, not a recurring UFC poll on a tennis-only plan.
 if(!health.ufc&&!health.tennis.some(x=>[401,429].includes(x.status))){const q=await request('/ufc/events/upcoming?limit=1',key);health.requests++;health.ufc={status:q.status,access:q.status===200&&q.body?.success===true?'available':q.status===403?'not-entitled':'unverified',observedAt:health.observedAt}}
 const rows=['atp','wta'].flatMap(t=>[...(read('history-'+t+'.json',{rows:[]}).rows||[]),...(read('supplement-'+t+'.json',{rows:[]}).rows||[])]),previous=read('cito-match-stats.json',{}),priorAnchors=read('lower-tour-cito-results.json',null),primaryTargets=planTargets(rows,previous,now),lowerTargets=planLowerTargets(read('lower-tour-tracked.json',null),priorAnchors,now,4,read('lower-tour-shadow.json',null)),targets=[...lowerTargets.slice(0,2),...primaryTargets.slice(0,1),...lowerTargets.slice(2),...primaryTargets.slice(1)].slice(0,4).filter(x=>!sameDay||!prior.targeted?.some(y=>y.primaryId===x.id&&y.historyStatus===200)),targeted=[];
 const targetRequests=Object.fromEntries(Object.entries(priorAnchors?.targetRequests||{}).filter(([id,v])=>/^(atp|wta):\d+$/.test(id)&&Date.parse(v.at)>=now-120*DAY&&Date.parse(v.at)<=now));
 if(!health.tennis.some(x=>[401,403,429].includes(x.status))&&!prior.targeted?.some(x=>x.searchStatus===429||x.historyStatus===429))for(const target of targets){if(health.requests>=9||health.creditsRemaining<=50)break;const q=await request('/tennis/players/search?'+new URLSearchParams({q:target.name,tour:target.tour.toUpperCase(),limit:'100'}),key);health.requests++;if(q.remaining!==null&&q.remaining!==undefined)health.creditsRemaining=q.remaining;const id=resolvePlayer(q.body,target);const info={player:target.name,primaryId:target.id,searchStatus:q.status,identityCandidate:!!id,searchItems:Array.isArray(q.body?.items)?q.body.items.length:null,searchFields:Object.keys(q.body?.items?.[0]||{}).slice(0,30),rows:0};targeted.push(info);if(target.lowerTour){info.lowerTour=target.lowerTour;targetRequests[target.id]={at:health.observedAt,rows:0,status:q.status}}if([401,403,429].includes(q.status)||health.creditsRemaining<=50)break;if(!id||health.requests>=10)continue;const z=await request('/tennis/players/'+encodeURIComponent(id)+'/matches?'+new URLSearchParams({page_size:'50',include:'stats',match_type:'singles',date_start:day(now-89*DAY),date_end:day(now-3*DAY)}),key);health.requests++;if(z.remaining!==null&&z.remaining!==undefined)health.creditsRemaining=z.remaining;info.historyStatus=z.status;const a=z.body?.items; if(z.body?.success!==false&&Array.isArray(a)){const valid=a.filter(x=>[x.winner_id??x.winner?.id,x.loser_id??x.loser?.id].map(String).includes(id));info.rows=valid.length;items.push(...valid);if(target.lowerTour)targetRequests[target.id]={at:health.observedAt,rows:valid.length,status:z.status}}if([401,403,429].includes(z.status))break}
 // Reuse already retrieved Cito results, including the lower circuits when present.
 const Recovery=require('./tennis-lower-tour-recovery.cjs');
 let anchors=Recovery.citoRows(items,priorAnchors,now,rates);
 // Reserve the existing lower-circuit page for ITF while its coverage is impaired; targeted Challenger history remains eligible.
 if(!sameDay&&health.requests<12&&Number.isInteger(health.creditsRemaining)&&health.creditsRemaining>100&&!health.tennis.some(x=>[401,403,429].includes(x.status))&&!targeted.some(x=>[401,403,429].includes(x.searchStatus)||[401,403,429].includes(x.historyStatus))){
  const level='itf',q=await request('/tennis/matches?'+new URLSearchParams({level,date_start:start,date_end:end,page_size:'100',page:'1',include:'stats'}),key);health.requests++;if(q.remaining!=null)health.creditsRemaining=q.remaining;
  if(q.status===200&&q.body?.success===true&&Array.isArray(q.body.items))anchors=Recovery.citoRows(q.body.items,anchors,now,rates);
  health.lowerTour={level,status:q.status,rows:anchors.rows.length,measuredRows:anchors.rows.filter(x=>x.measured&&!x.statsConflict).length,capped:q.body?.has_next===true};
 }
 anchors.targetRequests=targetRequests;write('lower-tour-cito-results.json',anchors);
 const compactCandidates=candidates(items,read('cito-stat-candidates.json',null),now);write('cito-stat-candidates.json',compactCandidates);health.compactCandidates=compactCandidates.rows.length;
 health.targeted=targeted;const diagnostics={},matches=reconcile(items,rows,now,diagnostics);for(const [id,x] of Object.entries(previous.matches||{}))if(!matches[id]&&Date.parse(x.observedAt)<=now&&now-Date.parse(x.observedAt)<2*DAY&&x.stamp>=now-120*DAY)matches[id]=x;
 if(health.tennis.some(x=>x.schemaValid))write('cito-match-stats.json',{schemaVersion:1,observedAt:health.observedAt,source:SOURCE,matches});if(health.tennis.some(x=>x.schemaValid)){
 const old=read('cito-serve-return-archive.json',{}),merged=mergeServeArchive(old,matches,now);write('cito-serve-return-archive.json',{schemaVersion:1,observedAt:health.observedAt,source:SOURCE,...merged});health.serveReturnArchive=Object.keys(merged.matches).length;
 }health.matched=Object.keys(matches).length;health.reconciliation=diagnostics;health.mode='bounded evidence only; no market prices, no raw payloads';write('cito-health.json',health);console.log(JSON.stringify(health));
 if(!health.tennis.some(x=>x.schemaValid))process.exitCode=1
}
if(require.main===module)main().catch(()=>{console.error('Cito collection failed (details suppressed to protect credentials)');process.exitCode=1});
module.exports={rates,reconcile,apply,request,planTargets,planLowerTargets,resolvePlayer,candidates,applyCandidates,mergeServeArchive,CANDIDATE_LIMIT};
