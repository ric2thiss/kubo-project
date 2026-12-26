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
  if ([400, 401, 404, 410].includes(response.status)) return false;
  if (!response.ok) throw Error("Video check unavailable");
  const data = await response.json();
  if (data.type !== "video" || !data.html) throw Error("Invalid embed response");
  return { title: data.title || "" };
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
    maxResults: 30,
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
    const time = video?.lengthText?.simpleText ??
      video?.thumbnailOverlays?.find(o => o.thumbnailOverlayTimeStatusRenderer)
        ?.thumbnailOverlayTimeStatusRenderer?.text?.simpleText;
    const title = video?.title?.runs?.map(run => run.text).join("") || video?.title?.simpleText;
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
  return [...results.values()].slice(0, 30);
}
async function candidates(q) {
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
  if (!songs.length) cache.delete(q);
  return songs;
}

export async function search(term, allVideos = false, blocked = []) {
  const base = term.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 90);
  const main = findVideos(base, allVideos, blocked);
  if (key || base !== "popular hits" || allVideos) return main;
  // Only the starter songbook can use a different topic if YouTube is slow.
  let timer;
  const backup = new Promise((resolve, reject) => {
    timer = setTimeout(() => findVideos("opm hits", false, blocked).then(resolve, reject), 2500);
  });
  const nonempty = async promise => {
    const songs = await promise;
    if (!songs.length) throw Error("Empty songbook");
    return songs;
  };
  try {
    return await Promise.any([nonempty(main), nonempty(backup)]);
  } catch {
    return main;
  } finally {
    clearTimeout(timer);
  }
}

async function findVideos(base, allVideos, blocked) {
  const title = base.replace(/\b(karaoke|videoke)\b/g, " ").replace(/\s+/g, " ").trim();
  const first = allVideos || /\b(karaoke|videoke)\b/.test(base) ? base : base + " karaoke";
  const alternative = allVideos ? base + " music video" :
    title + (/\bvideoke\b/.test(base) ? " karaoke" : " videoke");
  const seen = new Set(blocked);
  const playable = [];
  let unavailable = false;
  for (const q of [first, alternative]) {
    let songs;
    try {
      songs = (await candidates(q)).filter(song => !seen.has(song.id));
    } catch {
      unavailable = true;
      continue;
    }
    // Preserve search ranking while limiting the number of simultaneous checks.
    for (let i = 0; i < songs.length; i += 6) {
      const batch = songs.slice(i, i + 6);
      const checks = await Promise.allSettled(batch.map(song => canEmbed(song.id)));
      for (const [index, result] of checks.entries()) {
        const song = batch[index];
        if (result.status === "rejected") {
          unavailable = true;
          continue;
        }
        if (result.value && !seen.has(song.id)) playable.push(song);
        seen.add(song.id);
      }
      if (playable.length >= 12) return playable.slice(0, 12);
      if (checks.every(check => check.status === "rejected")) break;
    }
    if (playable.length) break;
  }
  if (!playable.length && unavailable) throw Error("Video checks unavailable");
  return playable;
}
