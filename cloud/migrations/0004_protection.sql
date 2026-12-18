-- Apply once after 0001 through 0003. All counters are derived from the immutable
-- revision rows. Old projects stay readable, including accounts above a new limit.
CREATE TABLE project_heads (
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  head INTEGER NOT NULL CHECK(head > 0),
  PRIMARY KEY (owner, project_id)
);
INSERT INTO project_heads(owner, project_id, head)
  SELECT owner, project_id, MAX(revision) FROM revisions GROUP BY owner, project_id;

-- Budget the UTF-8 bytes in the variable metadata plus a fixed allowance for
-- revision numbers and separators. This is an application quota, not D1 billing.
CREATE TABLE account_usage (
  owner TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  total_bytes INTEGER NOT NULL CHECK(total_bytes >= 0),
  metadata_bytes INTEGER NOT NULL CHECK(metadata_bytes >= 0),
  total_revisions INTEGER NOT NULL CHECK(total_revisions >= 0)
);
INSERT INTO account_usage(owner, total_bytes, metadata_bytes, total_revisions)
  SELECT owner, SUM(bytes),
         SUM(length(CAST(name AS BLOB)) + length(CAST(project_id AS BLOB))
             + length(CAST(updated AS BLOB)) + 32), COUNT(*)
    FROM revisions GROUP BY owner;

CREATE TRIGGER revision_insert AFTER INSERT ON revisions BEGIN
  INSERT INTO project_heads(owner,project_id,head) VALUES(NEW.owner,NEW.project_id,NEW.revision)
    ON CONFLICT(owner,project_id) DO UPDATE SET head=MAX(head,excluded.head);
  INSERT INTO account_usage(owner,total_bytes,metadata_bytes,total_revisions)
    VALUES(NEW.owner,NEW.bytes,length(CAST(NEW.name AS BLOB)) + length(CAST(NEW.project_id AS BLOB))
      + length(CAST(NEW.updated AS BLOB)) + 32,1)
    ON CONFLICT(owner) DO UPDATE SET total_bytes=total_bytes+excluded.total_bytes,
       metadata_bytes=metadata_bytes+excluded.metadata_bytes,total_revisions=total_revisions+1;
END;

CREATE TRIGGER revision_delete AFTER DELETE ON revisions BEGIN
  DELETE FROM project_heads
    WHERE owner=OLD.owner AND project_id=OLD.project_id AND head=OLD.revision
      AND NOT EXISTS(SELECT 1 FROM revisions WHERE owner=OLD.owner AND project_id=OLD.project_id);
  UPDATE project_heads
     SET head=(SELECT MAX(revision) FROM revisions WHERE owner=OLD.owner AND project_id=OLD.project_id)
   WHERE owner=OLD.owner AND project_id=OLD.project_id AND head=OLD.revision;
  UPDATE account_usage SET total_bytes=total_bytes-OLD.bytes,
    metadata_bytes=metadata_bytes-length(CAST(OLD.name AS BLOB))-length(CAST(OLD.project_id AS BLOB))
       -length(CAST(OLD.updated AS BLOB))-32,total_revisions=total_revisions-1
   WHERE owner=OLD.owner;
END;

CREATE TRIGGER revision_immutable BEFORE UPDATE ON revisions BEGIN
  SELECT RAISE(ABORT,'Append a revision instead of editing one');
END;

-- Window-specific pseudonyms only. Never persist an IP address or a raw session.
CREATE TABLE api_windows (
  minute INTEGER NOT NULL,
  bucket TEXT NOT NULL,
  hits INTEGER NOT NULL CHECK (hits >= 1),
  PRIMARY KEY (minute,bucket)
);

-- From consent v2, replies go only to the authenticated account. Remove legacy
-- unverified addresses. Old receipts remain available for the retention period.
CREATE TABLE quotes_v2 (
  reference TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL,
  created_ms INTEGER NOT NULL,
  brief TEXT NOT NULL CHECK(length(CAST(brief AS BLOB)) <= 8192),
  consent_version INTEGER NOT NULL CHECK(consent_version IN (1,2)),
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK(status IN ('requested','reviewing','quoted','declined','closed')),
  reply TEXT CHECK(reply IS NULL OR length(CAST(reply AS BLOB)) <= 2048),
  UNIQUE(owner,request_key)
);
INSERT INTO quotes_v2(reference,owner,request_key,created_ms,brief,consent_version,status)
  SELECT reference,owner,request_key,created_ms,brief,consent_version,status FROM quote_requests;
DROP TABLE quote_requests;
ALTER TABLE quotes_v2 RENAME TO quote_requests;
CREATE INDEX quote_requests_inbox ON quote_requests(status,created_ms);
CREATE INDEX quote_requests_owner ON quote_requests(owner,created_ms DESC);
CREATE INDEX quotes_expiry ON quote_requests(created_ms);

-- Record only opaque references, named staff IDs and actions. Operators must log
-- reads using the documented query. Do not grant direct DB access to customers.
CREATE TABLE quote_audit (
  reference TEXT NOT NULL REFERENCES quote_requests(reference) ON DELETE CASCADE,
  staff_id TEXT NOT NULL CHECK(length(staff_id) BETWEEN 1 AND 80),
  event TEXT NOT NULL CHECK(event IN ('read','review','reply','close')),
  created_ms INTEGER NOT NULL
);
CREATE INDEX quotes_audit_reference ON quote_audit(reference,created_ms);
