'use strict';
// Read-only public-site browser acceptance. No mock fixtures, accounts or orders.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const site='https://currentscy.github.io/Currentscy-Picks/',now=Date.now();
const expected=Array.from({length:30},(_,i)=>String(i+1)).concat(['33','34']);
const report={generatedAt:new Date(now).toISOString(),site,scope:'Live Chromium UI and fresh fixture identity; rendering is not prediction accuracy or live quote verification',sections:[],fixtures:[],missingTeamIds:expected.slice(),errors:[]};
const snapshot=JSON.parse(fs.readFileSync('research-ledger/matchup-decisions/nfl-tactical-current.json','utf8'));
const fixtures=Object.values(snapshot.games||{}).filter(g=>Date.parse(g.kickoff)>now&&Date.parse(g.observedAt)<=now&&now-Date.parse(g.observedAt)<72*3600000&&Date.parse(g.observedAt)<Date.parse(g.kickoff)&&expected.includes(String(g.awayId))&&expected.includes(String(g.homeId))&&g.awayId!==g.homeId);
(async()=>{
 let browser;const teams=new Set();
 try{
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'America/Los_Angeles'});
  page.setDefaultTimeout(25000);
  page.on('pageerror',e=>report.errors.push(String(e.message).slice(0,250)));
  const ready=async()=>{assert.equal(await page.locator('#view [data-render-recovery]').count(),0,'render recovery displayed');};
  await page.goto(site+'?nfl-browser-check='+now,{waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('#view [data-sport="nfl"]').first().click();
  await page.waitForFunction(()=>state.page==='sport'&&state.sport==='nfl'&&['ready','partial','error'].includes(scheduleHealth.nfl?.status),null,{timeout:90000});
  const switchSportTab=async tab=>{
   await page.locator('#view [data-stab="'+tab+'"]').click();
   await page.waitForFunction(t=>state.page==='sport'&&state.sportTab===t&&document.querySelector('#view [data-stab="'+t+'"].active'),tab);
   await ready();report.sections.push({tab,rendered:true});
  };
  await switchSportTab('Top Winners');await switchSportTab('Top Upsets');await switchSportTab('Player Picks');await switchSportTab('All Games');
  const live=await page.evaluate(()=> (scheduleCache.nfl||[]).map(g=>({id:String(g.id),kickoff:g.date,awayId:String(g.competitors?.find(c=>c.homeAway==='away')?.team?.id),homeId:String(g.competitors?.find(c=>c.homeAway==='home')?.team?.id)})));
  const byId=new Map(live.map(g=>[g.id,g]));
  for(const g of fixtures){
   const id=String(g.gameId),record={gameId:id,awayId:String(g.awayId),homeId:String(g.homeId),tabs:[],passed:false};report.fixtures.push(record);
   try{
    const l=byId.get(id);assert.ok(l&&Date.parse(l.kickoff)===Date.parse(g.kickoff)&&l.awayId===record.awayId&&l.homeId===record.homeId,'live schedule identity mismatch');
    await page.locator('#view .game-row[data-game="'+id+'"]:not(.completed-game)').click();
    await page.waitForFunction(id=>state.page==='game'&&String(state.game)===id&&!!document.querySelector('#view .game-layout'),id);
    for(const tab of ['Prediction','Matchup','Players','Injuries','Parlays']){
     await page.locator('#view [data-tab="'+tab+'"]').click();
     await page.waitForFunction(t=>state.tab===t&&document.querySelector('#view [data-tab="'+t+'"][aria-selected="true"]'),tab);
     await ready();
     if(tab==='Prediction')assert.ok(await page.locator('#view .score-card').count(),'missing score panel');
     if(tab==='Players')assert.ok((await page.locator('#view').innerText()).includes('Player statistics'),'missing player statistics');
     if(tab==='Injuries')assert.ok(await page.locator('#view .evidence-panel').count(),'missing injury panel');
     if(tab==='Parlays'){assert.ok(await page.locator('#view .matchup-parlays').count(),'missing parlay panel');record.parlayPanel=(await page.locator('#view .matchup-parlays h2').first().innerText()).slice(0,120);}
     record.tabs.push(tab);
    }
    record.passed=true;teams.add(record.awayId);teams.add(record.homeId);
   }catch(e){record.error=String(e.message).slice(0,300);}
   // Restore the already loaded schedule without issuing 17 redundant schedule requests.
   await page.evaluate(()=>{state.page='sport';state.sportTab='All Games';render()});
  }
 }catch(e){report.errors.push(String(e.message).slice(0,300));}
 finally{
  if(browser)await browser.close();
  report.verifiedTeams=teams.size;report.missingTeamIds=expected.filter(id=>!teams.has(id));
  report.passed=report.missingTeamIds.length===0&&report.fixtures.length>0&&report.fixtures.every(x=>x.passed)&&report.sections.length===4&&report.errors.length===0;
  fs.writeFileSync('nfl-browser-acceptance.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
 }
})().catch(e=>{console.error(e);process.exitCode=1});
