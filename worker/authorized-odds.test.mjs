import test from 'node:test';import assert from 'node:assert/strict';
import {americanProbability,exactThreshold,matchSGOFixture,normalizeSGOPlayerQuotes,normalizeOddsApiPlayerQuotes,checkOddsProviders} from './authorized-odds.mjs';
const now=Date.parse('2027-01-01T20:00Z'),kick=now+3600000,at=new Date(now-60000).toISOString();
const o={oddID:'points-TEST-player-game-ou-over',statID:'points',statEntityID:'TEST',periodID:'game',betTypeID:'ou',sideID:'over',byBookmaker:{draftkings:{odds:'-150',overUnder:'9.5',available:true,lastUpdatedAt:at,altLines:[{odds:'+120',overUnder:'14.5'},{odds:'-200',overUnder:'10'}]},kalshi:{odds:'-110',overUnder:'9.5',available:true,lastUpdatedAt:at}}};
const event={eventID:'e',leagueID:'NBA',type:'match',status:{startsAt:new Date(kick).toISOString()},teams:{home:{teamID:'BOS_NBA',names:{short:'BOS'}},away:{teamID:'UTA_NBA',names:{short:'UTA'}}},players:{TEST:{playerID:'TEST',teamID:'BOS_NBA',name:'Test Player'}},odds:{[o.oddID]:o}};
test('exact half lines only and American prices converted without pretending they are exchange contracts',()=>{assert.equal(exactThreshold(9.5),10);assert.equal(exactThreshold(10),null);assert.equal(exactThreshold(''),null);assert.equal(americanProbability('-150'),.6);assert.equal(americanProbability('+150'),.4);assert.equal(americanProbability('0'),null);});
test('fixture requires exact orientation, league, time and unique identity',()=>{assert.equal(matchSGOFixture([event],'nba',{away:'UTAH',home:'BOS',kick}),event);assert.equal(matchSGOFixture([event,event],'nba',{away:'UTA',home:'BOS',kick}),null);assert.equal(matchSGOFixture([event],'nba',{away:'BOS',home:'UTA',kick}),null);});
test('independent consumer sees exact main and alternate player lines; stale, unsupported, restricted and off-roster rows excluded',()=>{const quotes=normalizeSGOPlayerQuotes(event,'nba',{now});assert.deepEqual(quotes.map(q=>[q.line,q.book,q.metric,q.implied]),[[10,'draftkings','pts',.6],[15,'draftkings','pts',100/220]]);assert.equal(normalizeSGOPlayerQuotes(event,'nba',{now:kick}).length,0);assert.equal(normalizeSGOPlayerQuotes({...event,players:{TEST:{...event.players.TEST,teamID:'OTHER'}}},'nba',{now}).length,0);assert.equal(normalizeSGOPlayerQuotes(event,'nba',{now:now+46*60000}).length,0);});
test('closed events use explicit provider close quotes, never current or alternate prices; outcome requires final actual',()=>{const b={...o.byBookmaker.draftkings,closeOdds:'-110',closeOverUnder:'11.5'};const e={...event,status:{...event.status,finalized:true},odds:{[o.oddID]:{...o,score:12,byBookmaker:{draftkings:b}}}};const q=normalizeSGOPlayerQuotes(e,'nba',{now:kick+1,closing:true});assert.equal(q.length,1);assert.equal(q[0].line,12);assert.equal(q[0].actual,12);assert.equal(q[0].asOf,null);assert.equal(q[0].closing,true);});
test('Odds API alternate rows preserve actual bookmaker, side, exact threshold; no Kalshi or late data',()=>{const e={id:'y',sport_key:'basketball_nba',commence_time:new Date(kick).toISOString(),bookmakers:[{key:'fanduel',last_update:at,markets:[{key:'player_points_alternate',outcomes:[{name:'Under',description:'Test Player',point:9.5,price:-100}]}]},{key:'kalshi',last_update:at,markets:[]}]};const q=normalizeOddsApiPlayerQuotes(e,'nba',{now});assert.equal(q.length,1);assert.equal(q[0].line,10);assert.equal(q[0].direction,'under');assert.equal(q[0].implied,.5);assert.equal(normalizeOddsApiPlayerQuotes(e,'nba',{now:kick}).length,0);});
test('protected capability probe uses existing secret and returns counts rather than feed or credentials',async()=>{let seen=0;const url='https://worker.example/internal/providers/authorized-odds?sport=nba',env={NFL_DIAGNOSTIC_TOKEN:'token',SPORTSGAMEODDS_API_KEY:'private',ODDS_API_KEY:'second'};const fetcher=async(u,opts)=>{seen++;assert.equal(opts.headers['x-api-key'],'private');assert.equal(new URL(u).searchParams.get('includeAltLines'),'true');return Response.json({success:true,data:[event]})};assert.equal((await checkOddsProviders(new Request(url),env,{fetcher,clock:()=>now})).status,401);assert.equal(seen,0);const r=await checkOddsProviders(new Request(url,{headers:{Authorization:'Bearer token'}}),env,{fetcher,clock:()=>now}),j=await r.json();assert.equal(j.playerSides,2);assert.equal(j.players,1);assert.doesNotMatch(JSON.stringify(j),/Test Player|draftkings|private/);const or=await checkOddsProviders(new Request(url+'&provider=odds-api',{headers:{Authorization:'Bearer token'}}),env,{clock:()=>now,fetcher:async u=>{assert.equal(new URL(u).pathname,'/v4/sports');return Response.json([{key:'basketball_nba',active:true}])}});assert.equal((await or.json()).sportAvailable,true);});
test('authorized market board preserves the existing player portrait and three tiers, no exchange transport',async()=>{
 const {playerMarketCatalog}=await import('./player-market-catalog.mjs'),{authorizedFixtureMaps}=await import('./authorized-odds.mjs');
 const tiers=[{id:'conservative',primary:[['Test Player','pts',10,'over']],alternatives:[]},{id:'moderate',primary:[['Test Player','pts',15,'over']],alternatives:[]},{id:'aggressive',primary:[],alternatives:[]}],presentation=[[['123',.97,0]],[['123',.88,0]],[]];
 const req=new Request('https://worker.example/player-market-catalog?'+new URLSearchParams({sport:'nba',away:'UTA',home:'BOS',kickoff:new Date(kick).toISOString(),targets:JSON.stringify(tiers),presentation:JSON.stringify(presentation)}));
 const response=await playerMarketCatalog(req,null,{clock:()=>now,cache:null,fetcher:async()=>{throw Error('legacy transport forbidden')},authorizedLoader:(fixtures,sport,opts)=>authorizedFixtureMaps(fixtures,sport,{...opts,apiKey:'mock',fetcher:async u=>{assert.equal(new URL(u).hostname,'api.sportsgameodds.com');return Response.json({success:true,data:[event]})}})});
 const html=await response.text();assert.equal(response.status,200);for(const tier of ['Conservative · 10','Moderate · 5','Aggressive · 3'])assert.equal(html.split(tier).length,2);assert.match(html,/<th>MARKET<\/th>/);assert.match(html,/45\.5%/);assert.match(html,/\+42\.5 pp/);assert.match(html,/Market below 79%/);assert.match(html,/draftkings/);assert.match(html,/headshots\/nba\/players\/full\/123.png/);assert.doesNotMatch(html,/<th>KALSHI|¢|<script/);
});

