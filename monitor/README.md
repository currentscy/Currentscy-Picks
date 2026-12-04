# Currentscy monitor backend
This code is committed to GitHub but **not deployed to Cloudflare**. It needs a Cloudflare account, a provisioned D1 database, Wrangler authorization, and a real database ID.

## Setup
1. Run `npx wrangler d1 create currentscy-monitor`; put its database_id in wrangler.toml.
2. Run `npx wrangler d1 execute currentscy-monitor --remote --file=monitor/schema.sql`.
3. Run `npx wrangler deploy` from the repository root.
4. Check `https://<your-worker-host>/health` after the first scheduled execution.

## Safety and accuracy
The 15-minute cron checks upcoming/current ESPN events and grades immutable pregame snapshots after final scores. The initial stored forecast is explicitly a **placeholder-unverified** forecast, excluded from model accuracy and not exposed as a prediction. It must be replaced by the same opponent-adjusted soccer model used in the website before production learning. Model candidate table is for shadow evaluation; **no autonomous weight changes are enabled yet**. No live-event/lineup ingestion, full-sport coverage, calibration, or durable revision history is implemented. GitHub Pages cannot itself run a cron or host D1.

Use the existing deployed Cloudflare Worker and its credentials if available, rather than creating a duplicate service.
