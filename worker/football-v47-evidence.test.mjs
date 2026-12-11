import test from 'node:test';import assert from 'node:assert/strict';
import {validFixtures,derive,collectV47,v47Response} from './football-v47-evidence.mjs';
const now=Date.parse('2026-12-11T19:00Z'),kickoff='2026-12-13T18:00:00Z',observed=new Date(now-1000).toISOString(),g={gameId:'123456',kickoff,away:'DAL',home:'PHI',awayId:'1',homeId:'2',history:{away:[{id:'123',day:'2026-12-06',away:'DAL',home:'PHI',awayScore:20,homeScore:24}],home:[]},players:{away:[{id:'1234',name:'Test Player',pos:'QB',rank:1}],home:[]}},rows={games:[{season:2026,game_type:'REG',game_date:'2026-12-06',game_id:'2026_13_DAL_PHI',away_team:'DAL',home_team:'PHI',away_score:20,home_score:24}],depth:[{team:'DAL',player_name:'Test Player',player_id:123,position:'QB',depth:1,updated_at:observed}],injuries:[{team:'DAL',player_name:'Test Player',player_id:123,status:'Out',updated_at:observed}]};
test('exact completed score corroboration and fresh positive injury cross-check, no raw data emitted',()=>{const fixtures=validFixtures([g],now),q=derive(fixtures,rows,2026,now)[g.gameId];assert.equal(q.sides.away.matchedFinals,1);assert.equal(q.sides.away.depthMatched,1);assert.deepEqual(q.sides.away.riskyStarterIds,['1234']);assert.ok(!JSON.stringify(q).includes('Test Player'));assert.equal(derive(fixtures,{...rows,games:[{...rows.games[0],away_score:21}]},2026,now)[g.gameId].sides.away.conflictingFinals,1);assert.deepEqual(derive(fixtures,{...rows,injuries:[{...rows.injuries[0],player_id:456}]},2026,now)[g.gameId].sides.away.riskyStarterIds,[]);assert.deepEqual(derive(fixtures,{...rows,injuries:[{...rows.injuries[0],updated_at:'2026-12-09T00:00Z'}]},2026,now)[g.gameId].sides.away.riskyStarterIds,[]);assert.deepEqual(derive(fixtures,{...rows,depth:[...rows.depth,...rows.depth]},2026,now)[g.gameId].sides.away.riskyStarterIds,[]);assert.equal(validFixtures([g],Date.parse(kickoff)).length,0);});
test('private route rejects wrong token, no keys means no requests, valid data is scoped',async()=>{const req=new Request('https://example.com/internal/football-v47-evidence',{method:'POST',headers:{Authorization:'Bearer bad'},body:JSON.stringify({fixtures:[g]})});assert.equal((await v47Response(req,{NFL_DIAGNOSTIC_TOKEN:'good'})).status,401);const z=await collectV47({},validFixtures([g],now),{now,fetcher:async()=>{throw Error('no call')}});assert.equal(z.checks.games.state,'missing-secret');assert.equal(z.games[g.gameId].sides.away.matchedFinals,0);});

test('bounded offset retrieval reaches late-season rows and refuses repeated pages',async()=>{
 const {paged}=await import('./football-v47-evidence.mjs'),calls=[],fetcher=async(url)=>{const u=new URL(url),offset=Number(u.searchParams.get('offset'));calls.push(offset);return Response.json({data:offset===0?[{id:1},{id:2}]:[{id:3}],pagination:{offset,limit:2,total:3}})};
 const result=await paged('https://api.bigballsdata.com','test','/v1/nfl/games?season=2026',2,3,fetcher,{left:3});assert.deepEqual(calls,[0,2]);assert.equal(result.rows.length,3);assert.equal(result.complete,true);
 const repeated=await paged('https://api.bigballsdata.com','test','/v1/nfl/games?season=2026',2,3,async()=>Response.json({data:[{id:1},{id:2}]}),{left:3});assert.equal(repeated.rows.length,2);assert.equal(repeated.complete,false);
});

test('expanded identity bridge accepts numeric depth strings and position aliases without using mismatched injury ids',()=>{
 const fixtures=validFixtures([g],now),expanded={...rows,depth:[{...rows.depth[0],position:'Quarterback',depth:'1',player_id:'123'}]};
 const x=derive(fixtures,expanded,2026,now)[g.gameId].sides.away;
 assert.equal(x.depthMatched,1);assert.equal(x.depthIdentityMatched,1);assert.equal(x.injuryIdentityMatched,1);assert.deepEqual(x.riskyStarterIds,['1234']);
 const y=derive(fixtures,{...expanded,injuries:[{...rows.injuries[0],player_id:456}]},2026,now)[g.gameId].sides.away;
 assert.equal(y.injuryIdentityMatched,0);
});

test('position filter provenance and corroborated name bridge do not substitute for conflicting positions',async()=>{
 const {paged}=await import('./football-v47-evidence.mjs');
 const source=await paged('https://api.statyx.io','key','/v1/nfl/depth-charts?position=QB',200,1,async()=>Response.json({data:[{...rows.depth[0],position:undefined}],meta:{position:'QB',limit:200,offset:0}}),{left:1});
 assert.equal(source.rows[0].verifiedPositionFilter,'QB');
 const x=derive(validFixtures([g],now),{...rows,depth:source.rows},2026,now)[g.gameId].sides.away;
 assert.equal(x.depthMatched,1);assert.equal(x.injuryIdentityMatched,1);
 const y=derive(validFixtures([g],now),{...rows,depth:[{...rows.depth[0],position:'RB',position_code:'QB'}]},2026,now)[g.gameId].sides.away;
 assert.equal(y.depthIdentityMatched,0);assert.deepEqual(y.riskyStarterIds,[]);
});

test('stable directory IDs resolve missing depth positions and reject directory conflicts',()=>{
 const input=validFixtures([g],now),d={...rows.depth[0],position:undefined};
 const x=derive(input,{...rows,depth:[d],directory:[{id:123,player_name:d.player_name,team:d.team,position:'QB'}]},2026,now)[g.gameId].sides.away;
 assert.equal(x.depthIdentityMatched,1);assert.equal(x.depthMatched,1);assert.equal(x.injuryIdentityMatched,1);
 const y=derive(input,{...rows,depth:rows.depth,directory:[{id:123,player_name:d.player_name,team:d.team,position:'RB'}]},2026,now)[g.gameId].sides.away;
 assert.equal(y.depthIdentityMatched,0);assert.equal(y.injuryIdentityMatched,0);
});
