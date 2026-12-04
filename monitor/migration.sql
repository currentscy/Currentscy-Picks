-- Additive migration only. Never drop or change prediction_records.
CREATE TABLE IF NOT EXISTS monitor_snapshots (
 id TEXT PRIMARY KEY,league TEXT NOT NULL,event_id TEXT NOT NULL,recorded_at TEXT NOT NULL,kickoff TEXT NOT NULL,
 model_version TEXT NOT NULL,home_xg REAL NOT NULL,away_xg REAL NOT NULL,
 home_win REAL NOT NULL,away_win REAL NOT NULL,draw REAL NOT NULL,
 source_url TEXT NOT NULL,actual_home INTEGER,actual_away INTEGER,actual_outcome TEXT,
 brier REAL,log_loss REAL,goal_mae REAL,graded_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_monitor_snapshots_kickoff ON monitor_snapshots(kickoff);
CREATE TABLE IF NOT EXISTS monitor_runs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,run_at TEXT NOT NULL,scanned INTEGER NOT NULL,graded INTEGER NOT NULL,
 failed_feeds INTEGER NOT NULL,errors_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS monitor_model_candidates (
 id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT NOT NULL,model_version TEXT NOT NULL,
 parameters_json TEXT NOT NULL,training_games INTEGER NOT NULL,validation_games INTEGER NOT NULL,
 validation_log_loss REAL,baseline_log_loss REAL,status TEXT NOT NULL DEFAULT 'shadow'
);
