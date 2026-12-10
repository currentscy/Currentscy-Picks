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
