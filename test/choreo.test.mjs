import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { ACTIVITIES, NEED_EMOTE, castHelpers, digest, helperPlaces, helperPlan, plan, reaction, resolveAnim, battlePose, battleTime } from "../ui/choreo.mjs";

const emotes = JSON.parse(fs.readFileSync(new URL("../emotes/index.json", import.meta.url)));
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const base = { mood: "idle", need: "", activity: "thinking", wander: true, x: 0, range: 100, watched: false, rand };
const situations = [
  ...ACTIVITIES.map((activity) => ({ ...base, mood: "working", activity })),
  ...Object.keys(NEED_EMOTE).map((need) => ({ ...base, mood: "needs", need })),
  ...["idle", "unread", "sleep"].map((mood) => ({ ...base, mood })),
];

test("every plan takes time, stays near home and only uses bubbles that exist", () => {
  for (const ctx of situations) {
    for (let i = 0; i < 200; i++) {
      const steps = plan({ ...ctx, x: (rand() - 0.5) * 200 });
      assert.ok(steps.length, ctx.mood);
      for (const step of steps) {
        if (step.emote) assert.ok(emotes[step.emote], `${step.emote} is drawn`);
        if ("to" in step) assert.ok(Math.abs(step.to) <= ctx.range);
        else assert.ok(step.loops > 0 || step.hold > 0, "a step with no length would spin");
      }
    }
  }
});

test("nothing loops the hop-like idle: every rest holds still for over a second or turns to look", () => {
  for (const ctx of situations) for (const step of plan(ctx)) if (step.anim === "Idle" && step.loops) assert.ok(step.hold >= 1000, `${ctx.mood} ${step.hold}`);
});

test("what needs you is always shown, and it never wanders off meanwhile", () => {
  for (const need of Object.keys(NEED_EMOTE)) {
    const steps = plan({ ...base, mood: "needs", need });
    assert.ok(steps.some((s) => s.emote === NEED_EMOTE[need]), need);
    assert.ok(!steps.some((s) => "to" in s), need);
  }
});

test("it stands still while you point at it, and when wandering is off", () => {
  for (const ctx of situations) {
    assert.ok(!plan({ ...ctx, watched: true }).some((s) => "to" in s));
    for (let i = 0; i < 50; i++) assert.ok(!plan({ ...ctx, wander: false }).some((s) => "to" in s));
  }
});

test("missing animations fall back to one that exists", () => {
  assert.equal(resolveAnim({ Idle: 1, Attack: 1 }, "Shoot"), "Attack");
  assert.equal(resolveAnim({ Idle: 1 }, "Pose"), "Idle");
  assert.equal(resolveAnim({ Idle: 1 }, "Nonsense"), "Idle");
});

test("helpers get different Pokémon, never the leader, and keep them", () => {
  const helpers = ["a", "b", "c", "d"].map((id) => ({ id, activity: "command" }));
  const ids = ["0001", "0004", "0007", "0025"];
  const cast = castHelpers(helpers, ids, "0001");
  assert.equal(cast.length, 3);
  assert.equal(new Set(cast.map((c) => c.sprite)).size, 3);
  assert.ok(!cast.some((c) => c.sprite === "0001"));
  assert.deepEqual(castHelpers(helpers, ids, "0001"), cast);
  assert.deepEqual(castHelpers(helpers, ["0001"], "0001"), []);
});

test("helpers keep their looks when companions come and go", () => {
  const helpers = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, activity: "command" }));
  const ids = Array.from({ length: 30 }, (_, i) => String(i).padStart(4, "0"));
  const looks = (list, leader) => castHelpers(helpers, list, leader, 6).map((c) => c.sprite);
  const before = looks(ids, "0001");
  assert.ok(looks([...ids, "0101", "0102"], "0001").filter((id, i) => id !== before[i]).length <= 2);
  assert.ok(looks(ids, "0002").filter((id, i) => id !== before[i]).length <= 2);
});

test("you choose how many helpers get a companion", () => {
  const helpers = ["a", "b", "c", "d", "e"].map((id) => ({ id, activity: "command" }));
  const ids = ["0001", "0004", "0007"];
  assert.deepEqual(castHelpers(helpers, ids, "0001", 0), []);
  assert.equal(castHelpers(helpers, ids, "0001", 1).length, 1);
  const all = castHelpers(helpers, ids, "0001", Infinity);
  assert.deepEqual(all.map((c) => c.id), ["a", "b", "c", "d", "e"]);
  assert.equal(new Set(all.map((c) => c.sprite)).size, 2, "both are used before any comes twice");
});

