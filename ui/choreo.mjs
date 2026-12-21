// What the companion does in each state. Pure logic: no timers, no drawing.
//
// A plan is a short list of steps the companion plays through before asking for the next one.
//   { anim, dir, loops, hold, emote }   play an animation, then hold its resting frame for `hold` ms
//   { to, gait, emote }                 walk (or "Run") to an offset from home, in pixels
// Directions follow the sprite sheets: 0 faces you, then counter-clockwise in eighths.

export const DOWN = 0, DOWN_RIGHT = 1, RIGHT = 2, LEFT = 6, DOWN_LEFT = 7;

/** Not everyone has every animation, so each one names what to fall back on. */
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

const rest = (hold, dir = DOWN, emote = "") => ({ anim: "Idle", dir, loops: 1, hold, emote });
const still = (hold, dir = DOWN, emote = "") => ({ anim: "Idle", dir, loops: 0, hold, emote });
// QML cannot parse object spread, hence Object.assign.
const act = (anim, options) => Object.assign({ anim, dir: DOWN, loops: 1, hold: 0, emote: "" }, options);

export const NEED_EMOTE = { approval: "alert", input: "question", request: "question", failed: "failed", limited: "limited", plan: "plan" };

function stroll(ctx) {
  if (!ctx.wander || ctx.range < 8) return [];
  // Cross to the other side of home, so every walk goes somewhere.
  const side = ctx.x > 0 ? -1 : ctx.x < 0 ? 1 : ctx.rand() < 0.5 ? -1 : 1;
  return [{ to: Math.round(side * ctx.range * (0.45 + 0.55 * ctx.rand())), emote: "" }];
}

const WORK = {
  thinking: (ctx, side) => [rest(1500, side, "dots"), act("Nod", { dir: side, hold: 1100, emote: "dots" }), ...stroll(ctx)],
  command: (ctx, side, flat) => [act("Shoot", { dir: flat, hold: 700, emote: "command" }), act("Shoot", { dir: flat, hold: 1300, emote: "command" }), ...stroll(ctx)],
  editing: (ctx, side) => [act("Nod", { dir: side, loops: 3, hold: 500, emote: "editing" }), act("Nod", { dir: side, loops: 2, hold: 1000, emote: "editing" }), ...stroll(ctx)],
  searching: (ctx) => [still(750, DOWN_LEFT, "searching"), still(650, DOWN, "searching"), still(750, DOWN_RIGHT, "searching"), act("Nod", { hold: 500, emote: "searching" }), ...stroll(ctx)],
  writing: (ctx) => [act("Eat", { loops: 3, hold: 500, emote: "writing" }), act("Eat", { loops: 2, hold: 1100, emote: "writing" }), ...stroll(ctx)],
  delegating: (ctx, side) => [act("Pose", { dir: side, hold: 1500, emote: "delegating" }), rest(1300, DOWN, "delegating"), ...stroll(ctx)],
  waiting: (ctx, side) => [rest(2400, DOWN, "waiting"), still(1100, side, "waiting"), still(1100, side === DOWN_LEFT ? DOWN_RIGHT : DOWN_LEFT, "waiting"), rest(2600)],
};
WORK.background = WORK.waiting;

export const ACTIVITIES = Object.keys(WORK);

const NEEDS = {
  failed: () => [act("Pain", { hold: 500 }), act("Laying", { hold: 6500, emote: "failed" }), rest(3000, DOWN, "failed")],
  limited: () => [act("Slump", { hold: 9000, emote: "limited" })],
};

const FIDGETS = [
  () => [act("Nod", { hold: 900 })],
  () => [still(900, DOWN_LEFT), still(900, DOWN_RIGHT)],
  () => [act("Eat", { loops: 2, hold: 600 })],
  () => [rest(1600, DOWN, "music")],
  (ctx) => stroll(ctx),
];

// --- Cats ---
// Cats have moves of their own: Sit, Lick, Wash and Itch face you; Idle, Meow, Stretch, Lie, Loaf and Sleep are seen from the side.

const sit = (hold, emote = "") => act("Sit", { hold, emote });
const LYING = ["Lie", "Loaf", "Sleep"];

/** A sprint to the other side of home, or a restless stretch when there is no room for one. */
function dash(ctx, emote) {
  if (!ctx.wander || ctx.range < 8) return [act("Stretch", { hold: 400, emote })];
  return [{ to: Math.round((ctx.x > 0 ? -1 : 1) * ctx.range * (0.7 + 0.3 * ctx.rand())), gait: "Run", emote }];
}

