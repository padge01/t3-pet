import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { choose, effect, fighter, finisher, form, round } from "../ui/battle.mjs";
import { breather, loiter, lull } from "../ui/choreo.mjs";

const read = (file) => JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));
const data = read("backend/battle.json");
const { chart, moves, pokemon } = data;
const ids = Object.keys(pokemon);
let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function battle(a, b) {
  const fighters = [a, b].map((id) => fighter(id, data, form(rand)));
  let health = [1, 1];
  for (let rounds = 1; ; rounds++) {
    assert.ok(rounds < 40, `${a} against ${b} never ends`);
    const blows = round(fighters, health, chart, rand);
    health = blows[blows.length - 1].health;
    if (!Math.min(...health)) return { won: health[1] === 0, rounds };
  }
}
const winsOf = (a, b, count = 600) => Array.from({ length: count }, () => battle(a, b)).filter(({ won }) => won).length / count;

test("every Pokémon that can be downloaded has types, stats and moves, and evolves into one that is known", () => {
  const types = new Set(Object.values(pokemon).flatMap((one) => one.types));
  for (const [id] of read("backend/dex.json")) assert.ok(pokemon[id], id);
  for (const [id, one] of Object.entries(pokemon)) {
    assert.ok(one.types.length >= 1 && one.types.length <= 2 && one.types.every(Boolean), id);
    assert.ok(one.stats.length === 6 && one.stats.every((stat) => stat > 0), id);
    assert.ok(one.moves.length <= 4 && one.moves.every((move) => moves[move]), id);
    for (const next of one.next ?? []) assert.ok(pokemon[next], next);
  }
  for (const move of Object.values(moves)) assert.ok(move.name && types.has(move.type) && move.power > 0 && move.accuracy > 0);
  // Every type throws something in its own colours.
  const duel = fs.readFileSync(new URL("../ui/Duel.qml", import.meta.url), "utf8");
  for (const type of types) assert.match(duel, new RegExp(`\\b${type}: \\[`), type);
});

test("they know what they are known for", () => {
  const names = (id) => pokemon[id].moves.map((move) => moves[move].name);
  assert.ok(names("0001").includes("Vine Whip") && names("0001").includes("Razor Leaf"));
  assert.ok(names("0004").includes("Flamethrower"));
  assert.ok(names("0007").includes("Hydro Pump"));
  assert.deepEqual(pokemon["0001"].next, ["0002"]);
  assert.equal(pokemon["0003"].next, undefined);
  assert.ok(pokemon["0133"].next.length === 8);
});

test("evolutions come to an end", () => {
  for (const start of ids) {
    let stage = [start];
    for (let steps = 0; stage.length; steps++) {
      assert.ok(steps < 4, start);
      stage = stage.flatMap((id) => pokemon[id].next ?? []);
    }
  }
});

test("types count as in the games", () => {
  assert.equal(effect("fire", ["grass", "poison"], chart), 2);
  assert.equal(effect("grass", ["fire", "flying"], chart), 0.25);
  assert.equal(effect("normal", ["ghost"], chart), 0);
  assert.equal(effect("", ["ghost"], chart), 1);
});

test("the better match-up usually wins, but never always, and an even one is open", () => {
  const good = winsOf("0007", "0004");
  assert.ok(good > 0.65 && good < 0.99, String(good));
  const even = winsOf("0001", "0001");
  assert.ok(even > 0.42 && even < 0.58, String(even));
});

test("any two can battle, and it takes a few rounds", () => {
  let rounds = 0;
  for (let i = 0; i < 4000; i++) rounds += battle(ids[Math.floor(rand() * ids.length)], ids[Math.floor(rand() * ids.length)]).rounds;
  assert.ok(rounds / 4000 > 2.5 && rounds / 4000 < 4.5, String(rounds / 4000));
});

test("a round is fair play: only the one that is hit loses health, and nobody strikes after going down", () => {
  for (let i = 0; i < 1000; i++) {
    const pair = [ids[Math.floor(rand() * ids.length)], ids[Math.floor(rand() * ids.length)]].map((id) => fighter(id, data, form(rand)));
    let before = [0.3 + 0.7 * rand(), 0.3 + 0.7 * rand()];
    const blows = round(pair, before, chart, rand);
    assert.ok(blows.length <= 4);
    blows.forEach(({ by, missed, health }, n) => {
      assert.equal(health[by], before[by]);
      assert.ok(missed ? health[1 - by] === before[1 - by] : health[1 - by] < before[1 - by]);
      assert.ok(health[1 - by] > 0 || n === blows.length - 1);
      before = health;
    });
  }
});

test("a Pokémon whose moves do nothing struggles, and the last blow is its strongest", () => {
  const eevee = { ...fighter("0133", data), moves: [Object.values(moves).find((move) => move.type === "normal")] };
  assert.equal(choose(eevee, fighter("0092", data), chart, rand).name, "Struggle");
  assert.equal(finisher(fighter("0132", data), fighter("0001", data), chart).name, "Struggle");
  assert.equal(finisher(fighter("0004", data), fighter("0001", data), chart).name, "Flamethrower");
});

test("they rest for longer than they fight", () => {
  for (const at of [() => 0, () => 0.999]) {
    assert.ok(breather(at) >= 12000 && breather(at) <= 25000);
    assert.ok(lull(at) >= 10000 && lull(at) <= 20000);
  }
  for (let i = 0; i < 100; i++) assert.ok(["Idle", "Nod", "Hop"].includes(loiter(rand, 2).anim));
});
