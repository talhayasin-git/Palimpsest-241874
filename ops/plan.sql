BEGIN;
CREATE TEMP TABLE bench (LIKE decision INCLUDING CONSTRAINTS);
INSERT INTO bench (seq,folio,version,actor,key,command,snapshot,"at")
SELECT i, 'f-'||((i-1)/10), (i-1)%10+1,'curator','cmd-'||i, '{}',repeat('x',180),now()::text
FROM generate_series(1,100000) i;
ANALYZE bench;
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM bench WHERE folio='f-421' ORDER BY version;
CREATE UNIQUE INDEX bench_folio_version ON bench(folio,version);
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM bench WHERE folio='f-421' ORDER BY version;
ROLLBACK;
