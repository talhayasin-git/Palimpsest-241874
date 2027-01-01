CREATE TABLE IF NOT EXISTS folio (id varchar PRIMARY KEY, state text NOT NULL);
CREATE TABLE IF NOT EXISTS decision (
 seq serial PRIMARY KEY, folio varchar NOT NULL REFERENCES folio(id),
 version integer NOT NULL, actor varchar NOT NULL, key varchar NOT NULL,
 command text NOT NULL, snapshot text NOT NULL, "at" varchar NOT NULL,
 UNIQUE(folio,version), UNIQUE(folio,key)
);
