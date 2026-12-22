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
import {
  activeCodes,
  closeRoom,
  create,
  read,
  join,
  member,
  update,
  view,
  check,
} from "./rooms.js";
import { search } from "./catalog.js";
import { networkInterfaces } from "node:os";
const app = express();
const limit = rateLimit({ windowMs: 60000, limit: 180 });
app.use(express.json({ limit: "4kb" }));
app.use(express.static("public"));
app.use("/icons", express.static("node_modules/lucide/dist/umd"));
app.use("/fonts", express.static("node_modules/@fontsource/outfit/files"));
app.use("/api", (_, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
// Only authenticated stage polls renew a room. Allow a short reconnect after navigation.
const deadlines = new Map();
function renew(code, ms = 15000) {
  deadlines.set(code, Date.now() + ms);
}
for (const code of activeCodes()) renew(code);
setInterval(() => {
  for (const [code, expires] of deadlines) {
    if (Date.now() >= expires) {
      closeRoom(code);
      deadlines.delete(code);
    }
  }
}, 500).unref();
app.post("/api", limit, (_, res) => {
  const session = create();
  renew(session.code);
  res.json(session);
});
app.post("/api/:code/join", limit, (req, res) =>
  res.json(join(read(req.params.code), req.body?.table)),
);
app.use("/api/:code", (req, res, next) => {
  req.room = read(req.params.code);
  req.actor = member(req.room, req.get("Authorization"));
  next();
});
app.get("/api/:code", (req, res) => {
  if (req.actor.user === "Host") renew(req.room.code);
  res.json(view(req.room, req.actor));
});
app.post("/api/:code/depart", (req, res) => {
  check(req.actor.user === "Host", "Host only.", 403);
  renew(req.room.code, 4000);
  res.sendStatus(204);
});
app.post("/api/:code", limit, (req, res) => {
  update(req.room, req.actor, req.body || {});
  if (req.body?.action === "end") deadlines.delete(req.room.code);
  res.json(
    req.body.action === "end" ? { ended: true } : view(req.room, req.actor),
  );
});
app.get("/api/:code/qr", async (req, res) => {
  check(req.actor.user === "Host", "Host only.", 403);
  const url = new URL(
    process.env.PUBLIC_URL || req.protocol + "://" + req.get("host"),
  );
  if (
    !process.env.PUBLIC_URL &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  ) {
    const ips = Object.values(networkInterfaces())
      .flat()
      .filter((a) => a.family === "IPv4" && !a.internal)
      .map((a) => a.address);
    url.hostname =
      ips.find((x) => x.startsWith("192.168.")) ||
      ips.find((x) => x.startsWith("10.")) ||
      ips.find((x) => /^172\.(1[6-9]|2\d|3[01])\./.test(x)) ||
      url.hostname;
  }
  url.searchParams.set("room", req.room.code);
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
    try {
      res.json(await search(req.query.q));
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
app.listen(process.env.PORT || 3000);
