// One display-only challenger per rolled-back policy. Preserve the original
// calibration evidence, and never search successive holdouts for a pass.
'use strict';
const C = require('../ai-core/probability-calibration.js');
const ts = Date.parse;

function nextPolicy(key, rows, previous, now, verifiedRows) {
  if (previous?.refit?.previous && previous.state === 'prospective') {
    const next = C.step(key, verifiedRows, previous, now);
    if (next.state !== 'active') return next;
    // Exactly the same first 50 later, before-kickoff proofs as C.step.
    const seen = new Set(previous.usedGames);
    const frozen = ts(previous.frozenAt);
    const future = verifiedRows.filter(r => r.captured > frozen && r.kickoff > frozen &&
      r.observed > r.kickoff && !seen.has(r.game))
      .sort((a,b) => a.kickoff-b.kickoff || a.id.localeCompare(b.id)).slice(0,50);
    const incumbent = C.comparison(future, previous.refit.previous.params).candidate;
    const challenger = next.forward.candidate;
    const better = incumbent.n === 50 && challenger.n === 50 &&
      challenger.brier < incumbent.brier && challenger.logLoss < incumbent.logLoss &&
      challenger.ece <= incumbent.ece;
    if (!better) return {...previous, state:'rejected', rejectedAt:new Date(now).toISOString(),
      forward:next.forward, forwardCount:50, incumbent, reason:'Failed prospective comparison with prior policy'};
    return {...next, incumbent, refit:{...next.refit,status:'validated'}};
  }
  if (previous?.state !== 'rolled_back' || previous.refit || previous.version !== C.VERSION ||
      previous.key !== key || !previous.id || !(ts(previous.rolledBackAt) <= now) ||
      !(ts(previous.frozenAt) < ts(previous.rolledBackAt))) {
    return C.step(key, verifiedRows, previous, now);
  }
  const used = new Set(previous.usedGames || []);
  const added = rows.filter(r => r.captured > ts(previous.frozenAt) && !used.has(r.game));
  if (new Set(added.map(r => r.game)).size < 150) return previous;
  const {holdout} = C.split(rows);
  if (holdout.some(r => used.has(r.game) || r.captured <= ts(previous.frozenAt))) return previous;
  const candidate = C.step(key, rows, null, now);
  if (candidate.state !== 'prospective') {
    return {...previous, refit: {status:'failed-holdout', evaluatedAt:new Date(now).toISOString(),
      train:candidate.train, holdout:candidate.holdout, validation:candidate.validation}};
  }
  return {...candidate, refit: {status:'frozen', previousId:previous.id, previous,
    baselineOnHoldout:C.comparison(holdout,previous.params).candidate},
    reason:'Refit after rollback. Confidence stays hidden until 50 new pregame captures pass validation.'};
}
module.exports = {nextPolicy};
