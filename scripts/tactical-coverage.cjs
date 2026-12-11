/* Fixture-level internal coverage ledger: never equate availability with accuracy. */
const paired=(e,k,root='history')=>['away','home'].every(s=>Number.isFinite(e?.[root]?.[s]?.[k]?.for)&&Number.isFinite(e?.[root]?.[s]?.[k]?.against)&&e[root][s][k].n>=3);
function report(e,sport){
 const nfl=sport==='nfl',a=e?.advanced?.metrics||{},v={...e,advanced:a};
 const flags=nfl?{
  boxScoreEfficiency:paired(e,'yardsPerPlay')&&paired(e,'passYpa')&&paired(e,'rushYpa'),
  qbRecent: ['away','home'].every(s=>e?.history?.[s]?.qb?.n>=3),
  depthAndInjuries:['away','home'].every(s=>e?.personnel?.[s]?.depthVerified&&e?.personnel?.[s]?.reported),
  gameDayStarters:false,individualCoverageAssignments:false,
  namedDefenderProfiles:['away','home'].every(s=>e?.advanced?.playerTactics?.[s]?.defenders?.length>0),
  coachTendencies:['away','home'].every(s=>e?.advanced?.playerTactics?.[s]?.coachGames>=3&&Object.keys(e.advanced.playerTactics[s].offensiveTendencies||{}).length>=3),
  currentCoverageShells:['away','home'].every(s=>e?.advanced?.playerTactics?.[s]?.coverage?.currentSeason===true),
  historicalCoverageShells:['away','home'].every(s=>!!e?.advanced?.playerTactics?.[s]?.coverage),
  playerPlayTypeEfficiency:['away','home'].every(s=>Object.keys(e?.advanced?.playerTactics?.[s]?.playerSplits||{}).length>0),
  sacks:paired(e,'sacks'),redZone:paired(e,'redZone'),thirdDown:paired(e,'thirdDown'),
  epa:paired(v,'epaPlay','advanced'),successRate:paired(v,'successRate','advanced'),cpoe:paired(v,'cpoe','advanced'),
  qbHits:paired(v,'qbHitRate','advanced'),pressure:paired(v,'pressureRate','advanced'),
  blitz:paired(v,'blitzRate','advanced'),motion:paired(v,'motionRate','advanced'),playAction:paired(v,'playActionRate','advanced'),
  playCalling:paired(v,'neutralPassRate','advanced'),secondHalfEpa:paired(v,'secondHalfEpa','advanced'),
  market:!!e?.market?.normalized
 }:{
  shots:paired(e,'shots')&&paired(e,'sot'),possession:paired(e,'possession'),corners:paired(e,'corners'),
  xg:paired(e,'xg'),pressing:paired(e,'ppda')||paired(e,'pressures'),
  transitions:paired(e,'counterShots'),setPieces:paired(e,'setPieceXg'),
  starters:['away','home'].every(s=>e?.lineups?.[s]?.players?.length===11),
  formations:['away','home'].every(s=>!!e?.lineups?.[s]?.formation),
  coachIdentity:['away','home'].every(s=>!!e?.tactical?.[s]?.coach?.id),
  coachConditionedHistory:['away','home'].every(s=>e?.tactical?.[s]?.n>=3&&!!e?.tactical?.[s]?.coach?.id),
  tacticalInteractions:(e?.tactical?.interactions||[]).length>0,
  playerUsage:['away','home'].every(s=>Object.keys(e?.tactical?.[s]?.usage||{}).length>0),
  fieldSurface:!!e?.tactical?.environment?.surface,
  weather:!!e?.tactical?.environment?.weather||Number.isFinite(e?.tactical?.environment?.windSpeed),
  individualMatchups:false,injuryReplacements:false,
  market:!!e?.market?.normalized
 };
 const available=Object.keys(flags).filter(k=>flags[k]),missing=Object.keys(flags).filter(k=>!flags[k]);
 return {schemaVersion:1,available,missing,covered:available.length,required:Object.keys(flags).length,complete:!missing.length,note:'Source coverage only; no accuracy guarantee. False means not established.'}
}
module.exports={report};
