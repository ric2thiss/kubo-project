import { DatabaseSync } from "node:sqlite";
import { check, normalize, newRoom } from "./rooms.js";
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
  let entry;
  do {
    entry = newRoom();
  } while (
    db.prepare("SELECT code FROM rooms WHERE code=?").get(entry.session.code)
  );
  save(entry.room);
  renew(entry.room.code);
  return entry.session;
}
export function read(code) {
  const row = db
    .prepare("SELECT data FROM rooms WHERE code=? AND updated>=?")
    .get(code, cutoff());
  check(row, "Room not found or expired.", 404);
  return normalize(JSON.parse(row.data));
}

const deadlines = new Map();
function renew(code, ms = 15000) {
  deadlines.set(code, Date.now() + ms);
}
for (const code of activeCodes()) renew(code);
setInterval(() => {
  for (const [code, expires] of deadlines)
    if (Date.now() >= expires) {
      closeRoom(code);
      deadlines.delete(code);
    }
}, 500).unref();
export function transact(code, write, fn) {
  const room = read(code);
  const { result, lease, remove } = fn(room);
  if (remove) {
    closeRoom(code);
    deadlines.delete(code);
  } else {
    if (write) save(room);
    if (lease) renew(code, lease);
  }
  return result;
}
