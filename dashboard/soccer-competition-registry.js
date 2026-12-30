/* Global soccer candidate crosswalk; ESPN slugs require live verification. */
(function(root){'use strict';
const candidates=[{"id":"eng.1","label":"Premier League","aliases":["EPL","English Premier League"]},{"id":"esp.1","label":"La Liga","aliases":["Spanish La Liga"]},{"id":"ita.1","label":"Serie A","aliases":["Italian Serie A"]},{"id":"ger.1","label":"Bundesliga","aliases":["German Bundesliga"]},{"id":"fra.1","label":"Ligue 1","aliases":["French Ligue 1"]},{"id":"uefa.champions","label":"Champions League","aliases":["UEFA Champions League","UCL"]},{"id":"uefa.europa","label":"Europa League","aliases":["UEFA Europa League","UEL"]},{"id":"usa.1","label":"MLS","aliases":["Major League Soccer"]},{"id":"mex.1","label":"Liga MX","aliases":["Mexican Liga MX"]},{"id":"uefa.europa.conf","label":"Conference League","aliases":["UEFA Conference League","UEFA Europa Conference League"]},{"id":"eng.2","label":"EFL Championship","aliases":["English League Championship","English Championship"]},{"id":"eng.3","label":"EFL League One","aliases":["English League One"]},{"id":"eng.4","label":"EFL League Two","aliases":["English League Two"]},{"id":"eng.5","label":"English National League","aliases":["National League"]},{"id":"eng.fa","label":"FA Cup","aliases":["English FA Cup"]},{"id":"eng.league_cup","label":"EFL Cup","aliases":["English League Cup","Carabao Cup"]},{"id":"eng.w.1","label":"English Women's Super League","aliases":["English Womens Super League","Women's Super League","WSL"]},{"id":"esp.2","label":"La Liga 2","aliases":["Spanish Segunda Division","LaLiga 2"]},{"id":"esp.copa_del_rey","label":"Copa del Rey","aliases":["Spanish Copa del Rey"]},{"id":"esp.w.1","label":"Spanish Liga F","aliases":["Liga F"]},{"id":"ita.2","label":"Serie B","aliases":["Italian Serie B"]},{"id":"ita.3","label":"Serie C","aliases":["Italian Serie C"]},{"id":"ita.coppa_italia","label":"Coppa Italia","aliases":["Italian Cup"]},{"id":"ita.super_cup","label":"Italian Super Cup","aliases":["Supercoppa Italiana"]},{"id":"ita.w.1","label":"Serie A Femminile","aliases":["Italian Women's Serie A"]},{"id":"ger.2","label":"Bundesliga 2","aliases":["2. Bundesliga","German 2. Bundesliga"]},{"id":"ger.3","label":"German 3. Liga","aliases":["3. Liga"]},{"id":"ger.dfb_pokal","label":"DFB Pokal","aliases":["German Cup"]},{"id":"ger.w.1","label":"German Women's Bundesliga","aliases":["Frauen-Bundesliga"]},{"id":"fra.2","label":"Ligue 2","aliases":["French Ligue 2"]},{"id":"fra.w.1","label":"French Women's Première Ligue","aliases":["French Women's Premiere Ligue","Division 1 Feminine"]},{"id":"ned.1","label":"Eredivisie","aliases":["Dutch Eredivisie"]},{"id":"ned.2","label":"Eerste Divisie","aliases":["Dutch Eerste Divisie"]},{"id":"ned.3","label":"Tweede Divisie","aliases":["Dutch Tweede Divisie"]},{"id":"ned.cup","label":"KNVB","aliases":["KNVB Cup","Dutch Cup"]},{"id":"por.1","label":"Liga Portugal","aliases":["Portuguese Primeira Liga","Primeira Liga"]},{"id":"por.2","label":"Liga Portugal 2","aliases":["Portuguese Liga Portugal 2"]},{"id":"por.taca.portugal","label":"Taca de Portugal","aliases":["Taça de Portugal"]},{"id":"tur.1","label":"Super Lig","aliases":["Turkish Super Lig","Turkish Süper Lig"]},{"id":"tur.2","label":"TFF 1. Lig","aliases":["Turkish First League"]},{"id":"bel.1","label":"Belgian Pro League","aliases":["Belgian First Division A"]},{"id":"bel.2","label":"Belgium Challenger Pro League","aliases":["Belgian Challenger Pro League"]},{"id":"sco.1","label":"Scottish Premiership","aliases":["Scottish Premier League"]},{"id":"sco.2","label":"Scottish Championship","aliases":[]},{"id":"sco.league_cup","label":"Scottish League Cup","aliases":[]},{"id":"sco.w.1","label":"Scottish Women Premier League","aliases":["Scottish Women's Premier League"]},{"id":"sui.1","label":"Swiss Super League","aliases":[]},{"id":"aut.1","label":"Austrian Bundesliga","aliases":[]},{"id":"gre.1","label":"Greece Super League","aliases":["Greek Super League"]},{"id":"pol.1","label":"Ekstraklasa","aliases":["Polish Ekstraklasa"]},{"id":"nor.1","label":"Eliteserien","aliases":["Norwegian Eliteserien"]},{"id":"den.1","label":"Danish Superliga","aliases":["Danish Super League"]},{"id":"ukr.1","label":"Ukrainian Premier League","aliases":[]},{"id":"srb.1","label":"Serbian SuperLiga","aliases":["Serbian Super League"]},{"id":"rou.1","label":"Romanian Superliga","aliases":["Romanian Liga I"]},{"id":"cze.1","label":"Czech First League","aliases":["Czech Liga"]},{"id":"isr.1","label":"Israeli Premier League","aliases":[]},{"id":"isr.2","label":"Liga Leumit","aliases":[]},{"id":"hun.1","label":"Hungarian NB I","aliases":["Hungarian First League"]},{"id":"svk.1","label":"Slovakia Niké liga","aliases":["Slovak Super Liga"]},{"id":"cro.1","label":"Croatia HNL","aliases":["Croatian HNL"]},{"id":"uefa.euro","label":"Euros","aliases":["European Championship","UEFA European Championship","UEFA Euro"]},{"id":"uefa.nations","label":"UEFA Nations League","aliases":[]},{"id":"mex.w.1","label":"Liga MX Women","aliases":["Liga MX Femenil"]},{"id":"usa.ncaa.m.1","label":"NCAA Men's Soccer","aliases":["NCAA Mens Soccer"]},{"id":"usa.ncaa.w.1","label":"NCAA Women's Soccer","aliases":[]},{"id":"concacaf.nations.league","label":"CONCACAF Nations League","aliases":[]},{"id":"concacaf.gold","label":"CONCACAF Gold Cup","aliases":[]},{"id":"bra.1","label":"Brasileirão","aliases":["Brazilian Serie A","Brazil Serie A","Campeonato Brasileiro Serie A"]},{"id":"arg.1","label":"Argentina Primera Division","aliases":["Argentine Primera Division"]},{"id":"arg.2","label":"Argentine Nacional B","aliases":["Argentina Primera Nacional"]},{"id":"col.1","label":"Colombian Liga DIMAYOR","aliases":["Colombia Primera A","Colombian Primera A"]},{"id":"bol.1","label":"Bolivia Premier Division","aliases":["Bolivian Primera Division"]},{"id":"ecu.1","label":"Ecuador LigaPro","aliases":["Ecuadorian Serie A"]},{"id":"ven.1","label":"Venezuela Liga FUTVE","aliases":["Venezuelan Primera Division"]},{"id":"per.1","label":"Peru Liga 1","aliases":["Peruvian Primera Division"]},{"id":"conmebol.america","label":"Copa America","aliases":["Copa América"]},{"id":"conmebol.libertadores","label":"Copa Libertadores","aliases":["CONMEBOL Libertadores"]},{"id":"conmebol.sudamericana","label":"Copa Sudamericana","aliases":["CONMEBOL Sudamericana"]},{"id":"ksa.1","label":"Saudi Pro League","aliases":["Saudi Professional League"]},{"id":"ind.1","label":"Indian Super League","aliases":[]},{"id":"idn.1","label":"Indonesia Super League","aliases":["Indonesian Liga 1"]},{"id":"jpn.1","label":"Japan J1 League","aliases":["Japanese J1 League","J1 League"]},{"id":"jpn.2","label":"Japan J2 League","aliases":["Japanese J2 League","J2 League"]},{"id":"aus.1","label":"Australia A League","aliases":["Australian A-League","A-League Men"]},{"id":"aus.w.1","label":"Australia A League Women","aliases":["Australian A-League Women","A-League Women"]},{"id":"tha.1","label":"Thai League 1","aliases":["Thailand League 1"]},{"id":"mas.1","label":"Malaysia Super League","aliases":[]},{"id":"vie.1","label":"Vietnam V-League 1","aliases":["V.League 1"]},{"id":"uae.1","label":"UAE Pro League","aliases":["United Arab Emirates Pro League"]},{"id":"afc.asian.cup","label":"AFC Asian Cup","aliases":["Asian Cup"]},{"id":"rsa.1","label":"South African Premiership","aliases":["South African Premier Division"]},{"id":"egy.1","label":"Egyptian Premier League","aliases":[]},{"id":"mar.1","label":"Morocco Botola Pro","aliases":["Moroccan Botola Pro"]},{"id":"caf.nations","label":"AFCON","aliases":["Africa Cup of Nations","African Cup of Nations"]},{"id":"fifa.friendly","label":"International Friendlies","aliases":["Intl Friendlies","International Friendly"]},{"id":"fifa.world","label":"FIFA World Cup","aliases":["World Cup"]},{"id":"fifa.wwc","label":"FIFA Women's World Cup","aliases":["FIFA World Cup (W)","Women's World Cup"]},{"id":"fifa.intercontinental_cup","label":"FIFA Intercontinental Cup","aliases":[]},{"id":"fifa.cwc","label":"Club World Cup","aliases":["FIFA Club World Cup"]}];
// Additional catalog candidates; none is enabled until both providers verify it.
for(const x of [
 {id:'uefa.wchampions',label:"Women's Champions League",aliases:["UEFA Women's Champions League","Champions League Womens","Women's UEFA Champions League"]},
 {id:'fra.coupe_de_france',label:'Coupe de France',aliases:['French Coupe de France','French Cup']},
 {id:'ned.w.1',label:'Eredivisie Vrouwen',aliases:["Dutch Women's Eredivisie","Vrouwen Eredivisie"]},
 {id:'kor.1',label:'K League 1',aliases:['Korean K League 1','South Korean K League 1']},
 {id:'bra.copa_do_brazil',label:'Copa do Brasil',aliases:['Brazilian Cup','Brazil Copa do Brasil']},
 {id:'chn.2',label:'China League One',aliases:['Chinese League One']},
 {id:'usa.nwsl',label:'NWSL',aliases:["National Women's Soccer League","National Womens Soccer League"]}
])if(!candidates.some(c=>c.id===x.id))candidates.push(x);
// Provider naming variants observed in the public Kalshi catalog.
// Keep an exact competition identity; never map generic FIFA/prop titles.
const catalogAliases={
 'kor.1':['Korea K League'],'eng.w.1':["England Women's Super League"],'gre.1':['Super League Greece'],'bra.1':['Brasileiro Serie A'],'jpn.1':['Japan J League'],'col.1':['Liga DIMAYOR'],'afc.asian.cup':['AFC Asia Cup'],'fifa.cwc':['Club World Club'],'fifa.intercontinental_cup':['Intercontinental Cup'],'ita.super_cup':['Italy Super Cup'],'chn.2':['China League 1']
};
for(const c of candidates)if(catalogAliases[c.id])c.aliases=[...new Set([...c.aliases,...catalogAliases[c.id]])];
for(const c of [
 {id:'kor.2',label:'K League 2',aliases:['Korea K-League 2']},
 {id:'bra.2',label:'Brazilian Serie B',aliases:['Brasileiro Serie B']},
 {id:'bra.3',label:'Brazilian Serie C',aliases:['Brasileiro Serie C']},
 {id:'swe.1',label:'Allsvenskan',aliases:['Swedish Allsvenskan']},
 {id:'swe.2',label:'Superettan',aliases:['Sweden Superettan']},
 {id:'chn.1',label:'Chinese Super League',aliases:['China Super League']},
 {id:'usa.usl.1',label:'USL Championship',aliases:['United Soccer League Championship']},
 {id:'usa.open',label:'US Open Cup',aliases:['U.S. Open Cup','Lamar Hunt U.S. Open Cup']},
 {id:'concacaf.champions',label:'CONCACAF Champions Cup',aliases:['CONCACAF Champions League']},
 {id:'esp.super_cup',label:'Spanish Super Cup',aliases:['Spain Super Cup','Spanish Supercopa']},
 {id:'sco.tennents',label:'Scottish Cup',aliases:['Scottish FA Cup']}
])if(!candidates.some(x=>x.id===c.id))candidates.push(c);
function winnerSeries(t){return /^KX[A-Z0-9]+(?:GAME|MATCH)$/.test(String(t||''))}
const legacy=["eng.1","esp.1","ita.1","ger.1","fra.1","uefa.champions","uefa.europa","usa.1","mex.1"];
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases=r=>new Set([r.label,...r.aliases].map(norm));
function candidatePool(providerCandidates=[]){
 const pool=new Map(candidates.map(c=>[c.id,{...c,aliases:[...c.aliases]}]));
 for(const r of providerCandidates||[]){
  if(!/^[a-z0-9]+(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)+$/.test(r?.id||'')||typeof r.label!=='string'||!r.label.trim())continue;
  const old=pool.get(r.id),names=[r.label,...(Array.isArray(r.aliases)?r.aliases:[])].filter(x=>typeof x==='string'&&x.trim());
  if(old)old.aliases=[...new Set([...old.aliases,...names])];else pool.set(r.id,{id:r.id,label:r.label,aliases:[...new Set(names)]});
 }
 return [...pool.values()];
}
function crosswalk(series,providerCandidates=[]){
 const pool=candidatePool(providerCandidates);
 const mapped={},unmapped=[];
 for(const s of series||[]){
  if(!Array.isArray(s.tags)||!s.tags.some(t=>/^(soccer|football \(soccer\))$/i.test(t)))continue;
  const title=String(s.title||'').trim();if(!/\b(?:game|match)(?: winner)?$/i.test(title)||!winnerSeries(s.ticker))continue;
  const name=title.replace(/\s+(?:game|match)(?: winner)?$/i,'');
  const matches=pool.filter(r=>aliases(r).has(norm(name)));
  if(matches.length!==1){unmapped.push({ticker:s.ticker,title:s.title});continue}
  (mapped[matches[0].id]??=[]).push(s.ticker);
 }
 for(const id of Object.keys(mapped))mapped[id]=[...new Set(mapped[id])];
 return {mapped,unmapped};
}
// Display policy only; catalog verification, predictions and historical
// settlements must not depend on these presentation windows.
// High-profile domestic/continental/international competitions have seven
// days of advance visibility. All other (including newly discovered)
// competitions default to two days until explicitly reclassified.
const major=new Set([...legacy,'eng.2','eng.fa','eng.league_cup','esp.copa_del_rey','ita.coppa_italia','ger.dfb_pokal','fra.coupe_de_france','uefa.europa.conf','ned.1','por.1','sco.1','tur.1','bel.1','bra.1','arg.1','ksa.1','conmebol.libertadores','conmebol.sudamericana','conmebol.america','concacaf.champions','concacaf.gold','uefa.euro','uefa.nations','fifa.world','fifa.wwc','fifa.cwc','uefa.wchampions','eng.w.1','usa.nwsl','mex.w.1','caf.nations','afc.asian.cup']);
const DAY=86400000;
function visibilityDays(league){return major.has(league)?7:2}
function visibleFixture(e,now=Date.now()){
 const g=e?.game,league=e?.league,t=Date.parse(e?.date||g?.date),status=String(g?.status||''),state=String(g?.statusState||'').toLowerCase();
 if(typeof league!=='string'||!league||!g||!Number.isFinite(now)||!Number.isFinite(t)||Date.parse(g.date)!==t||g.completed===true||state==='post'||/final|complete|cancel|postpon|abandon|suspend|forfeit|walkover/i.test(status))return false;
 if(t<now)return now-t<DAY&&(state==='in'||/in progress|half.?time|^live$|extra time|penalt/i.test(status));
 return t<=now+visibilityDays(league)*DAY;
}
function visibleLeagueIds(rows,now=Date.now()){
 return [...new Set((rows||[]).filter(e=>visibleFixture(e,now)).map(e=>e.league))];
}
function validSnapshot(x,now=Date.now()){
 const t=Date.parse(x?.observedAt);
 return x?.schemaVersion===1&&Number.isFinite(t)&&t<=now&&now-t<24*3600000&&Array.isArray(x.competitions)&&x.competitions.every(r=>/^[a-z0-9]+(?:\.[a-z0-9]+(?:_[a-z0-9]+)*)+$/.test(r.id)&&typeof r.label==='string'&&Array.isArray(r.series)&&r.series.every(t=>/^KX[A-Z0-9]+$/.test(t))&&Array.isArray(r.games)&&r.games.every(e=>e.league===r.id&&e.game&&String(e.id)===String(e.game.id)&&e.date===e.game.date&&Number.isFinite(Date.parse(e.date))));
}
const api={candidates,legacy,norm,candidatePool,crosswalk,winnerSeries,validSnapshot,visibilityDays,visibleFixture,visibleLeagueIds};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CurrentscySoccerRegistry=api;
})(typeof window!=='undefined'?window:globalThis);
