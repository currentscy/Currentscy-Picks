/* V4.2.14 source-attributed soccer evidence. No orders, keys or invented tactical data. */
(function(root){
'use strict';
const SERIES={'eng.1':['KXEPLGAME'],'esp.1':['KXLALIGA','KXLALIGAGAME'],'ger.1':['KXBUNDESLIGA','KXBUNDESLIGAGAME'],'ita.1':['KXSERIEA','KXSERIEAGAME'],'fra.1':['KXLIGUE1','KXLIGUE1GAME'],'uefa.champions':['KXUCLGAME','KXUCL','KXUEFAGAME'],'uefa.europa':['KXUEL','KXUELGAME'],'usa.1':['KXMLSGAME'],'mex.1':['KXLIGAMXGAME']};
const legacySeries=Object.fromEntries(Object.entries(SERIES).map(([k,v])=>[k,[...v]]));
function applyRegistry(snapshot){
 const R=root.CurrentscySoccerRegistry||(typeof require==='function'?require('./soccer-competition-registry.js'):null);
 if(!R?.validSnapshot(snapshot))return false;
 for(const k of Object.keys(SERIES))delete SERIES[k];for(const [k,v] of Object.entries(legacySeries))SERIES[k]=[...v];
 const owners=new Map();for(const c of snapshot.competitions)for(const t of c.series){if(!R.winnerSeries(t))continue;const ids=owners.get(t)||new Set();ids.add(c.id);owners.set(t,ids)}
 for(const c of snapshot.competitions)SERIES[c.id]=[...new Set([...(SERIES[c.id]||[]).filter(t=>!owners.has(t)||owners.get(t).size===1&&owners.get(t).has(c.id)),...c.series.filter(t=>R.winnerSeries(t)&&owners.get(t)?.size===1)])];
 for(const [league,series] of Object.entries(SERIES))SERIES[league]=series.filter(t=>!owners.has(t)||owners.get(t).size===1&&owners.get(t).has(league));
 return true;
}
if(typeof module!=='undefined'&&module.exports){try{applyRegistry(require('../research-ledger/soccer-registry/latest.json'))}catch(_){}}
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(fc|afc|cf|sc|football club)\b/g,'').replace(/[^a-z0-9]/g,'');
const finite=Number.isFinite,stamp=Date.parse;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function sides(g){const a=(g?.competitors||[]).filter(x=>x.homeAway==='away'),h=(g?.competitors||[]).filter(x=>x.homeAway==='home');return a.length===1&&h.length===1&&g.competitors.length===2&&a[0].team?.id&&h[0].team?.id&&String(a[0].team.id)!==String(h[0].team.id)?{away:a[0].team,home:h[0].team}:null}
// Provider labels are bound to one competition and an exact ESPN team id.
const teamAliases={
 'ned.cup':{'140':'Alkmaar','148':'Eindhoven'},
 'col.1':{'5488':'Independ. Santa Fe'},
 'esp.copa_del_rey':{'90':'Deportivo De La Coruna','9028':'Majadahonda'},
 'uefa.wchampions':{'21127':'Koege','20830':'Benfica Lisbon','131635':'Inter Milano',
  '131643':'Austria Wien','19256':'Lyon','21124':'Hacken Gothenburg','131423':'Leuven','20835':'Servette Chenois'}
};
// An exchange shorthand is usable only with its competition, ESPN team
// ID and specific contract suffix. Never infer an opponent from a city.
const contractNames={
 'aus.1':{'5322':['Perth','PER']},
 'bel.1':{'17544':['Royal Antwerp','RAFC'],'5579':['Leuven','OHL']},
 'eng.2':{'383':['West Bromwich','WBA']},
 'eng.3':{'351':['Cambridge','CAM']},
 'eng.5':{'13884':['Fylde','FYL'],'310':['Southend','SOU']},
 'eng.4':{'396':['Crewe','CRE'],'4703':['Salford','SAL']},
 'eng.league_cup':{'3891':['Fleetwood','FLE']},
 'esp.copa_del_rey':{'93':['Bilbao','ATH'],'22439':['Avila','REA']},
 'fra.coupe_de_france':{
  '7733':['Bayonnais','BAY'],'134120':['USOE','OBEA955'],'180':['Strasbourg Alsace','RCS'],
  '134148':['Std. Bordelais','SBO'],'14439':['CA Pontarlier','CAP']},
 'ger.2':{'269':['Nuremberg','FCN'],'7013':['Osnabruck','OSN'],'123':['Cottbus','COT'],'7884':['Kiel','HOK']},
 'ind.1':{'18002':['Mumbai','MUM'],'20774':['Mohun Bagan','MOH']},
 // Verified January 2–3, 2027 event titles, ESPN IDs and market suffixes.
 'esp.1':{'101':['Vallecano','RVC'],'1068':['Atletico','ATM'],'1538':['Levante UD','LEV'],'87':['Santander','SAN'],'93':['Bilbao','ATH'],'90':['Deportivo De La Coruna','DEP']},
 'ita.1':{'110':['Inter','INT'],'115':['Parma Calcio','PAR']},
 'fra.1':{'6997':['Stade Brest 29','STB'],'180':['Strasbourg Alsace','RCS'],'3236':['Le Havre','HAC']},
 'ksa.1':{'131746':['Diriyah Club','DIR']},
 'ned.2':{
  '3775':['Helmond','HEL'],'18748':['Jong AZ Alkmaar','AZ'],'9983':['Jong Eindhoven','PSV'],
  '3730':['Maastricht','MAA'],'3728':['Oss','OSS'],'141':['Breda','BRE'],'149':['Roda','ROD'],
  '155':['Waalwijk','WAA'],'10597':['Jong Ajax Amsterdam','AJA']},
 'ned.cup':{'7049':['Excelsior','EXC'],'147':['Nijmegen','NIJ']},
 'por.taca.portugal':{'2724':['Leiria','LEI'],'1929':['SL Benfica','BEN']},
 'tur.1':{'132335':['Amed','AMS'],'789':['Goztepe Izmir','GOZ']},
 'uefa.europa.conf':{
  '20710':['Banja Luka','BBL'],'21943':['Egnatia Rrogozhine','EGR'],'936':['St. Truidense','STT'],
  '489':['Hajduk','HAJ'],'3101':['Nordsjaelland','NJA'],'8169':['Kuopion Palloseura','KUPS'],
  '152':['Enschede','TWE'],'2528':['Kairat','ALM'],'20703':['IC Escaldes','ESC'],'7853':['Aarhus','AGF'],
  '20025':['Iberia','IBE'],'3611':['Gent','KAA'],'620':['Brann','SKB'],'20028':['Kauno','KAZ'],
  '2290':['Crvena Zvezda','CZV'],'8089':['Uni Craiova','CSU'],'909':['Copenhagen','FCC']}
};
function aliases(t,league){const n=[contractNames[league]?.[t?.id]?.[0],teamAliases[league]?.[t?.id],t?.displayName,t?.shortDisplayName,t?.name,t?.abbreviation];const a=norm(t?.displayName);if(a==='manchestercity')n.push('Man City','MCI');if(a==='manchesterunited')n.push('Man United','MUN');if(a==='nottinghamforest')n.push('Nottingham Forest','NFO');if(a==='brightonhovealbion')n.push('Brighton');if(a==='tottenhamhotspur')n.push('Tottenham','Spurs');if(a==='wolverhamptonwanderers')n.push('Wolves');return new Set(n.map(norm).filter(Boolean))}
function matchSide(x,s,league){const n=norm(x),a=aliases(s.away,league).has(n),h=aliases(s.home,league).has(n);return a===h?null:a?'away':'home'}
function token(date){const d=new Date(date);return String(d.getUTCFullYear()).slice(-2)+['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][d.getUTCMonth()]+String(d.getUTCDate()).padStart(2,'0')}
function price(x){if(x===null||x===undefined||x==='')return null;const n=Number(x);return finite(n)&&n>=0&&n<=1?n:null}
function regulationRules(q){
 const rules=String(q.rules_primary||'')+' '+String(q.rules_secondary||'');
 return !/including (?:extra time|penalt)|advance(?:s|ment)? to|qualif(?:y|ies) for|to advance|including overtime/i.test(rules);
}
function marketFor(g,league,events,observedAt,live=false){
 const s=sides(g),at=stamp(observedAt),kick=stamp(g?.date);if(!s||!finite(at)||!finite(kick)||(live?at<kick:at>=kick))return null;
 const local=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(kick));const part=k=>local.find(x=>x.type===k)?.value;const localDate=Date.UTC(+part('year'),+part('month')-1,+part('day'));const dates=[token(g.date),token(localDate)],series=SERIES[league]||[],matches=[];
 for(const e of events||[]){
  const quoteAt=e.quoteObservedAt||observedAt,qt=stamp(quoteAt);if(!finite(qt)||qt>at||(live?qt<kick:qt>=kick)||at-qt>30*60000)continue;
  if(!series.includes(e.series_ticker)||!dates.some(d=>String(e.event_ticker).startsWith(e.series_ticker+'-'+d)))continue;
  const title=String(e.title||'').replace(/\s*[-–:]\s*(winner|match winner|game winner|regulation time moneyline)$/i,'');
  const pair=title.split(/\s+(?:vs\.?|v\.?|at|@)\s+/i);
  if(pair.length!==2||new Set(pair.map(x=>matchSide(x,s,league))).size!==2||pair.some(x=>!matchSide(x,s,league)))continue;
  const markets=e.markets||[];if(markets.length!==3)continue;
  const out={},tickers=new Set();let valid=true;
  for(const q of markets){
   const label=String(q.yes_sub_title||q.subtitle||'').replace(/^reg(?:ulation)? time:\s*/i,''),side=/^(tie|draw)$/i.test(String(label).trim())?'draw':matchSide(label,s,league);
   const binding=side&&side!=='draw'&&contractNames[league]?.[s[side].id];
   if(binding&&norm(label)===norm(binding[0])&&q.ticker!==e.event_ticker+'-'+binding[1]){valid=false;break}
   // The city of Eindhoven also has a separate club. Verify the team suffix.
   if(league==='ned.cup'&&side&&side!=='draw'){
    const suffix={'140':'AZA','148':'PSV'}[s[side].id];
    if(suffix&&!String(q.ticker).endsWith('-'+suffix)){valid=false;break}
   }
   const bid=price(q.yes_bid_dollars),ask=price(q.yes_ask_dollars),updated=stamp(q.updated_time);
   if(!side||out[side]||typeof q.ticker!=='string'||!q.ticker.startsWith(e.event_ticker+'-')||tickers.has(q.ticker)||q.event_ticker!==e.event_ticker||!['active','open'].includes(q.status)||bid===null||ask===null||ask<bid||ask-bid>.12||(finite(updated)&&(updated>qt||(!live&&updated>=kick)))){valid=false;break}
   // 90-minute market must not describe advancing or winning including extra time.
   if(!regulationRules(q)){valid=false;break}
   tickers.add(q.ticker);out[side]={ticker:q.ticker,bid,ask,mid:(bid+ask)/2};
  }
  if(!valid||!['away','home','draw'].every(k=>out[k]))continue;
  const total=Object.values(out).reduce((n,x)=>n+x.mid,0);if(total<.85||total>1.15)continue;
  matches.push({source:'Kalshi public event API',eventTicker:e.event_ticker,seriesTicker:e.series_ticker,league,observedAt:quoteAt,gameId:String(g.id),kickoff:g.date,awayId:String(s.away.id),homeId:String(s.home.id),quotes:out,normalized:Object.fromEntries(Object.entries(out).map(([k,x])=>[k,x.mid/total]))});
 }
 return matches.length===1?matches[0]:null;
}
function stat(t,keys){
 const aliases=new Set(keys.map(norm)),values=new Set();
 for(const row of Array.isArray(t?.statistics)?t.statistics:[]){
  if(![row?.name,row?.label,row?.abbreviation,row?.displayName].some(k=>aliases.has(norm(k))))continue;
  // A provider's explicit missing display value must not be replaced with its numeric default.
  const raw=String(row.displayValue??row.value??'').trim();
  if(!raw||raw==='-')continue;
  if(!/^\d+(?:\.\d+)?%?$/.test(raw)||raw.endsWith('%')&&!aliases.has('possession'))return null;
  const n=Number(raw.replace(/%$/,''));
  if(!finite(n)||((aliases.has('xg')||aliases.has('setpiecexg'))&&n>30))return null;
  values.add(n);
 }
 return values.size===1?[...values][0]:null;
}
const METRICS={xg:['expectedGoals','xG'],shots:['totalShots','shotsTotal'],sot:['shotsOnTarget'],corners:['wonCorners','cornerKicks','corners'],possession:['possessionPct','possession'],pressures:['pressures','totalPressures'],ppda:['ppda'],counterShots:['counterAttackShots','fastBreakShots'],setPieceXg:['setPieceExpectedGoals','setPieceXg'],tackles:['totalTackles','tackles'],interceptions:['interceptions'],clearances:['clearances'],crosses:['totalCrosses','crosses'],offsides:['offsides'],fouls:['foulsCommitted','fouls'],saves:['saves','goalkeeperSaves']};
// Validate paired provider measurements before they become evidence. A final soccer
// match cannot have 0% possession for both sides. ESPN lower-division scoreboards
// can report an entire zero-filled tactical block while detailed statistics are absent.
function validatePair(own={},opp={}){
 const a={...own},b={...opp},bad=new Set(),good=x=>finite(x)&&x>=0;
 for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
  if(!good(a[k]))a[k]=null;if(!good(b[k]))b[k]=null;
 }
 const possessionKey=Object.hasOwn(a,'possession')||Object.hasOwn(b,'possession')?'possession':'poss';
 const av=a[possessionKey],bv=b[possessionKey],zeroPoss=av===0&&bv===0;
 const invalidPoss=good(av)&&good(bv)&&(av>100||bv>100||Math.abs(av+bv-100)>2);
 if(invalidPoss){a[possessionKey]=null;b[possessionKey]=null;bad.add(possessionKey)}
 // Multiple independently named zeros plus impossible possession establish a
 // missing-coverage signature. Do not discard isolated genuine measured zeros.
 const zeroFields=['xg','shots','sot','corners','fouls','pressures','ppda','ppd','crosses','offsides','tackles','interceptions','clearances','saves','counterShots','setPieceXg'];
 const pairs=zeroFields.filter(k=>good(a[k])&&good(b[k]));
 const allZero=pairs.length>=3&&pairs.every(k=>a[k]===0&&b[k]===0);
 if(zeroPoss||allZero&&!(good(av)&&good(bv)&&!invalidPoss)){
  for(const k of zeroFields)if(!good(a[k])||!good(b[k])||a[k]===0&&b[k]===0){a[k]=null;b[k]=null;bad.add(k)}
 }
 for(const x of [a,b])if(good(x.shots)&&good(x.sot)&&x.sot>x.shots){x.shots=null;x.sot=null;bad.add('shots');bad.add('sot')}
 return {own:a,opp:b,invalid:[...bad],coverage:zeroPoss||allZero&&!(good(av)&&good(bv)&&!invalidPoss)?'placeholder-or-unverified':'partial-or-measured'};
}
function cleanHistory(history){
 const out={away:{},home:{}};
 for(const side of ['away','home']){
  const rows=history?.[side]||{},a={},b={};
  for(const [key,r] of Object.entries(rows))if(r&&finite(r.for)&&finite(r.against)){a[key]=r.for;b[key]=r.against}
  const pair=validatePair(a,b);
  for(const [key,r] of Object.entries(rows))if(r&&finite(pair.own[key])&&finite(pair.opp[key]))out[side][key]={...r,for:pair.own[key],against:pair.opp[key]};
 }
 return out;
}
function identity(summary,g){const s=sides(g),c=summary?.header?.competitions?.[0];return !!(s&&c&&String(c.id||summary.header?.id)===String(g.id)&&c.competitors?.length===2&&['away','home'].every(k=>c.competitors.some(x=>x.homeAway===k&&String(x.team?.id||x.id)===String(s[k].id)))&&finite(stamp(c.date))&&Math.abs(stamp(c.date)-stamp(g.date))<=15*60000)}
const reportedXI=rows=>Array.isArray(rows)&&rows.length===11&&rows.every(x=>x?.id&&x.name)&&new Set(rows.map(x=>String(x.id))).size===11;
function validLineups(lineups){
 if(!lineups||(!lineups.away&&!lineups.home))return false;
 const a=lineups.away?.players,h=lineups.home?.players;
 if((lineups.away&&!reportedXI(a))||(lineups.home&&!reportedXI(h)))return false;
 return !a||!h||!a.some(x=>h.some(y=>String(x.id)===String(y.id)));
}
// Do not select an arbitrary roster or attribute the same starter to both teams.
function lineupConflict(summary,g){
 if(!identity(summary,g)||!Array.isArray(summary.rosters))return false;
 const s=sides(g),seen=new Set();
 for(const side of ['away','home']){
  const rows=summary.rosters.filter(x=>String(x?.team?.id)===String(s[side].id));if(rows.length>1)return true;
  const starters=Array.isArray(rows[0]?.roster)?rows[0].roster.filter(x=>x?.starter===true):[];
  for(const x of starters){const id=String(x.athlete?.id||'');if(!id)continue;if(seen.has(id))return true;seen.add(id)}
 }
 return false;
}
function lineup(summary,g,observedAt){
 if(!identity(summary,g)||stamp(observedAt)>=stamp(g.date)||!finite(stamp(observedAt))||lineupConflict(summary,g))return null;
 const s=sides(g),out={};
 for(const side of ['away','home']){
  const r=(Array.isArray(summary.rosters)?summary.rosters:[]).find(x=>String(x?.team?.id)===String(s[side].id));if(!r||!Array.isArray(r.roster))continue;
  const xi=r.roster.filter(x=>x?.starter===true).map(x=>({id:String(x.athlete?.id||''),name:x.athlete?.displayName||x.athlete?.fullName||'',position:x.position?.abbreviation||x.position?.displayName||x.position?.name||'',positionName:x.position?.displayName||x.position?.name||'',place:x.formationPlace??null}));
  if(reportedXI(xi))out[side]={formation:typeof r.formation==='string'?r.formation:null,players:xi};
 }
 return validLineups(out)?out:null;
}
function historical(summary,g,teamId,observedAt,kickoff){
 if(!finite(stamp(observedAt))||!finite(stamp(kickoff))||stamp(observedAt)>=stamp(kickoff)||
    (g.league&&summary?.header?.league?.slug&&g.league!==summary.header.league.slug)||
    !identity(summary,g)||summary.header.competitions[0].status?.type?.completed!==true||stamp(g.date)>=stamp(kickoff)||stamp(g.date)>=stamp(observedAt))return null;
 const st=summary.header.competitions[0].status.type,desc=[st.name,st.description,st.detail,st.shortDetail].filter(Boolean).join(' ');if(/extra.time|after.extra|penalt|shootout|aet|status_final_(et|pk)|\b(?:ET|PK|PSO)\b/i.test(desc)||summary.header.competitions[0].competitors?.some(c=>Number(c.shootoutScore)>0))return null;
 const s=sides(g),side=String(s.away.id)===String(teamId)?'away':String(s.home.id)===String(teamId)?'home':null;if(!side)return null;
 const other=side==='away'?'home':'away',groups=summary.boxscore?.teams||[],team=groups.find(x=>String(x.team?.id)===String(s[side].id)),opp=groups.find(x=>String(x.team?.id)===String(s[other].id));if(!team||!opp||groups.filter(x=>String(x.team?.id)===String(teamId)).length!==1||groups.filter(x=>String(x.team?.id)===String(s[other].id)).length!==1)return null;
 const pair=validatePair(Object.fromEntries(Object.entries(METRICS).map(([k,v])=>[k,stat(team,v)])),Object.fromEntries(Object.entries(METRICS).map(([k,v])=>[k,stat(opp,v)])));return {gameId:String(g.id),date:g.date,stats:pair.own,against:pair.opp,statCoverage:pair.coverage};
}
function aggregate(rows){const by=new Map(),bad=new Set();for(const x of rows||[]){if(!x?.gameId||!x.stats||!x.against)continue;const id=String(x.gameId),old=by.get(id);if(old&&JSON.stringify([old.date,old.stats,old.against])!==JSON.stringify([x.date,x.stats,x.against]))bad.add(id);else if(!old)by.set(id,x)}const clean=[...by].filter(([id])=>!bad.has(id)).map(([,x])=>{const pair=validatePair(x.stats,x.against);return {...x,stats:pair.own,against:pair.opp}});const out={};for(const key of Object.keys(METRICS)){const r=clean.filter(x=>finite(x.stats[key])&&finite(x.against[key]));if(r.length>=3)out[key]={for:r.reduce((n,x)=>n+x.stats[key],0)/r.length,against:r.reduce((n,x)=>n+x.against[key],0)/r.length,n:r.length}}return out}
// Match-specific quote validation, also used when reusing a cached snapshot.
function validMarket(g,m,league,now=Date.now(),maxAge=30*60000){
 const s=sides(g),at=stamp(m?.observedAt),kick=stamp(g?.date),keys=['away','home','draw'];
 if(!s||!finite(at)||!finite(kick)||at>=kick||at>now||now-at>maxAge||String(m.gameId)!==String(g.id)||stamp(m.kickoff)!==kick||m.awayId!==String(s.away.id)||m.homeId!==String(s.home.id)||m.league&&m.league!==league||typeof m.eventTicker!=='string'||!(SERIES[league]||[]).some(t=>m.eventTicker.startsWith(t+'-')&&(!m.seriesTicker||m.seriesTicker===t)))return false;
 const q=m.quotes,p=m.normalized;if(!q||!p||!keys.every(k=>{const v=q[k];return v&&typeof v.ticker==='string'&&v.ticker.startsWith(m.eventTicker+'-')&&[v.bid,v.ask,v.mid,p[k]].every(x=>finite(x)&&x>=0&&x<=1)&&v.ask>=v.bid&&v.ask-v.bid<=.12&&Math.abs(v.mid-(v.bid+v.ask)/2)<1e-8})||new Set(keys.map(k=>q[k].ticker)).size!==3)return false;
 const sum=keys.reduce((n,k)=>n+q[k].mid,0);return sum>=.85&&sum<=1.15&&keys.every(k=>Math.abs(p[k]-q[k].mid/sum)<1e-8);
}
function compare(p,ev){
 const m=p?.soccerIntelligence,q=ev?.market?.normalized;if(!m||!q)return null;
 const model={away:m.awayWin,home:m.homeWin,draw:m.draw};if(!Object.values(model).every(finite)||!['away','home','draw'].every(k=>finite(q[k])))return null;
 const diff=Object.fromEntries(Object.keys(model).map(k=>[k,model[k]-q[k]])),side=m.outcomeSide||Object.keys(model).sort((a,b)=>model[b]-model[a])[0],max=Math.max(...Object.values(diff).map(Math.abs));
 return {model,market:q,diff,side,maxGap:max,material:max>.15};
}
function corroboration(p,ev){const c=compare(p,ev);if(!c?.material)return true;const side=c.side,opp=side==='home'?'away':'home',history=cleanHistory(ev?.history),a=history[side]?.xg,h=history[opp]?.xg;return !!(side!=='draw'&&ev?.lineups?.away?.players?.length===11&&ev?.lineups?.home?.players?.length===11&&a?.n>=3&&h?.n>=3&&(a.for+h.against-h.for-a.against)/2>=.25)}
function validEvidence(g,ev,now=Date.now()){const s=sides(g),at=stamp(ev?.observedAt);return !!(s&&ev&&String(ev.gameId)===String(g.id)&&stamp(ev.kickoff)===stamp(g.date)&&ev.awayId===String(s.away.id)&&ev.homeId===String(s.home.id)&&finite(at)&&at<=now&&at<stamp(g.date))}
function render(g,p,ev){
 if(!validEvidence(g,ev))return '';
 const s=sides(g),c=compare(p,ev),pct=x=>Math.round(100*x)+'%',row=(k,a,b)=>'<div class="v328-row"><strong>'+esc(a)+'</strong><span>'+esc(k)+'</span><strong>'+esc(b)+'</strong></div>';
 const head=t=>'<h3 class="v328-heading">'+esc(t)+'</h3>';
 let market='';if(c){const names={away:s.away.shortDisplayName||s.away.displayName,home:s.home.shortDisplayName||s.home.displayName,draw:'Draw'};
 market='<section class="v328-panel">'+head('Model vs Kalshi')+'<div class="v328-labels"><b>Model</b><span>Outcome</span><b>Market</b></div>'+['away','draw','home'].map(k=>row(names[k],pct(c.model[k]),pct(c.market[k]))).join('')+'<p class="v328-note">'+(c.material?'Major disagreement · '+Math.round(c.maxGap*100)+' percentage points. '+(corroboration(p,ev)?'Evidence check passed.':'Not a qualified top pick without corroboration.'):'Market comparison · independent of model.')+' Quotes '+esc(new Date(ev.market.observedAt).toLocaleString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit',month:'short',day:'numeric'}))+' PT. Model uncalibrated; market midpoints normalized.</p></section>'}
 let hist='';const history=cleanHistory(ev.history),a=history.away,h=history.home,T=root.CurrentscyTacticalComparison||(typeof require==='function'?require('./tactical-comparison.js'):null);
 if(T){const teams={away:s.away.abbreviation||s.away.shortDisplayName||'Away',home:s.home.abbreviation||s.home.shortDisplayName||'Home'},fmt=x=>x.toFixed(1),pct=x=>x.toFixed(1)+'%',r=(k,label,field,mode='high',format=fmt)=>{const av=a[k]?.[field],hv=h[k]?.[field];if(finite(av)&&finite(hv))return T.row(label,av,hv,teams,{mode,format});if(!finite(av)&&!finite(hv))return '';return '<div class="tc-row"><div class="tc-values"><b class="tc-away">'+esc(finite(av)?format(av):'Unavailable')+'</b><span>'+esc(label)+'</span><b class="tc-home">'+esc(finite(hv)?format(hv):'Unavailable')+'</b></div><small class="muted">Insufficient paired evidence for comparison.</small></div>';};
 const attack=[['xg','Shot-quality xG','xG allowed'],['shots','Shots','Shots allowed'],['sot','Shots on target','Shots on target allowed'],['corners','Corners won','Corners conceded'],['counterShots','Counterattack shots','Counterattack shots allowed'],['setPieceXg','Set-piece xG','Set-piece xG allowed']];
 const neutral=[['possession','Possession',pct],['crosses','Crosses',fmt],['offsides','Offsides',fmt],['pressures','Pressures',fmt],['ppda','PPDA',fmt],['tackles','Tackles',fmt],['interceptions','Interceptions',fmt],['clearances','Clearances',fmt],['fouls','Fouls',fmt],['saves','Saves',fmt]];
 hist=T.section('Attacking performance',teams,attack.map(([k,l])=>r(k,l,'for')),'ESPN · recent 3–5 matched games per metric.')+T.section('Defensive performance',teams,attack.map(([k,l,d])=>r(k,d,'against','low')),'Lower values mean fewer chances conceded.')+T.section('Style & activity · no automatic edge',teams,neutral.map(([k,l,v])=>r(k,l,'for','neutral',v)),'Activity counts do not establish which team is better.');
 if(!hist)hist='<section class="v328-panel">'+head('Tactical statistics')+'<p class="v328-note">Unavailable: no verified paired historical tactical measurements. Verified scores and other valid evidence remain available.</p></section>';
 }
 let xi='';if(ev.lineups?.away||ev.lineups?.home){xi='<details class="v328-panel"><summary>Reported starting XI &amp; positions</summary>'+['away','home'].filter(k=>ev.lineups[k]).map(k=>'<p><b>'+esc(s[k].displayName)+' '+esc(ev.lineups[k].formation||'')+'</b></p><p>'+ev.lineups[k].players.map(x=>esc(x.name)+' ('+esc(x.position||'position unreported')+')').join(' · ')+'</p>').join('')+'<small class="muted">Source-reported starters; individual matchup advantage not inferred.</small></details>'}
 let roles='';if(ev.lineups?.away&&ev.lineups?.home){const position=x=>{const v=String(x.position||'').toLowerCase();return /^(f|fw|st|cf|lw|rw|fwd)$|forward|striker/.test(v)?'attack':/^(d|df|cb|lb|rb|def|lwb|rwb)$|defender|back/.test(v)?'defense':/^(m|mf|cm|dm|am|mid|lm|rm)$|midfield/.test(v)?'midfield':null};const names=(side,role)=>ev.lineups[side].players.filter(x=>position(x)===role).map(x=>x.name).join(', ');const pairs=[['Away attack vs home defense',names('away','attack'),names('home','defense')],['Midfield matchup',names('away','midfield'),names('home','midfield')],['Away defense vs home attack',names('away','defense'),names('home','attack')]].filter(x=>x[1]&&x[2]);if(pairs.length)roles='<details class="v328-panel"><summary>Positional matchups</summary>'+pairs.map(x=>'<p><b>'+esc(x[0])+'</b><br>'+esc(x[1])+' vs '+esc(x[2])+'</p>').join('')+'<small class="muted">Position groups, not confirmed individual marking assignments.</small></details>'}
 const t=ev.tactical,validT=t&&String(t.gameId)===String(g.id)&&t.awayId===String(s.away.id)&&t.homeId===String(s.home.id)&&stamp(t.kickoff)===stamp(g.date)&&stamp(t.observedAt)<=stamp(ev.observedAt)&&stamp(t.observedAt)<stamp(g.date);let tactical='';if(validT){const lines=['away','home'].map(k=>{const x=t[k];if(!x)return '';return '<p><b>'+esc(s[k].displayName)+'</b> · '+esc(x.coach?.name||'Coach not verified')+' · '+esc(x.formation||'Formation unreported')+' · '+esc(x.dominantStyle||'Style not established')+' · '+esc(x.n)+' matched historical games</p>'}).join('');const states=['away','home'].map(k=>{const x=t[k]?.gameStates;if(!x||x.all.n<3)return '';return '<p><b>'+esc(s[k].displayName)+' halftime response samples:</b> '+['leading','level','trailing'].map(v=>esc(v)+' '+esc(x[v].n)).join(' · ')+'</p>'}).join('');const interactions=(t.interactions||[]).slice(0,12).map(x=>'<p>'+esc(s[x.side].displayName)+' vs '+esc(x.condition)+' · '+esc(x.metric)+' · '+esc(x.n)+' matched games · attack difference '+esc(x.attackRelative.toFixed(2))+' · defensive concession difference '+esc(x.defenseRelative.toFixed(2))+'</p>').join('');const v=t.environment||{};const field=[v.venueName,v.neutral===true?'Neutral site':null,v.surface,v.weather,v.windSpeed!=null&&v.windUnit?v.windSpeed+' '+v.windUnit+' wind':null].filter(Boolean).join(' · ');tactical='<details class="v328-panel"><summary>Coaching, tactical interactions &amp; field context</summary>'+lines+states+(field?'<p>'+esc(field)+'</p>':'<p>Field conditions not verified.</p>')+(interactions||'<p>Insufficient comparable tactical matchups.</p>')+'<small class="muted">Research-only interactions; not confirmed individual assignments or coaching instructions. No automatic score adjustment.</small></details>';}return market+hist+xi+roles+tactical;
}
const api={SERIES,regulationRules,applyRegistry,sides,marketFor,validMarket,identity,lineup,lineupConflict,validLineups,historical,aggregate,validatePair,cleanHistory,compare,corroboration,validEvidence,render};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySoccerEvidence=api;
})(typeof window!=='undefined'?window:globalThis);
