import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

test("host and guest room lifecycle", async (t) => {
  const server = spawn(process.execPath, ["server/index.js"], {
    env: { ...process.env, PORT: "38123", DB_PATH: ":memory:" },
    stdio: "inherit",
  });
  t.after(() => server.kill());
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const host = await browser.newPage();
  const guest = await browser.newPage({
    viewport: { width: 375, height: 800 },
  });
  for (const page of [host, guest]) {
    page.setDefaultTimeout(5500);
    page.on("pageerror", console.error);
  }
  for (let n = 0; n < 50; n++) {
    try {
      await fetch("http://localhost:38123");
      break;
    } catch {
      await new Promise((done) => setTimeout(done, 100));
    }
  }
  await host.goto("http://localhost:38123");
  await host.click("#create");
  await host.click("#share");
  await host.waitForSelector("#info img");
  await host.click("dialog button");
  const url = host.url();
  const code = new URL(url).searchParams.get("room");
  await guest.goto(url);
  assert.equal(await guest.inputValue("#code"), code);
  await guest.click("#join button");
  assert.equal(await guest.isVisible("#room"), false);
  await guest.fill("#table", "12");
  await guest.click("#join button");
  await guest.waitForSelector("#request");
  assert.equal(await guest.isVisible("#next"), false);
  const token = await guest.evaluate((c) => localStorage.getItem(c), code);
  const response = await guest.request.post(
    "http://localhost:38123/api/" + code,
    { headers: { Authorization: token }, data: { action: "next" } },
  );
  assert.equal(response.status(), 403);
  for (const id of ["abcdefghijk", "12345678901"]) {
    await guest.fill("#request input:first-child", "https://youtu.be/" + id);
    await guest.fill("#request input:nth-child(2)", id);
    await guest.click("#request button");
    await guest.waitForSelector("#queue >> text=" + id);
  }
  await host.route("https://www.youtube.com/**", (route) => route.abort());
  await host.locator(".row").nth(1).getByText("Play").click();
  await host.waitForSelector('iframe[title="12345678901"]');
  await host.click("#next");
  await host.waitForSelector('iframe[title="abcdefghijk"]');
  await host.click("#stop");
  await host.waitForSelector("iframe", { state: "detached" });
});