test('partial first-provider exact coverage uses one bounded secondary request, preserves original observation and rejects unrequested, stale and unavailable rows',async()=>{
 const {authorizedFixtureMaps}=await import('./authorized-odds.mjs');
 const primary={...event,players:{...event.players,OUT:{playerID:'OUT',teamID:'BOS_NBA',name:'Out Player',status:'out'}}};
 const f={away:'UTA',home:'BOS',kick,marketTargets:[[['Test Player','pts',10,'over'],['Test Player','reb',4,'over'],['Out Player','reb',4,'over']],[],[]]};
 const second={id:'odds1',sport_key:'basketball_nba',commence_time:new Date(kick).toISOString(),away_team:'Utah Jazz',home_team:'Boston Celtics'};
 let reserved=0,calls=[];const db={prepare(sql){return {bind(){return this},async run(){return {meta:{changes:sql.startsWith('INSERT')?++reserved===1?1:0:0}}}}}};
 const fetcher=async u=>{const url=new URL(u);calls.push(url.pathname);if(url.hostname==='api.sportsgameodds.com')return Response.json({success:true,data:[primary]});
  if(url.pathname.endsWith('/events'))return Response.json([second],{headers:{'x-requests-remaining':'20'}});
  return Response.json({...second,bookmakers:[{key:'fanduel',last_update:at,markets:[
   {key:'player_points',outcomes:[{name:'Over',description:'Test Player',point:9.5,price:150}]},
   {key:'player_rebounds',outcomes:[{name:'Over',description:'TEST PLAYER',point:3.5,price:-110},{name:'Over',description:'Out Player',point:3.5,price:-110},{name:'Over',description:'Other Player',point:3.5,price:-110}]}
  ]},{key:'stale',last_update:new Date(now-46*60000).toISOString(),markets:[{key:'player_rebounds',outcomes:[{name:'Over',description:'Test Player',point:3.5,price:300}]}]}]});
 };
 const opts={apiKey:'a',oddsKey:'b',db,origin:'https://worker.example',cache:null,clock:()=>now,fetcher,seriesByMetric:{pts:'points',reb:'rebounds'}};
 const [map]=await authorizedFixtureMaps([f],'nba',opts);
 assert.equal(reserved,1);assert.equal(calls.length,3);assert.equal(map.get('points').rows[0].yes,60);assert.equal(map.get('points').rows[0].yesSource,'SportsGameOdds');
 assert.deepEqual(map.get('rebounds').rows.map(x=>[x.label,x.yesSource,x.yes]),[['Test Player: 4+','The Odds API',52.4]]);
 calls=[];const [complete]=await authorizedFixtureMaps([{...f,marketTargets:[[['Test Player','pts',10,'over']],[],[]]}],'nba',opts);
 assert.equal(calls.length,1);assert.equal(reserved,1);assert.ok(complete.get('points'));
});

