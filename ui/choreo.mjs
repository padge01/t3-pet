// Companion choreography — pure logic: no timers, no drawing.
//
// Each plan is a short list of steps:
//   { anim, dir, loops, hold, emote }   play an animation, then hold its resting frame for `hold` ms
//   { to, gait, emote }                 walk (or "Run") to an offset from home, in pixels
// Directions follow sprite sheets: 0 faces you, then counter-clockwise in eighths.

export const DOWN = 0, DOWN_RIGHT = 1, RIGHT = 2, LEFT = 6, DOWN_LEFT = 7;

const FALLBACK = {
  Eat: "Nod", Nod: "Idle", Pose: "Appeal", Appeal: "Hop", Hop: "Idle", Shoot: "Attack", Attack: "Idle", Rotate: "Idle", Wake: "Idle",
  Sleep: "Laying", Slump: "Laying", Laying: "Idle", Pain: "Hurt", Hurt: "Idle", Float: "Hurt", Faint: "Laying", DeepBreath: "Idle", Walk: "Idle",
  Itch: "Lick", Run: "Walk",
};

export function resolveAnim(anims, name) {
  for (let i = 0; i < 6 && name; i++) {
    if (anims[name]) return name;
    name = FALLBACK[name];
  }
  return "Idle";
}

// QML cannot parse object spread, so use Object.assign.
const act = (anim, opts) => Object.assign({ anim, dir: DOWN, loops: 1, hold: 0, emote: "" }, opts);
const rest = (hold, dir = DOWN, emote = "") => act("Idle", { dir, hold, emote });
const still = (hold, dir = DOWN, emote = "") => act("Idle", { dir, loops: 0, hold, emote });
const sit = (hold, emote = "") => act("Sit", { hold, emote });

export const NEED_EMOTE = { approval: "alert", input: "question", request: "question", failed: "failed", limited: "limited", plan: "plan" };
const LYING = ["Lie", "Loaf", "Sleep"];

function stroll(ctx, scale = 0.45, gait = "") {
  if (!ctx.wander || ctx.range < 8) return [];
  const side = ctx.x > 0 ? -1 : ctx.x < 0 ? 1 : ctx.rand() < 0.5 ? -1 : 1;
  const step = { to: Math.round(side * ctx.range * (scale + (1 - scale) * ctx.rand())), emote: "" };
  if (gait) step.gait = gait;
  return [step];
}

function dash(ctx, emote) {
  const run = stroll(ctx, 0.7, "Run");
  return run.length ? [Object.assign(run[0], { emote })] : [act("Stretch", { hold: 400, emote })];
}

