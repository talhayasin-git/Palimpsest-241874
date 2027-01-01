CREATE TABLE IF NOT EXISTS folio (
  id varchar PRIMARY KEY,
  state text NOT NULL
);

CREATE TABLE IF NOT EXISTS decision (
  seq serial PRIMARY KEY,
  folio varchar NOT NULL REFERENCES folio(id),
  version integer NOT NULL CHECK (version >= 1),
  actor varchar NOT NULL CHECK (actor IN ('curator', 'examiner', 'historian')),
  key varchar NOT NULL,
  command text NOT NULL,
  snapshot text NOT NULL,
  "at" varchar NOT NULL,
  UNIQUE (folio, version),
  UNIQUE (folio, key)
);

CREATE INDEX IF NOT EXISTS idx_decision_folio_version ON decision (folio, version);
CREATE INDEX IF NOT EXISTS idx_decision_folio_key ON decision (folio, key);
CREATE INDEX IF NOT EXISTS idx_decision_at ON decision ("at");
