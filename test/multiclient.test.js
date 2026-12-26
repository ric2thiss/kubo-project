import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

test(
  "four isolated phones: ownership and table rotation",
  { skip: !process.env.LIVE_URL },
  async (t) => {
    const browser = await chromium.launch({
      channel: "chrome",
      args: ["--mute-audio"],
    });
    t.after(() => browser.close());
    const host = await browser.newPage();
    host.setDefaultTimeout(15000);
    await host.goto(process.env.LIVE_URL);
    await host.click("#create");
    await host.click("#guide button");
    await host.waitForSelector("#qr");
    const url = host.url(),
      code = new URL(url).searchParams.get("room");
    const endpoint = new URL("/api/" + code, url).href;
    try {
      const phones = await Promise.all(
        [12, 12, 25, 36].map(async (table) => {
          const p = await browser.newPage({
            viewport: { width: 375, height: 812 },
          });
          p.setDefaultTimeout(8000);
          await p.goto(url);
          await p.fill("#table", String(table));
          await p.click("#join button");
          await p.click("#guide button");
          await p.waitForSelector("#search");
          await p.click("summary");
          return p;
        }),
      );
      const auth = await Promise.all(
        phones.map(async (p) => ({
          Authorization: await p.evaluate((c) => localStorage.getItem(c), code),
        })),
      );
      assert.equal(new Set(auth.map((h) => h.Authorization)).size, 4);
      await host.waitForSelector("#results .row");
      const links = await host
        .locator("#results img")
        .evaluateAll((imgs) => imgs.map((i) => i.src.split("/")[4]));
      assert.ok(links.length >= 8, "Need eight catalog results");
      const owners = [0, 1, 0, 2, 2, 3, 3, 1];
      const add = async (i) => {
        const p = phones[owners[i]];
        await p.fill(
          "#request input:first-child",
          "https://youtu.be/" + links[i],
        );
        await p.fill("#request input:nth-child(2)", "Track " + i);
        await p.click("#request button");
        await p.waitForFunction(() =>
          document.querySelector("#videoConfirm") ||
          !document.querySelector("#request input").value);
        if (await p.isVisible("#videoConfirm")) await p.click("#videoConfirm .primary");
        await p.waitForFunction(
          () => document.querySelector("#request input").value === "",
        );
      };
      await add(0);
      await Promise.all([add(1), add(3)]);
      await add(2);
      await Promise.all([add(4), add(5), add(7)]);
      await add(6);
      await Promise.all(phones.map((p) => p.click("#list")));
      const order = [0, 3, 5, 1, 4, 6, 2, 7];
      const sync = async (sequence) => {
        await Promise.all(
          [host, ...phones].map((p) =>
            p.waitForFunction((ids) => {
              const current = document.querySelector("#current").textContent;
              const titles = Array.from(
                document.querySelectorAll("#queue .row div"),
                (d) => d.firstChild.textContent,
              );
              return (
                current ===
                  (ids.length ? "Track " + ids[0] : "Ready for requests") &&
                JSON.stringify(titles) ===
                  JSON.stringify(ids.slice(1).map((i) => "Track " + i))
              );
            }, sequence),
          ),
        );
      };
      await sync(order);
      const snapshot = await (
        await phones[0].request.get(endpoint, { headers: auth[0] })
      ).json();
      let blocked = 0;
      for (const [i, p] of phones.entries()) {
        assert.equal(await p.isVisible("#stopMine"), i === 0);
        const rows = await p.locator("#queue .row").all();
        for (const [j, row] of rows.entries()) {
          const mine = owners[order[j + 1]] === i;
          assert.equal(
            await row.getByText("Remove", { exact: true }).isVisible(),
            mine,
          );
          if (!mine) {
            const res = await p.request.post(endpoint, {
              headers: auth[i],
              data: { action: "remove", id: snapshot.queue[j].uid },
            });
            assert.equal(res.status(), 403);
            blocked++;
          }
        }
        if (i !== 0) {
          const res = await p.request.post(endpoint, {
            headers: auth[i],
            data: { action: "stopMine", id: snapshot.current.uid },
          });
          assert.equal(res.status(), 403);
          blocked++;
        }
      }
      console.log("Forbidden actions rejected:", blocked);
      await phones[1]
        .locator("#queue .row")
        .filter({ hasText: "Track 7" })
        .getByText("Remove")
        .click();
      order.pop();
      await sync(order);
      while (order.length) {
        const id = order.shift(),
          owner = owners[id];
        console.log("Playing", id, await host.innerText("#singer"));
        for (const [i, p] of phones.entries())
          assert.equal(await p.isVisible("#stopMine"), i === owner);
        await phones[owner].click("#stopMine");
        await sync(order);
        if (id === 0) {
          const replay = await phones[0].request.post(endpoint, {
            headers: auth[0],
            data: { action: "stopMine", id: snapshot.current.uid },
          });
          assert.equal(replay.status(), 409);
        }
      }
      assert.equal(await host.isVisible("#idle"), true);
    } finally {
      await host.click("#end");
      await host.click("#info button");
      await host.waitForSelector("#join");
    }
  },
);
