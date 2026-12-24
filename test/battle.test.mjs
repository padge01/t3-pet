import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { breather, loiter, lull, spar } from "../ui/choreo.mjs";

const read = (file) => JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));

test("every Pokémon that can be downloaded has a type, and every type has its own colours", () => {
  const types = read("backend/types.json");
  assert.deepEqual(read("backend/dex.json").map(([id]) => id).filter((id) => !types[id]), []);
  const duel = fs.readFileSync(new URL("../ui/Duel.qml", import.meta.url), "utf8");
  for (const type of new Set(Object.values(types))) assert.match(duel, new RegExp(`\\b${type}: \\[`), type);
});

test("a round is short, both take part, and nobody goes down in it", () => {
  for (let i = 0; i < 2000; i++) {
    const blows = spar(Math.random);
    assert.ok(blows.length >= 3 && blows.length <= 5);
    assert.deepEqual([...new Set(blows.map((blow) => blow.by))].sort(), [0, 1]);
    let before = [1, 1];
    for (const { by, health } of blows) {
      assert.ok(health[1 - by] < before[1 - by] || health[1 - by] === 0.25);
      assert.equal(health[by], before[by]);
      assert.ok(Math.min(...health) >= 0.25);
      before = health;
    }
  }
});

test("they rest for longer than they fight", () => {
  for (const rand of [() => 0, () => 0.999]) {
    assert.ok(breather(rand) >= 12000 && breather(rand) <= 25000);
    assert.ok(lull(rand) >= 10000 && lull(rand) <= 20000);
  }
  for (let i = 0; i < 100; i++) assert.ok(["Idle", "Nod", "Hop"].includes(loiter(Math.random, 2).anim));
});
