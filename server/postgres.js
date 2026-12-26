import pg from "pg";
import { check, newRoom, normalize } from "./rooms.js";
const url = new URL(process.env.SUPABASE_DB_URL);
const local =
  !process.env.VERCEL &&
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
url.search = "";
export const pool = new pg.Pool({
  connectionString: url.href,
  ssl: local ? false : { rejectUnauthorized: true },
  max: 3,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 5000,
  allowExitOnIdle: true,
});
pool.on("error", (err) =>
  console.error("Idle database connection closed", err.code),
);
export async function create() {
  await pool.query("delete from kubo.rooms where expires <= now()");
  for (let attempt = 0; attempt < 10; attempt++) {
    const { session, room } = newRoom();
    const inserted = await pool.query(
      "insert into kubo.rooms values ($1,$2,now()+interval '30 seconds') on conflict do nothing",
      [session.code, room],
    );
    if (inserted.rowCount) return session;
  }
  check(false, "Try creating a room again.", 503);
}
export async function transact(code, write, fn) {
  const client = await pool.connect();
  let discard = false;
  try {
    // Polls take a lock only when a heartbeat is actually due.
    if (write) await client.query("begin");
    const {
      rows: [row],
    } = await client.query(
      "select data, expires < now()+interval '20 seconds' as due from kubo.rooms where code=$1 and expires>now()" +
        (write ? " for update" : ""),
      [code],
    );
    check(row, "Room not found or expired.", 404);
    const room = normalize(row.data);
    const { result, lease, remove } = fn(room);
    if (remove)
      await client.query("delete from kubo.rooms where code=$1", [code]);
    else if (write)
      await client.query("update kubo.rooms set data=$2 where code=$1", [
        code,
        room,
      ]);
    if (lease && (row.due || lease === 4000)) {
      const renewed = await client.query(
        "update kubo.rooms set expires=now()+$2::int * interval '1 millisecond' where code=$1 and expires>now()",
        [code, lease],
      );
      check(renewed.rowCount, "Room expired.", 404);
    }
    if (write) await client.query("commit");
    return result;
  } catch (error) {
    if (write)
      try {
        await client.query("rollback");
      } catch {
        discard = true;
      }
    throw error;
  } finally {
    client.release(discard);
  }
}
