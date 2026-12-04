# Monitoring integration V3.6.38
**Safe status: code integrated into main repository, NOT deployed.**
The existing production Worker source supplied in chat must be committed as the primary entrypoint before deployment. This repository does not yet contain that source; `monitor/worker.js` is a standalone prototype and MUST NOT replace the API.

## Additive D1 migration
Run once, using authenticated Wrangler on the existing Cloudflare account:
`npx wrangler d1 execute currentscy-predictions --remote --file=monitor/migration.sql`
Never drop `prediction_records`.

## Integrate into the existing production Worker
Import `monitorTick,monitorStatus` from `./monitor/engine.js` (adjust path for actual entrypoint).
In the existing default export, preserve `fetch(request,env)` and add:
`async scheduled(event,env,ctx){ctx.waitUntil(monitorTick(env));}`
Add an authenticated read-only status endpoint if desired; do not expose write access.
Once the API source is in GitHub and tests pass, update `wrangler.toml` main to the merged entrypoint and enable `[triggers] crons = ["*/15 * * * *"]`.

## Accuracy constraints
The scheduler grades only snapshots that already exist before kickoff. It never invents or changes predictions. The website forecast engine must persist immutable, properly sourced `monitor_snapshots` to enable grading. Do not activate model retraining until enough historical outcomes exist and shadow candidates beat the baseline on a held-out time split.
Run local tests: `node --test monitor/engine.test.mjs` (Node treats .js as ESM only with package type module; use `node --experimental-default-type=module --test monitor/engine.test.mjs` without package.json).
