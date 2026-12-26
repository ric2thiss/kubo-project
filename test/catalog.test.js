import test from "node:test";
import assert from "node:assert/strict";

test("search reaches later uploads and retries when all matches are blocked", async t => {
  process.env.YOUTUBE_API_KEY = "";
  const {search} = await import("../server/catalog.js?deep");
  const queries = [];
  const ids = Array.from({length: 13}, (_,i) => String(i).padStart(11,"0"));
  const extra = "nextvideo01";
  t.mock.method(globalThis,"fetch",async input=>{
    const url = new URL(input);
    if (url.pathname === "/oembed") {
      const id = new URL(url.searchParams.get("url")).searchParams.get("v");
      return [ids[12],extra].includes(id) ?
        Response.json({type:"video",html:"<iframe></iframe>"}) :
        new Response(null,{status:401});
    }
    const q = url.searchParams.get("search_query");
    queries.push(q);
    const videos = (q.endsWith("videoke") ? [ids[12],extra] : ids).map(videoId=>({
      videoRenderer:{videoId,title:{simpleText:"Test Karaoke"},lengthText:{simpleText:"3:30"}}
    }));
    return new Response("var ytInitialData = "+JSON.stringify(videos)+";</script>");
  });
  assert.deepEqual((await search("Test karaoke")).map(s=>s.id),[ids[12]]);
  assert.deepEqual((await search("Test",false,[ids[12]])).map(s=>s.id),[extra]);
  assert.deepEqual(queries,["test karaoke","test videoke"]);
});

test("empty pages and temporary check failures don't poison repeat searches", async t=>{
  process.env.YOUTUBE_API_KEY="";
  const {search}=await import("../server/catalog.js?retry");
  let pages=0, probes=0;
  t.mock.method(globalThis,"fetch",async input=>{
    if(new URL(input).pathname==="/oembed"){
      if(++probes===1) return new Response(null,{status:503});
      return Response.json({type:"video",html:"<iframe></iframe>"});
    }
    const videos=++pages<=2?[]:[{videoRenderer:{videoId:"allowed0001",title:{simpleText:"Test"},lengthText:{simpleText:"3:00"}}}];
    return new Response("var ytInitialData = "+JSON.stringify(videos)+";</script>");
  });
  assert.deepEqual(await search("Test"),[]);
  assert.equal((await search("Test")).length,1);
  assert.equal((await search("Test")).length,1);
});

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