test('authorized bands use exact observed percentages independently of original model tier; separate thresholds rank independently and exact duplicates do not fill slots',async()=>{
 const {compareAuthorizedRows,observedMarketTier}=await import('./player-market-catalog.mjs');
 assert.deepEqual([78,78.9,79,91,91.1,null,100].map(q=>observedMarketTier(q)),[2,2,1,1,0,-1,-1]);
 assert.deepEqual([69.9,70,85,85.1,99,99.1].map(q=>observedMarketTier(q,true)),[2,1,1,0,0,-1]);
 const map=new Map();map.source='Authorized market';
 const rows=[],add=(name,id,metric,line,direction,p,q)=>{const series={pts:'KXNBAPTS',reb:'KXNBAREB',ast:'KXNBAAST'}[metric],v=map.get(series)||{rows:[],partial:false};let z=v.rows.find(z=>z.label===name+': '+line+'+');if(!z){z={label:name+': '+line+'+',yes:null,no:null};v.rows.push(z);}z[direction==='over'?'yes':'no']=q;map.set(series,v);const r={x:[name,metric,line,direction],meta:[id,p,0],seriesMap:map};rows.push(r);return r;};
 const con=add('First Player','1','pts',2,'over',.97,92);
 const mod=add('Second Player','2','pts',10,'over',.951,87.9);
 const under=add('Third Player','3','reb',8,'under',.91,90.2);
 const agg=add('Fourth Player','4','ast',3,'under',.82,77.8);
 add('Fifth Player','5','pts',4,'over',.90,91);
 add('Sixth Player','6','pts',5,'over',.79,70);
 add('Seventh Player','7','pts',6,'over',.97,null);
 add('Fourth Player','4','ast',4,'under',.81,78);
 rows.push({...con});
 const original=JSON.stringify(rows.map(r=>r.meta));
 const sets=compareAuthorizedRows(rows,'nba');
 assert.deepEqual(sets.map(xs=>xs.map(r=>r.x[0])),[['First Player'],['Second Player','Third Player'],['Fourth Player','Fourth Player']]);
 assert.equal(sets[1][0].meta[1],.951);assert.equal(sets[1][1].x[3],'under');assert.equal(sets[2][0].x[2],3);
 assert.equal(JSON.stringify(rows.map(r=>r.meta)),original);
 const league=compareAuthorizedRows(rows,'nba',true);assert.deepEqual(league.map(xs=>xs.map(r=>r.x[0])),[['First Player','Second Player'],[],[]]);
});