// Data-driven behavior profiles per companion kind (adding a new pack = adding one profile).
const PROFILES = {
  default: {
    side: (ctx) => (ctx.rand() < 0.5 ? DOWN_LEFT : DOWN_RIGHT),
    watched: (emote) => [rest(2200, DOWN, emote)],
    sleep: () => [act("Sleep", { loops: 3, emote: "sleep" })],
    needs: {
      failed: () => [act("Pain", { hold: 500 }), act("Laying", { hold: 6500, emote: "failed" }), rest(3000, DOWN, "failed")],
      limited: () => [act("Slump", { hold: 9000, emote: "limited" })],
      other: (ctx, side, emote) => [act("Hop", { loops: 2 }), rest(2600, DOWN, emote), act("Nod", { hold: 2600, emote })],
    },
    work: {
      thinking: (ctx, side) => [rest(1500, side, "dots"), act("Nod", { dir: side, hold: 1100, emote: "dots" }), ...stroll(ctx)],
      command: (ctx, side) => {
        const flat = side === DOWN_LEFT ? LEFT : RIGHT;
        return [act("Shoot", { dir: flat, hold: 700, emote: "command" }), act("Shoot", { dir: flat, hold: 1300, emote: "command" }), ...stroll(ctx)];
      },
      editing: (ctx, side) => [act("Nod", { dir: side, loops: 3, hold: 500, emote: "editing" }), act("Nod", { dir: side, loops: 2, hold: 1000, emote: "editing" }), ...stroll(ctx)],
      searching: (ctx) => [still(750, DOWN_LEFT, "searching"), still(650, DOWN, "searching"), still(750, DOWN_RIGHT, "searching"), act("Nod", { hold: 500, emote: "searching" }), ...stroll(ctx)],
      writing: (ctx) => [act("Eat", { loops: 3, hold: 500, emote: "writing" }), act("Eat", { loops: 2, hold: 1100, emote: "writing" }), ...stroll(ctx)],
      delegating: (ctx, side) => [act("Pose", { dir: side, hold: 1500, emote: "delegating" }), rest(1300, DOWN, "delegating"), ...stroll(ctx)],
      waiting: (ctx, side) => [rest(2400, DOWN, "waiting"), still(1100, side, "waiting"), still(1100, side === DOWN_LEFT ? DOWN_RIGHT : DOWN_LEFT, "waiting"), rest(2600)],
    },
    unread: (ctx, side) => [act("Pose", { hold: 1900, emote: "done" }), rest(4200, DOWN, "done"), still(1200, side), rest(4200)],
    calm: (ctx) => rest(3200 + 3200 * ctx.rand()),
    fidgetChance: 0.45,
    fidgets: [
      () => [act("Nod", { hold: 900 })],
      () => [still(900, DOWN_LEFT), still(900, DOWN_RIGHT)],
      () => [act("Eat", { loops: 2, hold: 600 })],
      () => [rest(1600, DOWN, "music")],
      (ctx) => stroll(ctx),
    ],
    reactions: {
      finished: () => [act("Hop", { loops: 2, emote: "sparkle" }), act("Pose", { hold: 1700, emote: "sparkle" })],
      petted: (rand) => (rand() < 0.5 ? [act("Hop"), act("Pose", { hold: 900, emote: "heart" })] : [act("Rotate"), act("Nod", { loops: 2, hold: 900, emote: "heart" })]),
      dropped: () => [act("Hop"), rest(700)],
      woke: () => [act("Wake", { hold: 300 })],
    },
    helper: (ctx, side) => {
      if (ctx.mood === "sleep") return [act("Sleep", { loops: 3 })];
      if (ctx.activity === "asking") return [act("Hop", { loops: 2 }), rest(1800)];
      if (ctx.activity === "waiting") return [rest(3200 + 2500 * ctx.rand())];
      const pick = ctx.rand();
      if (pick < 0.3) return [act("Nod", { dir: side, loops: 2, hold: 1200 })];
      if (pick < 0.5) return [act("Shoot", { dir: side === DOWN_LEFT ? LEFT : RIGHT, hold: 1200 })];
      return [rest(1800 + 2200 * ctx.rand(), pick < 0.75 ? side : DOWN)];
    },
  },
  cat: {
    // Badges sit on the right, so face left whenever a badge is up.
    side: (ctx) => (ctx.mood === "needs" || ctx.mood === "unread" || ctx.rand() < 0.5 ? LEFT : RIGHT),
    watched: (emote) => [sit(2400, emote)],
    sleep: (ctx, side, settle) => [...settle(""), act("Sleep", { hold: 9000, emote: "sleep" }), act("Loaf", { hold: 5000, emote: "sleep" })],
    needs: {
      limited: (ctx, side, emote, settle) => [...settle("limited"), act("Sleep", { hold: 9000, emote: "limited" })],
      failed: (ctx, side, emote, settle) => [...settle("failed"), act("Loaf", { hold: 6000, emote: "failed" }), sit(3000, "failed")],
      other: (ctx, side, emote) => [act("Meow", { dir: side, loops: 3, hold: 300, emote }), sit(3400, emote)],
    },
    work: {
      thinking: (ctx, side) => [act("Idle", { dir: side, loops: 2, hold: 300, emote: "dots" }), act("Itch", { loops: 7, hold: 1200, emote: "dots" }), ...stroll(ctx)],
      command: (ctx, side) => [...dash(ctx, "command"), act("Idle", { dir: side, loops: 2, hold: 500, emote: "command" })],
      editing: (ctx) => [act("Lick", { loops: 4, hold: 700, emote: "editing" }), act("Lick", { loops: 3, hold: 1200, emote: "editing" }), ...stroll(ctx)],
      searching: (ctx) => [act("Idle", { dir: LEFT, emote: "searching" }), act("Idle", { dir: RIGHT, emote: "searching" }), ...stroll(ctx).map((step) => Object.assign(step, { emote: "searching" }))],
      writing: (ctx, side) => [act("Meow", { dir: side, loops: 3, hold: 500, emote: "writing" }), sit(1500, "writing"), act("Lick", { loops: 2, hold: 900, emote: "writing" }), ...stroll(ctx)],
      delegating: (ctx, side) => [act("Meow", { dir: side, loops: 2, hold: 700, emote: "delegating" }), sit(1800, "delegating"), ...stroll(ctx)],
      waiting: (ctx, side) => [sit(3000, "waiting"), act("Lie", { dir: side, hold: 5000, emote: "waiting" }), act("Loaf", { dir: side, hold: 3000 })],
    },
    standUpOnWork: true,
    unread: (ctx, side) => [act("Stretch", { dir: side, hold: 300, emote: "done" }), sit(5000, "done"), act("Wash", { loops: 3, hold: 600, emote: "done" }), sit(4000)],
    calm: (ctx) => sit(3500 + 3500 * ctx.rand()),
    fidgetChance: 0.55,
    fidgets: [
      () => [act("Lick", { loops: 3, hold: 800 })],
      () => [act("Wash", { loops: 4, hold: 700 })],
      () => [act("Itch", { loops: 6, hold: 900 })],
      (ctx, side) => [act("Stretch", { dir: side, hold: 500 })],
      (ctx, side) => [act("Idle", { dir: side, loops: 3, hold: 400 })],
      (ctx, side) => [act("Lie", { dir: side, hold: 7000 }), act("Stretch", { dir: side, hold: 300 })],
      (ctx) => stroll(ctx),
    ],
    reactions: {
      finished: () => [act("Meow", { loops: 2, emote: "sparkle" }), act("Stretch", { hold: 500, emote: "sparkle" })],
      petted: (rand) => [rand() < 0.5 ? act("Wash", { loops: 3, hold: 500, emote: "heart" }) : act("Meow", { loops: 2, hold: 200, emote: "heart" }), sit(900, "heart")],
      dropped: () => [act("Stretch", { hold: 300 })],
      woke: () => [act("Stretch", { hold: 300 })],
    },
    helper: (ctx, side) => {
      if (ctx.mood === "sleep") return [act("Sleep", { hold: 9000 })];
      if (ctx.activity === "asking") return [act("Meow", { dir: side, loops: 2 }), sit(1800)];
      if (ctx.activity === "waiting") return [sit(3000 + 2500 * ctx.rand())];
      const pick = ctx.rand();
      if (pick < 0.3) return [act("Lick", { loops: 3, hold: 1200 })];
      if (pick < 0.6) return [act("Idle", { dir: side, loops: 2, hold: 600 })];
      return [sit(1800 + 2200 * ctx.rand())];
    },
  },
};

