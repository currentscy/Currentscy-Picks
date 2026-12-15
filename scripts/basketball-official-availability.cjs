'use strict';
const T=require('../ai-core/tactical-intelligence.js'),ts=Date.parse,finite=Number.isFinite;
function build(g,d,now=Date.now()){
 const pair=T.sides(g),kick=ts(g.kickoff),at=ts(d?.generatedAt),issued=ts(d?.issuedAt),x=d?.games?.[String(g.gameId)];
 if(g.scope!=='nba'||!pair||!finite(now)||!finite(kick)||now>=kick||d?.version!=='nba-official-availability-v1'||d.productionChanged!==false||!finite(at)||!finite(issued)||issued>at||at>now||now-issued>90*60000||!/^https:\/\/ak-static\.cms\.nba\.com\/referee\/injury\/Injury-Report_\d{4}-\d{2}-\d{2}_\d{2}_\d{2}(AM|PM)\.pdf$/.test(d.source||'')||x?.gameId!==String(g.gameId)||ts(x.kickoff)!==kick)return null;
 const sides={};for(const side of ['away','home']){
  const v=x.sides?.[side];if(v?.teamId!==pair[side].id||!['reported_entries','not_submitted','empty_report_not_clearance'].includes(v.state)||!Array.isArray(v.players)||v.players.length>40||v.players.some(p=>typeof p.name!=='string'||!p.name.trim()||!['Out','Doubtful','Questionable','Probable','Available'].includes(p.status))||new Set(v.players.map(p=>p.name)).size!==v.players.length||(v.state==='reported_entries')!==(v.players.length>0))return null;
  sides[side]={teamId:v.teamId,state:v.state,players:v.players.map(p=>({name:p.name,status:p.status}))};
 }
 return {version:d.version,gameId:String(g.gameId),kickoff:g.kickoff,observedAt:d.generatedAt,issuedAt:d.issuedAt,source:d.source,sides,productionChanged:false,playerIdentityLinked:false,startingLineupsConfirmed:false};
}
module.exports={build};
