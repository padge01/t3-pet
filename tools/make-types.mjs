#!/usr/bin/env node
// Writes backend/types.json: the first type of every Pokémon, from PokéAPI's data. It decides what they throw in a battle.
//   node tools/make-types.mjs
// The result is kept in the repository, so this only needs running again when there are new Pokémon.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv";
const OUT = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "backend/types.json");

async function table(name) {
  const response = await fetch(`${DATA}/${name}.csv`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const [head, ...rows] = (await response.text()).trim().split(/\r?\n/).map((line) => line.split(","));
  return rows.map((row) => Object.fromEntries(head.map((key, i) => [key, row[i]])));
}

const [species, pokemonTypes, typeNames] = await Promise.all(["pokemon_species", "pokemon_types", "types"].map(table));
const nameOf = Object.fromEntries(typeNames.map((type) => [type.id, type.identifier]));
const firstOf = Object.fromEntries(pokemonTypes.filter((row) => row.slot === "1").map((row) => [row.pokemon_id, nameOf[row.type_id]]));
const lines = species
  .map(({ id }) => [id.padStart(4, "0"), firstOf[id] ?? "normal"])
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([id, type]) => `${JSON.stringify(id)}: ${JSON.stringify(type)}`);
fs.writeFileSync(OUT, `{\n${lines.join(",\n")}\n}\n`);
