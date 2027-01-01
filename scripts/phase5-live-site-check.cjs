const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const run=promisify(execFile),ASSETS=['index.html','dashboard/game-details.css','ai-core/boxing.js','ai-core/form-integrity-v69.js','ai-core/soccer-context.js','ai-core/soccer-tactical-interactions.js','ai-core/ufc-progression-v69.js','ai-core/player-intelligence-v647.js','ai-core/sharp-money-v2.js','dashboard/v647-dashboard.js','dashboard/market-intelligence.js','dashboard/money-flow.js','dashboard/money-flow.css','market-cards/index.json','dashboard/nfl-kickoff.js','dashboard/nfl-kickoff-money.js','dashboard/nfl-kickoff-ui.js','research-ledger/nfl/money-trends.json','research-ledger/nfl/money-now.json','dashboard/nfl-kickoff.css','research-ledger/nfl/kickoff-history.json','dashboard/live-intelligence-v450-ui.js','dashboard/research-ledger-bridge.js','dashboard/calibration-ui.js','dashboard/market-access.js','dashboard/basketball-data.js','dashboard/matchup-history.js','ai-core/production-forecast.js','ai-core/production-learning.js','dashboard/provider-verification-ui.js','dashboard/soccer-research.js','dashboard/soccer-game-learning.js','ai-core/soccer-draw-risk.js','ai-core/soccer-score-floor.js','ai-core/tennis-daily.js','ai-core/tennis-evaluation.js','dashboard/weekly-picks.js','dashboard/nfl-player-picks.js','dashboard/basketball-picks.js','ai-core/ncaa-daily.js','ai-core/ncaa-offense.js','ai-core/ufc.js','ai-core/ufc-factor-learning.js','ai-core/tennis-market.js','ai-core/soccer-hybrid.js','dashboard/matchup-recent-evidence.js','dashboard/game-card.js','dashboard/upset-picks.js','dashboard/soccer-evidence.js','dashboard/soccer-competition-registry.js','dashboard/soccer-schedules.js','dashboard/nfl-winner-evidence.js','dashboard/nfl-market-compare.js','dashboard/market-favorite.js','dashboard/upset-ui.js','dashboard/v4814-settlement.js','dashboard/historical-player-research.js','dashboard/workload-standard-ui.js','ai-core/tactical-intelligence.js','ai-core/margin-learning.js','ai-core/tennis.js','dashboard/tactical-intelligence-ui.js','dashboard/dynamic-parlay.js','dashboard/matchup-parlays.js','dashboard/matchup-board.js','research-ledger/matchup-decisions/results/nfl/401873141.json','research-ledger/matchup-decisions/research-results/nfl/401873141.json'];
const I=require('../dashboard/market-intelligence.js'),access=require('../dashboard/market-access.js');
const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
async function compare(root,base,read=async url=>(await run('curl',['--fail','--silent','--show-error','--location','--max-time','12',url],{encoding:'buffer',maxBuffer:4*1024*1024})).stdout){
 const files=ASSETS.slice();
 const index=path.join(root,'market-cards/index.json');
 if(fs.existsSync(index)){
  const d=JSON.parse(fs.readFileSync(index,'utf8'));
  if(d?.displayPolicy!=='flow-v1'||!Array.isArray(d.reviews)||!d.leagues||/"(?:offers|tickets|money|weights|shares|board|point|line|price|dk_event_id|handle_pct|bets_pct|players|headline)"\s*:/.test(JSON.stringify(d)))throw Error('Invalid market display index');
  const rows=Object.values(d.leagues).filter(l=>l.type==='splits').flatMap(l=>l.games);
  if(rows.length&&d.phase!==2)throw Error('Missing Phase 2 market check');
  for(const x of rows){
   if(!/^[a-f0-9]{32}$/.test(x.card))throw Error('Invalid match reference');
   const file='market-cards/'+x.card+'.json',card=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
   if(card.card!==x.card||card.capturedAt!==x.capturedAt||card.asOf!==x.asOf||card.start!==x.start||!Object.keys(card.offers).length||
      !(card.asOf<=card.capturedAt&&card.capturedAt<card.start))throw Error('Invalid published match');
   for(const [kind,offer] of Object.entries(card.offers)){
    const s=I.analyze(card.first?.[kind],I.observe(card.scope,x.card,kind,offer,x.asOf,x.capturedAt,x.start));
    const raw=card.signals?.[kind],verified=I.review(raw,kind,card.scope,x.start);
    if(!verified?.evidence||!s||access.eligibleForLearning(raw)||access.eligibleForLearning(verified.evidence)||
       ['firstAt','asOf','capturedAt','bets','handle','bigger','toward','basis','reverse','possible'].some(k=>s[k]!==verified[k])||
       JSON.stringify(raw.evidence)!==JSON.stringify(verified.evidence)||
       verified.evidence.available.some(b=>!card.board?.[kind]?.[b]))
      throw Error('Invalid Phase 2 market evidence');
   }
  }
  for(const x of rows.slice(0,2))files.push('market-cards/'+x.card+'.json');
 }
 return Promise.all(files.map(async file=>{try{const expected=digest(fs.readFileSync(path.join(root,file))),actual=digest(await read(new URL(file,base).href));return {file,ok:actual===expected,expected,actual}}catch(e){return {file,ok:false,error:String(e.message).slice(0,250)}}}));
}
async function verifyGameCardFeed(fetcher=fetch,clock=Date.now){
 const base='https://currentscy-picks-api.johnnybawmie.workers.dev/game-card-quotes',now=clock();
 return Promise.all(['nfl','nba'].map(async sport=>{
  const day=t=>new Date(t).toISOString().slice(0,10).replaceAll('-',''),route=sport==='nfl'?'football/nfl':'basketball/nba';
  const r=await fetcher('https://site.api.espn.com/apis/site/v2/sports/'+route+'/scoreboard?dates='+day(now)+'-'+day(now+3*86400000)+'&limit=100',{signal:AbortSignal.timeout(12000)});
  if(!r.ok)return {sport,status:'schedule unavailable'};const j=await r.json(),e=(j.events||[]).find(e=>Date.parse(e.date)>now&&e.competitions?.[0]?.competitors?.length===2);
  if(!e)return {sport,status:'no eligible fixture'};
  const c=e.competitions[0].competitors,away=c.find(x=>x.homeAway==='away')?.team?.abbreviation,home=c.find(x=>x.homeAway==='home')?.team?.abbreviation,kickoff=new Date(e.date).toISOString();
  const response=await fetcher(base+'?'+new URLSearchParams({sport,away,home,kickoff}),{method:'GET',headers:{Accept:'application/json',Origin:'https://currentscy.github.io'},redirect:'error',signal:AbortSignal.timeout(20000)});
  const data=await response.json();if(!response.ok||!data.ok||data.sport!==sport||data.away!==away||data.home!==home||data.kickoff!==kickoff||response.headers.get('access-control-allow-origin')!=='https://currentscy.github.io')throw Error('Invalid authorized game-card response: '+sport+' HTTP '+response.status);
  const q=data.observation;if(q&&(!['SportsGameOdds'].includes(q.source)||!q.book||!Number.isFinite(Date.parse(q.observedAt))||Date.parse(q.observedAt)>=Date.parse(kickoff)||!['away','home'].every(k=>Number.isFinite(q.values?.[k])&&q.values[k]>0&&q.values[k]<1)||Math.abs(q.values.away+q.values.home-1)>.001))throw Error('Invalid exact authorized observation '+sport);
  return {sport,fixture:e.id,authorizedEndpoint:true,verifiedObservation:!!q,source:q?.source||null};
 }));
}
async function main(){const root=process.argv[2]||path.join(__dirname,'..'),base=process.argv[3]||'https://currentscy.github.io/Currentscy-Picks/';for(let i=0;i<6;i++){const rows=await compare(root,base);console.log(JSON.stringify({attempt:i+1,assets:rows}));if(rows.every(r=>r.ok)){console.log(JSON.stringify({gameCardFeed:await verifyGameCardFeed()}));return}if(i<5)await new Promise(r=>setTimeout(r,10000))}throw Error('Published website did not match the release assets')}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={ASSETS,digest,compare,verifyGameCardFeed};


