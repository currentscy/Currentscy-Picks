// V3.6.42 evidence-backed coach and scheme tendencies.
// This module NEVER guesses play calls from final scores or team reputation.
// Observations must come from a licensed play-by-play/charting source.
const categories=new Set(['offense','defense','special-teams']);
const situations=new Set(['early-down','third-short','third-medium','third-long','fourth-short','fourth-long','red-zone','goal-line','two-minute','leading','trailing','neutral','set-piece','transition','high-press','low-block','substitution']);
const schemes=new Set(['inside-zone','outside-zone','power','counter','play-action','quick-pass','dropback','screen','rpo','blitz','cover-0','cover-1','cover-2','cover-3','cover-4','man','zone','press','mid-block','low-block','counterpress','direct','possession','wide-overload','set-piece','other']);
const isId=x=>typeof x==='string'&&/^[a-z0-9:._-]{1,120}$/i.test(x);
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&/(Z|[+-]\d\d:\d\d)$/i.test(x);
export function validateCoachObservation(o){
 if(!o||!['nfl','ncaa','soccer','nba','ncaab','nhl','mlb'].includes(o.sport)||![o.eventId,o.teamId,o.coachId,o.observationId].every(isId))return 'Invalid identity';
 if(!categories.has(o.phase)||!situations.has(o.situation)||!schemes.has(o.scheme))return 'Unsupported situation or scheme';
 if(!iso(o.observedAt)||!iso(o.ingestedAt)||Date.parse(o.observedAt)>Date.parse(o.ingestedAt))return 'Invalid timestamps';
 if(!Number.isInteger(o.attempts)||o.attempts<1||o.attempts>1000||!Number.isInteger(o.successes)||o.successes<0||o.successes>o.attempts)return 'Invalid attempts or successes';
 if(typeof o.opponentId!=='string'||!isId(o.opponentId)||typeof o.sourceUrl!=='string'||!/^https:\/\//.test(o.sourceUrl)||typeof o.sourceType!=='string'||!['official-play-by-play','licensed-charting','verified-match-event'].includes(o.sourceType))return 'Source provenance required';
 if(typeof o.successDefinition!=='string'||o.successDefinition.length<12||o.successDefinition.length>240)return 'Success metric definition required';
 return null;
}
// Shrink low-sample outcomes toward comparison baseline, with uncertainty.
export function summarizeTendency(rows,{baseline=.5,priorStrength=20,minAttempts=12}={}){
 const valid=rows.filter(r=>Number.isInteger(r.attempts)&&Number.isInteger(r.successes)&&r.attempts>0&&r.successes>=0&&r.successes<=r.attempts);
 const attempts=valid.reduce((n,r)=>n+r.attempts,0),successes=valid.reduce((n,r)=>n+r.successes,0);
 if(!attempts)return {status:'insufficient-evidence',attempts:0};
 const alpha=baseline*priorStrength+successes,beta=(1-baseline)*priorStrength+attempts-successes;
 const estimate=alpha/(alpha+beta),se=Math.sqrt(alpha*beta/((alpha+beta)**2*(alpha+beta+1)));
 return {status:attempts>=minAttempts?'observed':'small-sample',attempts,successes,rawRate:successes/attempts,shrunkRate:estimate,interval95:[Math.max(0,estimate-1.96*se),Math.min(1,estimate+1.96*se)],baseline,deltaVsBaseline:estimate-baseline,sourceCount:new Set(valid.map(r=>r.sourceUrl)).size};
}
export function summarizeCoachSituations(observations,baselineBySituation={}){
 const grouped=new Map();
 for(const o of observations){if(validateCoachObservation(o))continue;const key=[o.coachId,o.teamId,o.phase,o.situation,o.scheme,o.successDefinition].join('|');if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(o)}
 return [...grouped].map(([key,rows])=>{const [coachId,teamId,phase,situation,scheme,successDefinition]=key.split('|');return {coachId,teamId,phase,situation,scheme,successDefinition,...summarizeTendency(rows,{baseline:baselineBySituation[situation]??.5})}});
}
export async function storeCoachObservation(db,o){
 const error=validateCoachObservation(o);if(error)throw Error(error);
 const r=await db.prepare('INSERT OR IGNORE INTO coach_observations (observation_id,sport,event_id,team_id,opponent_id,coach_id,phase,situation,scheme,attempts,successes,success_definition,observed_at,ingested_at,source_url,source_type) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
 .bind(o.observationId,o.sport,o.eventId,o.teamId,o.opponentId,o.coachId,o.phase,o.situation,o.scheme,o.attempts,o.successes,o.successDefinition,o.observedAt,o.ingestedAt,o.sourceUrl,o.sourceType).run();
 return {inserted:r.meta?.changes===1};
}
