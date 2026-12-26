import express from "express";
import { rateLimit } from "express-rate-limit";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
async function networkName() {
  if (process.env.WIFI_NAME !== undefined) return process.env.WIFI_NAME.trim();
  if (process.platform !== "win32") return "";
  try {
    const { stdout } = await promisify(execFile)(
      "netsh.exe",
      ["wlan", "show", "interfaces"],
      { windowsHide: true, timeout: 3000 },
    );
    return stdout.match(/^\s*SSID\s*:\s*(.+)$/im)?.[1].trim() || "";
  } catch {
    return "";
  }
}
import QRCode from "qrcode";
import { join, member, update, view, check } from "./server/rooms.js";
import { embedInfo, search } from "./server/catalog.js";
import { networkInterfaces } from "node:os";

const cloud = !!process.env.VERCEL;
if (cloud && (!process.env.SUPABASE_DB_URL || !process.env.KUBO_HOST_PASSWORD))
  throw Error("Configure SUPABASE_DB_URL and KUBO_HOST_PASSWORD on Vercel.");
const store = process.env.SUPABASE_DB_URL
  ? await import("./server/postgres.js")
  : await import("./server/sqlite.js");
const app = express();
export default app;
if (cloud) app.set("trust proxy", 1);

const limit = rateLimit({ windowMs: 60000, limit: 180 });
app.use(express.json({ limit: "4kb" }));
// A normal reload and a forced reload both use the navigation type "reload".
// Expose the browser's cache bypass signal without caching it on the HTML.
app.get(["/", "/index.html"], (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (/\bno-cache\b/i.test(req.get("Cache-Control") || ""))
    res.set("Server-Timing", "kubo-refresh");
  next();
});
app.use(express.static("public"));
app.use("/icons", express.static("node_modules/lucide/dist/umd"));
app.use("/fonts", express.static("node_modules/@fontsource/outfit/files"));
app.use("/api", (_, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.post("/api", limit, async (req, res) => {
  if (process.env.KUBO_HOST_PASSWORD)
    check(
      req.body?.password === process.env.KUBO_HOST_PASSWORD,
      "Stage password required.",
      403,
    );
  res.json(await store.create());
});
app.post("/api/:code/join", limit, async (req, res) => {
  res.json(
    await store.transact(req.params.code, true, (room) => ({
      result: join(room, req.body?.table),
    })),
  );
});
function access(req, write, fn) {
  return store.transact(req.params.code, write, (room) =>
    fn(room, member(room, req.get("Authorization"))),
  );
}
app.get("/api/:code", async (req, res) => {
  res.json(
    await access(req, false, (room, actor) => ({
      result: view(room, actor),
      lease:
        actor.user === "Host"
          ? process.env.SUPABASE_DB_URL
            ? 30000
            : 15000
          : 0,
    })),
  );
});
app.post("/api/:code/depart", async (req, res) => {
  await access(req, false, (_, actor) => {
    check(actor.user === "Host", "Host only.", 403);
    return { lease: 4000 };
  });
  res.sendStatus(204);
});
app.post("/api/:code", limit, async (req, res) => {
  if (req.body?.action === "add") {
    await access(req, false, room => {
      check(!room.blocked?.includes(req.body.id), "This version failed on the TV. Choose another.");
      return {};
    });
    let allowed;
    try {
      allowed = await embedInfo(req.body.id);
    } catch {
      check(false, "Video check unavailable. Please try again.", 503);
    }
    check(allowed, "This video cannot play here. Choose another version.");
    const karaoke = /\b(karaoke|videoke)\b|カラオケ|노래방/i.test(allowed.title);
    if (!karaoke && req.body.confirmRegular !== true)
      return res.status(409).json({
        error: "Confirm this video before adding it.",
        confirmVideo: allowed.title || req.body.title,
      });
    req.body.regular = !karaoke;
  }
  res.json(
    await access(req, true, (room, actor) => {
      update(room, actor, req.body || {});
      const remove = req.body?.action === "end";
      return { remove, result: remove ? { ended: true } : view(room, actor) };
    }),
  );
});
app.get("/api/:code/qr", async (req, res) => {
  await access(req, false, (_, actor) => {
    check(actor.user === "Host", "Host only.", 403);
    return {};
  });
  const url = new URL(
    process.env.PUBLIC_URL ||
      (cloud ? "https" : req.protocol) + "://" + req.get("host"),
  );
  if (
    !process.env.PUBLIC_URL &&
    ["localhost", "127.0.0.1", "0.0.0.0", "[::1]"].includes(url.hostname)
  ) {
    const ips = networkAddresses();
    url.hostname =
      ips.find((x) => x.startsWith("192.168.")) ||
      ips.find((x) => x.startsWith("10.")) ||
      ips.find((x) => /^172\.(1[6-9]|2\d|3[01])\./.test(x)) ||
      url.hostname;
  }
  url.searchParams.set("room", req.params.code);
  res.json({
    url: url.href,
    wifi: await networkName(),
    image: await QRCode.toDataURL(url.href, { width: 420, margin: 2 }),
  });
});
app.get(
  "/api/:code/search",
  rateLimit({ windowMs: 60000, limit: 90 }),
  async (req, res) => {
    check(
      typeof req.query.q === "string" && req.query.q.trim(),
      "Enter a title or artist.",
    );
    const blocked = await access(req, false, room => ({result:room.blocked || []}));
    try {
      const songs = await search(req.query.q, req.query.mode === "all");
      res.json(songs.filter(song => !blocked.includes(song.id)));
    } catch {
      res
        .status(503)
        .json({ error: "Search unavailable. Try a YouTube link." });
    }
  },
);
app.use((err, req, res, next) =>
  res.status(err.status || 500).json({
    error: err.status ? err.message : "Service unavailable. Try again.",
  }),
);
export function networkAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address);
}
