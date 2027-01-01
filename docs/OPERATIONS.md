# Operations and reproduction

## Fresh lab

Use Docker Compose v2, Node 22.12+ or 24, npm, a supported Chromium browser and a private project directory. Start in the extracted source root. In PowerShell use npm.cmd if PowerShell blocks npm.ps1. The following commands use Bash. For the submitted runtime set the release field to the v1.1.1-desk commit shown below. Generate secrets once. Keep .env outside the submission.

    npm ci
    npm run check
    npm run build
    npm test
    npm run train
    npm run evaluate
    node scripts/policy-check.cjs 4
    node scripts/setup.cjs
    export COMPOSE_PROJECT_NAME=pal241874demo
    export EDGE_PORT=18081 PROM_PORT=19090 GRAFANA_PORT=13100
    export BASE_URL=http://127.0.0.1:18081
    export IMAGE=palimpsest:exam
    docker build --build-arg RELEASE_ID=f43a95ca92cae78ed8afeaa62c42caf853c34d06 -t "$IMAGE" .
    docker compose up --no-build -d --wait
    curl -fsS "$BASE_URL/health"
    REQUIRE_REDIS=1 node --env-file=.env scripts/integration.cjs
    node --env-file=.env scripts/field.cjs data/hearing.json flood-hearing-241874
    node scripts/replay.cjs exports/flood-hearing-241874.json 3
    node scripts/verify.cjs exports/flood-hearing-241874.json 7 data/flood.json
    npx playwright install chromium
    node --env-file=.env node_modules/@playwright/test/cli.js test tests/console.spec.cjs --workers=1

The historical URL is http://127.0.0.1:18081/#/folio/flood-hearing-241874/v/3/ledger. Use new names for repeats. For the earlier performance image use the v1.1.0-app checkout or the registry digest in evidence/release.json while the lab registry is available. A source rebuild may have a different image digest. Verify the health release field and publication. The recorded environment used Windows, Node 26.3 for client tools, Node 22 in the image, PostgreSQL 17 and Redis 7. The browser run used CHROME_CHANNEL=chrome.

### Changed configuration and manuscripts

In a second shell retain IMAGE, then set the following. The second project creates independent storage. The two API services share the same immutable image.

    export IMAGE=palimpsest:exam COLLECTION=ash COMPOSE_PROJECT_NAME=pal241874ashdemo
    export EDGE_PORT=18082 PROM_PORT=19091 GRAFANA_PORT=13101
    export BASE_URL=http://127.0.0.1:18082
    docker compose up --no-build -d --wait db cache east west edge
    node --env-file=.env scripts/field.cjs data/appeal.json ash-appeal-241874
    node scripts/replay.cjs exports/ash-appeal-241874.json 7
    node scripts/replay.cjs exports/ash-appeal-241874.json 8
    node scripts/verify.cjs exports/ash-appeal-241874.json 10 data/ash.json

For an unfamiliar folio put its validated JSON in data/panel.json, use COLLECTION=panel, a new Compose project and a new image tag built with that input. Local mode can instead use COLLECTION=panel DB_FILE=panel.sqlite npm start. Changing only the allowance via analysis is read-only. Collection and model content are frozen in the database at first initialisation. A different record refuses to open that database. Preserve the old JSON and model for restart. Worst-case enumeration is exponential on very permissive inputs. Time and memory measurements here apply to the supplied collections.

## Interface and API

Use three profiles or sign out between roles. Navigate to Inspections, open as curator, authorise, then record as examiner. Submit as curator and publish as historian. Load an existing name via the header. Historical links use /#/folio/NAME/v/VERSION with optional /lab or /ledger. Use the browser keyboard to tab between strips, Enter to select Move, another Move to swap, or Flip. The word, marks and changed labels are text. Use the ledger to print the verdict, preview withdrawal and export evidence.

POST /login with name and password yields a 45-minute token. All /api calls use Authorization Bearer. Import both Postman JSON files in ops. Choose the environment, supply the generated account password locally, sign in again after changing role. Never export a resolved token or secret. GET /api/collection and /api/folios list configuration and record summaries. Use /api/folio/NAME as the following base.