test("helpers stand on both sides, and stay on the screen however many there are", () => {
  assert.deepEqual(helperPlaces(4, 50, 900, 900), [50, -50, 100, -100]);
  assert.deepEqual(helperPlaces(3, 50, 900, 20), [-50, -100, -150], "in the right corner they line up on the left");
  assert.deepEqual(helperPlaces(3, 50, 0, 900), [50, 100, 150]);
  assert.deepEqual(helperPlaces(0, 50, 900, 900), []);
  for (const [left, right] of [[900, 900], [1700, 60], [10, 400], [0, 0]]) {
    for (let count = 1; count <= 128; count++) {
      const places = helperPlaces(count, 90, left, right);
      assert.equal(new Set(places).size, left + right ? count : 1);
      assert.ok(places.every((at) => at >= -left - 0.001 && at <= right + 0.001), `${count} in ${left}+${right}`);
    }
  }
});

test("with a rival on one side, helpers take the other, and the rest watch from behind it", () => {
  assert.deepEqual(helperPlaces(2, 50, 900, 900, 0, 200), [-50, -100]);
  assert.deepEqual(helperPlaces(3, 90, 900, 120, 240, 0), [90, -330, -420]);
  for (let count = 1; count <= 40; count++) {
    const places = helperPlaces(count, 90, 1700, 60, 240, 0);
    assert.equal(new Set(places).size, count);
    assert.ok(places.every((at) => (at < -240 && at >= -1700.001) || (at > 0 && at <= 60.001)), String(places));
  }
});

test("reactions and helper plans are playable", () => {
  for (const name of ["finished", "petted", "dropped", "woke"]) assert.ok(reaction(name, rand).length);
  for (const activity of ["asking", "waiting", "command"]) assert.ok(helperPlan({ mood: "working", activity, rand }).length);
});

test("battle moves start and end standing, except the ones that lie down or doze", () => {
  const standing = { lift: 0, shift: 0, lean: 0, squash: 1, turn: 0, down: 0 };
  for (const name of ["Idle", "Hop", "Pose", "Nod", "Eat", "Shoot", "Pain", "Float", "Attack", "Wake", "Slump"]) {
    assert.deepEqual(battlePose(name, 0), standing, `${name} start`);
    assert.deepEqual(battlePose(name, 1), standing, `${name} end`);
    assert.ok(battleTime(name) > 0);
  }
  assert.equal(battlePose("Laying", 1).down, 1);
  assert.equal(battlePose("Rotate", 1).turn, 2);
  assert.equal(battlePose("Hop", 0.5).lift, 13);
});

test("poses held for a long time never stretch the art", () => {
  for (const name of ["Slump", "Sleep", "Laying", "Idle"]) {
    for (let t = 0; t <= 1; t += 0.05) assert.equal(battlePose(name, t).squash, 1, `${name} at ${t}`);
    assert.equal(battlePose(name, 1).lean, 0, name);
  }
});

test("looping battle moves join up", () => {
  for (const name of ["Walk", "Sleep", "Float"]) assert.deepEqual(battlePose(name, 0), battlePose(name, 1), name);
});

const pets = JSON.parse(fs.readFileSync(new URL("../pets/index.json", import.meta.url)));
const cats = pets.filter((pet) => pet.kind === "cat");
const catSituations = situations.flatMap((ctx) => ["Sit", "Lie", "Sleep"].map((pose) => ({ ...ctx, kind: "cat", pose })));

test("cats only use moves that are drawn, and every sheet is in the folder", () => {
  const used = new Set();
  const note = (steps) => steps.forEach((step) => used.add("to" in step ? step.gait || "Walk" : step.anim));
  for (const ctx of catSituations) for (let i = 0; i < 100; i++) note(plan(ctx));
  for (const name of ["finished", "petted", "dropped", "woke"]) for (let i = 0; i < 20; i++) note(reaction(name, rand, "cat"));
  for (const activity of ["asking", "waiting", "editing"]) for (let i = 0; i < 50; i++) note(helperPlan({ ...base, kind: "cat", activity }));
  note(helperPlan({ ...base, kind: "cat", mood: "sleep" }));
  assert.equal(cats.length, 6);
  for (const cat of cats) {
    for (const name of used) assert.ok(name === "Idle" || resolveAnim(cat.anims, name) !== "Idle", `${cat.name} can ${name}`);
    for (const clip of Object.values(cat.anims)) {
      assert.ok(fs.existsSync(new URL(`../pets/${cat.id}/${clip.file}`, import.meta.url)), clip.file);
      assert.equal(clip.fw * clip.dur.length, clip.w);
    }
  }
});

