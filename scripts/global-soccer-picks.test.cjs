const test=require('node:test'),assert=require('node:assert/strict'),G=require('./global-soccer-picks.cjs');
const day='20261205',now=Date.parse('2026-12-05T18:00:00Z'),date='2026-12-05T20:00:00Z';
function entry(id,rank){return {id,date,capturedAt:new Date(now).toISOString(),game:{id,date},forecast:{rankScore:rank},rankScore:rank}}
test('independently rank all available league boards, limit to five',()=>{const b=Object.fromEntries(G.LEAGUES.map((l,i)=>[l,{scope:'soccer:'+l,day,entries:[entry(String(i),.5+i*.04)]}]));const x=G.combine('daily',day,b,now);assert.equal(x.coverage,9);assert.equal(x.status,'ready');assert.equal(x.entries.length,5);assert.equal(x.entries[0].id,'8');assert.equal(x.entries[0].game.sourcePath,'soccer/'+G.LEAGUES[8])});
test('missing league remains partial, no stale or post-kickoff data',()=>{const b={'eng.1':{scope:'soccer:eng.1',key:day,entries:[entry('1',.4)]},'ita.1':{scope:'soccer:ita.1',key:day,entries:[{...entry('2',.8),capturedAt:date}]}};const x=G.combine('upsets',day,b,now);assert.equal(x.status,'partial');assert.equal(x.coverage,1);assert.equal(x.entries.length,1)});

test('global picks cannot be backdated from a league board after kickoff',()=>{const b={'eng.1':{scope:'soccer:eng.1',day,entries:[entry('1',.8)]}};assert.equal(G.combine('daily',day,b,Date.parse(date)).entries.length,0);const x=G.combine('daily',day,b,now+60000);assert.equal(x.entries[0].capturedAt,new Date(now+60000).toISOString());assert.equal(x.entries[0].sourceCapturedAt,new Date(now).toISOString())});

const Registry=require('../dashboard/soccer-competition-registry.js'), Discovery=require('./discover-soccer-competitions.cjs'), Weekly=require('../dashboard/weekly-picks.js');
test('global registry maps only soccer match series and flags unknown competitions',()=>{
 const r=Registry.crosswalk([{ticker:'KXSAUDIGAME',title:'Saudi Pro League Game',tags:['Soccer']},{ticker:'KXFUT',title:'Saudi Pro League Champion',tags:['Soccer']},{ticker:'KXUNKNOWNGAME',title:'Unknown League Game',tags:['Soccer']}]);
 assert.ok(Registry.candidates.length>=100);assert.equal(new Set(Registry.candidates.map(c=>c.id)).size,Registry.candidates.length);assert.deepEqual(r.mapped['ksa.1'],['KXSAUDIGAME']);assert.equal(r.unmapped.length,1);
});
test('global fixtures require explicit league identity, correct date window and distinct teams',()=>{
 const c=Registry.candidates.find(x=>x.id==='ksa.1'),start=Weekly.pacificDate(now),league={slug:c.id,name:c.label},e={id:'1',date:new Date(now+3600000).toISOString(),status:{type:{state:'pre',description:'Scheduled'}},competitions:[{competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]}]};
 const rows=Discovery.fixtures({leagues:[league],events:[e,e,{...e,id:'2',date:new Date(now+15*86400000).toISOString()},{...e,id:'3',status:{type:{description:'Canceled'}}}]},c,start,now);
 assert.equal(rows.length,1);assert.equal(rows[0].league,c.id);assert.throws(()=>Discovery.fixtures({leagues:[{slug:'eng.1',name:'Premier League'}],events:[e]},c,start,now));
});
test('global ranking accepts a verified expanded league scope without changing legacy defaults',()=>{
 const league='ksa.1',b={[league]:{scope:'soccer:'+league,day,entries:[entry('saudi',.8)]}};
 const r=G.combine('daily',day,b,now,5,[league]);assert.equal(r.status,'ready');assert.equal(r.entries[0].league,league);assert.equal(G.LEAGUES.length,9);
});

