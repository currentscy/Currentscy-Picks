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
 const base='https://currentscy-picks-api.johnnybawmie.workers.dev/game-card-quotes';
 return Promise.all(['KXNFLGAME','KXNBAGAME'].map(async series=>{
  const response=await fetcher(base+'?series='+series,{method:'GET',headers:{Accept:'application/json',Origin:'https://currentscy.github.io'},redirect:'error',signal:AbortSignal.timeout(15000)});
  const data=await response.json();
  if(!response.ok||!data.ok){let direct='not checked';try{const anchor=new URL('https://external-api-read.kalshi.com/trade-api/v2/events');anchor.search=new URLSearchParams({series_ticker:series,status:'open',with_nested_markets:'true',limit:'1'});const probe=await fetcher(anchor.href,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(8000)});direct='HTTP '+probe.status;if(probe.ok){const x=await probe.json();direct+='; '+(Array.isArray(x.events)?x.events.length:'invalid')+' event(s)';}}catch(e){direct=String(e.name)+': '+String(e.message).slice(0,100)}throw Error('Game-card '+series+' HTTP '+response.status+': '+String(data.error||'unavailable')+(data.upstreamStatus?' (upstream '+data.upstreamStatus+')':'')+' '+[data.stage,data.reason,data.detail].filter(Boolean).join(' ')+'; official API probe: '+direct);}
  const at=Date.parse(data.observedAt),now=clock();
  if(data.series!==series||!Array.isArray(data.events)||!Number.isFinite(at)||at>now||now-at>90000||response.headers.get('access-control-allow-origin')!=='*')throw Error('Invalid public game-card catalog '+series);
  for(const e of data.events){
   if(e.series_ticker!==series||!String(e.event_ticker).startsWith(series+'-')||!Array.isArray(e.markets)||![2,3].includes(e.markets.length)||e.markets.some(m=>m.event_ticker!==e.event_ticker||!Number.isFinite(m.yes_ask_dollars)||m.yes_ask_dollars<=0||m.yes_ask_dollars>=1||!Number.isFinite(m.yes_bid_dollars)||m.yes_bid_dollars<0||m.yes_bid_dollars>m.yes_ask_dollars))throw Error('Invalid verified public quote '+series);
  }
  // Match a real public scoreboard to the already-validated catalog, without
  // forecasting, storing quotes, or exposing private account information.
  const U=require('../dashboard/upset-picks.js'),N=require('../dashboard/nfl-winner-evidence.js'),F=require('../dashboard/market-favorite.js');
  const sport=series==='KXNFLGAME'?'nfl':'nba',route=sport==='nfl'?'football/nfl':'basketball/nba';
  let identityCheck='schedule unavailable',matched=[];
  try{
   const dateRange=U.day(now)+'-'+U.day(now+14*86400000),schedule=await fetcher('https://site.api.espn.com/apis/site/v2/sports/'+route+'/scoreboard?dates='+dateRange+'&limit=500',{method:'GET',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
   if(schedule.ok){const body=await schedule.json();if(Array.isArray(body.events)){identityCheck='checked';
    for(const e of body.events){
     const g={id:String(e.id),date:e.date,completed:e.status?.type?.completed===true,statusState:e.status?.type?.state,competitors:e.competitions?.[0]?.competitors||[]};
     if(g.completed||!Number.isFinite(Date.parse(g.date))||!U.uniqueDailyFixture(g,body.events.map(x=>({date:x.date,competitors:x.competitions?.[0]?.competitors||[]}))))continue;
     const live=Date.parse(g.date)<=at;if(live&&g.statusState!=='in')continue;
     const quote=sport==='nfl'?N.marketFor(g,data.events,data.observedAt,live):U.marketFor(g,sport,data.events,data.observedAt,live);
     if(F.fromQuotes(g,null,sport,quote,clock(),false,live))matched.push(g.competitors.map(c=>c.team?.displayName).join(' vs '));
    }
   }}
  }catch(e){identityCheck='schedule check unavailable: '+String(e.name||'Error')}
  return {series,events:data.events.length,contracts:data.events.reduce((n,e)=>n+e.markets.length,0),observedAt:data.observedAt,identityCheck,matchedFixtures:matched.length,examples:matched.slice(0,3)};
 }));
}
async function main(){const root=process.argv[2]||path.join(__dirname,'..'),base=process.argv[3]||'https://currentscy.github.io/Currentscy-Picks/';for(let i=0;i<6;i++){const rows=await compare(root,base);console.log(JSON.stringify({attempt:i+1,assets:rows}));if(rows.every(r=>r.ok)){console.log(JSON.stringify({gameCardFeed:await verifyGameCardFeed()}));return}if(i<5)await new Promise(r=>setTimeout(r,10000))}throw Error('Published website did not match the release assets')}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={ASSETS,digest,compare,verifyGameCardFeed};


