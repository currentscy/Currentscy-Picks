import test from 'node:test';import assert from 'node:assert/strict';import {validateCoachObservation,summarizeTendency,summarizeCoachSituations} from './coaching.js';
const sample=()=>({sport:'nfl',eventId:'g1',teamId:'t1',opponentId:'t2',coachId:'c1',observationId:'o1',phase:'offense',situation:'third-long',scheme:'screen',attempts:10,successes:4,successDefinition:'First down conversion',observedAt:'2026-12-01T18:00:00Z',ingestedAt:'2026-12-01T19:00:00Z',sourceUrl:'https://example.org/pbp',sourceType:'official-play-by-play'});
test('accepts source-backed observation',()=>assert.equal(validateCoachObservation(sample()),null));
test('rejects missing provenance',()=>assert.match(validateCoachObservation({...sample(),sourceUrl:''}),/Source/));
test('rejects impossible success counts',()=>assert.match(validateCoachObservation({...sample(),successes:11}),/attempts/));
test('small samples shrink toward baseline',()=>{const s=summarizeTendency([{attempts:2,successes:2,sourceUrl:'https://a'}]);assert.ok(s.shrunkRate<.7);assert.equal(s.status,'small-sample')});
test('groups coach/scheme/situation with no fabricated rows',()=>{const x=summarizeCoachSituations([sample(),{...sample(),observationId:'o2',attempts:10,successes:5}]);assert.equal(x.length,1);assert.equal(x[0].attempts,20);assert.equal(x[0].successes,9)});
