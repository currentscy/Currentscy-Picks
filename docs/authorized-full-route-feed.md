# Authorized full-route provider integration

No provider is provisioned by default. The licensed data owner must authorize automated analysis, prediction learning and publication of aggregates before configuration. Personal subscriptions and competition datasets do not establish these permissions.

## Configuration

Supply a normalized JSON export via `NFL_FULL_ROUTE_EXPORT` (local private file) or an HTTPS endpoint with `NFL_FULL_ROUTE_URL` and `NFL_FULL_ROUTE_TOKEN` (Bearer authentication). For scheduled GitHub Actions set repository secrets NFL_FULL_ROUTE_URL and NFL_FULL_ROUTE_TOKEN under Settings → Secrets and variables → Actions. Never commit tokens or raw exports. The endpoint must return the normalized format below, not an arbitrary vendor response. A provider-specific mapping may be needed when a contract and schema are available.

Schema version 1 (illustrative synthetic example, not real data):

```json
{
  "schemaVersion": 1,
  "season": 2026,
  "provider": "Example provider",
  "generatedAt": "2026-12-04T00:00:00Z",
  "rights": {"automatedAnalysis": true, "predictionLearning": true, "publishAggregates": true},
  "plays": [
    {
      "gameId": "2026_13_BAL_CLE",
      "playId": 1234,
      "team": "BAL",
      "observedAt": "2026-12-03T00:00:00Z",
      "complete": true,
      "eligibleCount": 5,
      "concept": "Mesh",
      "eligible": [
        {"gsisId": "00-0000001", "disposition": "route", "route": "CROSS"},
        {"gsisId": "00-0000002", "disposition": "route", "route": "CROSS"},
        {"gsisId": "00-0000003", "disposition": "route", "route": "GO"},
        {"gsisId": "00-0000004", "disposition": "route", "route": "FLAT"},
        {"gsisId": "00-0000005", "disposition": "block"}
      ]
    }
  ]
}
```

Use nflverse game IDs and play IDs, GSIS player IDs and provider-charted concept names. Include all eligible players, including blockers and other dispositions. Only complete roster records, valid timestamps, independent PBP joins, matched team/target, verified current QB and depth role, and sufficient five-game coverage qualify. The rights fields and completeness are provider/operator attestations, not proof of a legal agreement or independently verified full player tracking.

The downloader rejects redirects, limits response size to 20 MB, and publishes no tokens or raw route records. Aggregate evidence is published only under the configured permission attestation. The authorized concept factor replaces the historical route-family proxy, learns from verified game results, and uses a separate marginal feedback audit. No credentials or data means the original proxy remains in use. Remove the secrets to disable authorized scoring. Previously published aggregates remain in Git history; ensure retention rights before enabling. No provider has been contracted or tested against real data.

Monitor `research-ledger/matchup-decisions/nfl-tactical-current.json` source state and `offensive-full-route-audit.json` for eligible forecasts and learned weights.


## Football charting extension: individual blocking

The same private export may include a `blockingPlays` array without route data. Each entry uses nflverse game/play IDs, `observedAt`, `complete: true`, `kind: "pass"|"run"`, `offenseTeam`, `defenseTeam`, `assignmentCount` and `assignments` containing `blockerId`, `defenderId` (GSIS IDs) and provider-defined `outcome: "win"|"loss"|"neutral"`. The provider must document the outcome definition and attest to complete assignments and all three rights. Only matched prior-game aggregate outcomes with sufficient coverage are published. Individual blocker aggregates may replace the projected-five line proxy. Historical charting never establishes a future assignment.

The separate historical primary coverage connector uses `COVERAGE_ASSIGNMENTS_URL` and `COVERAGE_ASSIGNMENTS_TOKEN` (or private local `COVERAGE_ASSIGNMENTS_FILE`). Scoring requires publication permission plus explicit `rights.automatedAnalysis: true` and `rights.predictionLearning: true`. Qualifying historical receiver/defender pairs may replace proxy rates; official game/team/player identity is checked, assignment identity is provider-attested.

These normalized adapters are not vendor subscriptions or proof of live access. NCAA-specific licensed charting requires separate supported identities and contracts; do not reuse NFL GSIS mappings for NCAA. Never commit credentials or raw exports.