test("cat plans take time, stay near home and show what needs you without wandering off", () => {
  for (const ctx of catSituations) {
    for (let i = 0; i < 200; i++) {
      const steps = plan({ ...ctx, x: (rand() - 0.5) * 200 });
      assert.ok(steps.length);
      for (const step of steps) {
        if (step.emote) assert.ok(emotes[step.emote], `${step.emote} is drawn`);
        if ("to" in step) assert.ok(Math.abs(step.to) <= ctx.range);
        else assert.ok(step.loops > 0);
      }
      if (ctx.mood === "needs") {
        assert.ok(steps.every((s) => !("to" in s) && s.emote === NEED_EMOTE[ctx.need]), ctx.need);
      }
    }
  }
});

test("a cat lies down before it sleeps, but only once", () => {
  const night = { ...base, kind: "cat", mood: "sleep" };
  assert.equal(plan({ ...night, pose: "Sit" })[0].anim, "Lie");
  assert.equal(plan({ ...night, pose: "Loaf" })[0].anim, "Sleep");
});

test("a cat being looked at sits still, unless it is asleep", () => {
  assert.deepEqual(plan({ ...base, kind: "cat", mood: "working", watched: true }).map((s) => s.anim), ["Sit"]);
  assert.ok(plan({ ...base, kind: "cat", mood: "sleep", watched: true, pose: "Sleep" }).some((s) => s.anim === "Sleep"));
});

const cow = pets.find((pet) => pet.kind === "cow");

test("the cow only uses moves that are drawn, and every sheet is in the folder", () => {
  const used = new Set();
  const note = (steps) => {
    assert.ok(steps.length);
    steps.forEach((step) => used.add(step.roam ? step.gait || "Walk" : step.anim));
  };
  for (const ctx of situations) for (let i = 0; i < 100; i++) note(plan({ ...ctx, kind: "cow", full: i % 2 === 0 }));
  for (const name of ["finished", "petted", "dropped", "woke"]) for (let i = 0; i < 20; i++) note(reaction(name, rand, "cow"));
  for (const activity of ["asking", "waiting", "editing"]) for (let i = 0; i < 50; i++) note(helperPlan({ ...base, kind: "cow", activity }));
  assert.ok(used.has("Poop"));
  for (const name of used) assert.ok(name === "Idle" || resolveAnim(cow.anims, name) !== "Idle", name);
  for (const clip of Object.values(cow.anims)) {
    assert.ok(fs.existsSync(new URL(`../pets/${cow.id}/${clip.file}`, import.meta.url)), clip.file);
    assert.equal(clip.fw * clip.dur.length, clip.w);
  }
  assert.ok(fs.existsSync(new URL("../pets/cow-1/Pat.png", import.meta.url)));
});

test("the cow only goes when it is time, never while it needs you or sleeps", () => {
  const goes = (ctx) => Array.from({ length: 200 }, () => plan({ ...ctx, kind: "cow" })).flat().some((step) => step.anim === "Poop");
  for (const ctx of situations) assert.ok(!goes(ctx), `${ctx.mood} ${ctx.activity}`);
  assert.ok(goes({ ...base, mood: "working", full: true }));
  for (const ctx of situations) if (ctx.mood === "needs" || ctx.mood === "sleep") assert.ok(!goes({ ...ctx, full: true }), ctx.mood);
  for (const name of ["finished", "petted", "dropped", "woke"]) for (let i = 0; i < 50; i++) assert.ok(!reaction(name, rand, "cow").some((step) => step.anim === "Poop"));
  for (let i = 0; i < 100; i++) assert.ok(digest(rand) >= 300000 && digest(rand) <= 600000);
});

test("the cow stays put when it may not walk around, is watched, or needs you", () => {
  const roams = (ctx) => Array.from({ length: 200 }, () => plan({ ...base, kind: "cow", ...ctx })).flat().some((step) => step.roam);
  assert.ok(roams({ mood: "working", activity: "thinking", wander: true, watched: false }));
  assert.ok(!roams({ mood: "working", activity: "thinking", wander: false, watched: false }));
  assert.ok(!roams({ mood: "working", activity: "thinking", wander: true, watched: true }));
  assert.ok(!roams({ mood: "needs", need: "approval", wander: true, watched: false }));
});
