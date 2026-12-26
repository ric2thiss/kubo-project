import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

test("host and guest room lifecycle", async (t) => {
  const server = spawn(
    process.execPath,
    ["--import", "./fixtures/embeds.js", "server/index.js"],
    {
      env: {
        ...process.env,
        WIFI_NAME: "Test Venue",
        PORT: "38123",
        DB_PATH: ":memory:",
      },
      stdio: "inherit",
    },
  );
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
  const errors = [];
  for (const page of [host, guest]) {
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/search?*", (route) =>
      route.fulfill({
        json: route.request().url().includes("mode=all") ? [
          {id:"regular0001", title:"Original recording", duration:200}
        ] : [
          {
            id: "WHayJZ3eMcE",
            title: "ABBA - Dancing Queen (Karaoke Version)",
            duration: 256,
          },
          {
            id: "wrongtrack1",
            title: "ABBA - Fernando (Karaoke)",
            duration: 220,
          },
          {
            id: "qjMSGIfB1j8",
            title: "Dancing Queen - ABBA (HD Karaoke)",
            duration: 233,
          },
        ],
      }),
    );
    await page.route("https://i.ytimg.com/**", (r) => r.abort());
  }
  await host.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
 window.YT={Player:class{
 constructor(target,{videoId,events}){
 this.events=events
 this.target=target
 target.textContent=videoId
 setTimeout(()=>events.onReady({target:this}),1)
 window.finish=()=>events.onStateChange({data:0})
 window.interrupt=()=>this.pauseVideo()
 window.restricted=(data=150)=>events.onError({data})
 }
 destroy(){this.target.remove()}
 getCurrentTime(){return 12}
 getPlayerState(){return this.status}
 playVideo(){this.events.onStateChange({data:this.status=1})}
 pauseVideo(){this.events.onStateChange({data:this.status=2})}
 }}
 onYouTubeIframeAPIReady()`,
    }),
  );
  await host.goto("http://localhost:38123");
  await host.click("#help");
  assert.equal(await host.locator("#guide ol li").count(), 5);
  await host.click("#guide button");
  await host.click("#create");
  await host.click("#guide:has-text('Host guide') button");
  await host.waitForFunction(
    () => document.querySelector("#qr").naturalWidth > 0,
  );
  await host.click("#share");
  await host.waitForSelector("#info img");
  await host.click("dialog button");
  await host.click("#full");
  await host.waitForFunction(() => !!document.fullscreenElement);
  await host.click("#full");
  const url = host.url();
  const code = new URL(url).searchParams.get("room");
  await guest.goto(url);
  assert.equal(await guest.inputValue("#code"), code);
  await guest.click("#join button");
  assert.equal(await guest.isVisible("#room"), false);
  await guest.fill("#table", "12");
  await guest.click("#join button");
  await guest.click("#guide:has-text('Singer guide') button");
  await guest.waitForSelector("#search");
  assert.match(await host.innerText("#wifi"), /same Wi-Fi/);
  assert.equal(await guest.isVisible("#stopMine"), false);
  assert.equal(await guest.isVisible("#next"), false);
  assert.equal(
    await guest.evaluate(() => document.documentElement.scrollWidth),
    375,
  );
  const token = await guest.evaluate((c) => localStorage.getItem(c), code);
  const api = "http://localhost:38123/api/" + code;
  for (const action of [
    "stop",
    "next",
    "end",
    "play",
    "limit",
    "replace",

    "resume",
    "finished",
  ]) {
    const response = await guest.request.post(api, {
      headers: { Authorization: token },
      data: { action },
    });
    assert.equal(response.status(), 403);
  }
  await guest.fill("#search input", "Dancing Queen");
  await guest.click("#search button");
  await guest.click("#results button");
  await host.waitForSelector('#player :text("WHayJZ3eMcE")');
  await host.click("#pause");
  await host.waitForSelector('#pause:text-is("Play")');
  await host.waitForTimeout(1800);
  assert.equal(await host.textContent("#pause"), "Play");
  await host.click("#pause");
  await host.evaluate(() => window.interrupt());
  await host.waitForSelector('#pause:text-is("Pause")', { timeout: 5000 });
  await guest.click("summary");
  async function request(id) {
    await guest.fill("#request input:first-child", "https://youtu.be/" + id);
    await guest.fill("#request input:nth-child(2)", id);
    await guest.click("#request button");
    await guest.waitForFunction(
      () => document.querySelector("#request input").value === "",
    );
  }
  await request("abcdefghijk");
  await request("12345678901");
  await host.evaluate(() => window.restricted());
  await host.waitForSelector('#player :text("qjMSGIfB1j8")');
  await guest.waitForSelector('#current:text("HD Karaoke")');
  assert.equal(await guest.isVisible("#stopMine"), true);
  await guest.click("#mine");
  await guest.waitForSelector("#queue >> text=abcdefghijk");
  await guest.locator("#queue button").first().click();
  await host.waitForSelector("#queue >> text=12345678901");
  // Both matching uploads have failed, so the next queued song must start.
  await host.evaluate(() => window.restricted(5));
  await host.waitForSelector('#player :text("12345678901")');
  await guest.click("#songs");
  await request("abcdefghijk");
  await host.waitForSelector("#queue >> text=abcdefghijk");
  await host.evaluate(() => window.restricted());
  await host.waitForSelector('#player :text("abcdefghijk")');
  await request("33344455566");
  await host.waitForSelector("#queue >> text=33344455566");
  await host.evaluate(() => window.finish());
  await host.waitForSelector('#player :text("33344455566")');
  await request("99988877766");
  await host.locator("#queue").getByText("Play", { exact: true }).click();
  await host.waitForSelector('#player :text("99988877766")');
  await request("11122233344");
  await guest.click("#stopMine");
  await host.waitForSelector('#player :text("11122233344")');
  await host.click("#stop");
  await host.waitForSelector("#idle");
  await host.selectOption("#limit", "1");
  for (const id of ["12345678901", "blocked0001"]) {
    await guest.fill("#request input:first-child", "https://youtu.be/" + id);
    await guest.fill("#request input:nth-child(2)", id);
    const rejected = guest.waitForResponse(
      (r) => r.request().method() === "POST" && r.status() === 400,
    );
    await guest.click("#request button");
    await rejected;
  }
  await request("12345678902");
  await host.waitForSelector("#queue >> text=12345678902");
  await host.click("#next");
  await host.waitForSelector('#player :text("12345678902")');
  await guest.selectOption("#searchMode", "all");
  await guest.click('[data-video="regular0001"] button');
  await guest.click("#videoConfirm button:first-of-type");
  await guest.fill("#request input:first-child", "https://youtu.be/regular0001");
  await guest.fill("#request input:nth-child(2)", "My Karaoke");
  await guest.click("#request button");
  await guest.waitForSelector("#videoConfirm strong:text('Original recording')");
  await guest.click("#videoConfirm .primary");
  await host.waitForSelector("#queue >> text=My Karaoke");
  await host.click("#next");
  await host.waitForSelector('#player :text("regular0001")');
  await host.click("#end");
  await host.click("#info button");
  await host.waitForSelector("#create");
  await guest.waitForSelector("#join");
  // A quick refresh preserves the session. Closing the stage removes it.
  await host.click("#create");
  await host.waitForSelector("#share");
  const roomUrl = host.url();
  await guest.goto(roomUrl);
  await guest.fill("#table", "7");
  await guest.click("#join button");
  await guest.waitForSelector("#search");
  // Playwright routing disables HTTP caching, forcing even normal reloads
  // to send the same no-cache header as Ctrl+Shift+R.
  await host.unrouteAll({ behavior: "wait" });
  await host.reload();
  await host.waitForSelector("#share");
  assert.equal(await host.isVisible("#guide"), false);
  assert.equal(await guest.isVisible("#guide"), false);
  await host.close();
  await guest.waitForSelector("#join", { timeout: 19000 });
  const closed = await guest.request.post(
    "http://localhost:38123/api/" +
      new URL(roomUrl).searchParams.get("room") +
      "/join",
    { data: { table: 9 } },
  );
  assert.equal(closed.status(), 404);
  assert.deepEqual(errors, []);
});
