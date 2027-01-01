/* Independent match display with a private, device-local pregame record. */
(function(root){
'use strict';
const ML=root.CurrentscyMarginLearning||(typeof require==='function'?require('../ai-core/margin-learning.js'):null);let marginReport=null;
function setMarginReport(r){marginReport=r?.version===ML?.VERSION?r:null;}
const TYPES=['spread','moneyline','total'], LABEL={spread:'Spread',moneyline:'Moneyline',total:'Total'};
const NS={nfl:['espn.nfl'],nba:['espn.nba'],nhl:['espn.nhl'],mlb:['espn.mlb'],ncaa:['espn.ncaaf','espn.college-football'],ncaab:['espn.ncaab','espn.mens-college-basketball'],soccer:['espn.soccer'],ufc:['espn.ufc','espn.mma'],tennis:['espn.tennis']};
const finite=Number.isFinite, text=v=>String(v??''), norm=v=>text(v).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const pct=x=>typeof x==='number'&&finite(x)&&x>=0&&x<=100, line=x=>typeof x==='number'&&finite(x)&&Math.abs(x)<=500&&Number.isInteger(x*4);
const kindSides=(kind,scope)=>kind==='total'?['over','under']:kind==='moneyline'&&scope.startsWith('soccer:')?['away','home','draw']:['away','home'];
const kick=g=>Date.parse(g?.date)/1000, eligible=(g,now)=>finite(kick(g))&&kick(g)>now&&kick(g)<=now+259200&&!g.completed&&(!g.statusState||g.statusState==='pre')&&!/cancel|postpon|suspend|withdraw|abandon/i.test([g.status,g.statusName,g.statusDetail].join(' '));
function teams(g){const xs=g?.competitors;if(!Array.isArray(xs)||xs.length!==2)return null;const by=Object.fromEntries(xs.map(x=>[x?.homeAway,x?.team||x?.athlete]));return by.home&&by.away?by:null}
// Match a complete NBA abbreviation + nickname pair. Never use a city,
// prefix, or substring on its own. The two LA clubs share a city code.
function nbaLabel(team,n){
 const display=norm(team.displayName||team.fullName),abbr=norm(team.abbreviation);
 const codes=new Set([abbr]);
 if(display==='losangeleslakers'||display==='losangelesclippers'||display==='laclippers')codes.add('la');
 if(display==='goldenstatewarriors'){codes.add('gs');codes.add('gsw');}
 const location=norm(team.location);
 const names=[norm(team.name),norm(team.shortDisplayName)];
 if(location&&display.startsWith(location))names.push(display.slice(location.length));
 return names.some(name=>name.length>=3&&display.endsWith(name)&&
  [...codes].some(code=>/^[a-z]{2,3}$/.test(code)&&n===code+name));
}
function sameTeam(team,name,id,scope){if(!team||typeof name!=='string'||!name||(id!=null&&typeof id!=='string'))return false;const ids=NS[scope.split(':')[0]]||[];
 if(id&&team.id!=null&&ids.some(n=>id===n+':'+team.id))return true;
 // A provider ID in our namespace which disagrees is not a name match.
 if(id&&team.id!=null&&ids.some(n=>id.startsWith(n+':')))return false;
 const n=norm(name);if(n.length<4)return false;
 if([team.displayName,team.name,team.shortDisplayName,team.fullName].some(x=>norm(x)===n))return true;
 if(scope==='nba')return nbaLabel(team,n);
 // DraftKings sometimes supplies only NHL cities. Never match a shared city.
 return scope==='nhl'&&!['newyork','ny','losangeles','la'].includes(n)&&norm(team.location)===n;
}
function verifyOffer(o,kind,scope,type){
 if(!o||!Array.isArray(o.sides))return null;
 const expected=kindSides(kind,scope), sides=o.sides;
 if(sides.length!==expected.length||new Set(sides.map(s=>s?.side)).size!==expected.length||!expected.every(x=>sides.some(s=>s?.side===x)))return null;
 if(type==='splits'){if(!sides.every(x=>pct(x.money)&&pct(x.tickets))||['money','tickets'].some(f=>Math.abs(sides.reduce((a,x)=>a+x[f],0)-100)>(sides.length===3?1:0)))return null;}
 else if(!sides.every(x=>x.money===null&&x.tickets===null))return null;
 if(kind==='moneyline'&&!sides.every(x=>x.line===null))return null;
 if(kind!=='moneyline'&&!sides.every(x=>line(x.line)))return null;
 if(kind==='spread'&&sides[0].line!==-sides[1].line)return null;
 if(kind==='total'&&(sides[0].line!==sides[1].line||sides[0].line<=0))return null;
 if(o.favorite!=null&&(!expected.includes(o.favorite)||kind==='total'))return null;
 if(kind==='spread'&&o.favorite!==(sides.find(x=>x.line<0)?.side??null))return null;
 return {favorite:o.favorite??null,sides:sides.map(x=>({side:x.side,money:x.money,tickets:x.tickets,line:x.line}))};
}
const intel=typeof require==='function'&&typeof module!=='undefined'?require('./market-intelligence.js'):root.CurrentscyFlowSignals;
const token=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v);
const sideName=(side,flip)=>flip&&['away','home'].includes(side)?(side==='away'?'home':'away'):side;
function orient(value,flip){
 if(!value||!flip)return value;
 const x={...value};
 for(const k of ['bets','handle','bigger','toward'])x[k]=sideName(x[k],true);
 if(finite(x.line))x.line=-x.line;
 if(x.crossed)x.crossed=x.crossed.map(v=>-v);
 return x;
}
function identify(rows,g,scope){
 const pair=teams(g);if(!pair||!finite(kick(g))||!Array.isArray(rows))return null;
 const tolerance=['nba','nhl'].includes(scope)?900:0;
 const candidates=rows.flatMap(r=>{
  if(!r||!finite(r.start)||Math.abs(r.start-kick(g))>tolerance)return [];
  const matches=flip=>['away','home'].every(k=>{const v=sideName(k,flip);return sameTeam(pair[k],r.names?.[v],r.ids?.[v],scope)});
  const normal=matches(false),reversed=matches(true);
  if(normal&&reversed)return [];
  if(normal)return [{r,flip:false}];
  if(['ufc','tennis'].includes(scope)&&reversed)return [{r,flip:true}];
  return [];
 });
 return candidates.length===1?candidates[0]:null;
}
function locate(feed,g,scope,now){
 if(feed?.version!==1||!finite(feed.generatedAt)||feed.generatedAt>now+5||now-feed.generatedAt>=7200||!eligible(g,now))return null;
 const league=feed.leagues?.[scope];
 if(league?.status!=='connected'||!['splits','odds-only'].includes(league.type))return null;
 const found=identify(league.games,g,scope);if(!found)return null;
 const r=found.r,cutoff=Math.min(r.start,kick(g)),cap=r.capturedAt??feed.generatedAt;
 if(!finite(cap)||cap>=cutoff||cap>now||cap>feed.generatedAt||r.start<=now||!finite(r.asOf)||r.asOf>cap||now-r.asOf>=7200)return null;
 return {...found,type:league.type};
}
// Only locally classified time/alert pairs are cached, separately from sports.
const localAlerts=new Map();
function noteHeadlines(sport,g,summary,clock=Date.now()/1000){
 const pair=teams(g),event=summary?.header?.competitions?.[0];
 if(!intel||!pair||!eligible(g,clock)||!event||String(summary.header.id??event.id)!==String(g.sourceEventId??g.id))return;
 if(!['away','home'].every(side=>pair[side].id&&event.competitors?.some(x=>x.homeAway===side&&String(x.team?.id)===String(pair[side].id))))return;
 const info=intel.headlines(summary.news?.articles,[pair.away.displayName,pair.home.displayName],Math.floor(clock),kick(g));
 if(!info)return;
 if(localAlerts.size>=64)localAlerts.delete(localAlerts.keys().next().value);
 localAlerts.set(localKey(g,sport),info);
}
function match(feed,g,scope,now=Date.now()/1000){
 const got=locate(feed,g,scope,now);if(!got)return null;
 const {r,flip,type}=got,offers={},signals={},side=x=>sideName(x,flip);
 for(const k of TYPES){
  const raw=r.offers?.[k],o=verifyOffer(raw,k,scope,type);if(!o)continue;
  offers[k]={favorite:side(o.favorite),sides:o.sides.map(x=>({...x,side:side(x.side)}))};
  if(!intel||type!=='splits')continue;
  const current=intel.observe(scope,r.card||String(g.id),k,raw,r.asOf,r.capturedAt??feed.generatedAt,r.start);
  if(!current)continue;
  const first=r.first?.[k],base=intel.same(first,current)&&first.capturedAt<kick(g)?first:null;
  const pattern=intel.analyze(base,current);
  const saved=intel.review(r.signals?.[k],k,scope,r.start);
  if(feed.phase===2){
   if(!saved?.evidence||!pattern||['bets','handle','bigger','asOf','firstAt','capturedAt','toward','basis','reverse','possible'].some(v=>saved[v]!==pattern[v])){
    delete offers[k];continue;
   }
   pattern.evidence=saved.evidence;
  }
  const rawSignal=intel.withNews(pattern,localAlerts.get(localKey(g,scope.split(':')[0])),k,scope,kick(g),now);
  const s=orient(rawSignal,flip);
  const change=s?.basis==='price'?intel.priceDelta(base,current,pattern.toward):null;
  if(s)signals[k]={...s,change,...(base&&s.firstAt<s.asOf?{firstLine:k==='spread'&&flip?-base.line:base.line}:{})};
 }
 return Object.keys(offers).length?{offers,asOf:r.asOf,source:'DraftKings via PropLine',type,signals}:null;
}
function past(g,now){
 return finite(kick(g))&&kick(g)<=now&&!/cancel|postpon|abandon|suspend|withdraw|forfeit|no.contest/i.test([g.status,g.statusName,g.statusDetail].join(' '));
}
function review(feed,g,sc,now){
 if(!intel||feed?.displayPolicy!==intel.POLICY||!past(g,now)||!Array.isArray(feed.reviews)||!finite(feed.generatedAt)||feed.generatedAt>now+5||now-kick(g)>14*86400)return null;
 const found=identify(feed.reviews.filter(x=>x?.scope===sc&&token(x.card)),g,sc);if(!found)return null;
 const {r,flip}=found,signals={};
 for(const k of TYPES){
  const q=intel.review(r.summary?.[k],k,sc,r.start);
  if(q&&q.capturedAt<kick(g)&&q.capturedAt<=feed.generatedAt)signals[k]=orient(q,flip);
 }
 return Object.keys(signals).length?signals:null;
}
// A release exposes only a fixture index and per-match display cards. Never
// use a filename taken from a provider response or fetch an entire odds feed.
const loaded=new Map();
async function hydrate(feed,g,scope,now){
 const got=locate(feed,g,scope,now);
 if(!got||feed?.displayPolicy!==intel?.POLICY||!intel)return feed;
 const {r,type}=got;
 if(!token(r.card))return null;
 const key=r.card+'-'+r.capturedAt;
 if(!loaded.has(key)){
  if(loaded.size>=64)loaded.delete(loaded.keys().next().value);
  loaded.set(key,(async()=>{
   const res=await fetch('./market-cards/'+r.card+'.json?at='+r.capturedAt,{cache:'no-store',credentials:'omit',redirect:'error',
    ...(root.AbortSignal?.timeout?{signal:root.AbortSignal.timeout(5000)}:{})});
   if(!res.ok)throw Error();
   const card=await res.json();
   if(card?.version!==intel.POLICY||card.scope!==scope||card.type!==type||
      ['card','start','asOf','capturedAt'].some(k=>card[k]!==r[k])||
      ['home','away'].some(k=>card.names?.[k]!==r.names?.[k]||card.ids?.[k]!==r.ids?.[k]))throw Error();
   return card;
  })());
 }
 try{
  const card=await loaded.get(key);
  return {...feed,leagues:{[scope]:{...feed.leagues[scope],games:[card]}}};
 }catch{loaded.delete(key);return null;}
}
// Fallback is from the match's already-loaded schedule only. No new third-party calls.
function american(x){if(!/^[+-]?\d+$/.test(text(x)))return null;const n=Number(x);return finite(n)&&Math.abs(n)>=100&&Math.abs(n)<=100000?n<0?-n/(-n+100):100/(n+100):null;}
function point(x){if(typeof x==='string'&&/^(?:PK|PICK(?:'EM)?)$/i.test(x))return 0;if(typeof x==='string'&&!/^[+-]?\d+(?:\.\d+)?$/.test(x.trim()))return null;const n=typeof x==='number'||typeof x==='string'?Number(x):NaN;return line(n)?n:null;}
function fallback(g,scope,now=Date.now()/1000){
 const at=Date.parse(g?.sportsbookObservedAt)/1000;
 if(!eligible(g,now)||!finite(at)||at>now||at>=kick(g)||now-at>=180||!Array.isArray(g.sportsbookOdds))return null;
 const candidates=g.sportsbookOdds.filter(o=>/^draftkings(?: sportsbook)?$/i.test(text(o?.provider?.name).trim()));if(candidates.length!==1)return null;
 const row=candidates[0], offers={}, sideRow=(side,n)=>({side,money:null,tickets:null,line:n});
 const keys=kindSides('moneyline',scope);
 const prices=keys.map(k=>[k,american(row.moneyLine?.[k]?.current?.american??row.moneyLine?.[k]?.american??row[k+'TeamOdds']?.moneyLine??(k==='draw'?row.drawMoneyLine:undefined))]);
 if(prices.every(x=>x[1]!=null)){const ordered=[...prices].sort((a,b)=>b[1]-a[1]);offers.moneyline={favorite:ordered[0][1]>ordered[1][1]?ordered[0][0]:null,sides:keys.map(k=>sideRow(k,null))};}
 const spread=k=>point(row.pointSpread?.[k]?.current?.line??row.pointSpread?.[k]?.line??row[k+'TeamOdds']?.spread);
 let a=spread('away'),h=spread('home');
 if(a!==null&&h!==null&&a===-h)offers.spread={favorite:a<0?'away':h<0?'home':null,sides:[sideRow('away',a),sideRow('home',h)]};
 const total=point(row.overUnder);if(total!==null&&total>0)offers.total={favorite:null,sides:[sideRow('over',total),sideRow('under',total)]};
 return Object.keys(offers).length?{offers,asOf:at,source:'DraftKings via schedule',type:'odds-only'}:null;
}
function scopeFor(sport,base,g){if(sport!=='soccer')return sport;return String(g?.sourcePath||'').startsWith('soccer/')?'soccer:'+g.sourcePath.split('/')[1]:base==='soccer:all'?null:base}
// Concurrent rerenders share one read. On transport failure keep only a
// previously verified, still fresh snapshot. A newer empty feed takes priority.
let cached=null,pending=null,retryAt=0;
async function get(){
 const now=Date.now();
 if(now<retryAt)return cached;
 if(pending)return pending;
 pending=(async()=>{
  try{
   const r=await fetch('./market-cards/index.json?minute='+Math.floor(now/60000),{
    cache:'no-store',credentials:'same-origin',redirect:'error',
    ...(root.AbortSignal?.timeout?{signal:root.AbortSignal.timeout(6500)}:{})
   });
   if(!r.ok)throw Error();
   const d=await r.json();
   if(d?.version!==1||!d.leagues||typeof d.leagues!=='object'||Array.isArray(d.leagues)||
      !finite(d.generatedAt)||d.generatedAt>Date.now()/1000+5||d.generatedAt<(cached?.generatedAt??0))throw Error();
   cached=d;retryAt=Date.now()+120000;
  }catch{retryAt=Date.now()+30000;}
  return cached;
 })();
 try{return await pending;}finally{pending=null;}
}
function missing(doc,sc,now){
 if(!doc)return 'Market feed temporarily unavailable. Retrying automatically.';
 if(now-doc.generatedAt>=7200)return 'Market feed is over two hours old. Waiting for a fresh reading.';
 const status=doc.leagues?.[sc]?.status;
 if(status==='empty')return 'No pregame readings published for this competition.';
 if(status==='inactive'||status==='unavailable')return 'Market feed unavailable for this competition.';
 return 'No verified pregame market reading.';
}
// Private exact readings stay in this browser's dedicated database. Never
// write schedule odds, stale readings, or any personal betting information.
const KEEP=90*86400;
function localKey(g,sc){
 const pair=teams(g);
 if(!pair||!pair.away.id||!pair.home.id||String(pair.away.id)===String(pair.home.id)||!g.id||!finite(kick(g)))return null;
 return JSON.stringify([sc,String(g.id),kick(g),String(pair.away.id),String(pair.home.id)]);
}
function cleanSample(sample,g,sc,now){
 if(!intel||!sample||sample.key!==localKey(g,sc)||!sample.key||sample.source!==intel.SOURCE||!Number.isSafeInteger(sample.asOf)||
    !finite(sample.savedAt)||sample.asOf>sample.savedAt||sample.savedAt>now||sample.savedAt>=kick(g)||now-kick(g)>KEEP||
    sample.savedAt-sample.asOf>=7200||kick(g)-sample.savedAt>259200)return null;
 const offers={},signals={};
 for(const k of TYPES){
  const offer=verifyOffer(sample.offers?.[k],k,sc,'splits');
  const s=intel.review(sample.signals?.[k],k,sc,kick(g));
  if(!offer||!s||s.asOf!==sample.asOf||s.capturedAt>sample.savedAt)continue;
  const check=intel.observe(sc,sample.key,k,offer,s.asOf,s.capturedAt,kick(g));
  if(!check||['bets','handle','bigger'].some(key=>s[key]!==check[key]))continue;
  offers[k]=offer;signals[k]=s;
  const change=sample.signals[k].change;
  if(s.basis==='price'&&finite(change)&&change>=1&&change<=100)signals[k].change=change;
  const first=sample.signals[k].firstLine;
  if(k!=='moneyline'&&line(first)&&s.firstAt<s.asOf)signals[k].firstLine=first;
 }
 if(!Object.keys(offers).length)return null;
 return {key:sample.key,source:intel.SOURCE,asOf:sample.asOf,savedAt:sample.savedAt,offers,signals};
}
function storage(g,sc,quote=null,now=Date.now()/1000){
 const key=localKey(g,sc);
 if(!key||!intel||!root.indexedDB)return Promise.resolve(null);
 const sample=quote&&eligible(g,now)&&quote.type==='splits'&&quote.source==='DraftKings via PropLine'?
  cleanSample({key,source:intel.SOURCE,asOf:quote.asOf,savedAt:now,offers:quote.offers,signals:quote.signals},g,sc,now):null;
 if(quote&&!sample)return Promise.resolve(null);
 return new Promise(resolve=>{
  const req=root.indexedDB.open('currentscy-display-v1',1);
  req.onupgradeneeded=()=>{req.result.createObjectStore('fixtures',{keyPath:'key'}).createIndex('start','start')};
  req.onerror=req.onblocked=()=>resolve(null);
  req.onsuccess=()=>{
   const db=req.result;let result=null;
   try{
    const tx=db.transaction('fixtures','readwrite'),table=tx.objectStore('fixtures'),read=table.get(key);
    tx.oncomplete=()=>{db.close();resolve(result)};
    tx.onabort=tx.onerror=()=>{db.close();resolve(null)};
    const expired=table.index('start').openCursor(root.IDBKeyRange.upperBound(now-KEEP));
    expired.onsuccess=()=>{const c=expired.result;if(c){c.delete();c.continue()}};
    read.onsuccess=()=>{
     const old=read.result?.rows;
     const rows=(Array.isArray(old)?old:[]).map(x=>cleanSample(x,g,sc,now)).filter(Boolean);
     if(sample&&(!rows.length||sample.asOf>rows[rows.length-1].asOf)){
      rows.push(sample);if(rows.length>128)rows.splice(1,rows.length-128);
      table.put({key,start:kick(g),rows});
     }else if(sample&&sample.asOf===rows.at(-1)?.asOf){
      // A verified headline may arrive after the first render. Preserve
      // the warning without duplicating a sample or rewriting its splits.
      const last=rows.at(-1);
      let changed=false;
      for(const k of TYPES){
       const proof=last.signals[k]?.evidence;
       if(!proof||proof.news==='alert'||sample.signals[k]?.evidence?.news!=='alert')continue;
       const alert=intel.evidence({...proof,news:'alert'},last.signals[k],k,sc,kick(g));
       if(alert){last.signals[k].evidence=alert;changed=true}
      }
      if(changed)table.put({key,start:kick(g),rows});
     }
     result=rows;
    };
   }catch{db.close();resolve(null)}
  };
 }).catch(()=>null);
}
const el=(tag,cls,value)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(value!=null)x.textContent=value;return x;};
const selected=new Map();
const signed=n=>n==null?'—':n>0?'+'+n:String(n);
const formatTime=t=>new Date(t*1000).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/Los_Angeles'})+' PT';
const bookLabel={pinnacle:'Pinnacle',fanduel:'FanDuel',betmgm:'BetMGM'};
const tierLabel={insufficient:'Insufficient evidence',public:'Public tickets',potential:'Potential sharp money',strong:'Strong evidence','very-strong':'Very strong evidence'};
function detailsFor(box,s,kind,label){
 const e=s.evidence;if(!e)return;
 const list=items=>items.map(b=>bookLabel[b]).join(', ');
 const notes=[];
 if(e.injuries==='alert')notes.push('A recent injury status changed.');
 if(e.lineups==='alert')notes.push('A lineup or availability update was announced.');
 if(e.news==='alert')notes.push('Recent team news could explain the move.');
 if(e.opposed.length)notes.push(list(e.opposed)+' moved against the larger wagers.');
 if(e.reversal)notes.push('The most recent move reversed an earlier move.');
 if(e.flipped)notes.push('The ticket majority changed.');
 if(e.dislocated)notes.push('The current line differs from the split report.');
 if(e.thin)notes.push('An extreme rounded share makes bet size uncertain.');
 if(e.longGap)notes.push('The observations are more than three hours apart.');
 if(s.bigger&&s.toward&&s.bigger!==s.toward)notes.push('The move went against the larger wagers.');
 if(e.keys.length)box.append(el('p','mf-key','NFL key number crossed · '+e.keys.join(' and ')));
 if(e.from){
  const when={early:'Early · at least 24h out',late:'Late · final 90 min',mid:'Between 24h and 90 min',spans:'Timing uncertain · readings span windows'};
  box.append(el('p','mf-window',when[e.band]+' · '+formatTime(e.from)+' → '+formatTime(s.asOf)));
 }
 const check=e.support.length?list(e.support)+' moved the same way as DraftKings.':
  e.compared.length?'Compared with '+list(e.compared)+'. No matching move confirmed.':
  e.available.length?'Watching '+list(e.available)+'. Waiting for comparable readings.':'Other book comparisons unavailable.';
 box.append(el('p','mf-books',check));
 if(e.seconds!==null)box.append(el('p','mf-key','Rapid move · '+(1+e.support.length)+' books in at most '+e.seconds+' seconds'));
 if(notes.length)box.append(el('p','mf-warning',notes.join(' ')));
 else if(e.tier==='potential'&&s.bigger){
  const reason=!s.possible?'Waiting for a move against a stable ticket majority.':
    !e.aligned?'No new confirming move in the latest interval.':'Injury coverage is incomplete.';
  box.append(el('p','mf-note',reason));
 }
 const status={unknown:'unavailable',checked:'checked',alert:'update'};
 box.append(el('small','mf-note','Injuries '+status[e.injuries]+' · Lineups '+status[e.lineups]+' · Team news '+status[e.news]));
}
function signalPanel(g,kind,s,offer){
 const pair=teams(g),label=k=>k==='draw'?'Draw':k==='over'?'Over':k==='under'?'Under':pair?.[k]?.abbreviation||pair?.[k]?.shortDisplayName||pair?.[k]?.displayName||k;
 const level=s.evidence?.tier;
 const box=el('div','mf-signal'+(level?' mf-'+level:s.possible?' mf-possible':''));
 const publicSide=s.bets?label(s.bets):'No majority',handle=s.handle?label(s.handle):'No majority';
 const title=s.possible?'Possible sharp action · '+label(s.bigger):s.reverse?'Reverse movement · '+label(s.toward):s.bigger?'Larger bets · '+label(s.bigger):'No combined signal';
 const side=level==='public'?s.bets:level==='insufficient'?null:s.bigger;
 box.append(el('b','mf-headline',level?tierLabel[level]+(side?' · '+label(side):''):title));
 if(s.possible&&level&&level!=='insufficient')box.append(el('small','mf-note','Possible sharp action · '+label(s.bigger)));
 const columns=el('div','mf-leans');
 for(const [k,v] of [['Ticket majority',publicSide],['Money wagered',handle]]){
  const col=el('div','');col.append(el('small','',k),el('strong','',v));columns.append(col);
 }
 box.append(columns);
 const b=offer?.sides.find(v=>v.side===s.bigger);
 if(b){
  const gap=Math.round(10*(b.money-b.tickets))/10,ratio=intel.relativeSize(offer.sides,b.side);
  box.append(el('p','',label(b.side)+' took '+b.money+'% of dollars on '+b.tickets+'% of bets (+'+gap+' pp).'));
  if(ratio)box.append(el('p','', 'Estimated average bet on '+label(b.side)+' ≈ '+ratio+'× the average on '+label(offer.sides.find(r=>r.side!==b.side).side)+'.'));
 }
 if(s.firstAt<s.asOf){
  let movement=s.toward?(s.reverse?'Reverse ':'')+(s.basis==='price'?'price':'line')+' move toward '+label(s.toward):s.basis==='flat'?'No material move observed':'Price movement unavailable';
  movement=movement[0].toUpperCase()+movement.slice(1);
  const current=offer?.sides.find(x=>x.side===(kind==='spread'?'away':'over'))?.line;
  if(finite(s.firstLine)&&finite(current)){
   const focus=kind==='spread'&&(s.toward||s.bigger)==='home'?'home':'away';
   const sign=focus==='home'?-1:1;
   const values=kind==='spread'?label(focus)+' '+signed(sign*s.firstLine)+' → '+signed(sign*current):s.firstLine+' → '+current;
   box.append(el('p','mf-line','First seen → latest · '+values));
   if(kind==='spread'){
    const crossed=[];
    for(let i=Math.floor(Math.min(current,s.firstLine))+1;i<Math.max(current,s.firstLine);i++)crossed.push(Math.abs(i));
    if(crossed.length>0&&crossed.length<=5)movement+=' · crossed '+[...new Set(crossed)].join(', ');
   }
  }
  if(s.basis==='price'&&finite(s.change))movement+=' · +'+s.change+' pp after margin removal';
  box.append(el('p','',movement));
  if(s.evidence?.from!==s.firstAt)box.append(el('small','mf-note',formatTime(s.firstAt)+' → '+formatTime(s.asOf)));
 }else box.append(el('p','','One reading · movement unverified.'));
 detailsFor(box,s,kind,label);
 return box;
}
function controlsFor(available,kind,onSelect){
 const controls=el('div','mf-tabs');
 for(const k of TYPES){
  const b=el('button',k===kind?'active':'',LABEL[k]);b.type='button';b.disabled=!available.includes(k);
  b.setAttribute('aria-pressed',String(k===kind));b.onclick=()=>{if(!b.disabled)onSelect(k)};controls.append(b);
 }
 return controls;
}
function explanation(){
 const box=el('details','mf-help');box.append(el('summary','','How to read this signal'));
 for(const msg of [
  'Tickets count bets at DraftKings. Handle measures dollars wagered there. The gap is handle minus tickets in percentage points (pp). Average bet sizes are estimates from rounded shares. Actual amounts and bettor identities are unknown.',
  'Larger bets means a side has fewer than half the tickets, more than half the dollars and a gap of at least 10 pp.',
  'Possible sharp action requires a move toward that side while the opposing ticket majority holds at both readings. First seen can be later than the opening line.',
  'When a line stays fixed, the price signal requires at least a 1 pp rise in implied share after removing the margin. A move may also reflect news or low volume.',
  'Strong evidence requires a fresh reverse move, a size gap, and injury coverage. Very strong evidence also needs two other books moving in the same direction. Cross-book checks compare prices only.',
  'The final 90 minutes count as late. Updates, reversals or conflicting prices can limit a rating. A checked feed can still miss news. Only dated team headlines already on this device are screened.',
  'These ratings describe market evidence. They do not identify professional bettors, estimate win probability, or affect picks.'
 ])box.append(el('p','mf-note',msg));
 return box;
}
// Read-only copies of qualified sports forecasts; no market inputs enter the model.
function snapshot(g,{winnerId,winner,awayScore,homeScore,archived=false,provisional=false,modelVersion,rankScore,scoreResponse,capturedAt,tacticalPacket,tacticalScope}={}){
 const pair=teams(g),ids=pair&&['away','home'].map(k=>text(pair[k].id));
 if(!ids||ids.some(x=>!x)||ids[0]===ids[1]||!g.id||!finite(kick(g)))return null;
 const id=text(winnerId),name=text(winner).trim(),side=id==='draw'||!id&&/^draw$/i.test(name)?'draw':
 id?['away','home'][ids.indexOf(id)]:['away','home'].filter(k=>name&&[pair[k].displayName,pair[k].fullName,pair[k].shortDisplayName].includes(name)).length===1?['away','home'].find(k=>[pair[k].displayName,pair[k].fullName,pair[k].shortDisplayName].includes(name)):null;
 if(!side&&!([awayScore,homeScore].every(x=>finite(x)&&x>=0)))return null;
 const scope=scoreResponse?.scope,at=Date.parse(capturedAt),state=!archived&&finite(at)&&at<=Date.now()&&Date.now()<kick(g)*1000&&Date.now()-at<72*3600000&&at<kick(g)*1000&&(!scope?.startsWith('soccer:')||g.sourcePath==='soccer/'+scope.slice(7))?ML?.lateResponse(scope,scoreResponse,g.id,kick(g)*1000,ids[0],ids[1]):null;
 const tactic=!archived&&Date.now()<kick(g)*1000&&(!tacticalScope?.startsWith('soccer:')||g.sourcePath==='soccer/'+tacticalScope.slice(7))?ML?.tacticalFeature(tacticalScope,tacticalPacket,{gameId:g.id,kickoff:g.date,capturedAt,modelVersion,winnerId:id,awayId:ids[0],homeId:ids[1],awayScore,homeScore},Date.now()):null;
 return Object.freeze({fixtureId:text(g.id),start:kick(g),awayId:ids[0],homeId:ids[1],winnerSide:side||null,awayScore,homeScore,archived,provisional,...(typeof modelVersion==='string'?{modelVersion}:{}),...(finite(rankScore)?{rankScore}:{}),...(state?{responseFeature:Object.freeze({scope,value:state})}:{}),...(tactic?{tacticalFeature:Object.freeze(tactic)}:{})});
}
function modelChoice(g,scope,kind,p,offer){
 const pair=teams(g),sport=scope.split(':')[0],label=k=>k==='draw'?'Draw':pair?.[k]?.abbreviation||pair?.[k]?.displayName||k;
 if(!p||!pair||p.fixtureId!==text(g.id)||p.start!==kick(g)||p.awayId!==text(pair.away.id)||p.homeId!==text(pair.home.id))return {choice:'No qualified model projection',detail:'No verified sports-model pick for this matchup.'};
 const a=p.awayScore,h=p.homeScore,scores=[a,h].every(x=>finite(x)&&x>=0),score=scores?label('away')+' '+a+' – '+label('home')+' '+h:'';
 if(kind==='moneyline'){
  const winner=['away','home'].includes(p.winnerSide)||sport==='soccer'&&p.winnerSide==='draw'?p.winnerSide:null;
  const learned=ML?.fixtureEstimate(marginReport,scope,p,kind,null);
  return winner?{choice:label(winner),detail:(score||'Winner from the existing sports forecast.')+(learned?' · Historical model reliability estimate '+Math.round(100*learned.probability)+'% ('+learned.sample+' later tests; '+learned.kind+').':'')}:{choice:'No qualified winner',detail:'The model has not resolved a winner.'};
 }
 if(!['nfl','nba','ncaa','ncaab','nhl','mlb','soccer'].includes(sport)||!scores)return {choice:'No supported projection',detail:'The sports model does not project a comparable score for this market.'};
 const sides=offer?.sides||[],side=k=>sides.find(x=>x.side===k)?.line;
 let projected,threshold,delta,choice;
 if(kind==='spread'&&line(side('away'))&&line(side('home'))&&side('away')===-side('home')){
  projected=a-h;threshold=side('away');delta=projected+threshold;
  choice=delta>0?label('away')+' '+signed(threshold):delta<0?label('home')+' '+signed(side('home')):'Projected push';
 }else if(kind==='total'&&line(side('over'))&&side('over')>0&&side('over')===side('under')){
  projected=a+h;threshold=side('over');delta=projected-threshold;choice=delta>0?'Over '+threshold:delta<0?'Under '+threshold:'Projected push';
 }else return {choice:'No verified market line',detail:score+' · Cannot compare without a matching line.'};
 const learned=ML?.fixtureEstimate(marginReport,scope,p,kind,threshold),gap=Math.round(Math.abs(delta)*100)/100;
 if(learned&&learned.higher!==learned.lower){if(kind==='spread')choice=learned.higher>learned.lower?label('away')+' '+signed(threshold):label('home')+' '+signed(side('home'));else choice=(learned.higher>learned.lower?'Over ':'Under ')+threshold;}
 const evidence=learned?' · Learned outcome estimate '+Math.round(100*Math.max(learned.higher,learned.lower))+'% (push '+Math.round(100*learned.equal)+'%, '+learned.sample+' later tests; '+learned.kind+').':'';
 return {choice,detail:score+' · '+(kind==='total'?'Projected total '+projected+' vs '+threshold:gap+' from the spread threshold')+(kind==='total'?' ('+gap+' difference)':'')+(delta===0&&!learned?' · no directional lean':'')+evidence};
}
function modelPanel(g,scope,kind,p,offer){
 const m=modelChoice(g,scope,kind,p,offer),box=el('div','mf-model-choice');
 box.append(el('small','',p?.archived?'Saved pregame model choice':p?.provisional?'Provisional model choice':'Sports-engine choice'),el('strong','',m.choice),el('p','',m.detail),el('small','mf-note','Sports forecast only. Market line is a comparison threshold; betting splits do not influence the forecast.'));
 return box;
}
function card(g,quote,kind,collapse=false){
 const c=el('article','mf-card'), pair=teams(g), label=side=>side==='draw'?'Draw':side==='over'?'Over':side==='under'?'Under':pair?.[side]?.abbreviation||pair?.[side]?.shortDisplayName||pair?.[side]?.displayName||side;
 c.append(el('div','mf-match',label('away')+' vs '+label('home')));
 if(!quote){c.append(el('p','mf-note','No verified pregame market reading.'));return c;}
 const ml=quote.offers.moneyline,sp=quote.offers.spread,head=el('div','mf-context');
 head.append(el('span','', 'Favorite: '+(ml?.favorite?label(ml.favorite):sp?.favorite?label(sp.favorite)+' (spread)':'—')),
 el('span','', 'Spread: '+(sp?sp.sides.map(s=>label(s.side)+' '+signed(s.line)).join(' / '):'—')));
 c.append(head);
 if(quote.type==='odds-only'){
  if(quote.offers.total)head.append(el('span','','Total: '+quote.offers.total.sides[0].line));
 }else{
 const offer=quote.offers[kind];
 if(!offer){c.append(el('p','mf-note', LABEL[kind]+' not available for this match.'));}
 else {
  // Put the numeric comparison first; keep the full evidence accessible below.
  const table=el('div','mf-table'), h=el('div','mf-row mf-th');
  for(const x of ['Side','Handle','Tickets','Gap'])h.append(el('span','',x));table.append(h);
  for(const s of offer.sides){const row=el('div','mf-row');const n=el('span','mf-team',label(s.side)+(s.line==null?'':' '+(kind==='spread'?signed(s.line):s.line)));row.append(n);
   const m=el('span','mf-metric',s.money==null?'—':s.money+'%');if(s.money!=null){const bar=el('span','mf-bar');const fill=el('span','mf-fill');fill.style.width=s.money+'%';bar.append(fill);m.append(bar);}const t=el('span','mf-tickets',s.tickets==null?'—':s.tickets+'%');if(s.tickets!=null){const bar=el('span','mf-bar'),fill=el('span','mf-fill');fill.style.width=s.tickets+'%';bar.append(fill);t.append(bar);}row.append(m,t,el('span','',s.money==null||s.tickets==null?'—':signed(Math.round((s.money-s.tickets)*10)/10)));table.append(row);}
  c.append(table);
  if(quote.signals?.[kind]){const details=el('details','mf-market-detail'),s=quote.signals[kind];details.open=!collapse;details.append(el('summary','','Market movement & evidence · '+(tierLabel[s.evidence?.tier]||'Details')),signalPanel(g,kind,s,offer));c.append(details);}
 }
 }
 const stamp=new Date(quote.asOf*1000).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/Los_Angeles'});
 c.append(el('small','mf-note',quote.source+' · '+stamp+' PT'+(quote.type==='odds-only'?' · splits unavailable':'')));
 return c;
}
function mount(view,sport,game,scope,projection){
 const sc=game&&(scopeFor(sport,scope,game)||(projection!==undefined&&sport==='soccer'?'soccer:unavailable':null));
 if(!game||!sc||!game.id||!teams(game))return;
 const target=view.querySelector('.game-layout .score-card')||view.querySelector('.game-layout .versus')||view.querySelector('.game-layout .game-back');
 if(!target||view.querySelector('.money-flow'))return;
 const key=sc+'|'+game.id+'|'+game.date,panel=el('section','money-flow'),top=el('div','mf-title'),body=el('div','mf-body'),badge=el('small','','Pregame');
 top.append(el('h3','','Market money flow'),badge);panel.append(top,body);target.after(panel);
 const showModel=projection!==undefined,choose=available=>available.includes(selected.get(key))?selected.get(key):available.includes('moneyline')&&showModel?'moneyline':available[0];
 const tabs=available=>showModel?TYPES:available;
 const noReading=message=>{
  body.replaceChildren();
  if(showModel){const kind=choose(TYPES);body.append(controlsFor(TYPES,kind,k=>{selected.set(key,k);noReading(message)}),modelPanel(game,sc,kind,projection));}
  body.append(el('p','mf-note',message));
 };
 const offerModel=(kind,offer)=>{if(showModel)body.append(modelPanel(game,sc,kind,projection,offer));};
 let closed=false;
 async function afterStart(){
  if(closed||!panel.isConnected)return;
  closed=true;badge.textContent='Pregame review';
  body.replaceChildren(el('p','mf-note','Checking saved pregame readings…'));
  const now=Date.now()/1000;
  if(!past(game,now)){noReading('No verified pregame market reading.');return;}
  const [saved,doc]=await Promise.all([storage(game,sc).catch(()=>null),get()]);
  if(!panel.isConnected)return;
  const publicReview=review(doc,game,sc,now);
  const available=TYPES.filter(k=>publicReview?.[k]||saved?.some(x=>x.offers[k]));
  if(!available.length){
   noReading('No verified pregame snapshot for this match.');return;
  }
  function show(at){
   const kind=choose(tabs(available)),rows=(saved||[]).filter(x=>x.offers[kind]),latest=rows.at(-1),summary=publicReview?.[kind];
   const local=at===undefined?latest:rows.find(x=>x.asOf===at);
   body.replaceChildren(controlsFor(tabs(available),kind,k=>{selected.set(key,k);show()}));
   offerModel(kind,local?.offers?.[kind]);
   if(summary&&(!latest||summary.asOf>latest.asOf)){
    body.append(el('small','mf-note','Last pregame signal · DraftKings via PropLine · '+formatTime(summary.asOf)),signalPanel(game,kind,summary));
   }
   if(local){
    body.append(el('small','mf-note','Saved on this device · '+rows.length+' reading'+(rows.length===1?'':'s')));
    if(rows.length>1){
     const list=el('select','mf-history');list.setAttribute('aria-label','Saved pregame time');
     for(const r of rows.slice().reverse()){
      const option=el('option','',formatTime(r.asOf));option.value=String(r.asOf);option.selected=local.asOf===r.asOf;list.append(option);
     }
     list.onchange=()=>show(Number(list.value));body.append(list);
    }
    body.append(card(game,{...local,source:'DraftKings via PropLine',type:'splits'},kind,showModel));
   }else body.append(el('small','mf-note','Exact percentages are saved on the device that viewed the match before it started.'));
   body.append(explanation());
  }
  show();
 }
 function render(doc){
  if(!panel.isConnected||closed)return;
  const now=Date.now()/1000;
  if(kick(game)<=now||game.completed||game.statusState&&game.statusState!=='pre'){afterStart();return;}
  body.replaceChildren();
  if(!eligible(game,now)){noReading(kick(game)>now+259200?'Market readings appear within 72 hours of the scheduled start.':'No verified pregame market reading.');return;}
  const primary=match(doc,game,sc,now),schedule=fallback(game,sc,now),quote=primary||schedule;
  if(!quote){noReading(missing(doc,sc,now));return;}
  const available=TYPES.filter(k=>quote.offers[k]),kind=choose(tabs(available));
  if(showModel||quote.type!=='odds-only')body.append(controlsFor(tabs(available),kind,k=>{selected.set(key,k);render(doc)}));
  const reading=showModel&&!quote.offers[kind]&&schedule?.offers[kind]?schedule:quote;
  offerModel(kind,reading.offers[kind]);
  if(reading.type==='odds-only'){body.append(card(game,reading,kind));return;}
  body.append(card(game,quote,kind,showModel),explanation());
  if(doc?.displayPolicy===intel?.POLICY&&intel){
   const info=el('small','mf-note','');body.append(info);
   storage(game,sc,quote,now).then(rows=>{
    info.textContent=rows?.some(r=>r.asOf===quote.asOf)?'Pregame split saved on this device.':'Device storage unavailable. Only the shared signal may be retained.';
   }).catch(()=>{info.textContent='Device storage unavailable.'});
  }
 }
 if(!eligible(game,Date.now()/1000)){render(null);return;}
 if(fallback(game,sc))render(null);
 else noReading('Loading automatic market readings…');
 let previous=null;
 const refresh=async()=>{
  if(!panel.isConnected||closed)return;
  const now=Date.now()/1000;
  if(!eligible(game,now)){render(null);return;}
  if(previous||fallback(game,sc,now))render(previous);
  const index=await get();
  if(!panel.isConnected)return;
  const doc=await hydrate(index,game,sc,Date.now()/1000);
  if(!panel.isConnected)return;
  previous=doc;render(doc);
  const stamp=Date.now(),t=stamp/1000;
  if(!eligible(game,t))return;
  const current=match(doc,game,sc,t)||fallback(game,sc,t);
  const expiry=current?(current.asOf+(current.source.endsWith('schedule')?180:7200))*1000:Infinity;
  const next=Math.min(retryAt,kick(game)*1000,expiry);
  root.setTimeout(refresh,Math.max(250,next-stamp+5));
 };
 refresh();
}
const api=Object.freeze({mount,snapshot,modelChoice,setMarginReport,noteHeadlines,match,fallback,scopeFor,verifyOffer,missing,...(typeof module!=='undefined'?{hydrate,review,cleanSample,localKey,storage}:{})});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.CurrentscyMoneyFlowUI=api;
})(globalThis);
