/* V3.7.7: provenance-first evidence fusion; safe for Node and browser.
 * A boolean "verified" supplied by a feed is NOT authentication.
 * A claim can be corroborated only by two allowlisted independent publishers,
 * exact event/entity mapping, on-time observations, and agreement on value.
 */
(function(root){
'use strict';
const TYPES=new Set(['injury','lineup','player-stat','game-status','team-stat','availability']);
const iso=x=>{const v=Date.parse(x);return typeof x==='string'&&Number.isFinite(v)?v:null};
const clean=x=>String(x??'').trim().slice(0,120);
function domain(url){try{const u=new URL(url);return u.protocol==='https:'?u.hostname.toLowerCase():null}catch{return null}}
function canonical(value){if(value===null||typeof value==='boolean'||typeof value==='string'||typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';return null}
function check(ob,game,registry={},asOf=Date.now()){
 if(!ob||typeof ob!=='object'||!game||!game.gameKey)return {ok:false,reason:'missing-record'};
 const when=iso(ob.observedAt),effective=iso(ob.effectiveAt);
 const start=iso(game.start||game.kickoff),cutoff=Math.min(start??Infinity,asOf);
 if(when===null||effective===null||start===null||when>cutoff||effective>cutoff||when<start-30*86400000)return {ok:false,reason:'late-or-invalid-timestamp'};
 if(!TYPES.has(ob.kind)||!ob.entityId||ob.value===undefined||canonical(ob.value)===null)return {ok:false,reason:'missing-kind-entity-or-value'};
 if(String(ob.gameKey)!==String(game.gameKey))return {ok:false,reason:'wrong-game'};
 const provider=clean(ob.provider).toLowerCase(),policy=registry[provider];
 // Registry is a trusted deploy-time configuration, never copied from feed payload.
 if(!policy||policy.enabled!==true||policy.authorized!==true||policy.independent===false)return {ok:false,reason:'provider-not-approved'};
 const host=domain(ob.sourceUrl);
 if(!host||!Array.isArray(policy.hosts)||!policy.hosts.includes(host))return {ok:false,reason:'source-host-not-approved'};
 const mapped=(policy.eventIds||{})[game.gameKey];
 if(!mapped||String(mapped)!==String(ob.providerEventId))return {ok:false,reason:'provider-event-id-not-crosswalked'};
 if(typeof ob.sourceObservationId!=='string'||!ob.sourceObservationId.trim())return {ok:false,reason:'no-source-observation-id'};
 return {ok:true,reason:'valid-single-source',provider,host,kind:ob.kind,entityId:String(ob.entityId),value:ob.value,observedAt:ob.observedAt,sourceUrl:ob.sourceUrl,sourceObservationId:ob.sourceObservationId};
}
function fuse(game,observations=[],registry={},asOf=Date.now()){
 const groups=new Map(),rejected=[];
 for(const ob of Array.isArray(observations)?observations:[]){
  const result=check(ob,game,registry,asOf);
  if(!result.ok){rejected.push({kind:clean(ob?.kind),reason:result.reason});continue}
  const key=[result.kind,result.entityId].join('|');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(result);
 }
 const claims=[],conflicts=[];
 for(const [key,rows] of groups){
  const byProvider=new Map();
  for(const row of rows){
   const prior=byProvider.get(row.provider);
   if(!prior||iso(row.observedAt)>iso(prior.observedAt))byProvider.set(row.provider,row);
  }
  const latest=[...byProvider.values()];
  const variants=new Map();
  for(const row of latest){const v=canonical(row.value);if(!variants.has(v))variants.set(v,[]);variants.get(v).push(row)}
  const agreed=[...variants.values()].sort((a,b)=>b.length-a.length)[0]||[];
  const differentDomains=new Set(agreed.map(x=>x.host));
  const corroborated=agreed.length>=2&&differentDomains.size>=2&&variants.size===1;
  if(variants.size>1)conflicts.push({key,providers:latest.map(x=>x.provider),reason:'independent-sources-disagree'});
  claims.push({
   kind:latest[0].kind,entityId:latest[0].entityId,
   value:corroborated?agreed[0].value:null,
   status:corroborated?'corroborated':'unverified',
   providers:latest.map(x=>x.provider),sourceCount:latest.length,
   sources:latest.map(x=>({provider:x.provider,url:x.sourceUrl,at:x.observedAt})),
   reason:corroborated?'independent-source-agreement':variants.size>1?'source-conflict':'insufficient-independent-agreement'
  });
 }
 return {gameKey:game.gameKey,cutoff:new Date(Math.min(asOf,iso(game.start||game.kickoff)??asOf)).toISOString(),
  claims,verified:claims.filter(c=>c.status==='corroborated'),conflicts,rejected,
  modelEligible:claims.some(c=>c.status==='corroborated')&&conflicts.length===0,
  safeToApplyPlayerAdjustments:claims.some(c=>c.status==='corroborated'&&['injury','lineup','availability','player-stat'].includes(c.kind))&&conflicts.length===0};
}
function wilson(hits,n){if(!Number.isInteger(n)||n<=0||!Number.isInteger(hits)||hits<0||hits>n)return 0;const z=1.2815515655,p=hits/n,d=1+z*z/n;return (p+z*z/(2*n)-z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/d;}
const api={check,fuse,canonical,domain,wilson};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CurrentscyEvidence=api;
})(typeof window!=='undefined'?window:globalThis);
