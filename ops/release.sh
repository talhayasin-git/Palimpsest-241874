#!/usr/bin/env bash
set -euo pipefail
: "${IMAGE:?immutable image}" "${PROJECT:?isolated project}" "${RELEASE_DIR:?protected configuration directory}"
[[ $IMAGE == *@sha256:* ]]
umask 077
cp "$RELEASE_DIR/.env" .env
previous=$(cat "$RELEASE_DIR/active" 2>/dev/null || true)
dc(){ docker compose -p "$PROJECT" "$@"; }
docker pull "$IMAGE"
dc up --wait -d db
dc exec -T db psql -v ON_ERROR_STOP=1 -U evidence -d evidence < ops/002-history.sql
launch() {
  export IMAGE="$1"
  dc up -d --no-build --wait --wait-timeout 150 || return 1
  dc exec -T edge nginx -s reload || return 1
  export BASE_URL="http://$(dc port edge 80)"
  export EXPECTED="$2"
  node --env-file=.env -e '
    const {field,login,request}=require("./scripts/rehearsal.cjs");
    (async()=>{
      const health=await request("health","");
      if(!health.ok||health.release!==process.env.EXPECTED)throw Error("Wrong release");
      const name="release-"+Date.now();
      const pkg=await field(require("./data/hearing.json"),name);
      if(pkg.latest.phase!=="Published"||pkg.latest.finding.verdict!=="Affirmed")throw Error("Hearing failed");
      console.log(JSON.stringify({name,release:health.release,version:pkg.latest.version}));
    })()' || return 1
}
if launch "$IMAGE" "$GITHUB_SHA"; then
  printf '%s %s\n' "$IMAGE" "$GITHUB_SHA" > "$RELEASE_DIR/active"
else
  if [[ -n "$previous" ]]; then
    read -r digest revision <<< "$previous"
    launch "$digest" "$revision"
  fi
  exit 1
fi
