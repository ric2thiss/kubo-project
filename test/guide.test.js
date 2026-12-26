import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright";

test("guides follow browser and role, ordinary reload, hard refresh and cleared data", async (t) => {
  process.env.DB_PATH = ":memory:";
  process.env.WIFI_NAME = "";
  delete process.env.SUPABASE_DB_URL;
  delete process.env.KUBO_HOST_PASSWORD;
  const { default: app } = await import("../app.js");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  page.setDefaultTimeout(6000);
  await page.goto(origin);
  await page.click("#create");
  await page.click("#guide:has-text('Host guide') button");
  async function verifyReload(p) {
    await p.reload();
    await p.waitForSelector("#search");
    assert.equal(await p.isVisible("#guide"), false);
    const cdp = await p.context().newCDPSession(p);
    await Promise.all([
      p.waitForNavigation(),
      cdp.send("Page.reload", { ignoreCache: true }),
    ]);
    await p.click("#guide button");
    await cdp.detach();
  }
  await verifyReload(page);
  const other = await browser.newPage();
  await other.goto(origin);
  await other.click("#create");
  await other.click("#guide:has-text('Host guide') button");
  async function join() {
    await page.goto(other.url());
    await page.fill("#table", "3");
    await page.click("#join button");
    await page.waitForSelector("#guide:has-text('Singer guide')");
    assert.ok(
      await page
        .locator("#guide")
        .evaluate((d) => d.scrollWidth <= d.clientWidth),
    );
    await page.click("#guide button");
  }
  await join();
  await verifyReload(page);
  await page.evaluate(() => localStorage.clear());
  await join();
  await page.click("#help");
  await page.waitForSelector("#guide:has-text('Singer guide')");
});
