#!/usr/bin/env node
// Draws the little thought bubbles and effects. Edit the text art, run this, and the PNGs are rebuilt.
import fs from "node:fs";
import path from "node:path";
import { encodePng } from "../backend/png.mjs";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "emotes");
const INK = {
  ".": [0, 0, 0, 0], "#": [24, 24, 32, 255], w: [255, 255, 255, 255], g: [196, 200, 212, 255], d: [110, 116, 134, 255],
  b: [58, 128, 246, 255], a: [245, 158, 11, 255], r: [236, 72, 72, 255], p: [244, 114, 182, 255], y: [253, 214, 74, 255],
  n: [34, 170, 94, 255], v: [129, 108, 246, 255], c: [125, 211, 252, 255], o: [180, 120, 60, 255],
};

// A bubble with its tail pointing down at the character's head. Icons are 11 by 8; words can be wider, by an odd number.
const bubble = (icon) => {
  const wide = Math.max(11, ...icon.map((line) => line.length));
  const half = (wide - 1) / 2;
  const [dots, line] = [".", "#"].map((c) => (n) => c.repeat(n));
  const blank = `#${"w".repeat(wide + 2)}#`;
  const rows = [`.${line(wide + 2)}.`, blank];
  for (const row of icon) rows.push(`#w${row.padEnd(wide, ".").replace(/\./g, "w")}w#`);
  rows.push(blank, `.${line(half)}www${line(half)}.`, `${dots(half + 1)}#w#${dots(half + 1)}`, `${dots(half + 2)}#${dots(half + 2)}`);
  return rows;
};

const BUBBLES = {
  dots: [
    ["", "", "", ".dd........", ".dd........", "", "", ""],
    ["", "", "", ".dd.dd.....", ".dd.dd.....", "", "", ""],
    ["", "", "", ".dd.dd.dd..", ".dd.dd.dd..", "", "", ""],
  ],
  command: [
    ["", ".n.........", "..n........", "...n.......", "..n........", ".n...ddddd.", "", ""],
    ["", ".n.........", "..n........", "...n.......", "..n........", ".n.........", "", ""],
  ],
  editing: [
    [".......rr..", "......ayr..", ".....aya...", "....aya....", "...aya.....", "...#a......", "", ".dd........"],
    [".......rr..", "......ayr..", ".....aya...", "....aya....", "...aya.....", "...#a......", "", ".ddddd....."],
    [".......rr..", "......ayr..", ".....aya...", "....aya....", "...aya.....", "...#a......", "", ".ddddddddd."],
  ],
  searching: [
    ["...bbb.....", "..bcccb....", "..bcwcb....", "..bcccb....", "...bbbd....", "......dd...", ".......dd..", ""],
    ["....bbb....", "...bcccb...", "...bwccb...", "...bcccb...", "....bbbd...", ".......dd..", "........dd.", ""],
  ],
  writing: [
    ["", ".dddddd....", "", ".ddd.......", "", "", "", ""],
    ["", ".dddddd....", "", ".dddddddd..", "", ".dd........", "", ""],
    ["", ".dddddd....", "", ".dddddddd..", "", ".ddddd.....", "", ""],
  ],
  waiting: [
    ["..#######..", "...ayyya...", "....aya....", ".....a.....", "....a.a....", "...a...a...", "..#######..", ""],
    ["..#######..", "...a...a...", "....aya....", ".....y.....", "....aya....", "...ayyya...", "..#######..", ""],
  ],
  delegating: [
    [".....v.....", ".....v.....", "...vvvvv...", "...v...v...", "..vvv.vvv..", "..vvv.vvv..", "", ""],
    [".....v.....", ".....v.....", "...vvvvv...", "...v...v...", "..bbb.bbb..", "..bbb.bbb..", "", ""],
  ],
  question: [["...bbbbb...", "..bb...bb..", ".......bb..", ".....bbb...", ".....bb....", "", ".....bb....", ""]],
  alert: [["....aaa....", "....aaa....", "....aaa....", "....aaa....", ".....a.....", "", "....aaa....", ""]],
  failed: [["..rr...rr..", "...rr.rr...", "....rrr....", "....rrr....", "...rr.rr...", "..rr...rr..", "", ""]],
  limited: [["", "r...r.r...r.r.rrr", "r...r.rr.rr.r..r.", "r...r.r.r.r.r..r.", "r...r.r...r.r..r.", "rrr.r.r...r.r..r.", "", ""]],
  plan: [["..ddddddd..", "..d.....d..", "..dnn.d.d..", "..d.....d..", "..dnn.d.d..", "..d.....d..", "..ddddddd..", ""]],
  done: [["", ".........nn", "........nn.", ".nn....nn..", "..nn..nn...", "...nnnn....", "....nn.....", ""]],
  heart: [
    ["", "..pp...pp..", ".pppp.pppp.", ".ppppppppp.", "..ppppppp..", "...ppppp...", "....ppp....", ".....p....."],
    ["", "", "...pp.pp...", "..ppppppp..", "...ppppp...", "....ppp....", ".....p.....", ""],
  ],
  music: [["....bbbbbb.", "....bbbbbb.", "....b....b.", "....b....b.", "..bbb..bbb.", "..bbb..bbb.", "", ""], ["", "....bbbbbb.", "....bbbbbb.", "....b....b.", "....b....b.", "..bbb..bbb.", "..bbb..bbb.", ""]],
};

const outline = (rows) => {
  const at = (x, y) => rows[y]?.[x] ?? ".";
  return rows.map((row, y) => [...row].map((c, x) => (c !== "." ? c : [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !".#".includes(at(x + dx, y + dy))) ? "#" : ".")).join(""));
};
const FREE = {
  // Sleep: a Z that drifts up and grows.
  sleep: [
    [".................", ".................", ".................", ".................", ".................", ".................", ".................", ".................", ".................", "..www............", "....w............", "...w.............", "..www............", "................."],
    [".................", ".................", ".................", ".................", ".......wwww......", "..........w......", ".........w.......", "........w........", ".......wwww......", "..www............", "....w............", "...w.............", "..www............", "................."],
    ["...........wwwww.", "...............w.", "..............w..", ".............w...", ".......wwww.w....", "..........wwwwww.", ".........w.......", "........w........", ".......wwww......", ".................", ".................", ".................", ".................", "................."],
  ].map(outline),
  // Celebration: sparkles either side of the head.
  sparkle: [
    ["...................", "...y...............", "..yyy..............", "...y...........y...", "..............yyy..", "...............y...", "...................", "..................."],
    ["...y...............", "...y...............", ".yywyy.........y...", "...y...........y...", "...y.........yywyy.", "...............y...", "...............y...", "..................."],
    ["...................", "...............y...", "..............yyy..", "...y...........y...", "..yyy..............", "...y...............", "...................", "..................."],
  ],
};

fs.mkdirSync(OUT, { recursive: true });
const index = {};
const all = { ...Object.fromEntries(Object.entries(BUBBLES).map(([k, f]) => [k, f.map(bubble)])), ...FREE };
for (const [name, frames] of Object.entries(all)) {
  const fw = Math.max(...frames.flat().map((row) => row.length));
  const fh = frames[0].length;
  fs.writeFileSync(path.join(OUT, `${name}.png`), encodePng(fw * frames.length, fh, (x, y) => INK[frames[Math.floor(x / fw)][y]?.[x % fw] ?? "."] || INK["."]));
  index[name] = { fw, fh, frames: frames.length, bubble: name in BUBBLES };
}
fs.writeFileSync(path.join(OUT, "index.json"), `${JSON.stringify(index)}\n`);
