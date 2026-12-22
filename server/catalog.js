const cache = new Map();
const key = process.env.YOUTUBE_API_KEY;
async function load(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    headers: { "Accept-Language": "en-US" },
  });
  if (!res.ok) throw Error("Catalog unavailable");
  return res;
}
async function api(path, params) {
  return (
    await load(
      "https://www.googleapis.com/youtube/v3/" +
        path +
        "?" +
        new URLSearchParams({ ...params, key }),
    )
  ).json();
}
async function official(q) {
  const results = await api("search", {
    q,
    type: "video",
    part: "snippet",
    videoEmbeddable: true,
    maxResults: 12,
  });
  if (!results.items.length) return [];
  const details = await api("videos", {
    part: "snippet,contentDetails",
    id: results.items.map((s) => s.id.videoId).join(","),
  });
  return details.items.map(({ id, snippet, contentDetails }) => {
    const [, h, m, s] =
      contentDetails.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) ||
      [];
    return {
      id,
      title: snippet.title,
      duration: (+h || 0) * 3600 + (+m || 0) * 60 + (+s || 0),
    };
  });
}
// Best effort for local installations without a Data API key.
async function publicResults(q) {
  const html = await (
    await load(
      "https://www.youtube.com/results?" +
        new URLSearchParams({ search_query: q }),
    )
  ).text();
  const initial = html.split("var ytInitialData = ")[1]?.split(";</script>")[0];
  if (!initial) throw Error("Search format unavailable");
  const results = new Map();
  JSON.parse(initial, (_, item) => {
    const video = item?.videoRenderer;
    const time = video?.lengthText?.simpleText;
    const title = video?.title?.runs?.[0]?.text;
    if (
      title &&
      time &&
      /^[\d:]+$/.test(time) &&
      /^[\w-]{11}$/.test(video.videoId)
    ) {
      const duration = time.split(":").reduce((n, v) => n * 60 + Number(v), 0);
      if (duration >= 60 && duration < 1200)
        results.set(video.videoId, { id: video.videoId, title, duration });
    }
    return item;
  });
  return [...results.values()].slice(0, 12);
}
export async function search(term) {
  const q = term.trim().toLowerCase().slice(0, 90) + " karaoke";
  if (cache.get(q)?.until > Date.now()) return cache.get(q).value;
  const value = await (key ? official : publicResults)(q);
  if (cache.size >= 150) cache.delete(cache.keys().next().value);
  cache.set(q, { value, until: Date.now() + 900000 });
  return value;
}
