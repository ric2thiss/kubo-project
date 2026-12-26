import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

function localKey() {
  if (process.env.VERCEL) return "";
  try {
    return parseEnv(readFileSync(new URL("../.env", import.meta.url), "utf8"))
      .YOUTUBE_API_KEY;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
const cache = new Map();
const key = (process.env.YOUTUBE_API_KEY ?? localKey())?.trim();
const checks = new Map();
async function probe(id) {
  const query = new URLSearchParams({
    url: "https://www.youtube.com/watch?v=" + id,
    format: "json",
  });
  const response = await fetch("https://www.youtube.com/oembed?" + query, {
    signal: AbortSignal.timeout(4000),
  });
  if ([400, 401, 403, 404, 410].includes(response.status)) return false;
  if (!response.ok) throw Error("Video check unavailable");
  const data = await response.json();
  return data.type === "video" && data.html ? { title: data.title || "" } : false;
}
export function embedInfo(id) {
  if (typeof id !== "string" || !/^[\w-]{11}$/.test(id)) return false;
  const hit = checks.get(id);
  if (hit?.until > Date.now()) return hit.promise;
  const promise = probe(id).catch((error) => {
    checks.delete(id);
    throw error;
  });
  if (checks.size >= 2000) checks.delete(checks.keys().next().value);
  checks.set(id, { promise, until: Date.now() + 900000 });
  return promise;
}
export async function canEmbed(id) {
  return Boolean(await embedInfo(id));
}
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
    videoSyndicated: true,
    maxResults: 12,
  });
  if (!results.items.length) return [];
  const details = await api("videos", {
    part: "snippet,contentDetails,status",
    id: results.items.map((s) => s.id.videoId).join(","),
  });
  return details.items
    .filter(
      ({ status, contentDetails }) =>
        status?.embeddable &&
        status.privacyStatus === "public" &&
        contentDetails.contentRating?.ytRating !== "ytAgeRestricted",
    )
    .map(({ id, snippet, contentDetails }) => {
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
export async function search(term, allVideos = false) {
  const q = term.trim().toLowerCase().slice(0, 90) + (allVideos ? "" : " karaoke");
  let entry = cache.get(q);
  if (!entry || entry.until <= Date.now()) {
    const value = key
      ? official(q).catch(() => publicResults(q))
      : publicResults(q);
    if (cache.size >= 150) cache.delete(cache.keys().next().value);
    entry = { value, until: Date.now() + 900000 };
    cache.set(q, entry);
  }
  const songs = await entry.value.catch((error) => {
    cache.delete(q);
    throw error;
  });
  const results = await Promise.allSettled(
    songs.map((song) => canEmbed(song.id)),
  );
  const playable = songs.filter((song, i) => results[i].value === true);
  if (
    !playable.length &&
    results.some((result) => result.status === "rejected")
  )
    throw Error("Video checks unavailable");
  return playable;
}
