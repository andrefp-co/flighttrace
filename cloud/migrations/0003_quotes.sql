-- A request is an inquiry. No PCB files, project snapshots or payment data belong here.
CREATE TABLE quote_requests (
  reference TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL,
  created_ms INTEGER NOT NULL,
  contact TEXT NOT NULL CHECK (length(contact) BETWEEN 3 AND 254),
  brief TEXT NOT NULL CHECK (length(CAST(brief AS BLOB)) <= 8192),
  consent_version INTEGER NOT NULL CHECK (consent_version=1),
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','reviewing','quoted','declined','closed')),
  UNIQUE(owner, request_key)
);
CREATE INDEX quote_requests_inbox ON quote_requests(status,created_ms);
CREATE INDEX quote_requests_owner ON quote_requests(owner,created_ms DESC);
