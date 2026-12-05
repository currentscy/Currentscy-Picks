const fs=require('node:fs'),M=require('../ai-core/ufc-career.js');
const input=process.argv[2];if(!input||!fs.existsSync(input))throw Error('Missing career replay input');
const report=M.backtest(JSON.parse(fs.readFileSync(input,'utf8')));fs.writeFileSync('research-ledger/ufc/career-evaluation.json',JSON.stringify({observedAt:new Date().toISOString(),...report})+'\n');console.log(JSON.stringify(report));