| Request | Effect |
|---|---|
| GET base, /analysis, /plan | Live or ?at=N. Analysis also accepts omit=T4,T5 and allowance=N. |
| GET /events, /export | Entire ordered history or portable package. Export accepts ?at=N. |
| POST /check | key string and optional integer at and allowance. Returns admission and diagnostics. |
| POST /explain | tests array plus optional at and allowance. Checks that subset read-only. |
| POST base | key, observed version and action. open, submit, publish take no more fields. authorise needs test. record adds answer. revise adds answer and reason. |

Status codes identify bad data (400), authentication (401), role (403), state or key collision (409), and database failure (503). Keep the full validated body and actor unchanged on retry. Follow X-Request-Id through the JSON logs and decision.requestId. X-Node identifies the process. The v3 west request f7dc5956-84c2-40ef-9d2e-73f2fb297a7f links decision-trace.jsonl to the T4 event in the Flood export. The service logs action metadata without passwords, answers or bearer tokens.

## Storage, locking and recovery

A fresh volume runs ops/schema.sql followed by ops/002-history.sql. Upgrade an existing v1 volume with the original collection and model and with writes paused. Make a backup first. The additive migration keeps existing rows and leaves provenance unknown on inherited events. Triggers reject ordinary journal and catalogue changes. The database administrator remains trusted. Unique constraints on (folio,version) and (folio,key) already supply indexes. Dropping redundant copies reduces write work.

    docker compose exec -T db pg_dump -U evidence -Fc -f /tmp/lab.dump evidence
    docker compose cp db:/tmp/lab.dump exports/lab.dump
    docker compose exec -T db psql -U evidence -d evidence -v ON_ERROR_STOP=1 < ops/002-history.sql
    docker compose exec -T db psql -U evidence -d evidence < ops/plan.sql

Each writer enters a single transaction, sets a five-second lock timeout, takes a transaction advisory lock on hashtext(folio), checks the key, locks an existing row FOR UPDATE and saves state plus command and snapshot. Thus even initial inserts serialize. A hash collision can serialize unrelated folios safely. Conflicting versions roll back. scripts/locks.cjs uses DATABASE_URL for two real connections to an isolated populated database. The 300 ms test timeout yielded SQLSTATE 55P03 after 313 ms. An unrelated folio took 0.645 ms. The test updated a row to its own value to confirm the trigger rejected edits. The native PostgreSQL 18 exercise and network race through PostgreSQL 17 are separate tests. On 100,000 generated rows a composite index changed sequential scan and sort (13.327 ms) to an ordered index scan (0.062 ms). Each insert now also maintains that B-tree. See the measured query plan.

Restore into a fresh isolated project. Use the same .env and IMAGE. Run from the original root after taking the backup. The following shell function requires Bash.

    restore_lab() { docker compose --env-file .env -p pal241874-restore -f ops/restore.yaml "$@"; }
    restore_lab up -d --wait restored
    restore_lab cp exports/lab.dump restored:/tmp/lab.dump
    restore_lab exec -T restored pg_restore --exit-on-error -U evidence -d evidence /tmp/lab.dump
    restore_lab up -d rehearsal
    export BASE_URL=http://127.0.0.1:18084
    curl --retry 15 --retry-connrefused -fsS "$BASE_URL/health"
    EXPECTED_RELEASE=f43a95ca92cae78ed8afeaa62c42caf853c34d06 node --env-file=.env scripts/restore-check.cjs
    node scripts/replay.cjs exports/restored.json

The supplied restore check compares the original measured database to the packaged publication, including timestamps and command IDs. For a new run replace its reference export with that run's publication. The catalogue, ordered validated decisions, actors, timestamps, keys, revisions, folio and responses are durable. Derived worlds, weights, policies and cache entries are disposable. The service uses snapshots to answer retries and speed recovery. The journal plus original inputs suffices to recompute state.

## Performance and incident runbook

Use the Flood environment in an isolated copy. Preserve the submitted evidence before rerunning the scripts, which overwrite measurement files. The incident script stops west and cache in the selected lab project. It expects the fixed published Flood name.

    LOAD_OUT=evidence/healthy.json node --env-file=.env scripts/load.cjs
    node --env-file=.env scripts/incident.cjs
    node --env-file=.env scripts/reconcile.cjs
    node --env-file=.env scripts/capture.cjs

