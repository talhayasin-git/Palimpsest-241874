const { opening, view, decide } = require("../dist/folio");
const events = JSON.parse(require("node:fs").readFileSync(process.argv[2]));
const at = Number(process.argv[3] ?? events.length);
if (!Number.isInteger(at) || at < 0 || at > events.length)
  throw Error("Unknown decision");
let state = opening();
for (const e of events.slice(0, at)) {
  if (e.version !== state.version + 1) throw Error("Unexpected order");
  state = decide(state, e.command, e.actor);
}
console.log(JSON.stringify(view(state), null, 2));
