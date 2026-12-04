-- Additive coaching observation tables. No existing tables modified.
CREATE TABLE IF NOT EXISTS coach_observations (
 observation_id TEXT PRIMARY KEY,sport TEXT NOT NULL,event_id TEXT NOT NULL,team_id TEXT NOT NULL,
 opponent_id TEXT NOT NULL,coach_id TEXT NOT NULL,phase TEXT NOT NULL,situation TEXT NOT NULL,
 scheme TEXT NOT NULL,attempts INTEGER NOT NULL CHECK(attempts>0),
 successes INTEGER NOT NULL CHECK(successes>=0 AND successes<=attempts),
 success_definition TEXT NOT NULL,observed_at TEXT NOT NULL,ingested_at TEXT NOT NULL,
 source_url TEXT NOT NULL,source_type TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coach_observations_coach ON coach_observations(coach_id,situation,scheme,observed_at);
CREATE TABLE IF NOT EXISTS coach_model_evaluations (
 id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT NOT NULL,model_version TEXT NOT NULL,
 cutoff_at TEXT NOT NULL,training_events INTEGER NOT NULL,validation_events INTEGER NOT NULL,
 baseline_log_loss REAL,challenger_log_loss REAL,promotion_eligible INTEGER NOT NULL DEFAULT 0,
 notes TEXT NOT NULL
);
