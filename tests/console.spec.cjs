const { test, expect } = require("@playwright/test");
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const id = "desk-" + Date.now();
test.use({ channel: process.env.CHROME_CHANNEL || undefined });
test.describe.configure({ mode: "serial" });
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
async function enter(p, role, route = "/lab", width = 1366) {
  await p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await p.goto(base + "/#/folio/" + id + route);
  await p.getByLabel("Console Role").selectOption(role);
  await p
    .getByLabel("Password")
    .fill(process.env[role.toUpperCase() + "_PASSWORD"] || role + "-local");
  await click(p, "Sign in");
  await expect(p.getByRole("navigation")).toBeVisible();
  await expect(p.locator(".metrics")).toBeVisible();
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
}
test("curator opens, compares witnesses, stages a move and reserves T4", async ({
  page: p,
}) => {
  await enter(p, "curator");
  await click(p, "Open collection");
  await expect(p.getByText(/Recommended:/)).toBeVisible();
  await p.getByText("Reconstructions").click();
  await click(p, "Jump to opposing reading");
  await expect(
    p.getByText("[CHANGED]", { exact: false }).first(),
  ).toBeVisible();
  const strips = p
    .locator('[aria-label="Selected reading"] .strip-row')
    .first()
    .locator("button");
  await expect(strips).toHaveCount(6);
  await expect(strips.first()).toHaveCSS("color", "rgb(35, 40, 34)");
  expect(
    Math.abs(
      (await strips.first().boundingBox()).y -
        (await strips.last().boundingBox()).y,
    ),
  ).toBeLessThan(1);
  await p.screenshot({ path: "exports/desk-1366.png" });
  await p
    .getByRole("button", { name: "Move", exact: true })
    .first()
    .press("Enter");
  await p.getByText("Swap here").first().click();
  await click(p, "Check staged arrangement");
  await expect(p.getByText("Not admitted:")).toBeVisible();
  await p.getByText("Inspections", { exact: true }).click();
  await click(p, "Authorise T4");
  await expect(p.getByText(/Pending inspection/)).toBeVisible();
});
test("390 px examiner records a reading and corrects it", async ({
  page: p,
}) => {
  await enter(p, "examiner", "/lab", 390);
  await expect(p.getByText(/Pending inspection/)).toBeVisible();
  await p.screenshot({ path: "exports/examiner-390.png" });
  await click(p, "Record yes");
  await p.getByLabel("Reason for correction").fill("Image checked twice");
  await click(p, "Submit revision");
  await expect(p.getByText("no (rev 2)")).toBeVisible();
  await click(p, "Sign out");
  await expect(p.getByLabel("Password")).toHaveValue("");
});
test("historian follows supersession and frozen evidence survives navigation", async ({
  page: p,
}) => {
  await enter(p, "historian", "/v/3/ledger");
  await expect(p.getByText(/Superseded at v4/)).toBeVisible();
  await expect(p.getByText(/yes . rev 1/)).toBeVisible();
  await p.getByText("Inspections", { exact: true }).click();
  await expect(p.getByText("yes (rev 1)")).toBeVisible();
  await expect(p.getByText("Publish finding")).toHaveCount(0);
});
test("review and publication persist on reload", async ({ page: p }) => {
  await enter(p, "curator");
  await click(p, "Submit for review");
  await expect(p.getByText(/Review \/ v5/)).toBeVisible();
  await click(p, "Sign out");
  await enter(p, "historian");
  await click(p, "Publish finding");
  await expect(p.getByText(/Published \/ v6/)).toBeVisible();
  await p.reload();
  await expect(p.getByText(/Published \/ v6/)).toBeVisible();
});
