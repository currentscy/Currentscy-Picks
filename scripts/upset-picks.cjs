/* Shared pregame publication and immutable audit records. */
const fs=require('node:fs'),path=require('node:path'),U=require('../dashboard/upset-picks.js'),A=require('./pick-audit.cjs');
const root=path.join(__dirname,'../research-ledger/upsets');
const file=(scope,key)=>path.join(root,A.scopePath(scope),key+'.json');
function read(){return null}
function hasBoard(){return false}
function compactGame(g){const teamKeys=['id','displayName','shortDisplayName','name','abbreviation','location','logo','color','alternateColor'],gameKeys=['id','date','name','sourceEventId','sourcePath','status','completed','week','seasonType','surface','bestOf','scheduledRounds','tier'];return {...Object.fromEntries(gameKeys.filter(k=>g[k]!==undefined).map(k=>[k,g[k]])),competitors:(g.competitors||[]).map(c=>({homeAway:c.homeAway,team:Object.fromEntries(teamKeys.filter(k=>c.team?.[k]!==undefined).map(k=>[k,c.team[k]]))}))}}
function compactForecast(p){const keys=['winner','winnerId','awayScore','homeScore','rankScore','basketballPreselection','winProbability','probabilityUncalibrated','historySample','soccerIntelligence','nflIntelligence','ncaaOffense','comparison','modelVersion','version','reason','method','risk','marketComparison','eligible','projected','factors','features'];const compact=Object.fromEntries(keys.filter(k=>p[k]!==undefined).map(k=>[k,p[k]]));const h=p.scoreIntegrity?.hybrid;if(p.nflIntelligence?.tacticalPolicy==='nfl-hybrid-team-v1'&&h?.policy==='nfl-hybrid-team-v1'&&Number.isFinite(p.awayScore)&&Number.isFinite(p.homeScore)&&h.combined?.away===p.awayScore&&h.combined?.home===p.homeScore){compact.scoreIntegrity={hybrid:{policy:h.policy,combined:{away:p.awayScore,home:p.homeScore}}}}return compact}
// This board requires an exchange underdog. Never substitute invented odds.
async function publish(scope,key){return {scope,key,status:'disabled',entries:[]}}
async function tennis(){return publish('tennis',U.day(Date.now()))}
module.exports={publish,hasBoard,read,tennis,compactForecast};
