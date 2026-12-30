'use strict';
// Pages-only publish step. Input is the already validated display projection,
// never the provider response. No writes into the research or learning ledgers.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const I=require('../dashboard/market-intelligence.js');
const BASE='https://currentscy.github.io/Currentscy-Picks/',INDEX='market-cards/index.json';
const retention=14*86400,limit=1500;
const text=x=>typeof x==='string'&&x.length>0&&x.length<=120&&!/[\0-\x1f<>]/.test(x);
const token=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
function identity(scope,r){
 if(!Number.isSafeInteger(r?.start)||!['away','home'].every(k=>text(r.names?.[k])&&
    (r.ids?.[k]===null||typeof r.ids?.[k]==='string'&&/^espn[.a-z0-9-]*:\d+$/.test(r.ids[k])))||
    r.names.away===r.names.home||r.ids.away&&r.ids.away===r.ids.home)return null;
 const clean={start:r.start,names:{away:r.names.away,home:r.names.home},ids:{away:r.ids.away,home:r.ids.home}};
 const card=crypto.createHash('sha256').update(JSON.stringify([scope,clean])).digest('hex').slice(0,32);
 return {...clean,card};
}
async function readSite(file,retry=false){
 // Fixed same-product origin, bounded body and time. Never forward credentials.
 const res=await fetch(BASE+file+(retry?'':'?flow='+Date.now()),{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(4200)});
 if(!res.ok)throw Error('Previous display unavailable');
 const limit=file===INDEX||file==='research-ledger/flow-display.json'?3500000:24000,chunks=[];let n=0;
 for await(const chunk of res.body){n+=chunk.length;if(n>limit)throw Error('Oversized display');chunks.push(chunk)}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function cleanReview(scope,row,now){
 const id=identity(scope,row);
 if(!id||id.card!==row.card||row.start<now-retention||row.start>now+259200)return null;
 const summary={};
 for(const kind of I.KINDS){
  const s=I.review(row.summary?.[kind],kind,scope,row.start);
  if(s&&s.capturedAt<=now)summary[kind]=s;
 }
 return Object.keys(summary).length?{...id,displayPolicy:I.POLICY,summary}:null;
}
function anchor(prior,now){
 if(!I.same(prior,now)||prior.capturedAt>now.capturedAt||prior.asOf>now.asOf)return now;
 const {version,source,scope,fixture,kind,asOf,capturedAt,start,bets,handle,bigger,line,shares}=prior;
 return {version,source,scope,fixture,kind,asOf,capturedAt,start,bets,handle,bigger,line,
  ...(prior.priceSource==='board'?{priceSource:'board',priceAt:prior.priceAt}:{}),
  shares:shares?Object.fromEntries(['away','home','draw','under','over'].filter(k=>Number.isFinite(shares[k])).map(k=>[k,shares[k]])):null};
}
async function build(feed,previous,read=readSite){
 const now=feed.generatedAt,review=new Map(),active=new Set(),tasks=[],cards=new Map();
 const index={version:1,phase:2,displayPolicy:I.POLICY,generatedAt:now,leagues:{},reviews:[]};
 const ok=previous?.displayPolicy===I.POLICY&&Number.isSafeInteger(previous.generatedAt)&&previous.generatedAt<=now;
 if(ok&&Array.isArray(previous.reviews)){
  for(const r of previous.reviews.slice(0,limit)){
   if(!Object.hasOwn(feed.leagues,r?.scope)||feed.leagues[r.scope].type!=='splits')continue;
   const clean=cleanReview(r.scope,r,now);
   if(clean)review.set(clean.card,{...clean,scope:r.scope});
  }
 }
 for(const [scope,league] of Object.entries(feed.leagues)){
  const games=[],type=league.type;
  index.leagues[scope]={type,status:league.status,games};
  if(league.status!=='connected')continue;
  const priorRows=ok?previous.leagues?.[scope]?.games:[];
  for(const r of league.games){
   const id=identity(scope,r),at=r.capturedAt??now;
   if(!id||active.has(id.card)||!Number.isSafeInteger(r.asOf)||!Number.isSafeInteger(at)||at>now||r.asOf>at||at>=r.start||now>=r.start||now-r.asOf>=7200)continue;
   active.add(id.card);
   games.push({...id,asOf:r.asOf,capturedAt:at});
   tasks.push(async allowRead=>{
    const card={...id,scope,type,version:I.POLICY,asOf:r.asOf,capturedAt:at,offers:{},first:{},signals:{},board:{}};
    let prior=null;
    if(type==='splits'&&allowRead&&Array.isArray(priorRows)&&priorRows.some(p=>p.card===id.card)){
     try{const old=await read('market-cards/'+id.card+'.json');
      if(old?.version===I.POLICY&&old.card===id.card&&old.scope===scope&&old.type===type&&identity(scope,old)?.card===id.card&&old.asOf<=r.asOf&&
          old.capturedAt<=at&&priorRows.some(p=>p.card===id.card&&p.asOf===old.asOf&&p.capturedAt===old.capturedAt))prior=old;
     }catch{ /* Degrade to a single observation. Never infer a line move. */ }
    }
    const summary={...review.get(id.card)?.summary};
    for(const k of I.KINDS){
     const offer=r.offers[k];if(!offer)continue;
     if(type!=='splits'){
      card.offers[k]={favorite:offer.favorite,sides:offer.sides.map(({side,line,money,tickets})=>({side,line,money,tickets}))};
      continue;
     }
     if(!I.observe(scope,id.card,k,offer,r.asOf,at,r.start))continue;
     const normalized=I.normalizeOffer(offer,r.prices?.[k]?.draftkings,at,r.asOf,k,scope);
     const current=I.observe(scope,id.card,k,normalized,r.asOf,at,r.start);
     if(!current)continue;
     const initial=anchor(prior?.first?.[k],current);
     const {signal,board}=I.assess(initial,current,prior,r);
     const clean=I.review(signal,k,scope,r.start);
     if(!clean?.evidence)throw Error('Market evidence failed integrity checks');
     card.offers[k]=normalized;card.first[k]=initial;card.signals[k]=clean;
     card.board[k]=board;
     if(!summary[k]||summary[k].asOf<=clean.asOf)summary[k]=clean;
    }
    if(Object.keys(summary).length)review.set(id.card,{...id,scope,displayPolicy:I.POLICY,summary});
    cards.set(id.card,card);
   });
  }
 }
 // Bound work even on a slow CDN. Loss of comparison data cannot stop a release.
 const deadline=Date.now()+18000;
 let indexTask=0;
 await Promise.all(Array.from({length:5},async()=>{while(indexTask<tasks.length)await tasks[indexTask++](Date.now()<deadline)}));
 index.reviews=[...review.values()].sort((a,b)=>b.start-a.start||a.card.localeCompare(b.card)).slice(0,limit);
 return {index,cards};
}
async function main(){
 const site=fs.realpathSync(process.argv[2]);
 if(path.basename(site)!=='_site'||site===path.resolve(__dirname,'..'))throw Error('Expected generated site');
 const feed=JSON.parse(fs.readFileSync(0,'utf8'));
 let prior=null;
 for(let n=0;n<2&&!prior;n++)try{prior=await readSite(INDEX,n>0)}catch{}
 // Import only the last release's verified in-product projection on upgrade.
 // The previous timestamp must still predate both starts. No later observations
 // are ever backdated or used to manufacture an opener.
 let reader=readSite;
 if(!prior){
  try{
   const old=await readSite('research-ledger/flow-display.json');
   if(old?.version===1&&!old.displayPolicy&&Number.isSafeInteger(old.generatedAt)&&old.generatedAt<feed.generatedAt&&feed.generatedAt-old.generatedAt<86400){
    const legacy={version:1,generatedAt:old.generatedAt,leagues:{}};
    for(const [sc,league] of Object.entries(feed.leagues)){
     const l=old.leagues?.[sc];
     if(league.type==='splits'&&l?.type==='splits'&&l.status==='connected'&&Array.isArray(l.games)&&l.games.length<=32)
      legacy.leagues[sc]={...l,games:l.games.map(x=>({...x,capturedAt:old.generatedAt}))};
    }
    const migrated=await build(legacy,null);prior=migrated.index;
    reader=async file=>migrated.cards.get(path.basename(file,'.json'));
   }
  }catch{ /* No trustworthy baseline was available at upgrade. */ }
 }
 const {index,cards}=await build(feed,prior,reader);
 const directory=path.join(site,'market-cards');
 fs.mkdirSync(directory,{recursive:true});
 for(const [key,card] of cards){
  if(!token(key))throw Error('Invalid display token');
  fs.writeFileSync(path.join(directory,key+'.json'),JSON.stringify(card)+'\n',{flag:'wx'});
 }
 fs.writeFileSync(path.join(site,INDEX),JSON.stringify(index)+'\n');
 const evidence=[...cards.values()].flatMap(c=>Object.values(c.signals).map(s=>s.evidence));
 console.log('Phase 2 coverage',JSON.stringify({markets:evidence.length,
  books:Object.fromEntries(I.BOOKS.map(b=>[b,evidence.filter(x=>x.available.includes(b)).length])),
  compared:evidence.filter(x=>x.compared.length).length,corroborated:evidence.filter(x=>x.support.length>=2).length,
  injuries:evidence.filter(x=>x.injuries!=='unknown').length,lineups:evidence.filter(x=>x.lineups!=='unknown').length,
  tiers:Object.fromEntries(['insufficient','public','potential','strong','very-strong'].map(k=>[k,evidence.filter(e=>e.tier===k).length]))}));
 console.log('Market foundation',JSON.stringify({prior:!!prior,displayCards:cards.size,reviewed:index.reviews.length,
  comparisons:index.reviews.filter(r=>Object.values(r.summary).some(x=>x.firstAt<x.asOf)).length}));
}
if(require.main===module)main().catch(()=>{console.error('Failed to build verified market display');process.exitCode=1});
module.exports={identity,build,cleanReview};
