// V4.7: private, bounded derived evidence. No raw provider rows leave this module.
import {outboundFetch,transportSignal} from './provider-transport.mjs';
const finite=Number.isFinite,ts=Date.parse,normal=x=>String(x??'').toLowerCase().replace(/[^a-z0-9]/g,''),abbr=x=>({LAR:'LA',WSH:'WAS',JAC:'JAX'}[x]||x),day=x=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x));
const teams=new Set('ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LA LAC LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS'.split(' '));
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x),id=x=>typeof x==='string'&&/^\d{1,12}$/.test(x),pos=x=>String(x||'').toUpperCase();
const risk=x=>/^(out|doubtful|questionable|ir|injured reserve|inactive)$/i.test(String(x||'').trim());
export function validFixtures(rows,now){
 if(!Array.isArray(rows)||rows.length>16)return [];
 const seen=new Set(),out=[];
 for(const g of rows){if(!id(g?.gameId)||seen.has(g.gameId)||!finite(ts(g.kickoff))||ts(g.kickoff)<=now||ts(g.kickoff)>now+14*86400000||!teams.has(abbr(g.away))||!teams.has(abbr(g.home))||abbr(g.away)===abbr(g.home)||!id(g.awayId)||!id(g.homeId)||g.awayId===g.homeId)continue;
  const history={},players={};for(const side of ['away','home']){
   history[side]=(Array.isArray(g.history?.[side])?g.history[side]:[]).slice(0,5).filter(x=>id(x?.id)&&date(x.day)&&x.day<day(g.kickoff)&&teams.has(abbr(x.away))&&teams.has(abbr(x.home))&&abbr(x.away)!==abbr(x.home)&&[x.awayScore,x.homeScore].every(v=>Number.isInteger(v)&&v>=0&&v<=150)&&[abbr(x.away),abbr(x.home)].includes(abbr(g[side])));
   players[side]=(Array.isArray(g.players?.[side])?g.players[side]:[]).slice(0,40).filter(x=>id(x?.id)&&typeof x.name==='string'&&x.name.length<=100&&normal(x.name).length>=4&&/^[A-Z0-9]{1,4}$/.test(pos(x.pos))&&Number.isInteger(x.rank)&&x.rank>=1&&x.rank<=4);
  }seen.add(g.gameId);out.push({...g,history,players});
 }return out;
}
function unique(rows,key){const m=new Map();for(const r of rows){const k=key(r);if(k)m.set(k,m.has(k)?null:r);}return m;}
function fresh(row,now,kick,max){const at=ts(row?.updated_at);return finite(at)&&at<=now&&at<kick&&now-at<=max;}
// Provider ranks can be serialized as numeric strings. Explicit position aliases
// retain a distinction between depth-slot rank and broad position-group rank.
const rank=x=>typeof x==='number'&&Number.isInteger(x)&&x>=1&&x<=4?x:typeof x==='string'&&/^[1-4]$/.test(x.trim())?Number(x):null;
const role=x=>{const k=String(x??'').toUpperCase().replace(/[^A-Z0-9]/g,'');return ({QUARTERBACK:'QB',RUNNINGBACK:'RB',HALFBACK:'RB',HB:'RB',WIDERECEIVER:'WR',TIGHTEND:'TE',FULLBACK:'FB',LEFTWIDERECEIVER:'WR',RIGHTWIDERECEIVER:'WR',SLOTRECEIVER:'WR',LWR:'WR',RWR:'WR',SLWR:'WR',SWR:'WR',WR1:'WR',WR2:'WR',WR3:'WR'})[k]||k;};
const providerId=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0?String(x):typeof x==='string'&&/^\d{1,16}$/.test(x)?x:null;
const rowTeam=r=>abbr(String(r?.team??r?.team_abbr??r?.team_abbreviation??'').toUpperCase()),rowName=r=>normal(r?.player_name),rowPos=r=>{const raw=[r?.position?.abbreviation,r?.position,r?.position_abbr,r?.position_code,r?.position_name,r?.depth_position,r?.depth_chart_position,r?.position_group,r?.pos].filter(x=>typeof x==='string').map(role).filter(x=>['QB','RB','FB','WR','TE','LT','LG','C','RG','RT','DE','DT','EDGE','CB','S','LB','K','P','LS'].includes(x));const roles=[...new Set(raw)];if(roles.length>1)return 'CONFLICT';return roles[0]||r?.verifiedPositionFilter||'';};
// Stable Statyx player ID joins the free player directory to the two personnel feeds.
function directoryId(r){return providerId(r?.player_id??r?.id);}
function directoryName(r){return normal(r?.player_name??r?.full_name??r?.name??r?.display_name);}
function directoryTeam(r){return rowTeam(r);}
function safeDirectory(rows){return unique(rows.filter(r=>directoryId(r)&&directoryName(r)&&teams.has(directoryTeam(r))&&rowPos(r)&&rowPos(r)!=='CONFLICT'),directoryId);}
export function derive(fixtures,{games=[],rosters=[],depth=[],injuries=[],directory=[]},season,now){
 const dir=safeDirectory(directory);
 const enrich=r=>{const d=dir.get(providerId(r.player_id));if(!d||directoryName(d)!==rowName(r)||directoryTeam(d)!==rowTeam(r))return r;
 const dp=rowPos(d),rp=rowPos(r);if(rp&&rp!==dp)return {...r,identityConflict:true};
 return {...r,verifiedPositionFilter:dp};};
 depth=depth.map(enrich).filter(r=>!r.identityConflict);injuries=injuries.map(enrich).filter(r=>!r.identityConflict);
 const gi=unique(games.filter(r=>Number(r.season)===season&&r.game_type==='REG'&&date(r.game_date)&&typeof r.game_id==='string'&&teams.has(abbr(r.away_team))&&teams.has(abbr(r.home_team))),r=>[r.game_date,abbr(r.away_team),abbr(r.home_team)].join('|'));
 const d=unique(depth.filter(r=>fresh(r,now,Infinity,36*3600000)&&rank(r.depth)!==null&&rowName(r)&&teams.has(rowTeam(r))),r=>[rowTeam(r),rowName(r),rowPos(r)].join('|'));
 const inj=unique(injuries.filter(r=>fresh(r,now,Infinity,6*3600000)&&rowName(r)&&teams.has(rowTeam(r))&&providerId(r.player_id)&&risk(r.status)),r=>[rowTeam(r),rowName(r),providerId(r.player_id)].join('|'));
 const depthNames=unique(depth.filter(r=>fresh(r,now,Infinity,36*3600000)&&rowName(r)&&teams.has(rowTeam(r))&&providerId(r.player_id)),r=>[rowTeam(r),rowName(r)].join('|'));
 const roster=unique(rosters.filter(r=>Number(r.season)===season&&rowName(r)&&teams.has(rowTeam(r))),r=>[rowTeam(r),rowName(r),rowPos(r)].join('|'));
 const out={};for(const g of fixtures){const kickoff=ts(g.kickoff),sides={};
  for(const side of ['away','home']){
   let matched=0,conflicts=0,depthMatched=0,depthDisputed=0,rosterMatched=0,depthIdentityMatched=0,injuryIdentityMatched=0;const risky=[],availability=[];
   for(const h of unique(g.history[side],x=>x.id).values()){if(!h)continue;const r=gi.get([h.day,abbr(h.away),abbr(h.home)].join('|'));if(!r||![r.away_score,r.home_score].every(Number.isInteger))continue;if(r.away_score===h.awayScore&&r.home_score===h.homeScore)matched++;else conflicts++;}
   const byName=unique(g.players[side],x=>normal(x.name));for(const p of byName.values()){if(!p)continue;const nameKey=[abbr(g[side]),normal(p.name)].join('|'),k=[nameKey,role(p.pos)].join('|'),chart=d.get(k),rr=roster.get(k);if(rr)rosterMatched++;
    // Use the existing exact position/name/team join for depth; a roster-confirmed
    // unique Statyx identity can additionally support an injury join when rank is unavailable.
    const bridge=chart|| (rr?depthNames.get(nameKey):null);
    if(bridge&&providerId(bridge.player_id)&&fresh(bridge,now,kickoff,36*3600000)&&(rowPos(bridge)===role(p.pos)||(!rowPos(bridge)&&!!rr))){
     depthIdentityMatched++;
     const i=inj.get([nameKey,providerId(bridge.player_id)].join('|'));if(i&&fresh(i,now,kickoff,6*3600000)){injuryIdentityMatched++;const status=/^(out|ir|injured reserve|inactive)$/i.test(String(i.status).trim())?'out':/^doubtful$/i.test(String(i.status).trim())?'doubtful':'questionable';availability.push({id:p.id,position:role(p.pos),rank:p.rank,status,observedAt:i.updated_at});if(p.rank===1)risky.push(p.id);}
    }
    if(!chart||!fresh(chart,now,kickoff,36*3600000))continue;
    // WR alignment-slot ranks aren't necessarily comparable to ESPN WR group ranks.
    if(rank(chart.depth)===p.rank)depthMatched++;else if(role(p.pos)!=='WR')depthDisputed++;
   }
   sides[side]={matchedFinals:matched,conflictingFinals:conflicts,depthMatched,depthDisputed,rosterMatched,depthIdentityMatched,injuryIdentityMatched,riskyStarterIds:[...new Set(risky)],availability};
  }
  out[g.gameId]={gameId:g.gameId,kickoff:g.kickoff,awayId:g.awayId,homeId:g.homeId,observedAt:new Date(now).toISOString(),sides};
 }return out;
}
async function read(base,key,path,fetcher){if(!key)return {state:'missing-secret',rows:[]};try{const r=await fetcher(base+path,{headers:{...(base.includes('bigballsdata')?{Authorization:'Bearer '+key}:{'x-api-key':key}),Accept:'application/json'},signal:transportSignal(),redirect:'manual'});if(!r.ok)return {state:r.status===403?'restricted':r.status===429?'rate-limited':r.status===401?'unauthorized':'unavailable',rows:[]};const j=await r.json();if(!Array.isArray(j?.data)||j.error)return {state:'invalid-schema',rows:[]};return {state:'received',rows:j.data.filter(x=>x&&typeof x==='object'&&!Array.isArray(x)),remaining:r.headers.get('RateLimit-Remaining')??r.headers.get('X-RateLimit-Remaining'),page:j.pagination??j.meta};}catch{return {state:'unavailable',rows:[]}}}
// Each provider has a fixed request ceiling; use the documented offsets, not first-page samples.
export async function paged(base,key,path,limit,maxPages,fetcher,budget){
 const rows=[],seen=new Set();let state='skipped',pages=0,offset=0,complete=false;
 for(let i=0;i<maxPages&&budget.left>0;i++){
  budget.left--;
  const r=await read(base,key,path+'&limit='+limit+'&offset='+offset,fetcher);
  state=r.state;if(r.remaining!=null&&/^\d+$/.test(r.remaining))budget.left=Math.min(budget.left,Number(r.remaining));
  if(r.state!=='received'){if(['rate-limited','unauthorized','missing-secret'].includes(r.state))budget.left=0;break;}
  pages++;
  const fingerprint=JSON.stringify(r.rows);if(seen.has(fingerprint)&&r.rows.length){state='repeated-page';break;}seen.add(fingerprint);
  const applied=r.page?.offset;if(Number.isInteger(applied)&&applied!==offset){state='offset-mismatch';break;}
  const requested=new URL(base+path).searchParams.get('position'),echo=typeof r.page?.position==='string'?role(r.page.position):null;
  const verifiedPositionFilter=requested&&echo===role(requested)?echo:null;
  rows.push(...r.rows.map(row=>verifiedPositionFilter?{...row,verifiedPositionFilter}:row));
  const pageSize=Number.isInteger(r.page?.limit)&&r.page.limit>0?r.page.limit:limit;
  if(r.rows.length<pageSize||Number.isInteger(r.page?.total)&&offset+r.rows.length>=r.page.total){complete=true;break;}
  offset+=r.rows.length;if(!r.rows.length){complete=true;break;}
 }
 return {state:rows.length?'received':state,rows,pages,complete};
}
export async function collectV47(env,fixtures,{fetcher=outboundFetch,now=Date.now()}={}){
 const season=new Date(now).getUTCFullYear()-(new Date(now).getUTCMonth()<6?1:0),b='https://api.bigballsdata.com',s='https://api.statyx.io';
 const bb={left:12},st={left:20};
 const [big,stat]=await Promise.all([
  (async()=>{const games=await paged(b,env.BIGBALLS_API_KEY,'/v1/nfl/games?season='+season+'&type=REG',200,3,fetcher,bb);
   const rosters=await paged(b,env.BIGBALLS_API_KEY,'/v1/nfl/rosters?season='+season,500,8,fetcher,bb);return {games,rosters};})(),
  (async()=>{const injuries=await paged(s,env.STATYX_API_KEY,'/v1/nfl/injuries?status=Out,Doubtful,Questionable,IR',200,3,fetcher,st);
   const depth=await paged(s,env.STATYX_API_KEY,'/v1/nfl/depth-charts?position=QB',200,1,fetcher,st);
   const more=await paged(s,env.STATYX_API_KEY,'/v1/nfl/depth-charts?position=WR',200,3,fetcher,st);
   const rb=await paged(s,env.STATYX_API_KEY,'/v1/nfl/depth-charts?position=RB',200,2,fetcher,st);
   const te=await paged(s,env.STATYX_API_KEY,'/v1/nfl/depth-charts?position=TE',200,2,fetcher,st);
   const charts=[depth,more,rb,te];
   const directory=await paged(s,env.STATYX_API_KEY,'/v1/nfl/players?active=true',200,10,fetcher,st);
   return {depth:{state:charts.some(x=>x.rows.length)?'received':depth.state,rows:charts.flatMap(x=>x.rows),pages:charts.reduce((n,x)=>n+x.pages,0),complete:charts.every(x=>x.complete)},injuries,directory};})()
 ]);
 const raw={...big,...stat},rows=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,v.rows]));
 const games=derive(fixtures,rows,season,now);
 // Aggregate schema coverage only; no player names, source records, or keys.
 const schema={directoryIdentity:rows.directory.filter(x=>directoryId(x)&&directoryName(x)&&teams.has(directoryTeam(x))).length,directoryPositionValid:rows.directory.filter(x=>rowPos(x)&&rowPos(x)!=='CONFLICT').length,gameSeason:rows.games.filter(x=>Number(x.season)===season).length,gameIdentity:rows.games.filter(x=>date(x.game_date)&&teams.has(abbr(x.away_team))&&teams.has(abbr(x.home_team))).length,rosterIdentity:rows.rosters.filter(x=>rowName(x)&&teams.has(rowTeam(x))).length,depthIdentity:rows.depth.filter(x=>rowName(x)&&teams.has(rowTeam(x))).length,depthFresh:rows.depth.filter(x=>fresh(x,now,Infinity,36*3600000)).length,depthRankValid:rows.depth.filter(x=>rank(x.depth)!==null).length,depthRankNumericString:rows.depth.filter(x=>typeof x.depth==='string'&&rank(x.depth)!==null).length,depthPlayerIdValid:rows.depth.filter(x=>providerId(x.player_id)).length,depthPositionValid:rows.depth.filter(x=>['QB','RB','FB','WR','TE'].includes(rowPos(x))).length,depthFilterVerified:rows.depth.filter(x=>!!x.verifiedPositionFilter).length,depthPositionField:rows.depth.filter(x=>typeof x.position==='string').length,depthPositionAbbrField:rows.depth.filter(x=>typeof x.position_abbr==='string').length,depthPositionCodeField:rows.depth.filter(x=>typeof x.position_code==='string').length,depthPositionNameField:rows.depth.filter(x=>typeof x.position_name==='string').length,depthSlotField:rows.depth.filter(x=>typeof x.depth_position==='string').length,depthChartPositionField:rows.depth.filter(x=>typeof x.depth_chart_position==='string').length,depthGroupField:rows.depth.filter(x=>typeof x.position_group==='string').length,depthPosField:rows.depth.filter(x=>typeof x.pos==='string').length,injuryPlayerIdValid:rows.injuries.filter(x=>providerId(x.player_id)).length,injuryFresh:rows.injuries.filter(x=>fresh(x,now,Infinity,6*3600000)).length,injuryRiskStatus:rows.injuries.filter(x=>risk(x.status)).length,injuryIdentity:rows.injuries.filter(x=>rowName(x)&&teams.has(rowTeam(x))).length,historyInputs:fixtures.reduce((n,g)=>n+g.history.away.length+g.history.home.length,0),playerInputs:fixtures.reduce((n,g)=>n+g.players.away.length+g.players.home.length,0)};
 return {version:'football-hybrid-v4.7',collectionRevision:'identity-v5',season,generatedAt:new Date(now).toISOString(),checks:Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,{state:v.state,records:v.rows.length,pages:v.pages,complete:v.complete}])),schema,games};
}
export async function v47Response(req,env){const token=env.NFL_DIAGNOSTIC_TOKEN,auth=req.headers.get('Authorization')||'',expected='Bearer '+(token||'');let diff=auth.length^expected.length;if(auth.length===expected.length)for(let i=0;i<auth.length;i++)diff|=auth.charCodeAt(i)^expected.charCodeAt(i);
 const reply=(x,status)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(req.method!=='POST')return reply({error:'method-not-allowed'},405);if(!token||diff)return reply({error:'unauthorized'},401);
 let body;try{const raw=await req.text();if(raw.length>100000)return reply({error:'too-large'},413);body=JSON.parse(raw);}catch{return reply({error:'invalid-json'},400);}
 const now=Date.now(),fixtures=validFixtures(body?.fixtures,now);if(!fixtures.length)return reply({error:'no-valid-fixtures'},400);
 return reply(await collectV47(env,fixtures,{now}),200);
}
