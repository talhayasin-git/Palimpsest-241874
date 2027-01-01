const { login, request } = require("./rehearsal.cjs");
async function run() {
  const token = await login("historian"),
    samples = [];
  let failed = 0;
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      for (let n = 0; n < 30; n++) {
        const t = performance.now();
        try {
          await request("api/folio/citadel", token);
          samples.push(performance.now() - t);
        } catch {
          failed++;
        }
      }
    }),
  );
  samples.sort((a, b) => a - b);
  console.log({
    ok: samples.length,
    failed,
    p95ms: samples[Math.ceil(samples.length * 0.95) - 1],
  });
  if (failed) process.exitCode = 1;
}
run();
