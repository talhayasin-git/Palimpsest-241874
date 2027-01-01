SELECT version, actor, command::json->>'action' AS action,
       command::json->>'test' AS test, command::json->>'answer' AS answer,
       snapshot::json->>'phase' AS phase
FROM decision WHERE folio='flood-hearing-241874' ORDER BY version;
