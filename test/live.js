import test from "node:test";
import { chromium } from "playwright";
import assert from "node:assert/strict";
test(
  "live search and YouTube playback",
  { skip: !process.env.LIVE_URL },
  async (t) => {
    const browser = await chromium.launch({
      channel: "chrome",
      args: ["--mute-audio"],
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(18000);
    await page.goto(process.env.LIVE_URL);
    await page.click("#create");
    await page.click("#guide button");
    await page.waitForSelector("#search");
    const guest = await browser.newPage();
    try {
      await guest.goto(page.url());
      await guest.fill("#table", "12");
      await guest.click("#join button");
      await guest.click("#guide button");
      await guest.fill("#search input", "Dancing Queen ABBA");
      await guest.click("#search button");
      await guest.waitForSelector("#results .row");
      await guest
        .locator("#results .row")
        .filter({ hasText: /DANCING QUEEN -\s+ABBA \(HD Karaoke\)/i })
        .first()
        .getByRole("button")
        .click();
      await page.waitForSelector("#player iframe");
      await page.waitForFunction(
        () =>
          document.querySelector("#status").textContent.includes("cannot") ||
          (document.querySelector("#pause").innerText === "Pause" &&
            !document.querySelector("#pause").disabled),
      );
      assert.equal(await page.innerText("#pause"), "Pause");
      await page
        .locator("#player iframe")
        .contentFrame()
        .getByText(/^0:0[2-9]$/)
        .first()
        .waitFor({ state: "visible" });
      assert.equal(await page.innerText("#singer"), "Table 12");
      await page.click("#pause");
      await page.waitForFunction(
        () => document.querySelector("#pause").innerText === "Play",
      );
      assert.match(await page.innerText("#current"), /dancing queen/i);
    } finally {
      await page.click("#end");
      await page.click("#info button");
      await page.waitForSelector("#join");
    }
  },
);
