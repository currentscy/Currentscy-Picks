CREATE TABLE IF NOT EXISTS forecasts (
 id TEXT PRIMARY KEY,league TEXT NOT NULL,event_id TEXT NOT NULL,kickoff TEXT NOT NULL,created_at TEXT NOT NULL,
 away_team TEXT,home_team TEXT,away_xg REAL,home_xg REAL,away_win REAL,draw REAL,home_win REAL,
 model TEXT NOT NULL,status TEXT NOT NULL,actual_away INTEGER,actual_home INTEGER,graded_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_forecasts_kickoff ON forecasts(kickoff);
CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT NOT NULL,scanned INTEGER,stored INTEGER,graded INTEGER,report TEXT);
CREATE TABLE IF NOT EXISTS model_candidates (id INTEGER PRIMARY KEY AUTOINCREMENT,created_at TEXT NOT NULL,model TEXT NOT NULL,parameters TEXT NOT NULL,training_games INTEGER NOT NULL,validation_games INTEGER NOT NULL,validation_log_loss REAL,baseline_log_loss REAL,status TEXT NOT NULL DEFAULT 'shadow');
