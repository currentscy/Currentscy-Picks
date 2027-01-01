const test=require('node:test'),assert=require('node:assert/strict');
const F=require('../dashboard/money-flow.js'), {sportsOnly}=require('../dashboard/market-access.js');
const now=1797950000,start=now+3600,stamp=t=>new Date(t*1000).toISOString();
const game={id:'123',date:stamp(start),statusState:'pre',competitors:[{homeAway:'away',team:{id:'1',displayName:'Away Team'}},{homeAway:'home',team:{id:'2',displayName:'Home Team'}}]};
const spread={favorite:'home',sides:[{side:'away',money:44,tickets:53,line:3.5},{side:'home',money:56,tickets:47,line:-3.5}]};
const data={version:1,generatedAt:now,leagues:{nfl:{status:'connected',type:'splits',games:[{start,asOf:now-20,names:{away:'Away Team',home:'Home Team'},ids:{away:'espn.nfl:1',home:'espn.nfl:2'},offers:{spread}}]}}};
test('exact fixture and scope match, after existing sports-only filter',()=>{let m=F.match(sportsOnly(data),game,'nfl',now);assert.equal(m.offers.spread.favorite,'home');assert.equal(m.offers.spread.sides[1].money,56);assert.equal(F.match(data,game,'nba',now),null);assert.equal(F.match(data,{...game,date:stamp(start+1)},'nfl',now),null);});
test('no mismatched, poststart or stale observations',()=>{const wrong=structuredClone(game);wrong.competitors[1].team.id='3';assert.equal(F.match(data,wrong,'nfl',now),null);assert.equal(F.match(data,{...game,completed:true},'nfl',now),null);assert.equal(F.match(data,game,'nfl',start),null);let stale=structuredClone(data);stale.leagues.nfl.games[0].asOf=now-7201;assert.equal(F.match(stale,game,'nfl',now),null);let dup=structuredClone(data);dup.leagues.nfl.games.push(dup.leagues.nfl.games[0]);assert.equal(F.match(dup,game,'nfl',now),null);});
test('malformed split or line stays absent',()=>{let o=structuredClone(spread);o.sides[0].money=90;assert.equal(F.verifyOffer(o,'spread','nfl','splits'),null);o=structuredClone(spread);o.sides[0].line=1;assert.equal(F.verifyOffer(o,'spread','nfl','splits'),null);assert.equal(F.verifyOffer(spread,'spread','tennis','odds-only'),null);});
test('soccer draw is required and scope preserved',()=>{const sides=['away','home','draw'].map((s,i)=>({side:s,money:[30,40,30][i],tickets:[20,45,35][i],line:null}));assert.equal(F.verifyOffer({favorite:'home',sides},'moneyline','soccer:eng.1','splits').sides.length,3);assert.equal(F.verifyOffer({favorite:'home',sides:sides.slice(0,2)},'moneyline','soccer:eng.1','splits'),null);assert.equal(F.scopeFor('soccer','soccer:all',{sourcePath:'soccer:wrong'}),null);assert.equal(F.scopeFor('soccer','soccer:all',{sourcePath:'soccer/eng.1'}),'soccer:eng.1');});
test('schedule fallback is read-only, labeled and contains no guessed money share',()=>{const g={...game,sportsbookObservedAt:stamp(now-60),sportsbookOdds:[{provider:{name:'DraftKings'},awayTeamOdds:{moneyLine:125,spread:3.5},homeTeamOdds:{moneyLine:-145,spread:-3.5},overUnder:44.5}]};const q=F.fallback(g,'nfl',now);assert.equal(q.offers.moneyline.favorite,'home');assert.equal(q.offers.spread.sides[0].money,null);assert.equal(q.source,'DraftKings via schedule');assert.equal(F.fallback({...g,sportsbookObservedAt:stamp(now-200)},'nfl',now),null);g.sportsbookOdds[0].provider.name='Unknown';assert.equal(F.fallback(g,'nfl',now),null);});
test('new display has no prediction/learning writes or secret',()=>{let s=require('fs').readFileSync(require('path').join(__dirname,'../dashboard/money-flow.js'),'utf8');assert.doesNotMatch(s,/PROPLINE_API_KEY|api\.prop-line\.com|localStorage|predictionCache|sendBeacon|method:\s*['"]POST/);});

test('NBA tipoff and NHL puck drop allow only a bounded verified team-pair offset',()=>{
 const nba=structuredClone(data);nba.leagues.nba=nba.leagues.nfl;delete nba.leagues.nfl;
 const r=nba.leagues.nba.games[0];r.start+=600;r.ids={home:null,away:null};
 assert.equal(F.match(nba,game,'nba',now).offers.spread.favorite,'home');
 r.start=start+901;assert.equal(F.match(nba,game,'nba',now),null);
 r.start=start+600;let wrong=structuredClone(game);wrong.competitors[1].team.displayName='Other Team';
 assert.equal(F.match(nba,wrong,'nba',now),null);
 let nhl=structuredClone(nba);nhl.leagues.nhl=nhl.leagues.nba;delete nhl.leagues.nba;
 const h=nhl.leagues.nhl.games[0];h.names={away:'St. Louis',home:'Tampa Bay'};
 const fixture={...game,competitors:[{homeAway:'away',team:{displayName:'St. Louis Blues',location:'St. Louis'}},{homeAway:'home',team:{displayName:'Tampa Bay Lightning',location:'Tampa Bay'}}]};
 assert.equal(F.match(nhl,fixture,'nhl',now).offers.spread.favorite,'home');
 h.names.home='New York';fixture.competitors[1].team={displayName:'New York Rangers',location:'New York'};
 assert.equal(F.match(nhl,fixture,'nhl',now),null);
 h.names.home='New York Rangers';assert.ok(F.match(nhl,fixture,'nhl',now));
 nhl.leagues.nhl.games.push({...h,start:start+300});assert.equal(F.match(nhl,fixture,'nhl',now),null);
});

test('NBA abbreviated provider names match both complete club identities, never the wrong city or side',()=>{
 const nba=structuredClone(data);nba.leagues.nba=nba.leagues.nfl;delete nba.leagues.nfl;
 const r=nba.leagues.nba.games[0];r.start+=600;r.ids={home:null,away:null};
 const clubs=[
   ['PHI','Philadelphia','76ers','PHI 76ers'],['LAL','Los Angeles','Lakers','LA Lakers'],
   ['DEN','Denver','Nuggets','DEN Nuggets'],['GSW','Golden State','Warriors','GS Warriors'],
   ['OKC','Oklahoma City','Thunder','OKC Thunder'],['MIN','Minnesota','Timberwolves','MIN Timberwolves'],
   ['MIA','Miami','Heat','MIA Heat'],['BOS','Boston','Celtics','BOS Celtics']
 ];
 const fixture=structuredClone(game);
 for(let i=0;i<clubs.length;i+=2){
  for(const [j,side] of ['away','home'].entries()){
   const [abbreviation,location,name,provider]=clubs[i+j];r.names[side]=provider;
   fixture.competitors[j].team={id:String(j+1),location,name,abbreviation,displayName:location+' '+name};
  }
  assert.ok(F.match(nba,fixture,'nba',now));
  const names=r.names;
  for(const wrong of [{...names,away:'ZZ '+clubs[i][2]},{...names,home:'LA Clippers'},
   {...names,home:'Los Angeles'},{home:names.away,away:names.home}]){
    r.names=wrong;assert.equal(F.match(nba,fixture,'nba',now),null);
  }
  r.names=names;r.ids.away='espn.nba:999';assert.equal(F.match(nba,fixture,'nba',now),null);
  r.ids.away=null;assert.equal(F.match(nba,fixture,'nba',start),null);
 }
});
function displayHarness(feed) {
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 let calls=0;
 class Node {
  constructor(tag){this.tag=tag;this.className='';this.children=[];this.textContent='';this.style={};this.attrs={};this.isConnected=true;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(k,v){this.attrs[k]=v;}
 }
 const mod={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dashboard/money-flow.js'),'utf8'),{
  module:mod,Date:class extends Date{static now(){return now*1000;}},
  document:{createElement:tag=>new Node(tag)},
  fetch:async()=>{calls++;return {ok:true,json:async()=>feed}},setTimeout:()=>{}
 });
 function view(isGame=true){const nodes=[],target={after:n=>nodes.push(n)};
  return {nodes,querySelector:s=>s==='.money-flow'?nodes[0]||null:isGame&&s==='.game-layout .score-card'?target:null};}
 function walk(n){return [n,...n.children.flatMap(walk)];}
 return {api:mod.exports,view,walk,calls:()=>calls};
}
test('money-flow is not mounted or fetched for a sport list',async()=>{
 const h=displayHarness(data),v=h.view(false);
 h.api.mount(v,'nfl',null,'nfl');
 h.api.mount(v,'nfl',game,'nfl'); // a fixture alone cannot attach to a sport list
 await new Promise(setImmediate);
 assert.equal(v.nodes.length,0);assert.equal(h.calls(),0);
});
test('selected fixture renders only its own market chart and available tabs',async()=>{
 const feed=structuredClone(data),second={...structuredClone(game),id:'456',date:stamp(start+7200)};
 second.competitors[0].team={id:'3',displayName:'Other Away'};
 second.competitors[1].team={id:'4',displayName:'Other Home'};
 feed.leagues.nfl.games.push({start:start+7200,asOf:now-20,names:{away:'Other Away',home:'Other Home'},ids:{away:'espn.nfl:3',home:'espn.nfl:4'},offers:{spread:{favorite:'away',sides:[{side:'away',money:78,tickets:70,line:-5},{side:'home',money:22,tickets:30,line:5}]}}});
 const h=displayHarness(feed),first=h.view();
 h.api.mount(first,'nfl',game,'nfl');h.api.mount(first,'nfl',game,'nfl');
 await new Promise(setImmediate);
 assert.equal(first.nodes.length,1);
 let out=h.walk(first.nodes[0]);
 assert.equal(out.filter(x=>x.className==='mf-card').length,1);
 assert.ok(out.some(x=>x.textContent==='56%'));assert.ok(!out.some(x=>x.textContent==='78%'));
 assert.ok(out.find(x=>x.tag==='button'&&x.textContent==='Moneyline').disabled);
 assert.ok(!out.some(x=>/Show more matchups/.test(x.textContent)));
 first.nodes[0].isConnected=false;
 const next=h.view();h.api.mount(next,'nfl',second,'nfl');await new Promise(setImmediate);
 out=h.walk(next.nodes[0]);assert.equal(out.filter(x=>x.className==='mf-card').length,1);
 assert.ok(out.some(x=>x.textContent==='78%'));assert.ok(!out.some(x=>x.textContent==='56%'));
 assert.equal(h.calls(),1); // reuse the same display snapshot, independently reconcile each game
});
test('selected game without a verified reading shows only a compact status',async()=>{
 const h=displayHarness({version:1,generatedAt:now,leagues:{}}),v=h.view();
 h.api.mount(v,'nfl',game,'nfl');await new Promise(setImmediate);
 const out=h.walk(v.nodes[0]);assert.ok(out.some(x=>x.textContent==='No verified pregame market reading.'));
 assert.equal(out.filter(x=>x.tag==='button').length,0);assert.equal(out.filter(x=>x.className==='mf-card').length,0);
});
test('website calls the shared card only from selected game Prediction',()=>{
 const html=require('fs').readFileSync(require('path').join(__dirname,'../index.html'),'utf8');
 const section=html.slice(html.indexOf("safeUI('money flow'"),html.indexOf("safeUI('market'",html.indexOf("safeUI('money flow'")));
 assert.match(section,/if\(state\.page!=='game'\|\|state\.tab!=='Prediction'\)return;/);
 assert.match(section,/\.find\(g=>String\(g\.id\)===String\(state\.game\)\)/);
 assert.match(section,/mount\(view,sport,game,/);assert.doesNotMatch(section,/state\.page==='sport'|cachedGames|flatMap/);
});
test('unavailable, empty and stale have distinct states with no invented values',()=>{
 assert.match(F.missing(null,'nfl',now),/temporarily unavailable/);
 assert.match(F.missing({generatedAt:now,leagues:{nfl:{status:'empty'}}},'nfl',now),/No pregame/);
 assert.match(F.missing({...data,generatedAt:now-7200},'nfl',now),/two hours/);
 const bad=structuredClone(data);
 bad.leagues.nfl.games[0].ids.away={id:'espn.nfl:1'};
 assert.equal(F.match(bad,game,'nfl',now),null);
 assert.equal(F.match(data,{...game,competitors:[null,null]},'nfl',now),null);
});
test('odds alone show a labeled schedule fallback without empty money and ticket columns',async()=>{
 const g={...game,sportsbookObservedAt:stamp(now-30),sportsbookOdds:[{provider:{name:'DraftKings'},overUnder:56.5}]};
 const h=displayHarness(null),v=h.view();h.api.mount(v,'nfl',g,'nfl');
 await new Promise(setImmediate);
 const out=h.walk(v.nodes[0]);assert.ok(out.some(x=>x.textContent==='Total: 56.5'));
 assert.ok(out.some(x=>/splits unavailable/.test(x.textContent)));
 assert.ok(!out.some(x=>x.className==='mf-table'));
});
test('a failed release request is shared and does not repeat for each view',async()=>{
 const h=displayHarness(null);
 for(const v of [h.view(),h.view()]){
  h.api.mount(v,'nfl',game,'nfl');
  await new Promise(setImmediate);
  assert.ok(h.walk(v.nodes[0]).some(x=>/temporarily unavailable/.test(x.textContent)));
 }
 assert.equal(h.calls(),1);
});

const I=require('../dashboard/market-intelligence.js'),R=require('./market-release.cjs');
const splits=(line=-3.5,tickets=78,money=45)=>({favorite:line===0?null:line<0?'away':'home',sides:[
 {side:'away',line,tickets,money},{side:'home',line:-line,tickets:100-tickets,money:100-money}]});
const sample=(offer,t=now,kind='spread',fixture='123',scope='test',kick=start)=>I.observe(scope,fixture,kind,offer,t-10,t,kick);
const baseline=sample(splits(),now-3600),latest=sample(splits(-2.5));
const release=(t,o=splits())=>{
 const f=structuredClone(data),r=f.leagues.nfl.games[0];f.generatedAt=t;r.capturedAt=t;r.asOf=t-10;r.offers.spread=o;return f;
};
test('78% tickets against 45% handle, -3.5 to -2.5 flags the minority side only after a verified move',()=>{
 const s=I.analyze(baseline,latest);
 assert.equal(s.bets,'away');assert.equal(s.handle,'home');assert.equal(s.bigger,'home');
 assert.equal(s.possible,true);assert.equal(s.toward,'home');assert.equal(s.reverse,true);assert.deepEqual(s.crossed,[-3]);
 assert.equal(I.analyze(null,latest).possible,false);
 assert.equal(I.analyze(baseline,sample(splits(-4.5))).possible,false);
 assert.equal(I.analyze(baseline,sample(splits(-2.5,55,48))).possible,false);
 assert.equal(I.analyze(baseline,sample(splits(-2.5,50,40))).reverse,false);
 assert.equal(I.analyze(baseline,sample(splits(-2.5,15,70))).reverse,false);
 assert.equal(I.analyze(baseline,sample(splits(-3))).crossed.length,0);
 assert.equal(I.analyze(sample(splits(-7.5),now-300),sample(splits(-6.5))).crossed[0],-7);
 assert.equal(I.analyze(null,sample(splits(-3.5,100,35))).bigger,null);
});
test('no change attributed across book, matchup, time, market, scope or orientation boundaries',()=>{
 for(const edit of [{start:start+1},{source:'elsewhere'},{scope:'other'},{fixture:'other'},{kind:'total'},{capturedAt:now},{asOf:now+1}]){
  assert.equal(I.analyze({...baseline,...edit},latest).basis,'unknown');
 }
 assert.equal(sample(splits(),start),null);
 assert.equal(I.analyze(latest,baseline).possible,false);
 assert.equal(I.observe('test','game','spread',splits(),now-7200,now,start),null);
 assert.equal(I.observe('test','game','spread',splits(),now+1,now,start),null);
 const invalid=splits();invalid.sides[0].money='45';assert.equal(sample(invalid),null);
 assert.equal(sample({...splits(),sides:[null,null]}),null);
 assert.equal(sample({...splits(),sides:[...splits().sides,splits().sides[0]]}),null);
 const early=start-86400;
 assert.ok(I.analyze(sample(splits(),early-60),sample(splits(-2.5),early)).early);
});
test('total, moneyline price, same-line price and tie handling',()=>{
 const total=n=>({sides:[{side:'over',line:n,money:62,tickets:28},{side:'under',line:n,money:38,tickets:72}]});
 const up=I.analyze(sample(total(44),now-600,'total'),sample(total(45),now,'total'));
 assert.equal(up.toward,'over');assert.equal(up.possible,true);assert.deepEqual(up.crossed,[]);
 assert.equal(I.analyze(sample(total(45),now-600,'total'),sample(total(44),now,'total')).toward,'under');
 const price=(p,ml)=>({...splits(),sides:splits().sides.map(x=>({...x,line:ml?null:x.line})),weights:{away:p,home:1.04-p}});
 for(const kind of ['moneyline','spread']){
  const obs=(v,t)=>sample(price(v,kind==='moneyline'),t,kind);
  const r=I.analyze(obs(.54,now-300),obs(.49,now));assert.equal(r.toward,'home');assert.equal(r.basis,'price');assert.equal(r.possible,true);
  assert.equal(I.analyze(obs(.54,now-300),obs(.535,now)).toward,null);
 }
 const odds=price(.6,true);delete odds.weights;
 assert.equal(I.analyze(sample(odds,now-60,'moneyline'),sample(odds,now,'moneyline')).basis,'unknown');
});
test('rapid movement requires distinct aligned sources with a bounded time window',()=>{
 const steps=['a','b','c'].map((book,i)=>({scope:'test',fixture:'g',kind:'spread',book,toward:'away',basis:'line',from:now+i,to:now+30+i,start}));
 assert.equal(I.steam(steps).books,3);
 for(const bad of [{book:'a'},{book:' A '},{book:'  '},{scope:1},{toward:'home'},{kind:'total'},{from:now-400},{to:start},{fixture:'z'}])assert.equal(I.steam([...steps.slice(0,2),{...steps[2],...bad}]),null);
 assert.equal(I.steam(steps.slice(0,2)),null);
});
test('two releases and a final retain a directional review, with no bulk public snapshot history',async()=>{
 const one=await R.build(release(now-3600),null);
 const two=await R.build(release(now,splits(-2.5)),one.index,async()=>[...one.cards.values()][0]);
 const empty=release(start+3600);empty.leagues.nfl.games=[];empty.leagues.nfl.status='empty';
 const three=await R.build(empty,two.index);
 assert.equal(three.cards.size,0);assert.equal(three.index.reviews.length,1);
 const archived=F.review(three.index,{...game,completed:true,statusState:'post'},'nfl',start+5000);
 assert.equal(archived.spread.possible,true);assert.equal(archived.spread.bets,'away');
 assert.equal(F.review(three.index,{...game,statusName:'CANCELED'},'nfl',start+5000),null);
 assert.equal(F.review(three.index,{...game,date:stamp(start+1)},'nfl',start+5000),null);
 assert.equal(F.review(three.index,game,'nba',start+5000),null);
 assert.equal(F.review(three.index,game,'nfl',start+15*86400),null);
 assert.equal(F.review(two.index,game,'nfl',now),null);
 assert.doesNotMatch(JSON.stringify(three.index),/"(tickets|money|weights|shares|price|line|event_id|offers|api_key)"\s*:/);
 const later=await R.build({...empty,generatedAt:start+15*86400},three.index);assert.deepEqual(later.index.reviews,[]);
 const duplicate=structuredClone(three.index);duplicate.reviews.push(three.index.reviews[0]);
 assert.equal(F.review(duplicate,game,'nfl',start+5000),null);
});
test('per-match card pinned to the display index, local sample excludes provider data and survives only the correct game',async()=>{
 const one=await R.build(release(now-3600),null);
 const two=await R.build(release(now,splits(-2.5)),one.index,async()=>[...one.cards.values()][0]);
 const card=[...two.cards.values()][0],old=global.fetch;
 let calls=0;
 global.fetch=async url=>{calls++;assert.match(url,/^\.\/market-cards\/[a-f0-9]{32}\.json\?at=\d+$/);return Response.json(card)};
 try{
  const feed=await F.hydrate(two.index,game,'nfl',now);
  const q=F.match(feed,game,'nfl',now);
  assert.equal(q.signals.spread.possible,true);assert.equal(q.signals.spread.firstLine,-3.5);
  assert.equal(F.match(feed,game,'nfl',start),null);
  const local={...q,source:I.SOURCE,raw:'sensitive',savedAt:now,key:F.localKey(game,'nfl')};
  const clean=F.cleanSample(local,game,'nfl',start+90);assert.equal(clean.offers.spread.sides[0].tickets,78);
  assert.equal(clean.raw,undefined);
  for(const bad of [{savedAt:start},{asOf:now+1},{source:'unknown'},{key:'wrong'}])assert.equal(F.cleanSample({...local,...bad},game,'nfl',start+60),null);
  assert.equal(F.cleanSample(local,{...game,id:'other'},'nfl',start+60),null);
  assert.equal(F.cleanSample(local,game,'nfl',start+91*86400),null);
  assert.equal(await F.hydrate(two.index,game,'nfl',start),two.index);
  const injection=structuredClone(two.index);injection.leagues.nfl.games[0].card='../private';
  assert.equal(await F.hydrate(injection,game,'nfl',now),null);assert.equal(calls,1);
 }finally{global.fetch=old}
});
test('missing earlier data, mismatched events and partial offers never invent a move',async()=>{
 const one=await R.build(release(now-3600),null),old=[...one.cards.values()][0];
 for(const read of [async()=>{throw Error('offline')},async()=>({...old,scope:'nba'}),async()=>({...old,start:old.start+1})]){
  const two=await R.build(release(now,splits(-2.5)),one.index,read);
  assert.equal(two.index.reviews[0].summary.spread.possible,false);
 }
 const missing=release(now);missing.leagues.nfl.games=[];
 const stale=await R.build(missing,one.index);assert.deepEqual(stale.index.reviews,one.index.reviews);
});
test('signals and exact splits never enter learning, and cannot change sports-only card selection',()=>{
 const access=require('../dashboard/market-access.js'),P=require('../dashboard/matchup-parlays.js'),W=require('../dashboard/weekly-picks.js');
 const player={gameId:'g',playerId:'p',teamId:'a',metric:'recYds',threshold:50,hit:9,sample:10,recentHit:5,recentSample:5,score:.8,role:'WR1',position:'WR',matchupInputs:{values:[70,70,70,70,70,70,70,70,70,30],workloads:Array(10).fill(8),opponentAllowed:150,opponentBaseline:140,opponentGames:10,margin:0,available:true}};
 const original=structuredClone(player),run=()=>P.rank({sport:'nfl',gameId:'g',candidates:[player],conservativePolicy:true,qualityGate:true,dynamicPolicy:true});
 const initial=run(),before=W.selectNFLWeekly([game],{123:{rankScore:.8}},now*1000);
 const signal=I.analyze(baseline,latest),row={kind:'matchup',score:8};
 assert.deepEqual(access.learningRows([row,signal,I.review(signal,'spread','test',start),{...row,marketIntelligence:signal},baseline,{forecast:baseline},{displayPolicy:'flow-v1',reviews:[signal]}]),[row]);
 assert.deepEqual(access.sportsOnly({score:8,publicMoney:66,sharpMoney:75,flowSignals:signal,quote:null}),{score:8,quote:null});
 assert.equal(access.prohibited('https://api.prop-line.com/v1/sports', 'https://example.org'),true);
 assert.ok(initial.legs.length);assert.deepEqual(run(),initial);assert.deepEqual(player,original);
 assert.deepEqual(W.selectNFLWeekly([game],{123:{rankScore:.8}},now*1000),before);
});

test('relative average stake is estimated for two complete sides only',()=>{
 assert.equal(I.relativeSize(splits().sides,'home'),4.3);
 assert.equal(I.relativeSize(splits(-3.5,100,45).sides,'home'),null);
 assert.equal(I.relativeSize(splits(-3.5,78,0).sides,'home'),null);
 assert.equal(I.relativeSize([...splits().sides,{side:'draw'}],'home'),null);
});

const mobile=require('./market-browser.cjs');
test('375px browser saves and reopens exact pregame splits, then shows only directional review without a local record',
 {skip:!mobile.chrome&&'Google Chrome unavailable on this machine'},async()=>{
  const one=await published(snapshot(now-3600,-3.5,booksAt(-3.5)));
  const two=await published(snapshot(now,-2.5,booksAt(-2.5)),one);
  const final=release(start+800);final.leagues.nfl.games=[];final.leagues.nfl.status='empty';
  const three=await R.build(final,two.index);
  const views=await mobile.run({game,now,start,builds:[one,two,three]});
  assert.equal(views,5,'all five pregame and review page loads must finish');
 });
function snapshot(t,line,ref={},injuries={complete:true,at:t-86400},lineups={complete:true,at:t-86400}){
 const doc=release(t,splits(line)),g=doc.leagues.nfl.games[0];
 g.injuries=injuries;g.lineups=lineups;
 g.prices={spread:Object.fromEntries(Object.entries(ref).map(([name,n])=>[name,
   typeof n==='object'?n:{at:t-10,point:n,weights:{away:.52,home:.52}}]))};
 return doc;
}
async function published(doc,prev){
 return R.build(doc,prev?.index,async name=>prev.cards.get(name.split('/').at(-1).split('.')[0]));
}
const proof=x=>x.index.reviews[0].summary.spread.evidence;
const booksAt=point=>({pinnacle:point,fanduel:point,betmgm:point});
test('Phase 2 requires independent movement, injury checks and distinct aligned books',async()=>{
 const a=await published(snapshot(now-3600,-3.5,booksAt(-3.5)));
 assert.equal(proof(a).tier,'potential');
 assert.equal(proof(a).band,'unknown');assert.equal(proof(a).support.length,0);
 const b=await published(snapshot(now,-2.5,booksAt(-2.5)),a);
 assert.deepEqual(proof(b).keys,[3]);assert.equal(proof(b).tier,'very-strong');
 assert.deepEqual(proof(b).support,I.BOOKS);assert.equal(proof(b).seconds,null);
 assert.equal(proof(b).band,'spans');
 const fewer=await published(snapshot(now,-2.5,{pinnacle:-2.5}),a);
 assert.equal(proof(fewer).tier,'strong');assert.equal(proof(fewer).support.length,1);
 const flat=await published(snapshot(now,-2.5,booksAt(-3.5)),a);
 assert.equal(proof(flat).support.length,0);assert.equal(proof(flat).tier,'strong');
 const missing=await published(snapshot(now,-2.5,booksAt(-2.5),null),a);
 assert.equal(proof(missing).tier,'potential');
 const conflict=await published(snapshot(now,-2.5,{...booksAt(-2.5),betmgm:-4}),a);
 assert.deepEqual(proof(conflict).opposed,['betmgm']);assert.equal(proof(conflict).tier,'insufficient');
 for(const change of [{injuries:{complete:false,at:now-60}},{lineups:{complete:true,at:now-300}}]){
  const r=snapshot(now,-2.5,booksAt(-2.5));Object.assign(r.leagues.nfl.games[0],change);
  assert.equal(proof(await published(r,a)).tier,'insufficient');
 }
 const publicReading=await published(release(now,splits(-2.5,78,79)),a);
 assert.equal(proof(publicReading).tier,'public');
 const noReading=await published(release(now,splits(-2.5,50,50)),a);
 assert.equal(proof(noReading).tier,'insufficient');
 const access=require('../dashboard/market-access.js');
 assert.equal(access.eligibleForLearning(proof(b)),false);
 assert.doesNotMatch(JSON.stringify(b.index),/"(line|tickets|money|weights|shares|board|point|price|offers|players|raw|headline)"\s*:/);
});
test('Phase 2 will not double count duplicates, skipped windows, or stale book observations',async()=>{
 const a=await published(snapshot(now-240,-3.5,booksAt(-3.5)));
 const b=await published(snapshot(now,-2.5,booksAt(-2.5)),a);
 assert.equal(proof(b).seconds,240);assert.equal(proof(b).band,'late');
 const old={point:-2.5,at:now-1900,weights:{away:.53,home:.53}};
 const c=await published(snapshot(now,-2.5,{pinnacle:old,draftkings:-2.5,caesars:-2.5,kalshi:-2.5,dk_predictions:-2.5,fanduel:-2.5}),a);
 assert.deepEqual(proof(c).available,['fanduel']);assert.equal(proof(c).tier,'strong');
 const q=await published(snapshot(now,-2.5,{pinnacle:{...old,at:now-255},fanduel:{...old,at:now+1}}),a);
 assert.equal(proof(q).support.length,0);
 const earlier=await published(snapshot(start-92000,-7.5,booksAt(-7.5)));
 const early=await published(snapshot(start-90000,-6.5,booksAt(-6.5)),earlier);
 assert.equal(proof(early).band,'early');assert.deepEqual(proof(early).keys,[7]);
 const gapped=await published(snapshot(now,-6,booksAt(-6)),early);
 assert.equal(proof(gapped).longGap,true);assert.equal(proof(gapped).tier,'potential');
 const dup=snapshot(now,-2.5,booksAt(-2.5));
 dup.leagues.nfl.games[0].asOf=now-250;
 assert.equal(proof(await published(dup,a)).support.length,0);
 const bad=structuredClone(b.index.reviews[0].summary.spread);
 bad.evidence.support=['pinnacle','pinnacle'];assert.equal(I.review(bad,'spread','nfl',start),null);
});
test('Phase 2 identifies reversals, changed majorities and a split board disagreement',async()=>{
 const a=await published(snapshot(now-3600,-3.5));
 const b=await published(snapshot(now-1800,-2.5),a);
 const back=await published(snapshot(now,-3),b);
 assert.equal(proof(back).reversal,true);assert.equal(proof(back).tier,'insufficient');
 const flip=await published(release(now,splits(-2,30,65)),b);
 assert.equal(proof(flip).flipped,true);assert.equal(proof(flip).tier,'insufficient');
 const mismatch=await published(snapshot(now,-2.5,{draftkings:-3}),a);
 assert.equal(proof(mismatch).dislocated,true);assert.equal(proof(mismatch).tier,'insufficient');
});
test('Phase 2 catches fixed-line price changes only with matched sources and increasing times',async()=>{
 function prices(t,p){
  const q=snapshot(t,-3.5);
  q.leagues.nfl.games[0].prices.spread=Object.fromEntries(['draftkings',...I.BOOKS].map(k=>[k,
    {at:t-15,point:-3.5,weights:{away:p,home:1.04-p}}]));
  return q;
 }
 const a=await published(prices(now-600,.54)),b=await published(prices(now,.49),a);
 const signal=b.index.reviews[0].summary.spread;
 assert.equal(signal.basis,'price');assert.equal(signal.evidence.tier,'very-strong');
 assert.equal(signal.evidence.keys.length,0);
 const card=[...b.cards.values()][0],feed=structuredClone(b.index);
 feed.leagues.nfl.games=[card];
 const quote=F.match(feed,game,'nfl',now);
 assert.equal(quote.signals.spread.change,4.8);
 const mixed=prices(now,.49);mixed.leagues.nfl.games[0].offers.spread.weights={away:.49,home:.55};
 const m=await published(mixed,a);assert.equal(proof(m).aligned,false);
 card.signals.spread.bets='home';assert.equal(F.match(feed,game,'nfl',now),null);
});
test('Phase 2 restricts local breaking news to dated matching headlines before kickoff',async()=>{
 const a=await published(snapshot(now-3600,-3.5));
 const b=await published(snapshot(now,-2.5),a);
 const q=b.index.reviews[0].summary.spread;
 const news=(title,t=now-30)=>I.headlines([{headline:title,published:stamp(t)}],['Away Team','Home Team'],now,start);
 assert.equal(news('Other Team starter injured'),null);
 assert.equal(news('Away Team injury report',now+1),null);
 const recent=news('Away Team starter ruled out');
 const held=I.withNews(q,recent,'spread','nfl',start,now);
 assert.equal(held.evidence.tier,'insufficient');assert.equal(held.evidence.news,'alert');
 assert.equal(q.evidence.tier,'strong');assert.doesNotMatch(JSON.stringify(held),/Away Team|ruled out/);
 assert.equal(I.withNews(q,recent,'spread','nfl',start,start),q);
 assert.equal(I.withNews(q,news('Away Team starter ruled out',now-7200),'spread','nfl',start,now).evidence.tier,'strong');
 assert.equal(I.withNews(q,news('Home Team fan recap'),'spread','nfl',start,now).evidence.news,'checked');
 const feed=structuredClone(b.index);feed.leagues.nfl.games=[...b.cards.values()];
 const summary={header:{id:'different',competitions:[{competitors:game.competitors}]},news:{articles:[{headline:'Home Team starter injured',published:stamp(now-15)}]}};
 F.noteHeadlines('nfl',game,summary,now);
 assert.equal(F.match(feed,game,'nfl',now).signals.spread.evidence.tier,'strong');
 summary.header.id=game.id;F.noteHeadlines('nfl',game,summary,now);
 assert.equal(F.match(feed,game,'nfl',now).signals.spread.evidence.tier,'insufficient');
 const final=F.review(b.index,game,'nfl',start+60);
 assert.equal(final.spread.evidence.tier,'strong');
});
test('a simultaneous gain on both sides of a three-way market cannot confirm a reverse move',()=>{
 const read=(t,away,home)=>I.observe('soccer:eng.1','eng-record','moneyline',{
  weights:{away,home,draw:1-away-home},sides:['away','home','draw'].map((side,i)=>({
   side,line:null,tickets:[62,22,16][i],money:[28,60,12][i]}))},t,t,start);
 const a=read(now-3600,.3,.4);
 assert.equal(I.analyze(a,read(now,.31,.42)).reverse,false);
 assert.equal(I.analyze(a,read(now,.28,.42)).reverse,true);
});

test('sports model choices use only the frozen score or winner and a verified line threshold',()=>{
 const p=F.snapshot(game,{winnerId:'2',awayScore:24,homeScore:25});
 const sp={sides:[{side:'away',line:10.5,money:62,tickets:49},{side:'home',line:-10.5,money:38,tickets:51}]};
 const total={sides:[{side:'over',line:51.5},{side:'under',line:51.5}]};
 assert.equal(F.modelChoice(game,'nfl','moneyline',p).choice,'Home Team');
 assert.equal(F.modelChoice(game,'nfl','spread',p,sp).choice,'Away Team +10.5');
 assert.equal(F.modelChoice(game,'nfl','total',p,total).choice,'Under 51.5');
 const flipped=structuredClone(sp);flipped.sides[0].money=1;flipped.sides[1].money=99;
 assert.deepEqual(F.modelChoice(game,'nfl','spread',p,sp),F.modelChoice(game,'nfl','spread',p,flipped));
 assert.equal(F.modelChoice(game,'nfl','spread',p).choice,'No verified market line');
 assert.equal(F.modelChoice({...game,id:'other'},'nfl','moneyline',p).choice,'No qualified model projection');
 assert.equal(F.modelChoice(game,'ufc','spread',p,sp).choice,'No supported projection');
 assert.equal(F.modelChoice(game,'tennis','moneyline',p).choice,'Home Team');
 assert.equal(F.modelChoice(game,'soccer:eng.1','moneyline',F.snapshot(game,{winnerId:'draw'})).choice,'Draw');
 assert.equal(F.modelChoice(game,'nfl','total',p,{sides:[{side:'over',line:49},{side:'under',line:49}]}).choice,'Projected push');
});
test('model choice remains readable even without market coverage and never fabricates a line',async()=>{
 const h=displayHarness({version:1,generatedAt:now,leagues:{}}),v=h.view();
 const p=h.api.snapshot(game,{winnerId:'2',awayScore:24,homeScore:25});
 h.api.mount(v,'nfl',game,'nfl',p);await new Promise(setImmediate);
 let out=h.walk(v.nodes[0]);assert.ok(out.some(x=>x.textContent==='Home Team'));
 out.find(x=>x.tag==='button'&&x.textContent==='Total').onclick();
 out=h.walk(v.nodes[0]);assert.ok(out.some(x=>x.textContent==='No verified market line'));
 assert.ok(!out.some(x=>x.className==='mf-table'));
});

test('current sports snapshot carries only exact fixture response feature, never market fields',()=>{
 const clock=Date.now(),g={...game,date:new Date(clock+3600000).toISOString()},capturedAt=new Date(clock-60000).toISOString();
 const side=(teamId,tag,swing)=>({teamId,windows:{5:{sample:5,events:Array.from({length:5},(_,i)=>tag+i),averageLateSwing:swing,checkpointCounts:{leading:2,trailing:2,competitive:1}}}});
 const scoreResponse={policy:'observed-team-score-response-v1',scope:'nfl',gameId:g.id,kickoff:g.date,sides:{away:side('1','a',4),home:side('2','h',-1)},marketProbability:.99};
 const p={winnerId:'2',awayScore:24,homeScore:25,modelVersion:'v',capturedAt,scoreResponse};
 assert.deepEqual(F.snapshot(g,p).responseFeature,{scope:'nfl',value:'away-response'});
 assert.equal(F.snapshot(g,{...p,archived:true}).responseFeature,undefined);
 assert.equal(F.snapshot(g,{...p,capturedAt:g.date}).responseFeature,undefined);
 assert.equal(F.snapshot(g,{...p,scoreResponse:{...scoreResponse,gameId:'wrong'}}).responseFeature,undefined);
 assert.equal(F.snapshot(g,p).marketProbability,undefined);
});
