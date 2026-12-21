import assert from "node:assert/strict";
import { test } from "node:test";
import { readGif, standing } from "../backend/gif.mjs";

// 4x4 canvas, one frame at 1,1 of 2x3 pixels: indexes 1 1 / 0 1 / 1 1, where 0 is transparent.
const gif = (codes) => {
  let bits = 0n;
  let at = 0n;
  for (const code of codes) {
    bits |= BigInt(code) << at;
    at += 3n;
  }
  const data = [];
  for (let i = 0n; i < at; i += 8n) data.push(Number((bits >> i) & 255n));
  return Buffer.from([
    ...Buffer.from("GIF89a"), 4, 0, 4, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
    0x21, 0xf9, 4, 1, 0, 0, 0, 0,
    0x2c, 1, 0, 1, 0, 2, 0, 3, 0, 0,
    2, data.length, ...data, 0, 0x3b,
  ]);
};

test("finds the visible part of the first frame", () => {
  // Clear between pixels keeps every code three bits wide.
  const picture = readGif(gif([4, 1, 4, 1, 4, 0, 4, 1, 4, 1, 4, 1, 5]));
  assert.deepEqual(picture, { width: 4, height: 4, box: { l: 1, t: 1, r: 3, b: 4 } });
  assert.deepEqual(standing(picture, 2), { w: 8, h: 8, feet: [4, 8], body: { l: -2, t: -6, r: 2, b: 0 } });
});

test("transparent edges do not count", () => {
  const picture = readGif(gif([4, 0, 4, 0, 4, 0, 4, 1, 4, 0, 4, 0, 5]));
  assert.deepEqual(picture.box, { l: 2, t: 2, r: 3, b: 3 });
});

test("something that is not a GIF is refused", () => assert.throws(() => readGif(Buffer.from("hello world")), /Not a GIF/));
