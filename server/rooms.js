import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomInt, randomUUID } from "node:crypto";

const db = new DatabaseSync(process.env.DB_PATH || "kubo.sqlite");
db.exec(
  "CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, data TEXT, updated INTEGER)",
);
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
  return JSON.parse(row.data);
}
export function join(room, table) {
  check(
    /^[1-9]\d{0,3}$/.test(String(table)),
    "Enter a table number from 1 to 9999.",
  );
  const key = token();
  room.users[key] = "Table " + table;
  save(room);
  return { code: room.code, key };
}
export function update(room, user, { action, id, title }) {
  if (action === "add") {
    check(typeof id === "string" && /^[\w-]{11}$/.test(id), "Invalid video.");
    check(
      typeof title === "string" && title.trim() && title.length <= 160,
      "Enter a song title.",
    );
    check(room.queue.length < 100, "Queue full.");
    check(!room.queue.some((song) => song.id === id), "Already queued.");
    room.queue.push({ id, title: title.trim(), user, uid: randomUUID() });
  } else {
    check(user === "Host", "Host only.", 403);
    const index = room.queue.findIndex((song) => song.uid === id);
    switch (action) {
      case "stop":
        room.current = null;
        break;
      case "next":
        room.current = room.queue.shift() || null;
        break;
      case "play":
      case "remove":
        check(index >= 0, "Song no longer queued.");
        const [song] = room.queue.splice(index, 1);
        if (action === "play") room.current = song;
        break;
      default:
        check(false, "Unknown command.");
    }
  }
  save(room);
}
