const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),a=html.indexOf('function predictionFold('),b=html.indexOf('function technicalDetails(',a);
const c={window:{NFLGameLearning:{render:()=>'<section>Late-game report</section>'}},esc:String,aiFirstPanel:()=>'<section>AI detail</section>',aiMatchupPanel:()=>'',periodScorePanel:()=>'<section>Period data</section>'};
vm.createContext(c);new vm.Script(html.slice(a,b)+';this.extras=predictionExtras').runInContext(c);
const g={id:'1',competitors:[{homeAway:'away',team:{displayName:'Detroit Lions',abbreviation:'DET'}},{homeAway:'home',team:{displayName:'Atlanta Falcons',abbreviation:'ATL'}}]},p={winner:'Detroit Lions',winProbability:.8,comparison:{awayScored:27.8,homeScored:14.6,awayAllowed:18.8,homeAllowed:26.6,awayRest:9,homeRest:6}};
test('one visible summary and collapsed evidence; no empty checkpoints or prediction history',()=>{const out=c.extras({id:'nfl'},g,p,null);assert.equal((out.match(/class="prediction-brief"/g)||[]).length,1);assert.match(out,/Key matchup factors/);assert.match(out,/data-pred-fold="live"/);assert.match(out,/data-pred-fold="research"/);assert.doesNotMatch(out,/<details[^>]*\bopen\b|Period score projections|Prediction record|accuracy/);assert.ok(out.indexOf('Key matchup factors')<out.indexOf('Late-game report'))});
test('supported period data remains accessible for basketball',()=>{const out=c.extras({id:'nba'},g,{...p,periodModel:{}},null);assert.match(out,/data-pred-fold="period"/);assert.match(out,/Period data/)});
test('missing market and scores do not fabricate stats',()=>{const out=c.extras({id:'nhl'},g,null,null);assert.doesNotMatch(out,/Kalshi snapshot|Key matchup factors|Points scored/);});


test('Top Winners show actual final and grade immutable pregame picks, never live or missing scores',()=>{
 const start=html.indexOf('function topWinnerResult('),end=html.indexOf('function dailyTopResult(',start),box={esc:String,window:{CurrentscyV4814:require('../dashboard/v4814-settlement.js')},state:{sport:'nba'},pickAuditReport:{scopes:{nba:{recentTop:[]}}}};
 assert.ok(start>=0&&end>start);vm.createContext(box);new vm.Script(html.slice(start,end)+';this.grade=topWinnerResult').runInContext(box);
 const game={id:'g',date:'2026-12-07T23:00:00Z',completed:true,status:'Final',competitors:[{homeAway:'away',score:'110',team:{id:'14',displayName:'Miami Heat',abbreviation:'MIA'}},{homeAway:'home',score:'138',team:{id:'11',displayName:'Indiana Pacers',abbreviation:'IND'}}]};
 const at='2026-12-07T08:00:00Z',now=Date.parse('2026-12-08T04:00:00Z'),pick={winner:'Miami Heat'};
 assert.match(box.grade(game,pick,at,now),/Awaiting verified result/);
 const row={kind:'top',gameId:game.id,kickoff:game.date,capturedAt:at,winner:pick.winner,winnerId:'14',status:'miss',actual:{14:110,11:138},actualWinnerId:'11'};
 box.pickAuditReport.scopes.nba.recentTop=[row];
 assert.match(box.grade(game,pick,at,now),/Final: MIA 110–138 IND/);assert.match(box.grade(game,pick,at,now),/MISS/);
 assert.match(box.grade(game,{winner:'Indiana Pacers'},at,now),/Awaiting verified result/);
 assert.equal(box.grade(game,pick,game.date,now),'');
 box.pickAuditReport.scopes.nba.recentTop=[{...row,actual:null}];
 assert.match(box.grade(game,pick,at,now),/Awaiting verified result/);
});
