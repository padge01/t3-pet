#!/usr/bin/env node
// Writes backend/battle.json: the first type and the evolutions of every Pokémon, from PokéAPI's data.
//   node tools/make-battle-data.mjs
// The result is kept in the repository, so this only needs running again when there are new Pokémon.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv";
const OUT = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "backend/battle.json");

async function table(name) {
  const response = await fetch(`${DATA}/${name}.csv`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const [head, ...rows] = (await response.text()).trim().split(/\r?\n/).map((line) => line.split(","));
  return rows.map((row) => Object.fromEntries(head.map((key, i) => [key, row[i]])));
}

const pad = (id) => String(id).padStart(4, "0");
const [species, pokemonTypes, typeNames] = await Promise.all(["pokemon_species", "pokemon_types", "types"].map(table));
const types = Object.fromEntries(typeNames.map((type) => [type.id, type.identifier]));
const all = Object.fromEntries(species.map(({ id }) => [pad(id), { type: "normal" }]));
for (const { pokemon_id, type_id, slot } of pokemonTypes) {
  if (slot === "1" && all[pad(pokemon_id)]) all[pad(pokemon_id)].type = types[type_id];
}
for (const { id, evolves_from_species_id: from } of species) {
  if (from) (all[pad(from)].next ??= []).push(pad(id));
}
fs.writeFileSync(OUT, `{\n${Object.entries(all).map(([id, entry]) => `${JSON.stringify(id)}: ${JSON.stringify(entry)}`).join(",\n")}\n}\n`);
