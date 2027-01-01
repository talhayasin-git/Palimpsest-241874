# Palimpsest | 241874 Talha Yasin

[Private repository](https://github.com/talhayasin-git/Palimpsest-241874) | [Archive checks](https://github.com/talhayasin-git/Palimpsest-241874/actions/workflows/release.yml)

CS 301 L, section 5C, group 2. Read the enclosed PDF for the findings and measured release. See [operations](docs/OPERATIONS.md), [board and review](docs/WORK.md) and [archival notes](docs/REPORT.md).

The submitted source is ready to use after extraction. To recover commit history from the ZIP, run **git clone Palimpsest.bundle review** from the extracted root, then **git -C review switch --detach v1.1.2-exam**. The original starter is tagged baseline. The measured application is tagged v1.1.0-app. The hardened runtime is tagged v1.1.0-runtime. The revised strip layout and its browser checks are tagged v1.1.1-desk. Subsequent scripts and reports are included with the exam tag.

The examination paper defines the rules of the Royal Archive. All manuscripts, historical claims, readings and training examples are fictional. Preserve a baseline in your private repository.

## First launch

Use Node.js 22.12 or later in the 22 series, or Node.js 24, with npm. In the directory containing package.json run

    npm ci
    npm run build
    npm test
    npm start

Open http://127.0.0.1:3000/ in three independent browser profiles. Use the same folio identifier on each desk. Choose 1 to 40 lowercase letters, digits or hyphens.

| Account | Local password | Desk |
|---|---|---|
| curator | curator-local | Conservation |
| examiner | examiner-local | Transcription |
| historian | historian-local | Publication |

Use the single-process profile only on a private development machine. It stores the local archive in palimpsest.sqlite. The Postman collection in ops uses collection variables. Run Sign in after changing roles. Use a new folio identifier for each rehearsal.

## Hearing records

In another terminal in the same directory, run

    npm run smoke
    node scripts/field.cjs data/hearing.json hearing
    node scripts/replay.cjs exports/hearing.json 3
    node scripts/replay.cjs exports/hearing.json

The optional integer selects the version to reproduce. The field client uses all three accounts and writes the journal in exports. Change the last argument of the field command for a new hearing. Use npm run load for a local workload.

For the Ash Copy stop the first server. Set COLLECTION to ash and DB_FILE to ash.sqlite before starting the service. In Bash use

    COLLECTION=ash DB_FILE=ash.sqlite npm start

In PowerShell use

    $env:COLLECTION="ash"
    $env:DB_FILE="ash.sqlite"
    npm start

In the second terminal set COLLECTION to ash as well, using export COLLECTION=ash in Bash or $env:COLLECTION="ash" in PowerShell. Run

    node scripts/field.cjs data/appeal.json appeal
    node scripts/replay.cjs exports/appeal.json

Use separate databases per collection. Return to the Flood Depositions by clearing both settings in fresh terminals.

## Repository guide

- data/flood.json and data/ash.json define the two collections. The hearing and appeal files are command inputs.
- data/archive.json holds synthetic seams. Run node scripts/generate.cjs to regenerate the records. Run npm run train on a working copy to write data/model.json. Restart the service after a model change. Run npm run evaluate for evaluation.
- src contains the domain logic, service and persistence layer. web holds the React client. scripts provides local tools. Run npm run check and npm run build after editing.

## Network deployment in the lab

Use Docker with Compose v2. In a fresh working copy run these commands.

    node scripts/setup.cjs
    docker build -t palimpsest:local .
    docker compose up --no-build -d --wait
    docker compose ps

Setup generates an untracked .env file once. Use its role passwords for the network profile. The NGINX address is http://127.0.0.1:8080/. The two services use PostgreSQL and Redis. Open Grafana at http://127.0.0.1:3100/ using admin and GRAFANA_PASSWORD. Open the Palimpsest dashboard. Prometheus runs at http://127.0.0.1:9090/. PostgreSQL runs ops/schema.sql and ops/002-history.sql when its named volume is first created. Stop the stack with docker compose down to retain the database.

Set BASE_URL to http://127.0.0.1:8080 using export BASE_URL=http://127.0.0.1:8080 in bash or $env:BASE_URL="http://127.0.0.1:8080" in PowerShell. Run network clients as follows.

    node --env-file=.env scripts/rehearsal.cjs
    node --env-file=.env scripts/field.cjs
    node --env-file=.env scripts/load.cjs


## Additional verification

Run npm run verify -- evidence/flood-hearing-241874.json 7 data/flood.json and npm run verify -- evidence/ash-appeal-241874.json 7 data/ash.json. The standalone checker needs only Node. Replay uses the built API code and frozen inputs from each export. Use separate databases for each collection and model.

The single-process demo uses synthetic role defaults. In the Docker profile read only your own newly generated .env. Do not share this file. The API and the dashboard are loopback services. If port 8080 is occupied set EDGE_PORT before starting Compose and match BASE_URL.

See docs/OPERATIONS.md for database upgrade, browser checks, recovery and release instructions. The recorded measurements used ports 18081, 19090 and 13100. Ash used 18082.
