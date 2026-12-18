CREATE TABLE learning (
  owner TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  snapshot TEXT NOT NULL CHECK (length(CAST(snapshot AS BLOB)) <= 16384)
);
