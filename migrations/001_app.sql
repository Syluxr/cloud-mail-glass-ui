-- Run only in the NEW independent Turso database. Never in Cloud Mail's D1.
CREATE TABLE IF NOT EXISTS app_access (
  scope TEXT NOT NULL, user_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(scope, user_id)
);
CREATE TABLE IF NOT EXISTS app_documents (
  scope TEXT NOT NULL, key TEXT NOT NULL,
  value TEXT NOT NULL, version INTEGER NOT NULL,
  PRIMARY KEY(scope, key)
);