const CAT_WORK = {
  thinking: (ctx, side) => [act("Idle", { dir: side, loops: 2, hold: 300, emote: "dots" }), act("Itch", { loops: 7, hold: 1200, emote: "dots" }), ...stroll(ctx)],
  command: (ctx, side) => [...dash(ctx, "command"), act("Idle", { dir: side, loops: 2, hold: 500, emote: "command" })],
  editing: (ctx) => [act("Lick", { loops: 4, hold: 700, emote: "editing" }), act("Lick", { loops: 3, hold: 1200, emote: "editing" }), ...stroll(ctx)],
  searching: (ctx) => [act("Idle", { dir: LEFT, emote: "searching" }), act("Idle", { dir: RIGHT, emote: "searching" }), ...stroll(ctx).map((step) => Object.assign(step, { emote: "searching" }))],
  writing: (ctx, side) => [act("Meow", { dir: side, loops: 3, hold: 500, emote: "writing" }), sit(1500, "writing"), act("Lick", { loops: 2, hold: 900, emote: "writing" }), ...stroll(ctx)],
  delegating: (ctx, side) => [act("Meow", { dir: side, loops: 2, hold: 700, emote: "delegating" }), sit(1800, "delegating"), ...stroll(ctx)],
  waiting: (ctx, side) => [sit(3000, "waiting"), act("Lie", { dir: side, hold: 5000, emote: "waiting" }), act("Loaf", { dir: side, hold: 3000 })],
};
CAT_WORK.background = CAT_WORK.waiting;

const CAT_FIDGETS = [
  () => [act("Lick", { loops: 3, hold: 800 })],
  () => [act("Wash", { loops: 4, hold: 700 })],
  () => [act("Itch", { loops: 6, hold: 900 })],
  (ctx, side) => [act("Stretch", { dir: side, hold: 500 })],
  (ctx, side) => [act("Idle", { dir: side, loops: 3, hold: 400 })],
  (ctx, side) => [act("Lie", { dir: side, hold: 7000 }), act("Stretch", { dir: side, hold: 300 })],
  (ctx) => stroll(ctx),
];

function catPlan(ctx) {
  // The badges sit on the right, so look left while they are up.
  const side = ctx.mood === "needs" || ctx.mood === "unread" || ctx.rand() < 0.5 ? LEFT : RIGHT;
  const down = LYING.includes(ctx.pose);
  if (ctx.watched && ctx.mood !== "sleep") return [sit(2400, ctx.mood === "needs" ? NEED_EMOTE[ctx.need] || "alert" : "")];
  // Settle down before lying flat, but only once.
  const settle = (emote) => (down ? [] : [act("Lie", { dir: side, hold: 900, emote })]);
  switch (ctx.mood) {
    case "sleep":
      return [...settle(""), act("Sleep", { hold: 9000, emote: "sleep" }), act("Loaf", { hold: 5000, emote: "sleep" })];
    case "needs": {
      if (ctx.need === "limited") return [...settle("limited"), act("Sleep", { hold: 9000, emote: "limited" })];
      if (ctx.need === "failed") return [...settle("failed"), act("Loaf", { hold: 6000, emote: "failed" }), sit(3000, "failed")];
      const emote = NEED_EMOTE[ctx.need] || "alert";
      return [act("Meow", { dir: side, loops: 3, hold: 300, emote }), sit(3400, emote)];
    }
    case "working": {
      const steps = (CAT_WORK[ctx.activity] || CAT_WORK.thinking)(ctx, side);
      return down && !["waiting", "background"].includes(ctx.activity) ? [act("Stretch", { dir: side }), ...steps] : steps;
    }
    case "unread":
      return [act("Stretch", { dir: side, hold: 300, emote: "done" }), sit(5000, "done"), act("Wash", { loops: 3, hold: 600, emote: "done" }), sit(4000)];
    default: {
      const calm = sit(3500 + 3500 * ctx.rand());
      return ctx.rand() < 0.55 ? [calm, ...CAT_FIDGETS[Math.floor(ctx.rand() * CAT_FIDGETS.length)](ctx, side)] : [calm];
    }
  }
}

const CAT_REACTIONS = {
  finished: () => [act("Meow", { loops: 2, emote: "sparkle" }), act("Stretch", { hold: 500, emote: "sparkle" })],
  petted: (rand) => [rand() < 0.5 ? act("Wash", { loops: 3, hold: 500, emote: "heart" }) : act("Meow", { loops: 2, hold: 200, emote: "heart" }), sit(900, "heart")],
  dropped: () => [act("Stretch", { hold: 300 })],
  woke: () => [act("Stretch", { hold: 300 })],
};

function catHelperPlan(ctx) {
  const side = ctx.rand() < 0.5 ? LEFT : RIGHT;
  if (ctx.mood === "sleep") return [act("Sleep", { hold: 9000 })];
  if (ctx.activity === "asking") return [act("Meow", { dir: side, loops: 2 }), sit(1800)];
  if (ctx.activity === "waiting") return [sit(3000 + 2500 * ctx.rand())];
  const pick = ctx.rand();
  if (pick < 0.3) return [act("Lick", { loops: 3, hold: 1200 })];
  if (pick < 0.6) return [act("Idle", { dir: side, loops: 2, hold: 600 })];
  return [sit(1800 + 2200 * ctx.rand())];
}

// --- Everyone ---

