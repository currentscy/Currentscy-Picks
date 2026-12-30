'use strict';
// Run the actual display and IndexedDB in a phone-width frame. The loopback
// server exposes only this synthetic match and the three production scripts.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const http=require('node:http'),{spawn}=require('node:child_process');
const chrome=['/usr/bin/google-chrome','/opt/google/chrome/chrome'].find(f=>fs.existsSync(f));

async function exercise({game,now,start}){
 const check=(condition,message)=>{if(!condition)throw Error(message)};
 const step=Number(sessionStorage.getItem('step')||0);
 const text=()=>document.querySelector('.money-flow')?.innerText||'';
 const wait=async value=>{
  for(let i=0;i<120;i++){
   if(text().includes(value))return;
   await new Promise(resolve=>setTimeout(resolve,50));
  }
  throw Error('Missing '+value+' at step '+step);
 };
 try{
  Date.now=()=>1000*[now-3600,now,now,start+900,start+900][step];
  if(step>=3)Object.assign(game,{completed:true,statusState:'post'});
  window.CurrentscyMoneyFlowUI.mount(document.querySelector('main'),'nfl',game,'nfl');
  await wait(step<3?'Pregame split saved on this device.':'Possible sharp action');
  check(innerWidth===375&&document.documentElement.scrollWidth<=innerWidth,'Mobile overflow');
  if(step===0)check(text().includes('One reading')&&!text().includes('Possible sharp action'),'False movement');
  if(step===1)check(text().includes('4.3×')&&text().includes('crossed 3')&&text().includes('Possible sharp action'),'Missing evidence');
  if(step>=1)check(['Very strong evidence','Pinnacle','FanDuel','Injuries checked','NFL key number crossed'].every(s=>text().includes(s)),'Missing Phase 2 evidence on step '+step);
  if(step===3){
   check(text().includes('2 readings')&&text().includes('55%'),'Lost or duplicated device history');
   const chooser=document.querySelector('.mf-history');
   chooser.selectedIndex=1;chooser.dispatchEvent(new Event('change'));
   await wait('One reading');
   await new Promise((resolve,reject)=>{
    const req=indexedDB.deleteDatabase('currentscy-display-v1');
    req.onsuccess=resolve;req.onerror=req.onblocked=()=>reject(Error('Device reset failed'));
   });
  }
  if(step===4){
   check(!text().includes('55%')&&!text().includes('22%')&&text().includes('Last pregame signal'),'Device data leaked');
   await fetch('/result/ok');return;
  }
  sessionStorage.setItem('step',String(step+1));
  location.reload();
 }catch(e){await fetch('/result/'+encodeURIComponent(e.message))}
}

async function run({game,now,start,builds}){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'flow-browser-'));
 const asset=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
 const html=asset('index.html'),style=html.slice(html.indexOf('<style>'),html.indexOf('</style></head>')+8);
 const scripts=['dashboard/market-access.js','dashboard/market-intelligence.js','dashboard/money-flow.js'];
 const frame='<!doctype html><meta charset="utf-8">'+style+'<style>'+asset('dashboard/money-flow.css')+'</style>'+
  '<main class="shell"><div class="frame"><div id="view"><div class="game-layout"><div class="score-card" hidden></div></div></div></div></main>'+
  scripts.map(name=>'<script>'+asset(name)+'</script>').join('')+
  '<script>('+exercise.toString()+')('+JSON.stringify({game,now,start})+')</script>';
 let phase=0,proc,timer;
 let done,fail;
 const result=new Promise((resolve,reject)=>{done=resolve;fail=reject});
 const server=http.createServer((req,res)=>{
  const url=req.url.split('?')[0];
  if(url.startsWith('/result/')){
   res.end();const report=decodeURIComponent(url.slice(8));
   if(report==='ok')done();else fail(Error(report));return;
  }
  res.setHeader('Cache-Control','no-store');
  if(url==='/'||url==='/fixture'){
   res.setHeader('Content-Type','text/html; charset=utf-8');
   res.end(url==='/'?'<iframe width="375" height="1024" src="/fixture"></iframe>':frame);return;
  }
  if(url==='/market-cards/index.json'){
   const build=builds[[0,1,1,2,2][phase++]];
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify(build?.index));return;
  }
  const card=builds[phase===1?0:1].cards.get(path.basename(url,'.json'));
  if(card&&phase<=3){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(card));return}
  res.writeHead(404);res.end();
 });
 try{
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  proc=spawn(chrome,['--headless','--disable-gpu','--disable-background-networking','--no-first-run',
    '--no-default-browser-check','--user-data-dir='+home,'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'});
  proc.once('error',fail);proc.once('exit',code=>fail(Error('Chrome exited '+code)));
  timer=setTimeout(()=>fail(Error('Timed out at market display step '+phase)),25000);
  await result;
  return phase;
 }finally{
  clearTimeout(timer);server.close();server.closeAllConnections();
  if(proc?.pid&&proc.exitCode===null&&proc.signalCode===null){
   await new Promise(resolve=>{
    proc.once('close',resolve);
    proc.kill();
    setTimeout(resolve,4000).unref();
   });
  }
  // Chrome helpers may flush the temporary profile after the parent exits.
  // Await asynchronous removal with backoff, keeping assertion errors visible.
  await fs.promises.rm(home,{recursive:true,force:true,maxRetries:8,retryDelay:200}).catch(err=>{
   if(err.code!=='ENOTEMPTY'&&err.code!=='EBUSY')throw err;
   console.warn('Browser profile remained busy on the disposable test runner.');
  });
 }
}
module.exports={chrome,run};
