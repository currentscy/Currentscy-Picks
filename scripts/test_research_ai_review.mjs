import test from 'node:test';
import assert from 'node:assert/strict';
import {gameEvidence,recentGames,sanitizeAI} from './research-ai-review.mjs';
const now=Date.parse('2026-12-04T18:00:00Z');
const game={sport:'nfl',source:{eventId:'401222333',url:'https://site.api.espn.com/game'},
 gameKey:'nfl:401222333',start:'2026-12-06T18:00:00Z',
 teams:[{teamKey:'nfl:espn:1',homeAway:'away'},
        {teamKey:'nfl:espn:2',homeAway:'home'}],completed:false};
function previous(k){
 return {sport:'nfl',scheduledStart:new Date(now-(k+1)*86400000).toISOString(),
  completed:true,sourceUrl:'https://site.api.espn.com/source'+k,
  teams:[{sourceTeamId:'1',name:'Away Team',score:String(22+k)},
    {sourceTeamId:'2',name:'Home Team',score:String(14+k)}]};
}
const history=Array.from({length:9},(_,i)=>previous(i));
const quality={independentProviderAuthenticationVerified:false,
 injuryVerificationReady:false,lineupVerificationReady:false};
test('uses only historical completed games before kickoff',()=>{
 const result=recentGames([...history,{...previous(20),scheduledStart:'2026-12-07T11:00Z'}],'nfl','1',Date.parse(game.start));
 assert.equal(result.length,8);
 assert.ok(result.every(x=>Date.parse(x.date)<Date.parse(game.start)));
 assert.equal(result[0].scored,22);
});
test('game-level matchups derive both offense and opponent defense, never invent availability',()=>{
 const record=gameEvidence(game,history,[],quality,now);
 assert.ok(record);
 const e=record.evidence;
 assert.equal(e.sport,'nfl');
 assert.equal(e.sample.away,8);
 assert.equal(e.sample.home,8);
 assert.equal(e.matchup.awayScored,mean(Array.from({length:8},(_,i)=>22+i)));
 assert.equal(e.matchup.homeAllowed,e.matchup.awayScored);
 assert.equal(e.quality.independentProviderVerified,false);
 assert.equal(e.quality.injuryVerified,false);
 assert.equal(e.quality.lineupVerified,false);
 assert.equal(e.archivedForecast,null);
 assert.equal(e.projection.defensive.away<=e.projection.awayScore,true);
});
function mean(xs){return xs.reduce((a,b)=>a+b)/xs.length}
test('rejects matchups without enough verifiable completed history',()=>{
 assert.equal(gameEvidence(game,history.slice(0,2),[],quality,now),null);
});
test('matches archived forecast only for same team IDs and genuine pregame timestamp',()=>{
 const saved=[{gameKey:game.gameKey,homeTeamId:'2',awayTeamId:'1',
  baselineProbability:.6,predictedAt:'2026-12-05T11:00Z',modelVersion:'test-v1',
  sourceUrl:'https://espn.com'}, {...{gameKey:game.gameKey,homeTeamId:'2',awayTeamId:'1',
  baselineProbability:.9,predictedAt:'2026-12-08T11:00Z',modelVersion:'postgame',sourceUrl:'bad'}}];
 const e=gameEvidence(game,history,saved,quality,now)?.evidence;
 assert.equal(e.archivedForecast.homeWinBaseline,.6);
 assert.equal(e.archivedForecast.modelVersion,'test-v1');
 assert.equal(gameEvidence(game,history,[{...saved[0],homeTeamId:'wrong'}],quality,now)?.evidence.archivedForecast,null);
});
test('supports only NBA/NFL and no underway or already completed games',()=>{
 assert.equal(gameEvidence({...game,sport:'ncaab'},history,[],quality,now),null);
 assert.equal(gameEvidence({...game,completed:true},history,[],quality,now),null);
 assert.equal(gameEvidence({...game,start:'2026-12-03T18:00Z'},history,[],quality,now),null);
});
test('structured AI reviews require every 5W plus risk/limitations and valid scenario',()=>{
 const answer={who:'Home may have a defense edge',what:'Lower-score script',where:'Across opposing defenses',
  when:'Quarter outcome unknown',why:'Recent scoring',risks:'Turnover uncertainty',
  missing:'Verified players, lineups',scenario:'defensive'};
 assert.deepEqual(sanitizeAI(answer),answer);
 assert.equal(sanitizeAI({...answer,missing:undefined}),null);
 assert.equal(sanitizeAI({...answer,scenario:'90%'}),null);
});
