#!/usr/bin/env node
// Prepares LuizMelo's "Pet Cats Pack" (CC0, https://luizmelo.itch.io/pet-cat-pack) for the pet.
//   node tools/import-cats.mjs "path/to/Pet Cats Pack"
// The result is kept in pets/, so this only needs running again if the pack changes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePng, encodePng } from "../backend/png.mjs";

const PACK = process.argv[2];
const OUT = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "pets");
const CATS = ["Ginger cat", "Black cat", "Siamese cat", "Sphynx cat", "Angora cat", "Tabby cat"];
const CELL = 50;
const FEET = [25, 32];

// Our name: the pack's name, milliseconds a frame, and the frame it rests on.
const CLIPS = {
  Idle: ["Idle", 130, 0],
  Walk: ["Walk", 90, 0],
  Run: ["Run", 65, 0],
  Meow: ["Meow", 150, 0],
  Lie: ["Laying", 110, 7],
  Itch: ["Itch", 110, 0],
  Loaf: ["Sleeping1", 1000, 0],
  Sleep: ["Sleeping2", 1000, 0],
  Sit: ["Sitting", 1000, 0],
  Lick: ["Licking 1", 140, 0],
  Wash: ["Licking 2", 140, 0],
  Stretch: ["Stretching", 110, 12],
  Float: ["Run", 110, 0], // paddling its legs while you carry it
};
const FRONT = ["Itch", "Sit", "Lick", "Wash"];

/** The black cat is nearly invisible on a dark desktop, so its darkest shades are raised a little. */
function lighten(image) {
  return encodePng(image.width, image.height, (x, y) => {
    const at = (y * image.width + x) * 4;
    const [r, g, b, a] = image.data.subarray(at, at + 4);
    return a && Math.max(r, g, b) < 90 ? [r + 34, g + 35, b + 42, a] : [r, g, b, a];
  });
}

function solid(image, frame, x, y) {
  return image.data[(y * image.width + frame * CELL + x) * 4 + 3] > 0;
}

/** Where the ears are, so bubbles rise from the head and not from the tail. Side views face right. */
function headOf(image, frame, front) {
  for (let y = 0; y < CELL; y++) {
    const xs = [];
    for (let x = front ? 0 : FEET[0] + 3; x < CELL; x++) if (solid(image, frame, x, y)) xs.push(x);
    if (xs.length) return [Math.round((xs[0] + xs.at(-1) + 1) / 2) - FEET[0], y - FEET[1]];
  }
  return [0, -14];
}

function boxOf(image, frame) {
  const box = { l: CELL, t: CELL, r: 0, b: 0 };
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      if (!solid(image, frame, x, y)) continue;
      box.l = Math.min(box.l, x);
      box.t = Math.min(box.t, y);
      box.r = Math.max(box.r, x + 1);
      box.b = Math.max(box.b, y + 1);
    }
  }
  return box;
}

const index = CATS.map((name, i) => {
  const id = `cat-${i + 1}`;
  const source = (clip) => path.join(PACK, `Cat-${i + 1}`, `Cat-${i + 1}-${clip}.png`);
  fs.mkdirSync(path.join(OUT, id), { recursive: true });
  const anims = {};
  let body = null;
  for (const [ours, [theirs, ms, resting]] of Object.entries(CLIPS)) {
    if (!fs.existsSync(source(theirs))) {
      console.log(`${name} has no ${theirs}`);
      continue;
    }
    const original = fs.readFileSync(source(theirs));
    const image = decodePng(original);
    const bytes = name === "Black cat" ? lighten(image) : original;
    const frames = image.width / CELL;
    const file = `${theirs.replace(/ /g, "")}.png`;
    fs.writeFileSync(path.join(OUT, id, file), bytes);
    anims[ours] = { file, w: image.width, h: image.height, fw: CELL, fh: CELL, dur: Array(frames).fill(ms), rows: 1, feet: [FEET], head: headOf(image, resting, FRONT.includes(ours)) };
    // Lying down moves the head a long way, so follow it.
    if (ours === "Lie") anims[ours].heads = Array.from({ length: frames }, (_, frame) => headOf(image, frame, false));
    if (ours === "Idle" || ours === "Sit") {
      const box = boxOf(image, 0);
      body = { l: Math.min(body?.l ?? 0, box.l - FEET[0]), t: Math.min(body?.t ?? 0, box.t - FEET[1]), r: Math.max(body?.r ?? 0, box.r - FEET[0]), b: 0 };
    }
    if (ours === "Sit" && i === 0) {
      const box = boxOf(image, 0);
      const scale = 7;
      const left = (128 - (box.r - box.l) * scale) >> 1;
      const top = (128 - (box.b - box.t) * scale) >> 1;
      fs.writeFileSync(path.join(OUT, "icon.png"), encodePng(128, 128, (x, y) => {
        const [sx, sy] = [Math.floor((x - left) / scale) + box.l, Math.floor((y - top) / scale) + box.t];
        if (sx < box.l || sx >= box.r || sy < box.t || sy >= box.b) return [0, 0, 0, 0];
        const at = (sy * image.width + sx) * 4;
        return image.data.subarray(at, at + 4);
      }));
    }
  }
  return { id, name, group: "Cats", kind: "cat", zoom: 1.5, faces: "right", body, anims };
});
fs.writeFileSync(path.join(OUT, "index.json"), `${JSON.stringify(index)}\n`);
fs.writeFileSync(path.join(OUT, "LICENSE.txt"), `The cats in this folder are from "Pet Cats Pack" by LuizMelo, https://luizmelo.itch.io/pet-cat-pack\nReleased under Creative Commons Zero (CC0): https://creativecommons.org/publicdomain/zero/1.0/\n`);
console.log(`${index.length} cats, ${Object.keys(index[0].anims).length} animations each`);
