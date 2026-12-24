#!/usr/bin/env node
// Writes backend/battle.json from PokéAPI's data: which type beats which, and the types, stats, four moves and evolutions of every Pokémon.
//   node tools/make-battle-data.mjs [folder with the CSV files, to skip the download]
// The result is kept in the repository, so this only needs running again when there are new Pokémon.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv";
const OUT = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "backend/battle.json");
const folder = process.argv[2];

async function table(name) {
  let text;
  if (folder) {
    text = fs.readFileSync(path.join(folder, `${name}.csv`), "utf8");
  } else {
    const response = await fetch(`${DATA}/${name}.csv`);
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    text = await response.text();
  }
  const [head, ...rows] = text.trim().split(/\r?\n/).map((line) => line.split(","));
  return rows.map((row) => Object.fromEntries(head.map((key, i) => [key, row[i]])));
}

const [species, pokemonTypes, stats, typeNames, efficacy, moves, moveNames, meta, flags, learned] = await Promise.all(
  ["pokemon_species", "pokemon_types", "pokemon_stats", "types", "type_efficacy", "moves", "move_names", "move_meta", "move_flag_map", "pokemon_moves"].map(table),
);

const typeOf = Object.fromEntries(typeNames.map((type) => [type.id, type.identifier]));
const chart = {};
for (const { damage_type_id: from, target_type_id: to, damage_factor: factor } of efficacy) {
  if (factor !== "100") (chart[typeOf[from]] ??= {})[typeOf[to]] = Number(factor) / 100;
}

// Moves that need a turn to charge or recover, cost the user its life or only work under some condition do not suit a quick fight.
const UNFIT = new Set(
  `self-destruct explosion misty-explosion final-gambit memento steel-beam mind-blown chloroblast hyper-beam giga-impact frenzy-plant blast-burn
  hydro-cannon rock-wrecker roar-of-time prismatic-laser eternabeam meteor-assault solar-beam solar-blade sky-attack skull-bash razor-wind freeze-shock
  ice-burn geomancy meteor-beam electro-shot fly dig dive bounce phantom-force shadow-force sky-drop dream-eater focus-punch last-resort future-sight
  doom-desire fake-out first-impression belch synchronoise snore struggle spit-up beak-blast shell-trap sucker-punch thunderclap upper-hand burn-up
  double-shock hyperspace-fury false-swipe hold-back rage uproar outrage petal-dance thrash bide feint natural-gift fling hidden-power`.split(/\s+/),
);
const englishOf = Object.fromEntries(moveNames.filter((row) => row.local_language_id === "9").map((row) => [row.move_id, row.name]));
const metaOf = Object.fromEntries(meta.map((row) => [row.move_id, row]));
const contact = new Set(flags.filter((row) => row.move_flag_id === "1").map((row) => row.move_id));
const attacks = new Map();
for (const move of moves) {
  if (!Number(move.power) || UNFIT.has(move.identifier) || !englishOf[move.id] || Number(move.id) > 10000) continue;
  // What a move that strikes several times comes to.
  const hits = (Number(metaOf[move.id]?.min_hits || 1) + Number(metaOf[move.id]?.max_hits || 1)) / 2;
  attacks.set(move.id, {
    name: englishOf[move.id],
    type: typeOf[move.type_id],
    power: Math.round(Number(move.power) * hits),
    accuracy: Number(move.accuracy) || 100,
    special: move.damage_class_id === "3",
    contact: contact.has(move.id),
  });
}

const pad = (id) => String(id).padStart(4, "0");
const known = Object.fromEntries(species.map(({ id }) => [id, { types: [], stats: [], games: new Set(), itself: new Map(), taught: new Map(), next: [] }]));
for (const { pokemon_id: id, type_id, slot } of pokemonTypes) if (known[id]) known[id].types[slot - 1] = typeOf[type_id];
for (const { pokemon_id: id, stat_id, base_stat } of stats) if (known[id]) known[id].stats[stat_id - 1] = Number(base_stat);
for (const { id, evolves_from_species_id: from } of species) if (from) known[from].next.push(pad(id));
for (const { pokemon_id: id, version_group_id: game, move_id: move, pokemon_move_method_id: method } of learned) {
  if (!known[id]) continue;
  known[id].games.add(game);
  if (!attacks.has(move)) continue;
  const list = method === "1" ? known[id].itself : known[id].taught;
  if (!list.has(move)) list.set(move, new Set());
  list.get(move).add(game);
}

/** Its best attack of each of its own types, then of other types. The moves it knows from most games count for more, because those are the ones people know it by. */
function pick({ types, stats: [, attack, , special], games, itself, taught }) {
  const worth = (id, list) => {
    const move = attacks.get(id);
    const damage = move.power * (move.accuracy / 100) * (types.includes(move.type) ? 1.5 : 1) * (move.special ? special : attack);
    return Math.sqrt(damage) * (list.get(id).size / games.size);
  };
  const best = (list) => [...list.keys()].sort((a, b) => worth(b, list) - worth(a, list) || a - b);
  const own = best(itself);
  const chosen = [];
  const take = (ids, fits) => {
    const id = ids.find((x) => !chosen.includes(x) && fits(attacks.get(x)));
    if (id && chosen.length < 4) chosen.push(id);
    return Boolean(id);
  };
  const fresh = (move) => !chosen.some((id) => attacks.get(id).type === move.type);
  const lessons = best(taught);
  for (const type of types) take(own, (move) => move.type === type) || take(lessons, (move) => move.type === type);
  while (chosen.length < 4 && take(own, fresh));
  while (chosen.length < 4 && take(own, () => true));
  while (chosen.length < 2 && take(lessons, fresh));
  return chosen;
}

const used = new Set();
const lines = [];
for (const [id, one] of Object.entries(known).sort(([a], [b]) => a - b)) {
  const chosen = pick(one).map(Number);
  chosen.forEach((move) => used.add(move));
  const entry = { types: one.types, stats: one.stats, moves: chosen, ...(one.next.length && { next: one.next }) };
  lines.push(`"${pad(id)}":${JSON.stringify(entry)}`);
}
const moveLines = [...used]
  .sort((a, b) => a - b)
  .map((id) => `"${id}":${JSON.stringify(attacks.get(String(id)))}`);
fs.writeFileSync(OUT, `{"chart":${JSON.stringify(chart)},\n"moves":{\n${moveLines.join(",\n")}\n},\n"pokemon":{\n${lines.join(",\n")}\n}}\n`);
console.log(`${lines.length} Pokémon, ${used.size} moves, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
