const fs=require('node:fs'),path=require('node:path'),M=require('../ai-core/ufc.js');
const root=path.join(__dirname,'../research-ledger/ufc'),input=path.join(root,'.replay-input.tmp');
if(!fs.existsSync(input)){console.log('No new UFC replay evidence');process.exit(0)}
const rows=JSON.parse(fs.readFileSync(input,'utf8'));const report=M.backtest(rows);fs.unlinkSync(input);fs.writeFileSync(path.join(root,'evaluation.json'),JSON.stringify({observedAt:new Date().toISOString(),...report})+'\n');console.log(JSON.stringify(report));
