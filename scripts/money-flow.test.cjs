const test=require('node:test'),assert=require('node:assert/strict');
const F=require('../money-flow.js'), {sportsOnly}=require('../market-access.js');
const now=1797950000,start=now+3600,stamp=t=>new Date(t*1000).toISOString();
const game={id:'123',date:stamp(start),statusState:'pre',competitors:[{homeAway:'away',team:{id:'1',displayName:'Away Team'}},{homeAway:'home',team:{id:'2',displayName:'Home Team'}}]};
const spread={favorite:'home',sides:[{side:'away',money:44,tickets:53,line:3.5},{side:'home',money:56,tickets:47,line:-3.5}]};
const data={version:1,generatedAt:now,leagues:{nfl:{status:'connected',type:'splits',games:[{start,asOf:now-20,names:{away:'Away Team',home:'Home Team'},ids:{away:'espn.nfl:1',home:'espn.nfl:2'},offers:{spread}}]}}};
test('exact fixture and scope match, after existing sports-only filter',()=>{let m=F.match(sportsOnly(data),game,'nfl',now);assert.equal(m.offers.spread.favorite,'home');assert.equal(m.offers.spread.sides[1].money,56);assert.equal(F.match(data,game,'nba',now),null);assert.equal(F.match(data,{...game,date:stamp(start+1)},'nfl',now),null);});
test('no mismatched, poststart or stale observations',()=>{const wrong=structuredClone(game);wrong.competitors[1].team.id='3';assert.equal(F.match(data,wrong,'nfl',now),null);assert.equal(F.match(data,{...game,completed:true},'nfl',now),null);assert.equal(F.match(data,game,'nfl',start),null);let stale=structuredClone(data);stale.leagues.nfl.games[0].asOf=now-7201;assert.equal(F.match(stale,game,'nfl',now),null);let dup=structuredClone(data);dup.leagues.nfl.games.push(dup.leagues.nfl.games[0]);assert.equal(F.match(dup,game,'nfl',now),null);});
test('malformed split or line stays absent',()=>{let o=structuredClone(spread);o.sides[0].money=90;assert.equal(F.verifyOffer(o,'spread','nfl','splits'),null);o=structuredClone(spread);o.sides[0].line=1;assert.equal(F.verifyOffer(o,'spread','nfl','splits'),null);assert.equal(F.verifyOffer(spread,'spread','tennis','odds-only'),null);});
test('soccer draw is required and scope preserved',()=>{const sides=['away','home','draw'].map((s,i)=>({side:s,money:[30,40,30][i],tickets:[20,45,35][i],line:null}));assert.equal(F.verifyOffer({favorite:'home',sides},'moneyline','soccer:eng.1','splits').sides.length,3);assert.equal(F.verifyOffer({favorite:'home',sides:sides.slice(0,2)},'moneyline','soccer:eng.1','splits'),null);assert.equal(F.scopeFor('soccer','soccer:all',{sourcePath:'soccer:wrong'}),null);assert.equal(F.scopeFor('soccer','soccer:all',{sourcePath:'soccer/eng.1'}),'soccer:eng.1');});
test('schedule fallback is read-only, labeled and contains no guessed money share',()=>{const g={...game,sportsbookObservedAt:stamp(now-60),sportsbookOdds:[{provider:{name:'DraftKings'},awayTeamOdds:{moneyLine:125,spread:3.5},homeTeamOdds:{moneyLine:-145,spread:-3.5},overUnder:44.5}]};const q=F.fallback(g,'nfl',now);assert.equal(q.offers.moneyline.favorite,'home');assert.equal(q.offers.spread.sides[0].money,null);assert.equal(q.source,'DraftKings via schedule');assert.equal(F.fallback({...g,sportsbookObservedAt:stamp(now-200)},'nfl',now),null);g.sportsbookOdds[0].provider.name='Unknown';assert.equal(F.fallback(g,'nfl',now),null);});
test('new display has no prediction/learning writes or secret',()=>{let s=require('fs').readFileSync(require('path').join(__dirname,'../money-flow.js'),'utf8');assert.doesNotMatch(s,/PROPLINE_API_KEY|api\.prop-line\.com|localStorage|predictionCache|sendBeacon|method:\s*['"]POST/);});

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
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../money-flow.js'),'utf8'),{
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
