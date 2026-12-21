// Reads the first frame of a GIF, only to find where the character stands inside its canvas.

/** Returns { width, height, box: { l, t, r, b } } with the visible part of the first frame. */
export function readGif(buffer) {
  if (!/^GIF8[79]a/.test(buffer.toString("latin1", 0, 6))) throw new Error("Not a GIF");
  const width = buffer.readUInt16LE(6);
  const height = buffer.readUInt16LE(8);
  const tableSize = (flags) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let at = 13 + tableSize(buffer[10]);
  let clear = -1;
  while (at < buffer.length) {
    const kind = buffer[at++];
    if (kind === 0x21) {
      if (buffer[at++] === 0xf9 && buffer[at + 1] & 1) clear = buffer[at + 4];
      while (buffer[at]) at += buffer[at] + 1;
      at++;
    } else if (kind === 0x2c) {
      const [x, y, w, h] = [0, 2, 4, 6].map((o) => buffer.readUInt16LE(at + o));
      const flags = buffer[at + 8];
      at += 9 + tableSize(flags);
      const pixels = unpack(buffer, at, w * h);
      const rows = flags & 0x40 ? interlaced(h) : null;
      const box = { l: width, t: height, r: 0, b: 0 };
      for (let i = 0; i < pixels.length; i++) {
        if (pixels[i] === clear) continue;
        const px = x + (i % w);
        const line = Math.floor(i / w);
        const py = y + (rows ? rows[line] : line);
        box.l = Math.min(box.l, px);
        box.t = Math.min(box.t, py);
        box.r = Math.max(box.r, px + 1);
        box.b = Math.max(box.b, py + 1);
      }
      return { width, height, box: box.r > box.l ? box : { l: 0, t: 0, r: width, b: height } };
    } else break;
  }
  throw new Error("The GIF has no picture in it");
}

const interlaced = (h) => [[0, 8], [4, 8], [2, 4], [1, 2]].flatMap(([from, step]) => Array.from({ length: Math.ceil((h - from) / step) }, (_, i) => from + i * step));

/** GIF's LZW. */
function unpack(buffer, at, total) {
  const min = buffer[at++];
  const [CLEAR, END] = [1 << min, (1 << min) + 1];
  const out = new Uint8Array(total);
  const [prefix, suffix, stack] = [new Int16Array(4096), new Uint8Array(4096), new Uint8Array(4097)];
  let [bits, held, size, next, previous, first, n] = [0, 0, min + 1, END + 1, -1, 0, 0];
  for (let left = buffer[at++]; left && n < total; left = buffer[at++]) {
    for (; left > 0; left--) {
      bits |= buffer[at++] << held;
      held += 8;
      while (held >= size && n < total) {
        let code = bits & ((1 << size) - 1);
        bits >>= size;
        held -= size;
        if (code === CLEAR) {
          [size, next, previous] = [min + 1, END + 1, -1];
          continue;
        }
        if (code === END) return out;
        const seen = code;
        let depth = 0;
        if (code >= next) {
          stack[depth++] = first;
          code = previous;
        }
        while (code > END) {
          stack[depth++] = suffix[code];
          code = prefix[code];
        }
        first = code;
        stack[depth++] = first;
        while (depth && n < total) out[n++] = stack[--depth];
        if (previous >= 0 && next < 4096) {
          prefix[next] = previous;
          suffix[next++] = first;
          if (next === 1 << size && size < 12) size++;
        }
        previous = seen;
      }
    }
  }
  return out;
}

/** What the interface needs to draw a GIF standing on the ground, at `scale` units per pixel. */
export function standing({ width, height, box }, scale = 1) {
  const feet = [Math.round((box.l + box.r) / 2), box.b];
  return {
    w: width * scale,
    h: height * scale,
    feet: feet.map((v) => v * scale),
    body: { l: (box.l - feet[0]) * scale, t: (box.t - feet[1]) * scale, r: (box.r - feet[0]) * scale, b: 0 },
  };
}
