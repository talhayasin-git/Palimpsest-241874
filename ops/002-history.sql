BEGIN;
CREATE TABLE IF NOT EXISTS catalogue (id varchar PRIMARY KEY, content text NOT NULL);
ALTER TABLE decision ADD COLUMN IF NOT EXISTS "requestId" varchar, ADD COLUMN IF NOT EXISTS archive varchar, ADD COLUMN IF NOT EXISTS release varchar;
CREATE OR REPLACE FUNCTION preserve_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Archive evidence is append only'; END $$;
DROP TRIGGER IF EXISTS decision_immutable ON decision;
CREATE TRIGGER decision_immutable BEFORE UPDATE OR DELETE ON decision FOR EACH ROW EXECUTE FUNCTION preserve_history();
DROP TRIGGER IF EXISTS opening_immutable ON catalogue;
CREATE TRIGGER opening_immutable BEFORE UPDATE OR DELETE ON catalogue FOR EACH ROW EXECUTE FUNCTION preserve_history();
DROP INDEX IF EXISTS idx_decision_folio_version;
DROP INDEX IF EXISTS idx_decision_folio_key;
CREATE TABLE IF NOT EXISTS schema_version(version integer PRIMARY KEY, applied timestamptz DEFAULT now());
INSERT INTO schema_version(version) VALUES (1),(2) ON CONFLICT DO NOTHING;
COMMIT;
