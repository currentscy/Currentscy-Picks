const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const run=promisify(execFile),ASSETS=['index.html','game-card.js','upset-picks.js','soccer-evidence.js','soccer-competition-registry.js','nfl-winner-evidence.js','nfl-market-compare.js','market-favorite.js','upset-ui.js','v4814-settlement.js','historical-player-research.js','workload-standard-ui.js','ai-core/tactical-intelligence.js','ai-core/tennis.js','tactical-intelligence-ui.js','dynamic-parlay.js','matchup-parlays.js','matchup-board.js'];
const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
async function compare(root,base,read=async url=>(await run('curl',['--fail','--silent','--show-error','--location','--max-time','12',url],{encoding:'buffer',maxBuffer:4*1024*1024})).stdout){
 return Promise.all(ASSETS.map(async file=>{try{const expected=digest(fs.readFileSync(path.join(root,file))),actual=digest(await read(new URL(file,base).href));return {file,ok:actual===expected,expected,actual}}catch(e){return {file,ok:false,error:String(e.message).slice(0,250)}}}));
}
async function main(){const root=process.argv[2]||path.join(__dirname,'..'),base=process.argv[3]||'https://currentscy.github.io/Currentscy-Picks/';for(let i=0;i<6;i++){const rows=await compare(root,base);console.log(JSON.stringify({attempt:i+1,assets:rows}));if(rows.every(r=>r.ok))return;if(i<5)await new Promise(r=>setTimeout(r,10000))}throw Error('Published website did not match the release assets')}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={ASSETS,digest,compare};
