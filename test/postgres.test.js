import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { chromium } from "playwright";

test(
  "PostgreSQL stage, concurrent phones, expiry and access",
  { skip: !process.env.KUBO_TEST_DATABASE },
  async (t) => {
    const url = new URL(process.env.KUBO_TEST_DATABASE);
    assert.ok(
      ["localhost", "127.0.0.1"].includes(url.hostname),
      "Use a disposable local PostgreSQL database",
    );
    process.env.SUPABASE_DB_URL = url.href;
    process.env.KUBO_HOST_PASSWORD = "test-stage";
    await import("../fixtures/embeds.js");
    const { pool } = await import("../server/postgres.js");
    t.after(() => pool.end());
    await pool.query(
      await readFile(
        new URL("../supabase/schema.sql", import.meta.url),
        "utf8",
      ),
    );
    const { default: app } = await import("../app.js");
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    const origin = "http://127.0.0.1:" + server.address().port;
    const browser = await chromium.launch({ channel: "chrome" });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(7000);
    await page.goto(origin);
    await page.click("#create");
    await page.fill("input[type=password]", "test-stage");
    await page.click("#info button");
    await page.click("#guide button");
    await page.waitForSelector("#qr");
    const code = new URL(page.url()).searchParams.get("room");
    const key = await page.evaluate((c) => localStorage.getItem(c), code);
    const request = async (path, token = "", body, status = 200) => {
      const r = await fetch(origin + "/api/" + code + path, {
        method: body ? "POST" : "GET",
        headers: { Authorization: token, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(r.status, status);
      if (status === 200) return r.json();
    };
    const users = await Promise.all(
      [1, 2, 3, 4, 5, 6].map((table) => request("/join", "", { table })),
    );
    await Promise.all(
      users.map((u, i) =>
        request("", u.key, {
          action: "add",
          id: String(i).padStart(11, "0"),
          title: "Song " + i,
        }),
      ),
    );
    assert.equal((await request("", key)).queue.length, 5);
    await request("", users[0].key, { action: "end" }, 403);
    await request("", key, undefined, 200);
    await request("/depart", key, {}, 204);
    await request("", key);
    const expires = async () =>
      (
        await pool.query(
          "select expires>now()+interval '15 seconds' as ok from kubo.rooms where code=$1",
          [code],
        )
      ).rows[0].ok;
    assert.ok(await expires());
    await pool.query(
      "update kubo.rooms set expires=now()-interval '1 second' where code=$1",
      [code],
    );
    await request("", key, undefined, 404);
  },
);