test('registry schedule fallback verifies the competition and marks a limited window',async()=>{
 const c=Registry.candidates.find(x=>x.id==='eng.2'),start=Weekly.pacificDate(now),calls=[],e={id:'fallback',date:new Date(now+3600000).toISOString(),status:{type:{state:'pre',description:'Scheduled'}},competitions:[{competitors:[{homeAway:'away',team:{id:'a'}},{homeAway:'home',team:{id:'b'}}]}]};
 const result=await Discovery.collectSchedule(c,start,now,async url=>{calls.push(url);if(calls.length===1)throw Error('range unavailable');return {leagues:[{slug:c.id,name:c.label}],events:[e]}});
 assert.equal(calls.length,9);assert.equal(result.coverage,'visibility-window');assert.equal(result.windowDays,7);assert.equal(result.games.length,1);
 await assert.rejects(Discovery.collectSchedule(c,start,now,async()=>({leagues:[{slug:'eng.1',name:'Premier League'}],events:[e]})),/range:.*daily:/);
});

test('provider alias updates recover existing candidates without admitting ambiguous labels',()=>{
 const provider=[{id:'eng.2',label:'Championship Football',aliases:['English Championship Football']}],s={ticker:'KXEFLCUSTOMGAME',title:'Championship Football Game',tags:['Soccer']};
 const r=Registry.crosswalk([s,s],provider);assert.deepEqual(r.mapped['eng.2'],[s.ticker]);
 const candidate=Registry.candidatePool(provider).find(c=>c.id==='eng.2');
 assert.equal(Discovery.leagueIdentity({slug:'eng.2',name:'Championship Football'},candidate),true);
 assert.equal(Discovery.leagueIdentity({slug:'eng.3',name:'Championship Football'},candidate),false);
 assert.equal(Registry.crosswalk([s],[...provider,{id:'eng.3',label:'Championship Football',aliases:[]}]).unmapped.length,1);
});

test('soccer visibility uses seven rolling days for major leagues and 48 hours for smaller leagues',()=>{
 const H=3600000,fixture=(league,h,patch={})=>{const date=new Date(now+h*H).toISOString();return {league,id:league+'-'+h,date,game:{date,status:'Scheduled',statusState:'pre',...patch}}};
 assert.equal(Registry.visibilityDays('eng.1'),7);
 assert.equal(Registry.visibilityDays('eng.2'),7);
 assert.equal(Registry.visibilityDays('eng.4'),2);
 assert.equal(Registry.visibilityDays('new.1'),2);
 assert.ok(Registry.visibleFixture(fixture('eng.1',168),now));
 assert.equal(Registry.visibleFixture(fixture('eng.1',168.01),now),false);
 assert.ok(Registry.visibleFixture(fixture('eng.4',48),now));
 assert.equal(Registry.visibleFixture(fixture('eng.4',48.01),now),false);
 assert.equal(Registry.visibleFixture(fixture('eng.1',-1),now),false);
 assert.ok(Registry.visibleFixture(fixture('eng.4',-1,{status:'In Progress',statusState:'in'}),now));
 for(const status of ['Final','Canceled','Postponed','Abandoned','Suspended','Forfeit'])assert.equal(Registry.visibleFixture(fixture('eng.1',1,{status}),now),false);
 assert.equal(Registry.visibleFixture(fixture('eng.1',1,{completed:true}),now),false);
 assert.deepEqual(Registry.visibleLeagueIds([fixture('eng.1',24),fixture('eng.1',25),fixture('eng.4',49),fixture('eng.5',48),fixture('ita.1',169)],now),['eng.1','eng.5']);
 assert.deepEqual(Registry.visibleLeagueIds([fixture('eng.4',49)],now+H),['eng.4']);
});

test('valid cup slugs survive registry validation and smaller leagues use bounded fallback',async()=>{
 const c=Registry.candidates.find(x=>x.id==='eng.league_cup'),stamp=new Date(now).toISOString(),snapshot={schemaVersion:1,observedAt:stamp,competitions:[{id:c.id,label:c.label,series:['KXEFLGAME'],games:[]}]};
 assert.equal(Registry.validSnapshot(snapshot,now),true);
 for(const id of ['eng../cup','eng._cup','eng.cup_','eng.cup__other'])assert.equal(Registry.validSnapshot({...snapshot,competitions:[{...snapshot.competitions[0],id}]},now),false);
 const small=Registry.candidates.find(x=>x.id==='eng.4'),start=Weekly.pacificDate(now),calls=[];
 const result=await Discovery.collectSchedule(small,start,now,async url=>{calls.push(url);if(calls.length===1)throw Error('range unavailable');return {leagues:[{slug:small.id,name:small.label}],events:[]}});
 assert.equal(calls.length,4);assert.equal(result.windowDays,2);assert.equal(result.coverage,'visibility-window');
});

