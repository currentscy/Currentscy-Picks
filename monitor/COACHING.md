# V3.6.42 Coach/Scheme Observation Engine
This version adds validated evidence ingestion and shrinkage-based descriptive analysis to `main`, but **does not deploy or activate** a Cloudflare cron. No real coaching observations are being ingested yet.

## Sources required
The existing ESPN scoreboard and final scores cannot identify which coverage, offensive concept, defensive front, pressing trigger, substitutions or coaching adjustments were actually called. A licensed/official play-by-play or event/charting feed with explicit scheme labels and reliable coach identity is required. Do not label an inferred play call as verified.

## What it measures
- Coach, team, opponent, scheme, and situation (third-and-long, red zone, trailing, high press, substitution, etc.)
- Attempt counts and clearly defined successes (e.g., first-down conversion, not a vague 'worked')
- Provenance, observation time, and ingestion time
- Small-sample shrinkage and approximate uncertainty intervals
- Future model evaluation records with held-out validation

## Cloudflare deployment blockers
- Existing production Worker V3.2 source is not in the repository as a deployable merged entrypoint.
- `wrangler.toml` still points to standalone `monitor/worker.js` and MUST NOT be deployed as is.
- Existing D1 migration `monitor/migration.sql` and new `monitor/coaching-migration.sql` have not been executed remotely.
- GitHub Cloudflare builds must remain disabled until a verified merged entrypoint is tested.
- Worker code must import `storeCoachObservation` and validate authenticated server-side ingestion; no public unauthenticated write endpoint.
- Never promote a coach-adjusted prediction model solely because its in-sample success rate looks high. Use rolling out-of-sample validation, minimum sample sizes, calibration, and rollback.

## Tests
`node --experimental-default-type=module --test monitor/*.test.mjs`
