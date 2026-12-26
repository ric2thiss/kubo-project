import test from "node:test";
import assert from "node:assert/strict";
process.env.DB_PATH = ":memory:";
import { join, member, view, update } from "../server/rooms.js";
const { create, read, transact } = await import("../server/sqlite.js");
test("instant entry, shared limits, ownership, rotation, stale player events and room closure", () => {
  const { code, key } = create();
  const room = read(code),
    host = member(room, key);
  for (const value of ["", 0, -2, "12A", null, 10000])
    assert.throws(() => join(room, value));
  function admit(table) {
    const { key } = join(room, table);
    return member(room, key);
  }
  const a = admit(1),
    b = admit(2),
    c = admit(1);
  const add = (actor, id) =>
    update(room, actor, {
      action: "add",
      id: String(id).padStart(11, "0"),
      title: String(id),
    });
  update(room, host, { action: "limit", id: 2 });
  add(a, 1);
  add(a, 2);
  add(c, 3);
  assert.throws(() => add(a, 4), /limit/);
  add(b, 5);
  add(b, 6);
  assert.deepEqual(
    view(room, a).queue.map((s) => s.title),
    ["5", "2", "6", "3"],
  );
  assert.throws(
    () => update(room, c, { action: "remove", id: room.queue[0].uid }),
    /own/,
  );
  assert.ok(!JSON.stringify(view(room, c)).includes(a.key));
  const id = room.current.uid;
  assert.throws(() => update(room, c, { action: "stopMine", id }), /requester/);
  assert.equal(view(room, c).current.mine, false);
  update(room, a, { action: "stopMine", id });
  assert.throws(() => update(room, a, { action: "stopMine", id }), /no longer/);
  update(room, host, { action: "finished", id });
  assert.equal(room.current.title, "5");
  update(room, host, { action: "stop" });
  add(b, 7);
  assert.equal(room.current, null);
  update(room, host, { action: "resume" });
  assert.equal(room.current.title, "2");
  transact(code, true, (stored) => {
    update(stored, host, { action: "end" });
    return { remove: true };
  });
  assert.throws(() => read(code), /expired/);
});
