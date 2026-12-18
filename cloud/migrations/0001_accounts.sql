-- GitHub's stable user ID owns projects. Login names can change.
CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL,
  login TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro','team'))
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_ms INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires_ms);
CREATE TABLE revisions (
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  name TEXT NOT NULL,
  updated TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 1600000),
  project TEXT NOT NULL,
  PRIMARY KEY(owner, project_id, revision)
);
-- Keep metadata queries and quota checks off the potentially large JSON pages.
CREATE INDEX revision_metadata ON revisions(owner,project_id,revision DESC,bytes,name,updated);
