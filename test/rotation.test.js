import test from "node:test";
import assert from "node:assert/strict";
process.env.DB_PATH = ":memory:";
const { create, read, join, member, view, update } =
  await import("../server/rooms.js");
test("approval, shared limits, ownership, rotation, stale player events and room closure", () => {
  const { code, key } = create();
  const room = read(code),
    host = member(room, key);
  for (const value of ["", 0, -2, "12A", null, 10000])
    assert.throws(() => join(room, value));
  function admit(table) {
    const { key } = join(room, table);
    assert.throws(
      () => update(room, member(room, key), { action: "add" }),
      /approval/,
    );
    const id = view(room, host).pending[0].id;
    update(room, host, { action: "approve", id });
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
    view(read(code), a).queue.map((s) => s.title),
    ["5", "2", "6", "3"],
  );
  assert.throws(
    () => update(room, c, { action: "remove", id: room.queue[0].uid }),
    /own/,
  );
  assert.ok(!JSON.stringify(view(room, c)).includes(a.key));
  const id = room.current.uid;
  update(room, host, { action: "finished", id });
  update(room, host, { action: "finished", id });
  assert.equal(room.current.title, "5");
  update(room, host, { action: "stop" });
  add(b, 7);
  assert.equal(room.current, null);
  update(room, host, { action: "resume" });
  assert.equal(room.current.title, "2");
  update(room, host, { action: "end" });
  assert.throws(() => read(code), /expired/);
});
