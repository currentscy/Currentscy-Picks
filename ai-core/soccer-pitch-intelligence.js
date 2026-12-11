/* Historical pitch-event intelligence. Source format: StatsBomb Open Data.
   Coordinates are normalized to each acting team's attacking direction, 120 x 80.
   Event positions are NOT continuous tracking or off-ball positions. */
'use strict';
const VERSION='statsbomb-pitch-v1',finite=Number.isFinite;
const validLoc=a=>Array.isArray(a)&&a.length>=2&&finite(a[0])&&finite(a[1])&&a[0]>=0&&a[0]<=120&&a[1]>=0&&a[1]<=80;
const zone=([x,y])=>(x<40?'defensive':x<80?'middle':'final')+':'+(y<26.667?'left':y>53.333?'right':'center');
const blank=()=>({events:0,passes:0,completedPasses:0,progressions:0,finalThirdEntries:0,boxEntries:0,pressures:0,highPressures:0,regains:0,highRegains:0,shots:0,xg:0,openPlayXg:0,setPieceXg:0,counterXg:0,passZones:{},pressureZones:{},shotZones:{},positions:{},formationChanges:[],substitutions:[]});
const add=(o,k,n=1)=>{o[k]=(o[k]||0)+n};
const box=([x,y])=>x>=102&&y>=18&&y<=62;
const state=(a,b)=>a===b?'level':a>b?'leading':'trailing';
const states=()=>({level:blank(),leading:blank(),trailing:blank()});
function analyze(match,events){
 const h=String(match?.home_team?.home_team_id||''),a=String(match?.away_team?.away_team_id||'');
 if(!h||!a||h===a||!Number.isInteger(match?.match_id)||!Array.isArray(events)||!events.length)return null;
 const sorted=[...events].sort((a,b)=>a.index-b.index);if(sorted.some((e,i)=>!Number.isInteger(e.index)||i&&e.index===sorted[i-1].index))return null;
 const by={[h]:{name:match.home_team.home_team_name,coach:match.home_team.managers?.length===1?match.home_team.managers[0]:null,all:blank(),states:states()},[a]:{name:match.away_team.away_team_name,coach:match.away_team.managers?.length===1?match.away_team.managers[0]:null,all:blank(),states:states()}},score={[h]:0,[a]:0};
 for(const e of sorted){
  if(![1,2].includes(e.period))continue;
  const id=String(e.team?.id),t=by[id],opp=id===h?a:h;if(!t)continue;
  const type=e.type?.name,loc=e.location,kind=e.play_pattern?.name,s=state(score[id],score[opp]),views=[t.all,t.states[s]];
  for(const p of views){
   p.events++;
   if((type==='Starting XI'||type==='Tactical Shift')&&Number.isInteger(e.tactics?.formation))p.formationChanges.push({minute:e.minute,formation:e.tactics.formation});
   if(type==='Substitution'&&e.player?.id&&e.substitution?.replacement?.id)p.substitutions.push({minute:e.minute,out:String(e.player.id),in:String(e.substitution.replacement.id),reason:e.substitution.outcome?.name||null});
   if(validLoc(loc)&&e.player?.id&&['Pass','Carry','Shot','Pressure','Ball Receipt*'].includes(type)){const k=String(e.player.id),q=p.positions[k]??={n:0,x:0,y:0,zones:{},roles:{}};q.n++;q.x+=loc[0];q.y+=loc[1];add(q.zones,zone(loc));if(e.position?.name)add(q.roles,e.position.name)}
   if(type==='Pass'&&validLoc(loc)&&validLoc(e.pass?.end_location)){
    p.passes++;add(p.passZones,zone(loc));if(!e.pass.outcome){p.completedPasses++;const end=e.pass.end_location;if(end[0]-loc[0]>=10)p.progressions++;if(loc[0]<80&&end[0]>=80)p.finalThirdEntries++;if(!box(loc)&&box(end))p.boxEntries++}
   }
   if(type==='Carry'&&validLoc(loc)&&validLoc(e.carry?.end_location)){const end=e.carry.end_location;if(end[0]-loc[0]>=10)p.progressions++;if(loc[0]<80&&end[0]>=80)p.finalThirdEntries++;if(!box(loc)&&box(end))p.boxEntries++}
   if(type==='Pressure'&&validLoc(loc)){p.pressures++;p.highPressures+=+(loc[0]>=80);add(p.pressureZones,zone(loc))}
   if((type==='Ball Recovery'&&e.ball_recovery?.recovery_failure!==true||type==='Interception'&&['Won','Success','Success In Play','Success Out'].includes(e.interception?.outcome?.name))&&validLoc(loc)){p.regains++;p.highRegains+=+(loc[0]>=80)}
   if(type==='Shot'&&validLoc(loc)&&finite(e.shot?.statsbomb_xg)&&e.shot.statsbomb_xg>=0&&e.shot.statsbomb_xg<=1){const x=e.shot.statsbomb_xg;p.shots++;p.xg+=x;add(p.shotZones,zone(loc),x);if(['From Corner','From Free Kick','From Throw In'].includes(kind)||['Penalty','Free Kick'].includes(e.shot.type?.name))p.setPieceXg+=x;else if(e.shot.type?.name==='Open Play')p.openPlayXg+=x;if(kind==='From Counter')p.counterXg+=x}
  }
  // Score state is updated only AFTER the event. Own goals credited to opposing side.
  if(type==='Shot'&&e.shot?.outcome?.name==='Goal')score[id]++;
  else if(type==='Own Goal Against')score[opp]++;
 }
 const expected=[match.home_score,match.away_score];if(!expected.every(Number.isInteger)||score[h]!==expected[0]||score[a]!==expected[1])return null;
 for(const t of Object.values(by))for(const p of [t.all,...Object.values(t.states)])for(const q of Object.values(p.positions)){q.x/=q.n;q.y/=q.n}
 return {version:VERSION,source:'StatsBomb Open Data (Hudl)',matchId:match.match_id,date:match.match_date,score:[score[h],score[a]],home:by[h],away:by[a],limitations:'Historical regulation matches; locations are event locations, not continuous player tracking. Progression is a simple >=10-unit longitudinal definition. Counts are not causal tactical advantages.'}
}
module.exports={VERSION,analyze,zone};
