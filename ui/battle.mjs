// Who wins a battle — pure logic, from the types, stats and moves in backend/battle.json.
//
// It follows the games: a move does more to a type it is strong against, more when it is of the user's own type, and more
// or less by their stats. The faster one goes first. Two things differ, so that every battle stays open: both are levelled to
// be evenly matched, whatever stage they are at, and there is more luck in it. A good match-up wins about four times out of five.

const TOTAL = 450; // what everyone's stats are scaled to add up to
const USUAL = 0.13; // the share of full health a blow takes off, so that a battle lasts a few rounds
const EDGE = 0.4; // how much a stronger blow stands out from that: twice as strong takes 1.3 times as much
const TURNS = 2; // in a round, with a blow each
const STRUGGLE = { name: "Struggle", type: "", power: 50, accuracy: 100, special: false, contact: true };

/** `form` is how good a day it has, for one battle. */
export const form = (rand) => 0.8 + 0.4 * rand();

export function fighter(id, data, form = 1) {
  const { types, stats, moves } = data.pokemon[id];
  const even = TOTAL / stats.reduce((sum, stat) => sum + stat, 0);
  const [hp, attack, defense, specialAttack, specialDefense, speed] = stats.map((stat) => stat * even + 5);
  return { types, form, hp: hp + 55, attack, defense, specialAttack, specialDefense, speed, moves: moves.map((move) => data.moves[move]) };
}

/** 2 when a type is strong against another, 0.5 when it is weak, 0 when it does nothing. Two types multiply. */
export const effect = (type, types, chart) => types.reduce((all, other) => all * (chart[type]?.[other] ?? 1), 1);

/** What a move takes off when it hits, as a share of full health: the games' own sum, with the extremes brought closer. */
function damage(move, from, to, chart) {
  const ratio = move.special ? from.specialAttack / to.specialDefense : from.attack / to.defense;
  const own = from.types.includes(move.type) ? 1.5 : 1;
  const share = (((22 * move.power * ratio) / 50 + 2) * own * effect(move.type, to.types, chart)) / to.hp;
  return USUAL * (share / 0.33) ** EDGE;
}

/** Usually a good move, but not always the same one. */
export function choose(from, to, chart, rand) {
  const useful = from.moves.map((move) => ({ move, worth: (damage(move, from, to, chart) * move.accuracy) ** 4 })).filter(({ worth }) => worth > 0);
  let at = rand() * useful.reduce((sum, { worth }) => sum + worth, 0);
  for (const { move, worth } of useful) {
    at -= worth;
    if (at < 0) return move;
  }
  return useful.length ? useful[useful.length - 1].move : STRUGGLE;
}

/** The move that ends it when a thread finishes first. */
export function finisher(from, to, chart) {
  return from.moves.reduce((best, move) => (damage(move, from, to, chart) > damage(best, from, to, chart) ? move : best), from.moves[0] ?? STRUGGLE);
}

/**
 * The blows of one round, starting from the health the two have left: who strikes (0 the companion, 1 the rival), with what,
 * how it went, and what health is left after it. It ends early when one of them goes down.
 */
export function round(fighters, health, chart, rand) {
  const blows = [];
  let left = health.slice();
  for (let turn = 0; turn < TURNS; turn++) {
    const [a, b] = fighters;
    const first = a.speed === b.speed ? (rand() < 0.5 ? 0 : 1) : a.speed > b.speed ? 0 : 1;
    for (const by of [first, 1 - first]) {
      const [from, to] = [fighters[by], fighters[1 - by]];
      const move = choose(from, to, chart, rand);
      const missed = rand() * 100 >= move.accuracy;
      const critical = !missed && rand() < 1 / 12;
      const taken = missed ? 0 : damage(move, from, to, chart) * (critical ? 1.6 : 1) * from.form * (0.5 + rand());
      left = left.slice();
      left[1 - by] = Math.max(0, left[1 - by] - taken);
      blows.push({ by, move, missed, critical, effect: effect(move.type, to.types, chart), health: left });
      if (left[1 - by] === 0) return blows;
    }
  }
  return blows;
}
