CREATE TABLE IF NOT EXISTS daily_metrics (
  day TEXT NOT NULL,
  campaign TEXT NOT NULL,
  language TEXT NOT NULL,
  device TEXT NOT NULL,
  visits INTEGER NOT NULL DEFAULT 0,
  top_clicks INTEGER NOT NULL DEFAULT 0,
  bottom_clicks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, campaign, language, device)
) WITHOUT ROWID;