// A cow wanders all over the screen and leaves a trail.
const roam = (ctx, gait = "") => (ctx.wander ? [{ roam: true, gait, emote: "" }] : [act("Nod", { hold: 600 })]);
const poop = () => act("Poop", { hold: 500 });
const graze = (loops, emote = "") => act("Eat", { loops, hold: 0, emote });
const outing = (ctx, emote = "") => {
  const what = ctx.rand();
  const stop = what < 0.8 ? [poop()] : what < 0.92 ? [graze(3, emote)] : [act("Meow", { hold: 300, emote })];
  return [...roam(ctx, ctx.rand() < 0.15 ? "Run" : ""), ...stop];
};
PROFILES.cow = Object.assign({}, PROFILES.default, {
  watched: (emote) => [act("Idle", { loops: 2, emote })],
  sleep: (ctx, side, settle) => [...(LYING.includes(ctx.pose) || ctx.pose === "Laying" ? [] : [act("Laying")]), act("Sleep", { loops: 4, emote: "sleep" })],
  needs: Object.assign({}, PROFILES.default.needs, {
    other: (ctx, side, emote) => [act("Meow", { loops: 2, emote }), act("Idle", { loops: 2, emote })],
  }),
  work: {
    thinking: (ctx) => [graze(1, "dots"), ...outing(ctx, "dots")],
    command: (ctx) => [...roam(ctx, "Run"), poop(), act("Meow", { emote: "command" })],
    editing: (ctx) => [act("Nod", { loops: 2, emote: "editing" }), ...outing(ctx, "editing")],
    searching: (ctx) => [act("Nod", { emote: "searching" }), ...outing(ctx, "searching")],
    writing: (ctx) => [act("Meow", { emote: "writing" }), ...outing(ctx, "writing")],
    delegating: (ctx) => [act("Meow", { loops: 2, emote: "delegating" }), ...outing(ctx, "delegating")],
    waiting: (ctx) => [graze(2, "waiting"), ...outing(ctx, "waiting")],
  },
  unread: (ctx) => [act("Pose", { emote: "done" }), act("Idle", { loops: 2, emote: "done" }), ...outing(ctx)],
  calm: () => act("Idle", { loops: 2 }),
  fidgetChance: 0.85,
  fidgets: [outing, outing, outing, () => [graze(3)], () => [act("Nod", { loops: 2 })]],
  reactions: {
    finished: () => [act("Hop", { loops: 2, emote: "sparkle" }), act("Pose", { emote: "sparkle" })],
    petted: (rand) => [act(rand() < 0.5 ? "Pose" : "Meow", { hold: 200, emote: "heart" })],
    dropped: () => [act("Hop"), poop()],
    woke: () => [act("Wake", { hold: 200 })],
  },
  helper: (ctx) => {
    if (ctx.mood === "sleep") return [act("Sleep", { loops: 3 })];
    if (ctx.activity === "asking") return [act("Meow", { loops: 2 })];
    return [act(ctx.rand() < 0.5 ? "Eat" : "Idle", { loops: 2 }), act("Nod")];
  },
});

