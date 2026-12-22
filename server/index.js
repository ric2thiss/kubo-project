import express from "express";
import { rateLimit } from "express-rate-limit";
import QRCode from "qrcode";
import { create, read, join, update, check } from "./rooms.js";

const app = express();
const key = process.env.YOUTUBE_API_KEY;
const limit = rateLimit({ windowMs: 60000, limit: 90 });
app.use(express.json({ limit: "4kb" }));
app.use(express.static("public"));
app.use("/icons", express.static("node_modules/lucide/dist/umd"));
app.use("/fonts", express.static("node_modules/@fontsource/outfit/files"));
app.use("/api", (_, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.post("/api", limit, (_, res) => res.json(create()));
app.post("/api/:code/join", limit, (req, res) =>
  res.json(join(read(req.params.code), req.body.table)),
);
app.use("/api/:code", (req, res, next) => {
  const room = read(req.params.code);
  const token = req.get("Authorization");
  check(Object.hasOwn(room.users, token), "Please join again.", 401);
  req.room = room;
  req.user = room.users[token];
  next();
});
function state({ room: { queue, current }, user }, res) {
  res.json({ queue, current, user, search: !!key });
}
app.get("/api/:code", state);
app.post("/api/:code", limit, (req, res) => {
  update(req.room, req.user, req.body);
  state(req, res);
});
app.get("/api/:code/qr", async (req, res) => {
  const url = new URL(
    process.env.PUBLIC_URL || req.protocol + "://" + req.get("host"),
  );
  url.searchParams.set("room", req.room.code);
  res.type("png").send(await QRCode.toBuffer(url.href, { width: 420 }));
});
app.get(
  "/api/:code/search",
  rateLimit({ windowMs: 60000, limit: 12 }),
  async (req, res) => {
    check(key && typeof req.query.q === "string", "Search unavailable.");
    const params = new URLSearchParams({
      part: "snippet",
      type: "video",
      videoEmbeddable: "true",
      q: req.query.q.slice(0, 100) + " karaoke",
      key,
    });
    const response = await fetch(
      "https://www.googleapis.com/youtube/v3/search?" + params,
      { signal: AbortSignal.timeout(8000) },
    );
    check(response.ok, "Search unavailable. Paste a YouTube link instead.");
    res.json(
      (await response.json()).items.map((item) => ({
        id: item.id.videoId,
        title: item.snippet.title,
      })),
    );
  },
);
app.use((err, req, res, next) =>
  res
    .status(err.status || 500)
    .json({
      error: err.status ? err.message : "Service unavailable. Try again.",
    }),
);
app.listen(process.env.PORT || 3000);
