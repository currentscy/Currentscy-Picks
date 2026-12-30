/* Standalone market display calculations. No sports forecasts or storage. */
(function(root){
'use strict';
const SOURCE='propline-draftkings',POLICY='flow-v1',KINDS=['spread','moneyline','total'];
const finite=Number.isFinite,pct=v=>finite(v)&&v>=0&&v<=100;
const sidesFor=(k,sc)=>k==='total'?['over','under']:k==='moneyline'&&sc.startsWith('soccer:')?['away','home','draw']:['away','home'];
const validSide=(v,list)=>v===null||list.includes(v);
const point=n=>finite(n)&&Math.abs(n)<=500&&Number.isInteger(4*n);
function sides(offer,kind,scope){
 if(!KINDS.includes(kind)||typeof scope!=='string'||!scope||!Array.isArray(offer?.sides))return null;
 const keys=sidesFor(kind,scope),rows=keys.map(k=>offer.sides.find(x=>x?.side===k));
 if(offer.sides.length!==keys.length||rows.some(x=>!x||!pct(x.money)||!pct(x.tickets)))return null;
 if(['money','tickets'].some(f=>Math.abs(rows.reduce((n,v)=>n+v[f],0)-100)>(keys.length===3?1:0)))return null;
 if(kind==='moneyline'?rows.some(x=>x.line!==null):rows.some(x=>!point(x.line)))return null;
 if(kind==='spread'&&rows[0].line!==-rows[1].line)return null;
 if(kind==='total'&&(rows[0].line!==rows[1].line||rows[0].line<=0))return null;
 return rows;
}
const side=(rows,field)=>rows.find(r=>r[field]>50)?.side??null;
// Price comparisons use normalized implied shares to reduce changes due to
// the book's margin. Missing prices never imply even odds.
function shares(offer,keys){
 const ps=keys.map(k=>offer?.weights?.[k]);
 if(ps.some(n=>!finite(n)||n<=0||n>=1))return null;
 const sum=ps.reduce((a,b)=>a+b,0);
 if(sum<.85||sum>1.5)return null;
 return Object.fromEntries(keys.map((k,i)=>[k,Math.round(10000*ps[i]/sum)/10000]));
}
// Ratio of mean wager sizes on two sides of one market. Rounded source
// percentages support an estimate only. Avoid dividing by rounded zeros.
function relativeSize(rows,side){
 if(!Array.isArray(rows)||rows.length!==2||!rows.every(r=>r&&pct(r.money)&&pct(r.tickets)&&r.money>0&&r.tickets>0))return null;
 const a=rows.find(r=>r.side===side),b=rows.find(r=>r.side!==side);
 if(!a||!b||a.money+b.money!==100||a.tickets+b.tickets!==100)return null;
 const n=(a.money*b.tickets)/(a.tickets*b.money);
 return finite(n)&&n>=1.05?Math.round(n*10)/10:null;
}
function observe(scope,fixture,kind,offer,asOf,capturedAt,start){
 const rows=sides(offer,kind,scope);
 if(!rows||!fixture||typeof fixture!=='string'||![asOf,capturedAt,start].every(Number.isSafeInteger)||
   asOf<=0||capturedAt<asOf||capturedAt-asOf>=7200||capturedAt>=start||start-capturedAt>259200)return null;
 if(offer.priceSource==='board'&&(!Number.isSafeInteger(offer.priceAt)||offer.priceAt>capturedAt||Math.abs(offer.priceAt-asOf)>300))return null;
 const bets=side(rows,'tickets'),handle=side(rows,'money');
 const money=rows.find(r=>r.side===handle);
 const bigger=money&&money.tickets>0&&money.tickets<50&&money.money-money.tickets>=10?money.side:null;
 return {version:POLICY,source:SOURCE,scope,fixture,kind,asOf,capturedAt,start,bets,handle,bigger,
  ...(offer.priceSource==='board'?{priceSource:'board',priceAt:offer.priceAt}:{}),
  line:rows[0].line,shares:shares(offer,rows.map(r=>r.side))};
}
function valid(x){
 if(!x||x.source!==SOURCE||x.version!==POLICY||!KINDS.includes(x.kind)||typeof x.scope!=='string'||!x.scope||
    !x.fixture||typeof x.fixture!=='string'||![x.start,x.asOf,x.capturedAt].every(Number.isSafeInteger)||
    x.asOf<=0||x.asOf>x.capturedAt||x.capturedAt-x.asOf>=7200||x.capturedAt>=x.start||x.start-x.capturedAt>259200)return false;
 const keys=sidesFor(x.kind,x.scope);
 if(x.priceSource!==undefined&&(x.priceSource!=='board'||!Number.isSafeInteger(x.priceAt)||x.priceAt>x.capturedAt||Math.abs(x.priceAt-x.asOf)>300))return false;
 return [x.bets,x.handle,x.bigger].every(s=>validSide(s,keys))&&(!x.bigger||x.bigger===x.handle&&x.bigger!==x.bets)&&
  (x.kind==='moneyline'?x.line===null:point(x.line)&&(x.kind!=='total'||x.line>0))&&
  (x.shares===null||!!shares({weights:x.shares},keys));
}
function same(a,b){return valid(a)&&valid(b)&&['scope','fixture','kind','source','start'].every(k=>a[k]===b[k])}
function move(a,b){
 const keys=sidesFor(b.kind,b.scope);
 if(b.kind!=='moneyline'&&a.line!==b.line){
  const favorsFirst=b.kind==='spread'?b.line<a.line:b.line>a.line;
  return {toward:keys[favorsFirst?0:1],basis:'line'};
 }
 if(a.shares&&b.shares&&a.priceSource===b.priceSource&&(!b.priceSource||a.priceAt<b.priceAt)){
  const changes=keys.map(k=>[k,Math.round((b.shares[k]-a.shares[k])*10000)]).sort((x,y)=>y[1]-x[1]);
  if(changes[0][1]>=100&&changes[0][1]>changes[1][1])return {toward:changes[0][0],basis:'price'};
  return {toward:null,basis:'flat'};
 }
 return {toward:null,basis:b.kind==='moneyline'?'unknown':'flat'};
}
function analyze(first,last){
 if(!valid(last))return null;
 const prior=same(first,last)&&first.asOf<last.asOf&&first.capturedAt<last.capturedAt?first:null;
 const {bets,handle,bigger,asOf,capturedAt,start}=last;
 const movement=prior?move(prior,last):{toward:null,basis:'unknown'};
 const {toward,basis}=movement;
 // Two consistent ticket majorities are required. A lone split says nothing
 // about which side was popular before the move.
 const reverse=!!(toward&&bets&&prior.bets===bets&&toward!==bets&&
  (basis!=='price'||last.shares[bets]<prior.shares[bets]));
 const possible=reverse&&toward===bigger;
 const crossed=[];
 if(basis==='line'&&last.kind==='spread'){
  for(let x=Math.floor(Math.min(last.line,prior.line))+1;x<Math.max(last.line,prior.line);x++)crossed.push(x);
 }
 return {displayPolicy:POLICY,asOf,capturedAt,firstAt:prior?.asOf??asOf,bets,handle,bigger,toward,basis,reverse,possible,
  early:!!toward&&start-asOf>=86400,crossed};
}
// Only a bracketed change at three distinct books can qualify. A single
// sportsbook and hourly readings cannot establish a rapid, broad move.
function steam(windows){
 if(!Array.isArray(windows)||windows.length<3)return null;
 const a=windows[0],books=new Set();
 let begin=Infinity,end=0;
 for(const w of windows){
  const book=typeof w?.book==='string'?w.book.trim().toLowerCase():'';
  if(!w||!a||!book||books.has(book)||!w.fixture||typeof w.fixture!=='string'||!w.scope||typeof w.scope!=='string'||
     !KINDS.includes(w.kind)||!['line','price'].includes(w.basis)||!sidesFor(w.kind,w.scope).includes(w.toward)||
     ['scope','fixture','kind','basis','toward','start'].some(k=>w[k]!==a[k])||
     ![w.from,w.to,w.start].every(Number.isSafeInteger)||w.from<=0||w.from>=w.to||w.to>=w.start)return null;
  begin=Math.min(begin,w.from);end=Math.max(end,w.to);books.add(book);
 }
 return end-begin<=300?{displayPolicy:POLICY,toward:a.toward,books:books.size,seconds:end-begin}:null;
}
// Phase 2. Corroboration always compares each book with its own prior quote.
// A level difference between two books is not a movement.
const BOOKS=Object.freeze(['pinnacle','fanduel','betmgm']);
const integer=Number.isSafeInteger;
const timeBand=(start,from,to)=>!from?'unknown':start-to>=86400?'early':
 start-from<=5400?'late':start-from<86400&&start-to>5400?'mid':'spans';
function quote(raw,current){
 const {kind,scope,capturedAt,asOf}=current;
 if(!raw||!integer(raw.at)||raw.at>capturedAt||capturedAt-raw.at>900||Math.abs(raw.at-asOf)>900)return null;
 if(kind==='moneyline'?raw.point!==null:!point(raw.point)||kind==='total'&&raw.point<=0)return null;
 const keys=sidesFor(kind,scope);
 const probs=shares({weights:raw.weights},keys);
 if(!probs)return null;
 return {at:raw.at,point:raw.point,weights:probs};
}
function normalizeOffer(input,backup,capturedAt,asOf,kind,scope){
 const o={favorite:input.favorite,sides:input.sides.map(({side,line,money,tickets})=>({side,line,money,tickets}))};
 const keys=sidesFor(kind,scope),native=shares(input,keys);
 if(native)o.weights=native;
 else{
  const p=quote(backup,{kind,scope,capturedAt,asOf});
  if(p&&p.point===o.sides.find(x=>x.side===keys[0])?.line&&Math.abs(p.at-asOf)<=300){
   o.weights=p.weights;o.priceSource='board';o.priceAt=p.at;
  }
 }
 return o;
}
function contextStatus(info,from,now){
 if(!info||!integer(info.at)||info.at<=0||info.at>now)return 'unknown';
 if(info.at>=from-1800)return 'alert';
 return info.complete===true?'checked':'unknown';
}
function priceDelta(a,b,toward){
 if(!toward||!a?.shares||!b?.shares||a.line!==b.line||a.priceSource!==b.priceSource)return null;
 return Math.round((b.shares[toward]-a.shares[toward])*10000)/100;
}
function tier(s,e){
 if(!e)return 'insufficient';
 if(!s.bigger)return s.bets?'public':'insufficient';
 if(e.injuries==='alert'||e.lineups==='alert'||e.news==='alert'||e.reversal||e.opposed.length||
    (s.toward&&s.toward!==s.bigger)||e.flipped||e.dislocated)return 'insufficient';
 if(!s.possible||!e.aligned||e.injuries!=='checked'||e.longGap||e.thin)return 'potential';
 return e.support.length>=2&&!e.lineupGap?'very-strong':'strong';
}
// Redact to a small set of categorical facts before either public or device
// retention. A stored tier, arbitrary text, or a book count is never trusted.
function evidence(raw,s,kind,scope,start){
 if(!raw||raw.rev!==2||raw.at!==s.asOf||!['injuries','lineups','news'].every(k=>['checked','unknown','alert'].includes(raw[k]))||
    ![raw.available,raw.support,raw.opposed,raw.compared].every(list=>Array.isArray(list)&&list.length<=BOOKS.length&&
       new Set(list).size===list.length&&list.every(b=>BOOKS.includes(b)))||
    raw.compared.some(k=>!raw.available.includes(k))||raw.support.some(k=>raw.opposed.includes(k)||!raw.compared.includes(k))||
    raw.opposed.some(k=>!raw.compared.includes(k))||!['flipped','reversal','aligned','thin','dislocated'].every(f=>typeof raw[f]==='boolean'))return null;
 const from=raw.from;
 if(from!==null&&(!integer(from)||from<s.firstAt||from>=s.asOf))return null;
 const aligned=!!(raw.aligned&&from&&s.toward),longGap=!!from&&s.asOf-from>10800;
 const support=aligned&&!longGap?raw.support.slice():[];
 const span=raw.seconds;
 const lineupGap=start-s.asOf<=5400&&['nfl','nba','nhl','soccer:eng.1','soccer:uefa.champions'].includes(scope)&&raw.lineups==='unknown';
 const e={displayPolicy:POLICY,rev:2,at:s.asOf,from,lineupGap,band:timeBand(start,from,s.asOf),longGap,aligned,
  available:raw.available.slice(),compared:raw.compared.slice(),support,opposed:raw.opposed.slice(),
  flipped:raw.flipped,reversal:raw.reversal,thin:raw.thin,dislocated:raw.dislocated,
  injuries:raw.injuries,lineups:raw.lineups,news:raw.news,
  seconds:integer(span)&&span>=s.asOf-from&&span<=300&&support.length>=2&&!raw.opposed.length?span:null,
  keys:scope==='nfl'&&kind==='spread'&&s.basis==='line'&&Array.isArray(raw.keys)?[3,7].filter(k=>raw.keys.includes(k)):[]};
 e.tier=tier(s,e);
 return e;
}
function assess(first,now,prior,game){
 const {scope,fixture,kind,start,asOf,capturedAt}=now;
 const s=analyze(first,now);
 const candidate=prior?.card===fixture&&prior.scope===scope&&prior.start===start&&prior.version===POLICY?
  observe(scope,fixture,kind,prior.offers?.[kind],prior.asOf,prior.capturedAt,start):null;
 const prev=same(candidate,now)&&candidate.asOf>=s.firstAt&&candidate.asOf<asOf&&candidate.capturedAt<capturedAt?candidate:null;
 const delta=prev?move(prev,now):null;
 const from=delta?.toward?prev.asOf:null;
 const aligned=!!(from&&s.toward===delta.toward&&s.basis===delta.basis&&prev.bets===s.bets&&
  (s.basis!=='price'||!s.bets||now.shares[s.bets]<prev.shares[s.bets]));
 const netBefore=prev?analyze(first,prev):null;
 const priorProof=prior?.signals?.[kind]?.evidence;
 const reversal=!!(from&&netBefore?.toward&&delta.toward!==netBefore.toward)||
   !!(!from&&prev&&priorProof?.reversal&&priorProof.at===prev.asOf);
 const flipped=!!(s.bets&&((prev?.bets&&prev.bets!==s.bets)||(first?.bets&&first.bets!==s.bets)));
 const board={},compared=[],support=[],opposed=[],steps=[];
 const step=(book,from,to)=>({book,from,to,scope,fixture,kind,toward:s.toward,basis:s.basis,start});
 if(aligned)steps.push(step('draftkings',Math.min(prev.asOf,prev.priceAt??prev.asOf),Math.max(asOf,now.priceAt??asOf)));
 for(const book of BOOKS){
  const q=quote(game.prices?.[kind]?.[book],now);
  if(!q)continue;
  board[book]=q;
  const p=prev&&quote(prior.board?.[kind]?.[book],prev);
  if(!p||q.at<=p.at||asOf-prev.asOf>10800||q.at-p.at>10800||Math.max(prev.asOf,p.at)>=Math.min(asOf,q.at))continue;
  const change=move({line:p.point,shares:p.weights},{line:q.point,shares:q.weights,kind,scope});
  if(change.basis==='price'&&kind!=='moneyline'&&q.point!==now.line)continue;
  compared.push(book);
  if(!change.toward||!s.bigger)continue;
  if(change.toward!==s.bigger)opposed.push(book);
  else if(aligned&&s.bigger===s.toward&&change.basis===delta.basis&&
          (change.basis!=='price'||!s.bets||q.weights[s.bets]<p.weights[s.bets])){
   support.push(book);steps.push(step(book,p.at,q.at));
  }
 }
 const rapid=steam(steps);
 const recent=Math.max(asOf-10800,from??asOf-5400);
 const dk=quote(game.prices?.[kind]?.draftkings,now);
 const priced=game.offers[kind].sides;
 const facts={rev:2,at:asOf,from,aligned,flipped,reversal,available:Object.keys(board),compared,support,opposed,
  dislocated:!!dk&&dk.point!==now.line,
  thin:priced.some(x=>x.tickets<3||x.money<1),seconds:rapid?.seconds??null,
  injuries:contextStatus(game.injuries,recent,capturedAt),lineups:contextStatus(game.lineups,recent,capturedAt),news:'unknown',
  keys:s.crossed.map(Math.abs)};
 s.evidence=evidence(facts,s,kind,scope,start);
 return {signal:s,board};
}
// Use only dated news already returned on the selected fixture. Extract a
// temporary alert locally. Never store headlines, article content or player names.
function headlines(articles,names,observed,start){
 if(!Array.isArray(articles)||!Array.isArray(names)||names.length!==2||!integer(observed)||!integer(start)||observed>=start)return null;
 const aliases=names.flatMap(name=>{
  if(typeof name!=='string')return [];
  const lower=name.trim().toLowerCase(),suffix=lower.split(/\s+/).at(-1);
  return [lower,...(suffix.length>=5? [suffix]:[])].filter(x=>x.length>=4);
 });
 const events=[];
 for(const item of articles.slice(0,40)){
  const title=item?.headline,t=Math.floor(Date.parse(item?.published||item?.publishedAt)/1000);
  if(typeof title!=='string'||!integer(t)||t<=0||t>observed||!aliases.some(n=>title.toLowerCase().includes(n)))continue;
  events.push({at:t,alert:/\b(injur\w*|ruled out|out for|inactive|scratch\w*|suspend\w*|suspension|questionable|doubtful|will miss|cleared|returns?|trade[ds]?|lineup|starting|benched|starter|weather|storm|snow|wind|postpon\w*|delay\w*|cancel\w*)\b/i.test(title)});
 }
 return events.length?{observed,events}:null;
}
function withNews(signal,news,kind,scope,start,now){
 const e=signal?.evidence;
 if(!e||!news||!Array.isArray(news.events)||!integer(news.observed)||news.observed>now||now-news.observed>1800||now>=start)return signal;
 const since=Math.max(signal.asOf-10800,e.from??signal.asOf-5400)-1800;
 const recent=news.events.filter(x=>integer(x?.at)&&x.at>=since&&x.at<=news.observed);
 const alert=recent.some(x=>x.alert===true);
 const status=alert?'alert':recent.length&&news.observed>=signal.asOf?'checked':'unknown';
 return {...signal,evidence:evidence({...e,news:status},signal,kind,scope,start)};
}

// A public review contains orientations and observation times only. Never
// carry prices, split percentages, point values, names of bettors or IDs.
function review(x,kind,scope,start){
 if(!x||!KINDS.includes(kind)||typeof scope!=='string'||![x.firstAt,x.asOf,x.capturedAt,start].every(Number.isSafeInteger)||
   x.firstAt<=0||x.firstAt>x.asOf||x.asOf>x.capturedAt||x.capturedAt>=start||x.capturedAt-x.asOf>=7200||
   start-x.firstAt>266400||!['line','price','flat','unknown'].includes(x.basis))return null;
 const allowed=sidesFor(kind,scope);
 if(![x.bets,x.handle,x.bigger,x.toward].every(k=>validSide(k,allowed))||x.bigger&&(x.bigger!==x.handle||x.bigger===x.bets)||
    !!x.toward!==['price','line'].includes(x.basis)||x.basis==='line'&&kind==='moneyline'||x.toward&&x.firstAt>=x.asOf)return null;
 const reverse=!!(x.reverse===true&&x.toward&&x.bets&&x.bets!==x.toward);
 const clean={displayPolicy:POLICY,firstAt:x.firstAt,asOf:x.asOf,capturedAt:x.capturedAt,bets:x.bets,handle:x.handle,bigger:x.bigger,toward:x.toward,
  basis:x.basis,reverse,possible:reverse&&x.bigger===x.toward,early:!!x.toward&&start-x.asOf>=86400};
 if(x.evidence){
  clean.evidence=evidence(x.evidence,clean,kind,scope,start);
  if(!clean.evidence)return null;
 }
 return clean;
}
const api=Object.freeze({BOOKS,assess,normalizeOffer,priceDelta,evidence,headlines,withNews,POLICY,SOURCE,KINDS:Object.freeze(KINDS),observe,same,valid,analyze,relativeSize,steam,review});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.CurrentscyFlowSignals=api;
})(globalThis);