for (const profile of Object.values(PROFILES)) profile.work.background = profile.work.waiting;
export const ACTIVITIES = Object.keys(PROFILES.default.work);

const profileFor = (kind) => PROFILES[kind] || PROFILES.default;

/** ctx: { kind, pose, mood, need, activity, wander, x, range, watched, rand }. */
export function plan(ctx) {
  const p = profileFor(ctx.kind);
  const side = p.side(ctx);
  if (ctx.watched && ctx.mood !== "sleep") return p.watched(ctx.mood === "needs" ? NEED_EMOTE[ctx.need] || "alert" : "");
  const down = LYING.includes(ctx.pose);
  const settle = (emote) => (down ? [] : [act("Lie", { dir: side, hold: 900, emote })]);
  switch (ctx.mood) {
    case "sleep":
      return p.sleep(ctx, side, settle);
    case "needs": {
      const emote = NEED_EMOTE[ctx.need] || "alert";
      return (p.needs[ctx.need] || p.needs.other)(ctx, side, emote, settle);
    }
    case "working": {
      const steps = (p.work[ctx.activity] || p.work.thinking)(ctx, side);
      return p.standUpOnWork && down && !["waiting", "background"].includes(ctx.activity) ? [act("Stretch", { dir: side }), ...steps] : steps;
    }
    case "unread":
      return p.unread(ctx, side);
    default: {
      const calm = p.calm(ctx);
      return ctx.rand() < p.fidgetChance ? [calm, ...p.fidgets[Math.floor(ctx.rand() * p.fidgets.length)](ctx, side)] : [calm];
    }
  }
}

/** One-off reactions that cut in ahead of whatever the companion was doing. */
export function reaction(name, rand, kind) {
  const fn = profileFor(kind).reactions[name];
  return fn ? fn(rand) : [];
}

/** Helpers trot beside the leader and look busy without stealing the show. */
export function helperPlan(ctx) {
  const p = profileFor(ctx.kind);
  return p.helper(ctx, p.side(ctx));
}

/** Gives each helper its own companion for as long as it runs. With more helpers than companions, some look alike. */
export function castHelpers(helpers, spriteIds, leaderId, limit = 3) {
  const pool = spriteIds.filter((id) => id !== leaderId);
  const taken = new Set();
  return (pool.length ? helpers.slice(0, limit) : []).map((helper) => {
    if (taken.size === pool.length) taken.clear();
    let hash = 0;
    for (const ch of helper.id) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    let index = hash % pool.length;
    while (taken.has(index)) index = (index + 1) % pool.length;
    taken.add(index);
    return { id: helper.id, sprite: pool[index], activity: helper.activity };
  });
}

/**
 * Where helpers stand, as distances from the leader: right, left, further right and so on.
 * A side with no room left passes its helpers to the other, and they stand closer together when both are full.
 * A rival takes up one side as far as `leftFrom` or `rightFrom`. Whoever does not fit on the other side watches from behind it.
 */
export function helperPlaces(count, spacing, leftRoom, rightRoom, leftFrom = 0, rightFrom = 0) {
  const left = Math.max(0, leftRoom - leftFrom);
  const right = Math.max(0, rightRoom - rightFrom);
  const step = Math.min(spacing, (left + right) / (count + 1));
  const places = [];
  for (let l = 1, r = 1; places.length < count; ) {
    const fitsLeft = l * step <= left;
    const fitsRight = r * step <= right;
    const leftNearer = leftFrom + l * step < rightFrom + r * step;
    places.push(fitsLeft && (leftNearer || !fitsRight) ? -leftFrom - step * l++ : rightFrom + step * r++);
  }
  return places;
}

// --- Battles: a rival spars with the companion for as long as a thread works ---

