import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomInt, randomUUID } from "node:crypto";

const db = new DatabaseSync(process.env.DB_PATH || "kubo.sqlite");
db.exec(
  "CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, data TEXT, updated INTEGER)",
);
export function activeCodes() {
  return db
    .prepare("SELECT code FROM rooms")
    .all()
    .map((row) => row.code);
}
export function closeRoom(code) {
  db.prepare("DELETE FROM rooms WHERE code=?").run(code);
}
const token = () => randomBytes(24).toString("hex");
export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export function save(room) {
  db.prepare("INSERT OR REPLACE INTO rooms VALUES(?,?,?)").run(
    room.code,
    JSON.stringify(room),
    Date.now(),
  );
}
const cutoff = () => Date.now() - 86400000;
export function create() {
  db.prepare("DELETE FROM rooms WHERE updated < ?").run(cutoff());
  let code;
  do {
    code = String(randomInt(100000, 1000000));
  } while (db.prepare("SELECT code FROM rooms WHERE code=?").get(code));
  const host = token();
  save({ code, users: { [host]: "Host" }, queue: [], current: null });
  return { code, key: host };
}
export function read(code) {
  const row = db
    .prepare("SELECT data FROM rooms WHERE code=? AND updated>=?")
    .get(code, cutoff());
  check(row, "Room not found or expired.", 404);
  return normalize(JSON.parse(row.data));
}
function normalize(room) {
  // Admit phones still waiting when upgrading an existing room.
  for (const { key, user } of Object.values(room.pending ?? {}))
    room.users[key] = user;
  delete room.pending;
  room.limit ??= 3;
  room.auto ??= true;
  room.turns ??= [...new Set(room.queue.map((s) => s.user))];
  room.elapsed ??= 0;
  return room;
}
export function join(room, table) {
  normalize(room);
  check(
    ["string", "number"].includes(typeof table) && /^[1-9]\d{0,3}$/.test(table),
    "Enter a table number from 1 to 9999.",
  );
  const key = token();
  room.users[key] = "Table " + table;
  save(room);
  return { code: room.code, key };
}
export function member(room, key) {
  normalize(room);
  check(Object.hasOwn(room.users, key), "Session expired. Please rejoin.", 401);
  return { user: room.users[key], key };
}
// Rotate active tables, preserving request order within each table.
export function ordered(room) {
  const songs = room.queue.slice(),
    turns = room.turns.slice(),
    result = [];
  while (turns.length) {
    const table = turns.shift();
    const i = songs.findIndex((s) => s.user === table);
    if (i < 0) continue;
    result.push(songs.splice(i, 1)[0]);
    if (songs.some((s) => s.user === table)) turns.push(table);
  }
  return result;
}
export function view(room, actor) {
  const { user, key } = actor;

  const publicSong = (s) => {
    if (!s) return null;
    const { owner, ...fields } = s;
    return { ...fields, mine: owner === key };
  };
  const { code, limit, auto, elapsed } = room;
  const state = {
    code,
    user,
    limit,
    auto,
    elapsed,
    current: publicSong(room.current),
    queue: ordered(room).map(publicSong),
  };
  return state;
}
function start(room, song) {
  room.current = song || null;
  room.elapsed = 0;
  if (!song) return;
  room.queue = room.queue.filter((s) => s.uid !== song.uid);
  room.turns = room.turns.filter((u) => u !== song.user);
  if (room.queue.some((s) => s.user === song.user)) room.turns.push(song.user);
}
export function update(room, actor, { action, id, title, duration, video }) {
  const { user, key } = actor;
  const host = user === "Host";
  const song = room.queue.find((s) => s.uid === id);
  if (action === "add") {
    check(typeof id === "string" && /^[\w-]{11}$/.test(id), "Invalid video.");
    check(
      typeof title === "string" && title.trim() && title.length <= 160,
      "Enter a song title.",
    );
    check(room.queue.length < 100, "Queue full.");
    check(
      room.current?.id !== id && !room.queue.some((s) => s.id === id),
      "Already playing or queued.",
    );
    check(
      host || room.queue.filter((s) => s.user === user).length < room.limit,
      "Your table has reached its queue limit.",
    );
    room.queue.push({
      id,
      user,
      title: title.trim(),
      uid: randomUUID(),
      owner: key,
      duration:
        Number.isInteger(duration) && duration > 0 && duration <= 86400
          ? duration
          : 0,
    });
    if (!room.turns.includes(user)) {
      const last = room.turns.indexOf(room.current?.user);
      if (last < 0) room.turns.push(user);
      else room.turns.splice(last, 0, user);
    }
    if (!room.current && room.auto) start(room, ordered(room)[0]);
  } else if (action === "stopMine") {
    check(
      room.current && room.current.uid === id,
      "This song is no longer playing.",
      409,
    );
    check(
      room.current.owner === key,
      "Only the requester can stop this song.",
      403,
    );
    start(room, ordered(room)[0]);
  } else if (action === "remove") {
    check(song, "Song no longer queued.");
    check(
      host || song.owner === key,
      "Only your own requests can be removed.",
      403,
    );
    room.queue = room.queue.filter((s) => s !== song);
    room.turns = room.turns.filter((u) => room.queue.some((s) => s.user === u));
  } else {
    check(host, "Host only.", 403);
    switch (action) {
      case "replace": {
        const current = room.current;
        if (!current || current.uid !== id) return;
        const failed = [...(current.failed || []), current.id];
        check(
          typeof video === "string" &&
            /^[\w-]{11}$/.test(video) &&
            !failed.includes(video) &&
            failed.length <= 4,
          "Invalid replacement.",
        );
        check(
          typeof title === "string" &&
            title.trim() &&
            title.length <= 160 &&
            Number.isInteger(duration) &&
            duration > 0 &&
            duration <= 86400,
          "Invalid track.",
        );
        if (room.queue.some((s) => s.id === video)) {
          start(room, ordered(room)[0]);
          break;
        }
        room.current = {
          ...current,
          originalTitle: current.originalTitle || current.title,
          failed,
          uid: randomUUID(),
          id: video,
          title,
          duration,
        };
        room.elapsed = 0;
        break;
      }
      case "limit":
        check(
          Number.isInteger(id) && id >= 1 && id <= 10,
          "Choose 1–10 songs.",
        );
        room.limit = id;
        break;
      case "stop":
        start(room, null);
        room.auto = false;
        break;
      case "resume":
        room.auto = true;
        if (!room.current) start(room, ordered(room)[0]);
        break;
      case "progress":
        if (room.current?.uid !== id) return;
        check(
          Number.isInteger(duration) && duration >= 0 && duration <= 86400,
          "Invalid progress.",
        );
        room.elapsed = duration;
        break;
      case "finished":
        if (!room.current || room.current.uid !== id) return;
      // Only the active video may advance the queue.
      case "next":
        room.auto = true;
        start(room, ordered(room)[0]);
        break;
      case "play":
        check(song, "Song no longer queued.");
        room.auto = true;
        start(room, song);
        break;
      case "end":
        closeRoom(room.code);
        return;
      default:
        check(false, "Unknown command.");
    }
  }
  save(room);
}