Seed 202701 controls the shuffle and read targets. New folio namespaces and unique keys prevent a repeated run becoming a replay. Both runs warm 100 reads and schedule 900 live reads and 100 independent opens across 20 clients. Durations include complete response bodies. Sort successful samples and take ceiling(p times n) starting at rank one. The raw arrays separate HTTP failures, timeouts and transport errors. Healthy read p95 was 69.95 ms and failures 0%. The interrupted run returned two 502s with no API header. The journal showed key 29fe7c5c-134d-462e-a11e-357fc25cd4f2 had committed and key a958f098-c04f-430a-b0ae-ac7eece48c4e had no match. Reissuing both bodies gave one replay and one new commit. All 100 keys were unique afterwards. Recheck the journal before drawing conclusions from a proxy error.

Grafana at 13100 and Prometheus at 19090 use provisioned data. At 06:15:52 UTC west was confirmed stopped. The 15-second redundancy rule fired and cleared after west answered v7 again at 06:16:20 UTC. The confirmed loss interval was 27.720 s. Check compose ps, health, logs and the up series. Restart the failed service and verify both X-Node values on the same publication. Reload NGINX after container address changes. For p95 above 0.5 s over a two-minute histogram window sustained 30 s inspect cache bypass, query latency, CPU and lock waits. Restore the slow dependency or roll back, then confirm p95 below threshold and no new errors. Dashboard timestamps in the screenshot are UTC+5. Server histograms miss proxy-only errors. The 502 responses require NGINX logs and upstream timing to pinpoint the exact disconnect.

Cache keys use palimpsest:ARCHIVE:folio:ID:live:VERSION (20 seconds) or :vVERSION (300 seconds). Consult PostgreSQL first for the current version. A late stale fill cannot override a newer version. Commit invalidates the prior live key. Cold, warm and post-commit reads measured 10.00, 8.61 and 5.58 ms. The sample is too small for a performance claim. Redis failure bypasses cached views, increasing recomputation and potentially latency. Live reads already query PostgreSQL, historical misses add decision lookups. An offline write committed and the published view remained available. Database failure instead returns 503.

## Delivery controls

Use a private GitHub repository with GHCR write access only in the publish job. Require protected main, reviewer approval and the verify job. Set ENABLE_RELEASE=yes only on the intended project. Configure distinct staging and examination environments, isolated Linux runners labelled palimpsest, separate protected RELEASE_DIR values with private .env and unique ports, registry read credentials and required independent examination approvers. The workflow stores machine-readable checks and promotes the same saved, tested image by digest. The release script migrates before application replacement, verifies the exact revision and runs an authenticated publication. The previous digest and revision are stored for rollback. Use compatible migrations and preserve backups. A failed check blocks the workflow.

Local rollback used ops/restore.yaml. The deliberately failing image was built from the tested image with CMD ["node","-e","process.exit(78)"]. Switch IMAGE to the failing tag, run restore_lab up -d rehearsal, verify exit 78, restore the previous digest, repeat launch and run restore-check.cjs. The pre-existing seven events and published view matched. The registry address in release.json belongs to this lab. Source rebuild is the portable path.

## Reproduce the report images

Start both published collections on the lab ports described above, in a disposable working copy. Use the specified hearing names and the same accounts for both. Run scripts/report-screens.cjs with Node and the generated environment file. Set CHROME_CHANNEL to chrome when using the installed browser. This records another hearing and writes the captures under evidence/screens. Keep an original copy of the evidence before repeating. The Chrome summary is a screenshot of the Playwright HTML reporter. The Grafana screenshot shows the original outage interval.

## Live infrastructure captures

Pages 10 to 14 show the running Docker project and live console output. The terminal captures use PowerShell piped into xterm.js. Use the same Compose project parameters as the Flood service. The following commands are for Bash, from the repository root. The three-lookup probe uses exam-241874. If starting with a fresh volume, first run the hearing under that name using scripts/field.cjs.

    docker compose ps
    docker compose exec -T db pg_isready -U evidence
    docker compose exec -T db psql -U evidence -d evidence -a < evidence/palimpsest-proof.sql
    docker compose exec -T cache redis-cli PING
    docker compose exec -T cache redis-cli INFO server
    node --env-file=.env evidence/cache-probe.cjs
    docker compose exec -T cache redis-cli INFO stats
    LOAD_OUT=exports/repeat-check.json node --env-file=.env scripts/load.cjs

Inspect the target health page on port 19090 under /targets. The repeat load run is archived separately in evidence/load-repeat.json. The two earlier workload files are unchanged.
