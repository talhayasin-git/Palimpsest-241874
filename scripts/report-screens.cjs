const { chromium, expect } = require("@playwright/test");
const fs = require("node:fs"),
  assert = require("node:assert/strict");
const root = "evidence/screens";
const url = process.env.BASE_URL || "http://127.0.0.1:18081",
  ash = process.env.ASH_URL || "http://127.0.0.1:18082";
const floodId = process.env.FLOOD_ID || "flood-hearing-241874",
  ashId = process.env.ASH_ID || "ash-appeal-241874";
const trace = [];
async function run() {
  fs.mkdirSync(root, { recursive: true });
  const b = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || undefined,
  });
  try {
    const click = (p, name) =>
      p.getByRole("button", { name, exact: true }).click();
    const page = async (role, base, id, route, width = 1366) => {
      const p = await b.newPage({
        viewport: { width, height: width === 390 ? 844 : 950 },
        deviceScaleFactor: 1.6,
      });
      p.setDefaultTimeout(10000);
      await p.goto(base + "/#/folio/" + id + route);
      await p.getByLabel("Console Role").selectOption(role);
      await p
        .getByLabel("Password")
        .fill(process.env[role.toUpperCase() + "_PASSWORD"] || role + "-local");
      await click(p, "Sign in");
      await p.locator(".metrics").waitFor();
      return p;
    };
    async function snap(p, name, start, end = start, opts = {}) {
      const path = root + "/" + name + ".png";
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.mouse.move(0, 0);
      await p.waitForTimeout(150);
      let clip;
      if (start) {
        const a = await start.boundingBox(),
          z = await end.boundingBox();
        const x = Math.max(0, Math.floor(Math.min(a.x, z.x) - (opts.pad || 0))),
          y = Math.max(0, Math.floor(a.y - (opts.pad || 0)));
        clip = {
          x,
          y,
          width: Math.min(
            p.viewportSize().width - x,
            Math.ceil(
              Math.max(a.x + a.width, z.x + z.width) - x + (opts.pad || 0),
            ),
          ),
          height: Math.ceil(z.y + z.height - y + (opts.pad || 0)),
        };
      }
      await p.screenshot({ path, clip, fullPage: !!clip });
      trace.push({
        name,
        source: p.url(),
        time: new Date().toISOString(),
        viewport: p.viewportSize(),
        clip,
      });
      console.log(name, clip?.width, clip?.height);
      fs.writeFileSync(root + "/index.json", JSON.stringify(trace, null, 2));
    }
    const f = await page("historian", url, floodId, "/v/1");
    const chosen = f.locator('[aria-label="Selected reading"]');
    await chosen.waitFor();
    await chosen.getByRole("button", { name: /fragment N / }).click();
    await f.getByText(/Fragment N:/).waitFor();
    await snap(f, "desk", f.locator("header"), f.locator("aside .paper"));
    await snap(
      f,
      "fragment",
      f.locator("aside h2"),
      f.locator("aside .paper"),
      { pad: 8 },
    );
    await click(f, "Jump to opposing reading");
    const pinned = f.locator('[aria-label="Pinned reading"]');
    await pinned.waitFor();
    await expect(chosen).toContainText("DENIAL");
    await snap(f, "denial", chosen);
    await snap(f, "affirmation", pinned);
    await f.locator("section.col-lg-7 > details summary").first().click();
    await snap(
      f,
      "seam",
      f.locator("section.col-lg-7 > details").first(),
      undefined,
      { pad: 10 },
    );
    await f
      .getByRole("button", { name: "Move", exact: true })
      .first()
      .press("Enter");
    await f.getByText("Swap here").first().click();
    await click(f, "Check staged arrangement");
    await f.getByText("Not admitted:").waitFor();
    await snap(f, "rejected", f.locator(".board-box"));
    await f.getByText("Inspections", { exact: true }).click();
    await f.getByText(/Recommended:/).waitFor();
    await snap(
      f,
      "policy",
      f.locator("aside h2"),
      f.locator("aside > details").first(),
      { pad: 10 },
    );
    await snap(
      f,
      "inspections",
      f.locator("section.col-lg-7 h2"),
      f.locator("section.col-lg-7 table"),
      { pad: 10 },
    );
    const h = await page("historian", url, floodId, "/ledger", 1060);
    await h.getByText(/Minimal proof set/).waitFor();
    await snap(
      h,
      "published",
      h.locator("main > .d-flex").first(),
      h.locator("main > .paper").last(),
      { pad: 9 },
    );
    const a = await page("historian", ash, ashId, "/v/7/ledger", 1024);
    await a.getByText(/Superseded at v8/).waitFor();
    await snap(
      a,
      "conflict",
      a.locator(".label-quote"),
      a.locator("main > .paper").last(),
      { pad: 8 },
    );
    await snap(
      a,
      "correction",
      a
        .locator("section.col-md-6")
        .first()
        .getByRole("button", { name: "v6", exact: true })
        .locator(".."),
      a
        .locator("section.col-md-6")
        .first()
        .getByRole("button", { name: "v8", exact: true })
        .locator(".."),
      { pad: 0 },
    );
    await click(a, "Preview without L1");
    await a.getByText("Read-only comparison without L1").waitFor();
    await snap(
      a,
      "withdraw",
      a.locator("section.col-md-6").last().locator("h3").first(),
      a.locator("section.col-md-6 .paper").last(),
      { pad: 8 },
    );
    await a.getByText(/Superseded at v8/).click();
    await a.getByText("Readings at v8").waitFor();
    await expect(a.locator(".metrics").first()).toContainText("Affirmed");
    await snap(
      a,
      "revised",
      a.locator(".label-quote"),
      a.locator("main > .paper").last(),
      { pad: 8 },
    );
    await snap(
      a,
      "reason",
      a.locator("section.col-md-6").last().locator("h3").first(),
      a.locator("section.col-md-6").last().locator("div.mb-2").last(),
      { pad: 10 },
    );
    const fresh = "proof-" + Date.now().toString(36);
    const curator = await page("curator", url, fresh, "/lab");
    await click(curator, "Open collection");
    await click(curator, "Authorise T4");
    await curator.getByText(/Pending inspection/).waitFor();
    const examiner = await page("examiner", url, fresh, "/lab", 390);
    await examiner.getByText("Record yes", { exact: true }).waitFor();
    await snap(examiner, "phone");
    await click(examiner, "Record yes");
    await examiner.getByLabel("Reason for correction").waitFor();
    await snap(examiner, "recorded");
    await curator.reload();
    await click(curator, "Authorise T5");
    await curator.getByText(/Pending inspection/).waitFor();
    await examiner.reload();
    await click(examiner, "Record no");
    await expect(examiner.locator(".metrics")).toContainText("Affirmed");
    await snap(examiner, "settled");
    await curator.reload();
    await click(curator, "Submit for review");
    await expect(curator.locator(".status-bar").first()).toContainText(
      "Review",
    );
    const historian = await page("historian", url, fresh, "/lab");
    await click(historian, "Publish finding");
    await expect(historian.locator(".status-bar").first()).toContainText(
      "Published",
    );
    const download = historian.waitForEvent("download");
    await historian.getByText("Ledger", { exact: true }).click();
    await click(historian, "Export evidence package");
    await (await download).saveAs(root + "/mobile-hearing.json");
    const record = JSON.parse(fs.readFileSync(root + "/mobile-hearing.json"));
    assert.equal(record.latest.phase, "Published");
    assert.equal(record.latest.version, 7);
  } finally {
    await b.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
