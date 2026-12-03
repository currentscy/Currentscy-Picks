-- Currentscy Picks optional Cloudflare D1 backend. Apply before deployment.
CREATE TABLE IF NOT EXISTS prediction_archive (
 id TEXT PRIMARY KEY,
 sport TEXT NOT NULL,
 kickoff TEXT NOT NULL,
 recorded_at TEXT NOT NULL,
 payload TEXT NOT NULL,
 actual_away REAL,
 actual_home REAL,
 graded_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_prediction_sport ON prediction_archive(sport,kickoff);
CREATE TABLE IF NOT EXISTS simulation_jobs (
 id TEXT PRIMARY KEY,
 model_json TEXT NOT NULL,
 target INTEGER NOT NULL,
 completed INTEGER NOT NULL DEFAULT 0,
 away_wins INTEGER NOT NULL DEFAULT 0,
 home_wins INTEGER NOT NULL DEFAULT 0,
 draws INTEGER NOT NULL DEFAULT 0,
 close_games INTEGER NOT NULL DEFAULT 0,
 sum_away REAL NOT NULL DEFAULT 0,
 sum_home REAL NOT NULL DEFAULT 0,
 sum_away_sq REAL NOT NULL DEFAULT 0,
 sum_home_sq REAL NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS simulation_batches (
 job_id TEXT NOT NULL,
 batch_id INTEGER NOT NULL,
 n INTEGER NOT NULL,
 away_wins INTEGER NOT NULL,
 home_wins INTEGER NOT NULL,
 draws INTEGER NOT NULL,
 close_games INTEGER NOT NULL,
 sum_away REAL NOT NULL,
 sum_home REAL NOT NULL,
 sum_away_sq REAL NOT NULL,
 sum_home_sq REAL NOT NULL,
 PRIMARY KEY(job_id,batch_id)
);