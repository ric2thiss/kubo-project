import test from "node:test";
import assert from "node:assert/strict";

for (const key of ["", "test-key"]) {
  test(
    key
      ? "API search filters restricted uploads"
      : "local search filters restricted uploads",
    async (t) => {
      process.env.YOUTUBE_API_KEY = key;
      const { search, canEmbed } = await import(
        "../server/catalog.js?mode=" + key
      );
      const ids = ["allowed0001", "blocked0001", "denied00001"];
      let probes = 0;
      t.mock.method(globalThis, "fetch", async (input) => {
        const url = new URL(input);
        if (url.pathname === "/oembed") {
          probes++;
          return url.searchParams.get("url").endsWith(ids[0])
            ? Response.json({ type: "video", html: "<iframe></iframe>" })
            : new Response(null, { status: 401 });
        }
        if (!key) {
          assert.equal(url.pathname, "/results");
          const data = ids.map((videoId) => ({
            videoRenderer: {
              videoId,
              title: { runs: [{ text: "Test Karaoke" }] },
              lengthText: { simpleText: "3:00" },
            },
          }));
          return new Response(
            "var ytInitialData = " + JSON.stringify(data) + ";</script>",
          );
        }
        assert.equal(url.searchParams.get("key"), key);
        if (url.pathname.endsWith("/search")) {
          assert.equal(url.searchParams.get("videoEmbeddable"), "true");
          assert.equal(url.searchParams.get("videoSyndicated"), "true");
          return Response.json({
            items: ids.map((videoId) => ({ id: { videoId } })),
          });
        }
        return Response.json({
          items: ids.map((id) => ({
            id,
            snippet: { title: "Test Karaoke" },
            status: { privacyStatus: "public", embeddable: id !== ids[2] },
            contentDetails: { duration: "PT3M" },
          })),
        });
      });
      for (let i = 0; i < 2; i++)
        assert.deepEqual(
          (await search("Test")).map((s) => s.id),
          [ids[0]],
        );
      assert.equal(await canEmbed(ids[1]), false);
      assert.equal(probes, key ? 2 : 3);
    },
  );
}
