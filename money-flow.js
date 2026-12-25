/* Read-only pregame market display. Not an input to picks, rankings or learning. */
(function(root){
'use strict';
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
function match(feed,g,scope,now=Date.now()/1000){
 if(feed?.version!==1||!finite(feed.generatedAt)||feed.generatedAt>now+5||now-feed.generatedAt>=7200||!eligible(g,now))return null;
 const league=feed.leagues?.[scope], pair=teams(g);
 if(!pair||league?.status!=='connected'||!['splits','odds-only'].includes(league.type)||!Array.isArray(league.games))return null;
 // NBA and NHL feeds report tipoff/puck drop rather than advertised start;
 // production verifies a +10 minute offset. Require both competitors, same
 // direction, same scope, and one unique pair in a bounded 15-minute window.
 const tolerance=['nba','nhl'].includes(scope)?900:0;
 const candidates=league.games.flatMap(r=>{
  if(!r||!finite(r.start)||r.start<=now||Math.abs(r.start-kick(g))>tolerance||!finite(r.asOf)||r.asOf>now||r.asOf>feed.generatedAt||now-r.asOf>=7200||r.asOf>=Math.min(r.start,kick(g)))return [];
  const matches=flip=>['away','home'].every(k=>{const v=flip?(k==='away'?'home':'away'):k;return sameTeam(pair[k],r.names?.[v],r.ids?.[v],scope)});
  const normal=matches(false),reversed=matches(true);
  if(normal&&reversed)return [];
  if(normal)return [{r,flip:false}];
  if(['ufc','tennis'].includes(scope)&&reversed)return [{r,flip:true}];
  return [];
 });
 if(candidates.length!==1)return null;
 const {r,flip}=candidates[0], offers={}, side=x=>flip&&['home','away'].includes(x)?(x==='home'?'away':'home'):x;
 for(const k of TYPES){const raw=r.offers?.[k],o=verifyOffer(raw,k,scope,league.type);if(o)offers[k]={favorite:side(o.favorite),sides:o.sides.map(x=>({...x,side:side(x.side)}))};}
 return Object.keys(offers).length?{offers,asOf:r.asOf,source:'DraftKings via PropLine',type:league.type}:null;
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
   const r=await fetch('./research-ledger/flow-display.json?minute='+Math.floor(now/60000),{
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
const el=(tag,cls,value)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(value!=null)x.textContent=value;return x;};
const selected=new Map();
const signed=n=>n==null?'—':n>0?'+'+n:String(n);
function card(g,quote,kind){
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
  const table=el('div','mf-table'), h=el('div','mf-row mf-th');
  for(const x of ['Side','Money','Tickets','Gap'])h.append(el('span','',x));table.append(h);
  for(const s of offer.sides){const row=el('div','mf-row');const n=el('span','mf-team',label(s.side)+(s.line==null?'':' '+(kind==='spread'?signed(s.line):s.line)));row.append(n);
   const m=el('span','mf-metric',s.money==null?'—':s.money+'%');if(s.money!=null){const bar=el('span','mf-bar');const fill=el('span','mf-fill');fill.style.width=s.money+'%';bar.append(fill);m.append(bar);}row.append(m,el('span','',s.tickets==null?'—':s.tickets+'%'),el('span','',s.money==null||s.tickets==null?'—':signed(Math.round((s.money-s.tickets)*10)/10)));table.append(row);}
  c.append(table);
 }
 }
 const stamp=new Date(quote.asOf*1000).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/Los_Angeles'});
 c.append(el('small','mf-note',quote.source+' · '+stamp+' PT'+(quote.type==='odds-only'?' · splits unavailable':'')));
 return c;
}
function mount(view,sport,game,scope){
 // Never mount on sport-wide lists; render exactly one selected fixture.
 const sc=game&&scopeFor(sport,scope,game);
 if(!game||!sc||!game.id||!teams(game))return;
 const target=view.querySelector('.game-layout .score-card')||view.querySelector('.game-layout .versus')||view.querySelector('.game-layout .game-back');
 if(!target||view.querySelector('.money-flow'))return;
 const key=sc+'|'+game.id+'|'+game.date, panel=el('section','money-flow'), top=el('div','mf-title'), title=el('h3','','Market money flow'), body=el('div','mf-body');
 top.append(title,el('small','','Pregame'));panel.append(top,body);target.after(panel);
 function unavailable(now){
  return game.completed||kick(game)<=now?'Pregame market readings are unavailable after the match starts.':kick(game)>now+259200?'Market readings appear within 72 hours of the scheduled start.':'No verified pregame market reading.';
 }
 function render(doc){
  if(!panel.isConnected)return;
  body.replaceChildren();
  const now=Date.now()/1000;
  if(!eligible(game,now)){body.append(el('p','mf-note',unavailable(now)));return;}
  const quote=match(doc,game,sc,now)||fallback(game,sc,now);
  if(!quote){body.append(el('p','mf-note',missing(doc,sc,now)));return;}
  const available=TYPES.filter(k=>quote.offers[k]);
  const preferred=selected.get(key),kind=available.includes(preferred)?preferred:available[0];
  if(quote.type==='odds-only'){
   body.append(card(game,quote,kind));return;
  }
  const controls=el('div','mf-tabs');for(const k of TYPES){const b=el('button',k===kind?'active':'',LABEL[k]);b.type='button';b.disabled=!available.includes(k);b.setAttribute('aria-pressed',String(k===kind));b.onclick=()=>{if(!b.disabled){selected.set(key,k);render(doc);}};controls.append(b);}
  body.append(controls,card(game,quote,kind));
  if(quote.type==='splits')body.append(el('small','mf-note','Money = share of dollars, not total dollar volume. Tickets = share of bets. Gap = percentage points.'));
 }
 if(!eligible(game,Date.now()/1000)){render(null);return;}
 if(fallback(game,sc))render(null);
 else body.append(el('p','mf-note','Loading automatic market readings…'));
 const refresh=async()=>{
  if(!panel.isConnected)return;
  const now=Date.now()/1000;
  if(!eligible(game,now)){render(null);return;}
  // Expire the previous reading immediately even on a slow connection.
  if(cached||retryAt||fallback(game,sc,now))render(cached);
  const doc=await get();
  if(!panel.isConnected)return;
  render(doc);
  const stamp=Date.now(),t=stamp/1000;
  if(!eligible(game,t))return;
  const current=match(doc,game,sc,t)||fallback(game,sc,t);
  const expiry=current?(current.asOf+(current.source.endsWith('schedule')?180:7200))*1000:Infinity;
  const next=Math.min(retryAt,kick(game)*1000,expiry);
  root.setTimeout(refresh,Math.max(250,next-stamp+5));
 };
 refresh();
}
const api=Object.freeze({mount,match,fallback,scopeFor,verifyOffer,missing});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.CurrentscyMoneyFlowUI=api;
})(globalThis);
