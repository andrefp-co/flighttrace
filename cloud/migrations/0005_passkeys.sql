-- Server-only pseudonymization key. Each fresh database gets its own value.
-- This is never sent to clients or used to sign a session token.
CREATE TABLE ft_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  budget_seed TEXT NOT NULL CHECK(length(budget_seed)=64)
);
INSERT INTO ft_settings(id,budget_seed) VALUES (1,lower(hex(randomblob(32))));

-- The account id is a server-generated pk_ UUID, separate from GitHub numeric IDs.
CREATE TABLE passkeys (
  credential_id TEXT PRIMARY KEY NOT NULL CHECK(length(credential_id) BETWEEN 1 AND 1364),
  owner TEXT UNIQUE NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
    CHECK(length(owner)=35 AND substr(owner,1,3)='pk_'),
  public_key TEXT NOT NULL CHECK(length(public_key) BETWEEN 1 AND 8192),
  counter INTEGER NOT NULL CHECK(counter BETWEEN 0 AND 4294967295)
);
CREATE TABLE key_challenges (
  token_hash TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('register','login')),
  challenge TEXT NOT NULL,
  pending_id TEXT,
  expires_ms INTEGER NOT NULL
);
CREATE INDEX key_challenges_expiry ON key_challenges(expires_ms);
