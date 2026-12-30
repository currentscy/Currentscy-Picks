'use strict';
// Emit only the first independent matchup and its checked settlement. Never write a grade.
const fs = require('node:fs');
const path = require('node:path');
const {learningRows} = require('../dashboard/market-access.js');

const teams = 'ATL BUF CHI CIN CLE DAL DEN DET GB TEN IND KC LV LAR MIA MIN NE NO NYG NYJ PHI ARI PIT LAC SF SEA TB WSH CAR JAX - - BAL HOU'.split(' ');
function team(id) {
  const name = teams[Number(id) - 1];
  return name && name !== '-' ? name : null;
}

function picks(predictions, results, now = Date.now()) {
  const first = new Map(), grades = new Map();
  for (const r of results) grades.set(r.id, grades.has(r.id) ? null : r);
  for (const p of predictions) {
    if (p?.scope !== 'nfl' || p.kind !== 'matchup' || !p.id || !p.gameId ||
        !(Date.parse(p.capturedAt) < Date.parse(p.kickoff) && Date.parse(p.kickoff) < now)) continue;
    const prev = first.get(String(p.gameId));
    if (!prev || Date.parse(p.capturedAt) < Date.parse(prev.capturedAt)) first.set(String(p.gameId), p);
  }
  const output = [];
  for (const p of learningRows([...first.values()])) {
    const r = grades.get(p.id), start = Date.parse(p.kickoff), at = Date.parse(r?.observedAt);
    if (!(at > start && at <= now) || !['hit','miss'].includes(r.status) ||
        !Array.isArray(p.sides) || p.sides.length !== 2) continue;
    const [a,h] = ['away','home'].map(side => p.sides.find(s => s.side === side)?.id);
    if (!team(a) || !team(h) || team(a) === team(h) || ![a,h].includes(p.winnerId)) continue;
    const awayScore = r.actual?.[a], homeScore = r.actual?.[h];
    if (![awayScore,homeScore].every(x => Number.isInteger(x) && x >= 0) || awayScore === homeScore) continue;
    const winner = awayScore > homeScore ? a : h;
    if (r.actualWinnerId !== winner || (r.status === 'hit') !== (p.winnerId === winner)) continue;
    output.push({id:String(p.gameId), start, away:team(a), home:team(h), awayScore, homeScore,
      pick:p.winnerId === h ? 1 : -1});
  }
  return output;
}

function archive(dir, now = Date.now()) {
  const load = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const results = path.join(dir, 'results/nfl'), rows = [];
  if (!fs.existsSync(results)) return rows;
  for (const file of fs.readdirSync(results).sort()) {
    if (!/^\d{8}\.json$/.test(file)) continue;
    const input = path.join(dir, 'predictions/nfl', file);
    if (fs.existsSync(input)) rows.push(...picks(load(input), load(path.join(results, file)), now));
  }
  return rows;
}
if (require.main === module) {
  process.stdout.write(JSON.stringify(archive(path.join(__dirname,'../research-ledger/pick-audit'))));
}
module.exports = {picks, archive};