test('soccer discovery rejects spreads and accepts exact new catalog aliases',()=>{
 const item=(ticker,title)=>({ticker,title,tags:['Soccer']});
 const result=Registry.crosswalk([item('KXSAUDIPLSPREAD','Saudi Pro League Game'),item('KXSAUDIPLGAME','Saudi Pro League Game'),item('KXBRASILEIROBGAME','Brasileiro Serie B Game'),item('KXKLEAGUEGAME','Korea K League Game')]);
 assert.deepEqual(result.mapped['ksa.1'],['KXSAUDIPLGAME']);
 assert.deepEqual(result.mapped['bra.2'],['KXBRASILEIROBGAME']);
 assert.deepEqual(result.mapped['kor.1'],['KXKLEAGUEGAME']);
});

test('daily soccer outages recover only after the alternate source confirms the competition',async()=>{
 const c=Registry.candidates.find(x=>x.id==='eng.4'),start=Weekly.pacificDate(now);
 const data={leagues:[{slug:c.id,name:c.label}],events:[]};
 for(const valid of [true,false]){
  let attempts=0;
  const schedule=await Discovery.collectSchedule(c,start,now,async url=>{
   if(url.includes('site.web.api.espn.com')){
    attempts++;return valid?data:{leagues:[{slug:'eng.1',name:'Premier League'}],events:[]};
   }
   if(url.includes('dates='+new Date(start).toISOString().slice(0,10).replaceAll('-','')))throw Error('HTTP 503');
   return data;
  });
  assert.equal(attempts,1);
  assert.equal(schedule.coverage,valid?'visibility-window':'partial-window');
  assert.equal(schedule.failedDates.length,valid?0:1);
 }
});

test('core soccer index requires a complete page and exact provider identities',()=>{
 const item=id=>({$ref:'http://sports.core.api.espn.com/v2/sports/soccer/leagues/'+id+'?lang=en&region=us'});
 const data={count:3,pageCount:1,pageIndex:1,items:[item('eng.trophy'),item('afc.cup'),item('nonfifa')]};
 const {count,extra}=Discovery.providerCatalog(data);
 assert.equal(count,3);assert.deepEqual(extra.map(c=>c.id).sort(),['afc.cup','eng.trophy']);
 const series=[{ticker:'KXEFLTROPHYGAME',title:'EFL Trophy Game',tags:['Soccer']},{ticker:'KXFIFAGAME',title:'Fifa Game',tags:['Soccer']}];
 assert.deepEqual(Registry.crosswalk(series,extra).mapped,{'eng.trophy':['KXEFLTROPHYGAME']});
 assert.throws(()=>Discovery.providerCatalog({...data,pageCount:2}));
 assert.throws(()=>Discovery.providerCatalog({...data,items:[item('eng.1'),item('eng.1'),item('nonfifa')]}));
 assert.throws(()=>Discovery.providerCatalog({...data,items:[item('eng.1'),item('afc.cup'),{$ref:'https://example.org/v2/sports/soccer/leagues/eng.trophy'}]}));
 for(const [id,label] of [['fifa.intercontinental_cup','FIFA Intercontinental Cup'],['sco.tennents','Scottish Cup']]){
  assert.equal(Discovery.leagueIdentity({slug:id,name:label},Registry.candidates.find(c=>c.id===id)),true);
 }
});

test('repeat refresh skips only a proven unsupported range and still reloads each visible date',async()=>{
 const c=Registry.candidates.find(x=>x.id==='eng.4'),start=Weekly.pacificDate(now),calls=[];
 const get=async url=>{calls.push(url);return {leagues:[{slug:c.id,name:c.label}],events:[]}};
 const rangeAttemptedAt=new Date(now-1800000).toISOString(),prior={id:c.id,coverage:'visibility-window',rangeError:'HTTP 400',rangeAttemptedAt};
 const result=await Discovery.collectSchedule(c,start,now,get,prior);
 assert.equal(result.rangeAttemptedAt,rangeAttemptedAt);assert.equal(calls.length,3);
 assert.ok(calls.every(url=>/dates=\d{8}&/.test(url)));
 for(const override of [{id:'eng.2'},{rangeError:'HTTP 503'},{rangeAttemptedAt:new Date(now-86400000).toISOString()},{coverage:'partial-window'}]){
  const retry=await Discovery.collectSchedule(c,start,now,get,{...prior,...override});
  assert.equal(retry.coverage,'14-day');
 }
});
