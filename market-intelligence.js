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
 const bets=side(rows,'tickets'),handle=side(rows,'money');
 const money=rows.find(r=>r.side===handle);
 const bigger=money&&money.tickets>0&&money.tickets<50&&money.money-money.tickets>=10?money.side:null;
 return {version:POLICY,source:SOURCE,scope,fixture,kind,asOf,capturedAt,start,bets,handle,bigger,
  line:rows[0].line,shares:shares(offer,rows.map(r=>r.side))};
}
function valid(x){
 if(!x||x.source!==SOURCE||x.version!==POLICY||!KINDS.includes(x.kind)||typeof x.scope!=='string'||!x.scope||
    !x.fixture||typeof x.fixture!=='string'||![x.start,x.asOf,x.capturedAt].every(Number.isSafeInteger)||
    x.asOf<=0||x.asOf>x.capturedAt||x.capturedAt-x.asOf>=7200||x.capturedAt>=x.start||x.start-x.capturedAt>259200)return false;
 const keys=sidesFor(x.kind,x.scope);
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
 if(a.shares&&b.shares){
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
 const reverse=!!(toward&&bets&&prior.bets===bets&&toward!==bets);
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
 return {displayPolicy:POLICY,firstAt:x.firstAt,asOf:x.asOf,capturedAt:x.capturedAt,bets:x.bets,handle:x.handle,bigger:x.bigger,toward:x.toward,
  basis:x.basis,reverse,possible:reverse&&x.bigger===x.toward,early:!!x.toward&&start-x.asOf>=86400};
}
const api=Object.freeze({POLICY,SOURCE,KINDS:Object.freeze(KINDS),observe,same,valid,analyze,relativeSize,steam,review});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.CurrentscyFlowSignals=api;
})(globalThis);
