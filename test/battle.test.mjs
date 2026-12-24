import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";

const read = (file) => JSON.parse(fs.readFileSync(new URL(`../backend/${file}`, import.meta.url), "utf8"));
const battle = read("battle.json");

test("every Pokémon that can be downloaded can battle", () => {
  assert.deepEqual(read("dex.json").map(([id]) => id).filter((id) => !battle[id]?.type), []);
});

test("evolutions lead somewhere and come to an end", () => {
  for (const start of Object.keys(battle)) {
    let stage = [start];
    for (let steps = 0; stage.length; steps++) {
      assert.ok(steps < 4, `${start} never stops evolving`);
      stage = stage.flatMap((id) => {
        assert.ok(battle[id], `${id} is not known`);
        return battle[id].next ?? [];
      });
    }
  }
  assert.deepEqual(battle["0004"].next, ["0005"]);
  assert.ok(battle["0133"].next.length > 1);
});
