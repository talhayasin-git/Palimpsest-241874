const { chromium } = require("@playwright/test");
async function run() {
  const b = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || undefined,
  });
  try {
    const url = "http://127.0.0.1:" + (process.env.GRAFANA_PORT || 3100);
    const ctx = await b.newContext({ viewport: { width: 1520, height: 1280 } });
    const r = await ctx.request.post(url + "/login", {
      data: { user: "admin", password: process.env.GRAFANA_PASSWORD },
    });
    if (!r.ok()) throw Error("Cannot authenticate to dashboard");
    const p = await ctx.newPage();
    const run = require("../evidence/healthy.json"),
      incident = require("../evidence/incident.json");
    await p.goto(
      url +
        "/d/palimpsest/palimpsest?kiosk&from=" +
        (Date.parse(run.startTime) - 25000) +
        "&to=" +
        (Date.parse(incident.restored) + 30000),
    );
    await p
      .getByText("Seconds at p95", { exact: true })
      .first()
      .waitFor({ timeout: 30000 });
    await p.waitForTimeout(4500);
    await p.screenshot({ path: "evidence/dashboard.png", fullPage: true });
  } finally {
    await b.close();
  }
}
run();
