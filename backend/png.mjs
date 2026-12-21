// Just enough PNG for sprite sheets, so the pet needs no image library.
import zlib from "node:zlib";

/** Reads the PNG kinds the repository uses into RGBA bytes. */
export function decodePng(buffer) {
  let at = 8;
  let width = 0, height = 0, depth = 0, type = 0, palette = null, alpha = null;
  const data = [];
  while (at < buffer.length) {
    const size = buffer.readUInt32BE(at);
    const name = buffer.toString("latin1", at + 4, at + 8);
    const body = buffer.subarray(at + 8, at + 8 + size);
    if (name === "IHDR") {
      [width, height, depth, type] = [body.readUInt32BE(0), body.readUInt32BE(4), body[8], body[9]];
      if (body[12] || depth === 16) throw new Error("Unsupported PNG");
    } else if (name === "PLTE") palette = body;
    else if (name === "tRNS") alpha = body;
    else if (name === "IDAT") data.push(body);
    at += size + 12;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  const raw = zlib.inflateSync(Buffer.concat(data));
  const bpp = Math.max(1, (channels * depth) >> 3);
  const stride = Math.ceil((width * channels * depth) / 8);
  const out = Buffer.alloc(width * height * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = (line[i] + add) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (type === 6) line.copy(out, o, x * 4, x * 4 + 4);
      else if (type === 2) {
        line.copy(out, o, x * 3, x * 3 + 3);
        out[o + 3] = 255;
      } else if (type === 4) {
        out.fill(line[x * 2], o, o + 3);
        out[o + 3] = line[x * 2 + 1];
      } else {
        const value = (line[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1);
        if (type === 3) {
          palette.copy(out, o, value * 3, value * 3 + 3);
          out[o + 3] = alpha && value < alpha.length ? alpha[value] : 255;
        } else {
          out.fill(Math.round((value * 255) / ((1 << depth) - 1)), o, o + 3);
          out[o + 3] = 255;
        }
      }
    }
    prev = line;
  }
  return { width, height, data: out };
}

function crc(buffer) {
  let c = ~0;
  for (const byte of buffer) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(name, body) {
  const data = Buffer.concat([Buffer.from(name, "latin1"), body]);
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  data.copy(out, 4);
  out.writeUInt32BE(crc(data), body.length + 8);
  return out;
}

/** Writes RGBA pixels; `pixel(x, y)` returns [r, g, b, a]. */
export function encodePng(width, height, pixel) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
