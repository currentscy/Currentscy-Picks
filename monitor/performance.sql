-- Only aggregate snapshots of the website archive belong in this table.
-- The independent monitor_snapshots model is deliberately not pooled in.
CREATE TABLE IF NOT EXISTS performance_summary_v1 (
  period TEXT PRIMARY KEY CHECK(period IN ('7','30','90','lifetime')),
  as_of TEXT NOT NULL,
  summary TEXT NOT NULL CHECK(json_valid(summary) AND length(summary) < 1800000)
);
