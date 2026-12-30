// Local-only test in an isolated browser profile with synthetic, short-lived readings.
'use strict';
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'football-ui-'));
try {
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  const panel=['dashboard/nfl-kickoff.js','dashboard/nfl-kickoff-money.js','dashboard/nfl-kickoff-ui.js'].map(read).join('\n');
  const sample=JSON.parse(read('research-ledger/nfl/kickoff-history.json'));
  const index=path.join(tmp,'index.html');
  fs.writeFileSync(index,`<!doctype html><meta charset="utf-8">
    <style>body{margin:0;font:16px system-ui}main{width:344px}*{box-sizing:border-box}
    ${read('dashboard/nfl-kickoff.css')}</style><main><div class="game-layout"><div class="score-card"></div></div></main>
    <script>${panel}</script>
    <script>
    const now=Math.floor(Date.now()/1000), start=now+900;
    const game={id:'909',date:new Date(start*1000).toISOString(),statusState:'pre',completed:false,
      competitors:[{homeAway:'home',team:{abbreviation:'SEA'}},{homeAway:'away',team:{abbreviation:'DAL'}}]};
    const live={version:1,status:'connected',games:{'909':{game:[start,'DAL','SEA'],asOf:now-90,spread:[71,47,1]}}};
    const history=${JSON.stringify({version:1,games:sample.games.slice(0,285),splits:null})};
    window.fetch=async path=>Response.json(path.includes('money-now')?live:path.includes('money-trends')?{version:1,results:{}}:history);
    const el=s=>document.querySelector(s), money=()=>el('.kh-money').textContent;
    CurrentscyKickoffUI.mount(el('main'),game);
    el('details').open=true;
    function check(v,label){if(!v)throw Error(label)}
    setTimeout(()=>{
      try{
        check(money().includes('71%')&&money().includes('29%'),'both teams');
        const type=el('[data-kh=type]');
        type.value='Moneyline';type.onchange();
        check(!money().includes('71%'),'separate markets');
        el('.kh-enter').open=true;
        el('[name=Money]').value='64';el('[name=Tickets]').value='43';el('.kh-save').click();
        check(money().includes('64%')&&money().includes('36%'),'saved moneyline');
        type.value='Spread';type.onchange();
        check(!money().includes('My entry'),'no leak');
        el('.kh-enter').open=true;
        el('[name=Money]').value='62';el('[name=Tickets]').value='40';el('[name=Line]').value='-3.5';el('.kh-save').click();
        check(money().includes('62%')&&money().includes('38%')&&money().includes('71%'),'separate sources');
        check(el('main').scrollWidth<=345,'mobile overflow');
        el('[data-remove]').click();
        check(!money().includes('My entry'),'clear one');
        type.value='Moneyline';type.onchange();
        check(money().includes('64%'),'restored local entry');
        document.body.dataset.outcome='passed';
      }catch(e){document.body.dataset.outcome=String(e)}
    },300);
    </script>`);
  const dom=execFileSync('google-chrome',['--headless','--no-first-run','--disable-background-networking',
    '--user-data-dir='+path.join(tmp,'profile'),'--window-size=360,840','--virtual-time-budget=1500','--dump-dom','file://'+index],
    {encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']});
  if(!dom.includes('<body data-outcome="passed">')) throw Error('NFL UI check '+(dom.match(/<body[^>]*>/)?.[0]||'unavailable'));
  console.log('Mobile NFL comparison, local entries, and source isolation passed');
}finally{
  fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3});
}
