import test from "node:test";
import assert from "node:assert/strict";
import { replacement } from "../public/recovery.js";

test("skip unusable alternatives and match repeated title words", async () => {
  const song = { id: "11111111111", title: "Go Go Home" };
  const valid = { id: "22222222222", title: "Go Go Home Karaoke", duration: 180 };
  const search = async () => [
    { ...valid, id: "33333333333", duration: 0 },
    { ...valid, id: "44444444444", title: "Go Home Now Karaoke" },
    valid,
  ];
  assert.deepEqual(await replacement(song, [], search), valid);
  assert.equal(await replacement(song, [valid], search), undefined);
});