/** One round, as blows: who strikes (0 the companion, 1 the rival), from afar or up close, and what health is left after it. */
export function spar(rand) {
  const health = [1, 1];
  const blows = [];
  const count = 3 + Math.floor(rand() * 3);
  while (blows.length < count) {
    const [before, last] = [blows[blows.length - 2]?.by, blows[blows.length - 1]?.by];
    const by = last !== undefined && last === before ? 1 - last : rand() < 0.5 ? 0 : 1;
    // Nobody goes down here. That takes a thread finishing.
    health[1 - by] = Math.max(0.25, health[1 - by] - 0.14 - 0.16 * rand());
    blows.push({ by, ranged: rand() < 0.7, health: health.slice() });
  }
  return blows;
}

/** How long they catch their breath between rounds, and how long before the next rival after a win. */
export const breather = (rand) => 12000 + 13000 * rand();
export const lull = (rand) => 10000 + 10000 * rand();

/** What the rival does meanwhile. */
export function loiter(rand, dir) {
  const pick = rand();
  return act(pick < 0.55 ? "Idle" : pick < 0.85 ? "Nod" : "Hop", { dir, hold: 1500 + 2500 * rand() });
}

// --- Battle style procedural moves ---
const MOVES = {
  Idle: { ms: 700, keys: [] },
  Walk: { ms: 460, keys: [[0, { lean: -4 }], [0.25, { lift: 3 }], [0.5, { lean: 4 }], [0.75, { lift: 3 }], [1, { lean: -4 }]] },
  Hop: { ms: 480, keys: [[0.2, { squash: 0.85 }], [0.5, { lift: 13, squash: 1.06 }], [0.82, { squash: 0.88 }]] },
  Pose: { ms: 760, keys: [[0.1, { squash: 0.9 }], [0.28, { lift: 7, lean: -8 }], [0.5, { squash: 0.92 }], [0.72, { lift: 7, lean: 8 }], [0.9, { squash: 0.94 }]] },
  Nod: { ms: 460, keys: [[0.4, { lean: 9, squash: 0.95 }], [0.6, { lean: 9, squash: 0.95 }]] },
  Eat: { ms: 420, keys: [[0.25, { shift: 2, squash: 0.93 }], [0.5, { shift: -1 }], [0.75, { shift: 1, squash: 0.95 }]] },
  Shoot: { ms: 520, keys: [[0.3, { shift: -4, lean: -8, squash: 0.94 }], [0.5, { shift: 7, lean: 9 }], [0.65, { shift: 6, lean: 6 }]] },
  Rotate: { ms: 620, keys: [[0, { turn: 0 }], [0.5, { turn: 1, lift: 6 }], [1, { turn: 2 }]] },
  Pain: { ms: 420, keys: [[0.12, { shift: -3 }], [0.3, { shift: 3 }], [0.48, { shift: -3 }], [0.66, { shift: 2 }], [0.84, { shift: -1 }]] },
  Laying: { ms: 380, keys: [[0.35, { lean: -12 }], [0.85, { down: 1 }], [0.93, { down: 1, lift: 2 }], [1, { down: 1 }]] },
  // Held for a long time, so the art stays as drawn and only breathes slower: squashing it looks broken.
  Slump: { ms: 700, keys: [] },
  Sleep: { ms: 3200, keys: [] },
  Wake: { ms: 700, keys: [[0.2, { squash: 0.94 }], [0.5, { squash: 1.06, lift: 2 }]] },
  Float: { ms: 900, keys: [[0.25, { lean: 11 }], [0.75, { lean: -11 }]] },
};
const STANDING = { lift: 0, shift: 0, lean: 0, squash: 1, turn: 0, down: 0 };

function moveFor(name) {
  for (let i = 0; i < 6 && name; i++) {
    if (MOVES[name]) return MOVES[name];
    name = FALLBACK[name];
  }
  return MOVES.Idle;
}

export const battleTime = (name) => moveFor(name).ms;

export function battlePose(name, t) {
  const { keys } = moveFor(name);
  let before = [0, {}], after = [1, {}];
  for (const key of keys) {
    if (key[0] <= t) before = key;
    else { after = key; break; }
  }
  if (t >= 1 && before[0] < 1) before = [1, {}];
  const span = after[0] - before[0];
  const part = span > 0 ? Math.min(1, (t - before[0]) / span) : 0;
  const ease = part * part * (3 - 2 * part);
  const pose = {};
  for (const k in STANDING) {
    const from = before[1][k] ?? STANDING[k];
    pose[k] = from + ((after[1][k] ?? STANDING[k]) - from) * ease;
  }
  return pose;
}