/** ctx: { kind, pose, mood, need, activity, wander, x, range, watched, rand }. `pose` is the animation it is in now. */
export function plan(ctx) {
  if (ctx.kind === "cat") return catPlan(ctx);
  const side = ctx.rand() < 0.5 ? DOWN_LEFT : DOWN_RIGHT;
  const flat = side === DOWN_LEFT ? LEFT : RIGHT;
  // Being looked at: stand still and face you, so there is something steady to click.
  if (ctx.watched && ctx.mood !== "sleep") {
    const emote = ctx.mood === "needs" ? NEED_EMOTE[ctx.need] || "alert" : "";
    return [rest(2200, DOWN, emote)];
  }
  switch (ctx.mood) {
    case "sleep":
      return [act("Sleep", { loops: 3, emote: "sleep" })];
    case "needs": {
      if (NEEDS[ctx.need]) return NEEDS[ctx.need](ctx);
      const emote = NEED_EMOTE[ctx.need] || "alert";
      return [act("Hop", { loops: 2 }), rest(2600, DOWN, emote), act("Nod", { hold: 2600, emote })];
    }
    case "working":
      return (WORK[ctx.activity] || WORK.thinking)(ctx, side, flat);
    case "unread":
      return [act("Pose", { hold: 1900, emote: "done" }), rest(4200, DOWN, "done"), still(1200, side), rest(4200)];
    default: {
      const calm = rest(3200 + 3200 * ctx.rand());
      return ctx.rand() < 0.45 ? [calm, ...FIDGETS[Math.floor(ctx.rand() * FIDGETS.length)](ctx)] : [calm];
    }
  }
}

/** One-off reactions that cut in ahead of whatever the companion was doing. */
export function reaction(name, rand, kind) {
  if (kind === "cat") return CAT_REACTIONS[name] ? CAT_REACTIONS[name](rand) : [];
  switch (name) {
    case "finished":
      return [act("Hop", { loops: 2, emote: "sparkle" }), act("Pose", { hold: 1700, emote: "sparkle" })];
    case "petted":
      return rand() < 0.5
        ? [act("Hop"), act("Pose", { hold: 900, emote: "heart" })]
        : [act("Rotate"), act("Nod", { loops: 2, hold: 900, emote: "heart" })];
    case "dropped":
      return [act("Hop"), rest(700)];
    case "woke":
      return [act("Wake", { hold: 300 })];
    default:
      return [];
  }
}

/** Helpers trot beside the leader and look busy without stealing the show. */
export function helperPlan(ctx) {
  if (ctx.kind === "cat") return catHelperPlan(ctx);
  const side = ctx.rand() < 0.5 ? DOWN_LEFT : DOWN_RIGHT;
  if (ctx.mood === "sleep") return [act("Sleep", { loops: 3 })];
  if (ctx.activity === "asking") return [act("Hop", { loops: 2 }), rest(1800)];
  if (ctx.activity === "waiting") return [rest(3200 + 2500 * ctx.rand())];
  const pick = ctx.rand();
  if (pick < 0.3) return [act("Nod", { dir: side, loops: 2, hold: 1200 })];
  if (pick < 0.5) return [act("Shoot", { dir: side === DOWN_LEFT ? LEFT : RIGHT, hold: 1200 })];
  return [rest(1800 + 2200 * ctx.rand(), pick < 0.75 ? side : DOWN)];
}

/** Gives each helper its own companion for as long as it runs. */
export function castHelpers(helpers, spriteIds, leaderId, limit = 3) {
  const pool = spriteIds.filter((id) => id !== leaderId);
  const taken = new Set();
  return helpers.slice(0, Math.min(limit, pool.length)).map((helper) => {
    let hash = 0;
    for (const ch of helper.id) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    let index = hash % pool.length;
    while (taken.has(index)) index = (index + 1) % pool.length;
    taken.add(index);
    return { id: helper.id, sprite: pool[index], activity: helper.activity };
  });
}

// --- Battle style ---
// Battle art has a single drawn loop, so these moves act the states out with the whole body.
// Each key is [time 0-1, { lift, shift, lean, squash, turn, down }]:
//   lift and shift are art pixels up and forward, lean is degrees forward, squash scales the height,
//   turn spins on the spot, down lies it on its side.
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
  Slump: { ms: 700, keys: [[1, { squash: 0.8, lean: 5 }]] },
  Sleep: { ms: 3200, keys: [[0, { squash: 0.84 }], [0.5, { squash: 0.9 }], [1, { squash: 0.84 }]] },
  Wake: { ms: 700, keys: [[0, { squash: 0.84 }], [0.45, { squash: 1.08, lift: 2 }]] },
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

/** The pose `t` of the way through a move, eased between its keys. A move starts and ends standing unless it says otherwise. */
export function battlePose(name, t) {
  const { keys } = moveFor(name);
  let before = [0, {}];
  let after = [1, {}];
  for (const key of keys) {
    if (key[0] <= t) before = key;
    else {
      after = key;
      break;
    }
  }
  if (t >= 1 && before[0] < 1) before = [1, {}];
  const span = after[0] - before[0];
  const part = span > 0 ? Math.min(1, (t - before[0]) / span) : 0;
  const ease = part * part * (3 - 2 * part);
  const pose = {};
  for (const name in STANDING) {
    const from = before[1][name] ?? STANDING[name];
    pose[name] = from + ((after[1][name] ?? STANDING[name]) - from) * ease;
  }
  return pose;
}
