// Fetches Pokémon in two styles and prepares them for the pet:
//   Dungeon  sprite sheets from the PMD Sprite Repository, with a drawn animation for almost everything
//   Battle   the animated front sprites of Black and White, and fan-made ones for newer Pokémon
// The art belongs to others, so it is downloaded to this computer and never bundled.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { readGif, standing } from "./gif.mjs";
import { DATA_DIR, SPRITES_DIR, readJson, writeJsonAtomic } from "./paths.mjs";
import { decodePng, encodePng } from "./png.mjs";

const run = promisify(execFile);
const REPO = "https://github.com/PMDCollab/SpriteCollab.git";
const BATTLE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated";
const DEX_PATH = path.join(DATA_DIR, "dex.json");
const TICK_MS = 1000 / 60;

export const STARTERS = [
  ["Kanto", { 1: "Bulbasaur", 4: "Charmander", 7: "Squirtle", 25: "Pikachu", 133: "Eevee" }],
  ["Johto", { 152: "Chikorita", 155: "Cyndaquil", 158: "Totodile" }],
  ["Hoenn", { 252: "Treecko", 255: "Torchic", 258: "Mudkip" }],
  ["Sinnoh", { 387: "Turtwig", 390: "Chimchar", 393: "Piplup" }],
  ["Unova", { 495: "Snivy", 498: "Tepig", 501: "Oshawott" }],
  ["Kalos", { 650: "Chespin", 653: "Fennekin", 656: "Froakie" }],
  ["Alola", { 722: "Rowlet", 725: "Litten", 728: "Popplio" }],
  ["Galar", { 810: "Grookey", 813: "Scorbunny", 816: "Sobble" }],
  ["Paldea", { 906: "Sprigatito", 909: "Fuecoco", 912: "Quaxly" }],
];
export const STARTER_IDS = STARTERS.flatMap(([, set]) => Object.keys(set)).map((n) => n.padStart(4, "0"));

const ANIMS = [
  "Idle", "Walk", "Sleep", "Wake", "Laying", "Eat", "Nod", "Pose", "Hop", "Rotate", "Shoot", "Attack", "Strike", "Swing", "Charge",
  "DeepBreath", "Float", "LostBalance", "HitGround", "Pain", "Hurt", "Cringe", "Trip", "Faint", "Tumble", "Appeal", "Twirl", "Dance",
];

const tag = (xml, name) => new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`).exec(xml)?.[1];

export function parseAnimData(xml) {
  const anims = {};
  for (const [, block] of xml.matchAll(/<Anim>([\s\S]*?)<\/Anim>/g)) {
    const name = tag(block, "Name");
    if (!name) continue;
    const copyOf = tag(block, "CopyOf");
    anims[name] = copyOf
      ? { copyOf }
      : {
          fw: Number(tag(block, "FrameWidth")),
          fh: Number(tag(block, "FrameHeight")),
          dur: [...block.matchAll(/<Duration>\s*(\d+)/g)].map((m) => Math.round(Number(m[1]) * TICK_MS)),
        };
  }
  return anims;
}

/** The white dot in a shadow sheet marks where the character stands. Lining those up stops any jitter. */
function groundPoint(shadow, fw, fh, row) {
  for (let y = 0; shadow && y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const o = ((row * fh + y) * shadow.width + x) * 4;
      if (o + 3 < shadow.data.length && shadow.data[o] === 255 && shadow.data[o + 1] === 255 && shadow.data[o + 2] === 255 && shadow.data[o + 3] === 255) return [x, y];
    }
  }
  return [Math.floor(fw / 2), Math.floor(fh / 2) + 4];
}

function bodyBox(image, fw, fh, [ax, ay]) {
  let [l, t, r, b] = [fw, fh, 0, 0];
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      if (!image.data[(y * image.width + x) * 4 + 3]) continue;
      l = Math.min(l, x);
      t = Math.min(t, y);
      r = Math.max(r, x + 1);
      b = Math.max(b, y + 1);
    }
  }
  return { l: l - ax, t: t - ay, r: r - ax, b: b - ay };
}

function importDungeon(sourceDir, target) {
  if (!fs.existsSync(path.join(sourceDir, "AnimData.xml"))) return null;
  const defs = parseAnimData(fs.readFileSync(path.join(sourceDir, "AnimData.xml"), "utf8"));
  const anims = {};
  let body = null;
  for (const wanted of ANIMS) {
    let source = wanted;
    for (let hops = 0; defs[source]?.copyOf && hops < 5; hops++) source = defs[source].copyOf;
    const def = defs[source];
    const file = path.join(sourceDir, `${source}-Anim.png`);
    if (!def || !def.dur.length || !fs.existsSync(file)) continue;
    const image = decodePng(fs.readFileSync(file));
    const shadowFile = path.join(sourceDir, `${source}-Shadow.png`);
    const shadow = fs.existsSync(shadowFile) ? decodePng(fs.readFileSync(shadowFile)) : null;
    const rows = Math.max(1, Math.floor(image.height / def.fh));
    const feet = Array.from({ length: rows }, (_, row) => groundPoint(shadow, def.fw, def.fh, row));
    anims[wanted] = { file: `${source}.png`, w: image.width, h: image.height, fw: def.fw, fh: def.fh, dur: def.dur, rows, feet };
    fs.copyFileSync(file, path.join(target, `${source}.png`));
    if (wanted === "Idle") body = bodyBox(image, def.fw, def.fh, feet[0]);
  }
  if (!anims.Idle || !anims.Walk) return null;
  const credits = path.join(sourceDir, "credits.txt");
  if (fs.existsSync(credits)) fs.copyFileSync(credits, path.join(target, "credits.txt"));
  return { body, anims };
}

async function importBattle(id, target) {
  const response = await fetch(`${BATTLE}/${Number(id)}.gif`, { signal: AbortSignal.timeout(30000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`the battle sprite could not be downloaded (${response.status})`);
  const gif = Buffer.from(await response.arrayBuffer());
  fs.writeFileSync(path.join(target, "battle.gif"), gif);
  return { file: "battle.gif", ...standing(readGif(gif)) };
}

async function importOne(sourceDir, id, name, group) {
  // Prepared beside the old copy, so a failed download never costs you a Pokémon you already had.
  const target = path.join(SPRITES_DIR, id);
  const fresh = path.join(SPRITES_DIR, `.${id}.new`);
  const old = path.join(SPRITES_DIR, `.${id}.old`);
  fs.rmSync(fresh, { recursive: true, force: true });
  fs.mkdirSync(fresh, { recursive: true });
  try {
    const dungeon = importDungeon(sourceDir, fresh);
    const battle = await importBattle(id, fresh);
    if (!dungeon && !battle) throw new Error("nobody has animated it yet");
    writeJsonAtomic(path.join(fresh, "sheet.json"), { id, name, group, ...dungeon, ...(battle && { battle }) });
    // Moved aside first: Windows refuses to while the pet has a file in it open, and then nothing has been lost.
    if (fs.existsSync(target)) fs.renameSync(target, old);
    try {
      fs.renameSync(fresh, target);
    } catch (error) {
      if (fs.existsSync(old)) fs.renameSync(old, target);
      throw error;
    }
    return name;
  } finally {
    fs.rmSync(old, { recursive: true, force: true });
    fs.rmSync(fresh, { recursive: true, force: true });
  }
}

export function rebuildIndex() {
  const list = [];
  for (const entry of fs.existsSync(SPRITES_DIR) ? fs.readdirSync(SPRITES_DIR).sort() : []) {
    const sheet = readJson(path.join(SPRITES_DIR, entry, "sheet.json"));
    if (sheet) list.push(sheet);
  }
  writeJsonAtomic(path.join(SPRITES_DIR, "index.json"), list);
  return list;
}

/** The launcher icon is the first companion's portrait. */
function drawIcon(sheet) {
  if (!sheet) return;
  const { id, body, anims: { Idle } } = sheet;
  const image = decodePng(fs.readFileSync(path.join(SPRITES_DIR, id, Idle.file)));
  const [left, top] = [Idle.feet[0][0] + body.l, Idle.feet[0][1] + body.t];
  const [width, height] = [body.r - body.l, body.b - body.t];
  const scale = Math.floor(120 / Math.max(width, height));
  const [padX, padY] = [(128 - width * scale) >> 1, (128 - height * scale) >> 1];
  const icon = encodePng(128, 128, (x, y) => {
    const [sx, sy] = [Math.floor((x - padX) / scale), Math.floor((y - padY) / scale)];
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) return [0, 0, 0, 0];
    const at = ((top + sy) * image.width + left + sx) * 4;
    return image.data.subarray(at, at + 4);
  });
  fs.writeFileSync(path.join(DATA_DIR, "icon.png"), icon);
}

const starterName = (id) => STARTERS.flatMap(([, set]) => Object.entries(set)).find(([n]) => n.padStart(4, "0") === id)?.[1];
const starterGroup = (id) => STARTERS.find(([, set]) => Object.keys(set).some((n) => n.padStart(4, "0") === id))?.[0];

/** Every Pokémon's number and name, kept so the picker can offer them all. */
async function dexNames(git) {
  const known = readJson(DEX_PATH);
  if (known) return known;
  const tracker = JSON.parse((await git("show", "HEAD:tracker.json")).stdout);
  const dex = Object.entries(tracker)
    .filter(([id]) => /^\d{4}$/.test(id) && id !== "0000")
    .map(([id, { name }]) => [id, name.replace(/_/g, " ")])
    .sort(([a], [b]) => a.localeCompare(b));
  writeJsonAtomic(DEX_PATH, dex);
  return dex;
}

/** Adds Pokémon by number or name. With none given, adds every starter and refreshes what is already here. */
export async function addSprites(wanted, log = () => {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "t3-pet-sprites-"));
  const git = (...args) => run("git", ["-C", work, ...args], { maxBuffer: 64 * 1024 * 1024, timeout: 180000, windowsHide: true });
  try {
    log("Contacting the PMD Sprite Repository…");
    await run("git", ["clone", "-q", "--depth", "1", "--filter=blob:none", "--no-checkout", REPO, work], { timeout: 120000, windowsHide: true }).catch((error) => {
      throw error.code === "ENOENT" ? new Error("Downloading Pokémon needs Git. Install it from git-scm.com, then try again.") : error;
    });
    const dex = await dexNames(git);
    const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
    const names = new Map(dex);
    for (const id of STARTER_IDS) names.set(id, starterName(id));
    const here = (fs.existsSync(SPRITES_DIR) ? fs.readdirSync(SPRITES_DIR) : []).filter((id) => names.has(id));
    const ids = wanted.length
      ? wanted.map((w) => {
          const id = /^\d+$/.test(w) ? w.padStart(4, "0") : dex.find(([, name]) => plain(name) === plain(w))?.[0];
          if (!names.has(id)) throw new Error(`No Pokémon called "${w}".`);
          return id;
        })
      : [...new Set([...STARTER_IDS, ...here])];
    await git("sparse-checkout", "set", "--no-cone", ...ids.map((id) => `/sprite/${id}/*.*`));
    await git("checkout", "-q");
    const added = [];
    await Promise.all(
      ids.map(async (id) => {
        try {
          added.push(await importOne(path.join(work, "sprite", id), id, names.get(id), starterGroup(id) || "Added by you"));
        } catch (error) {
          log(`Skipped ${names.get(id)}: ${error.message}`);
        }
      }),
    );
    drawIcon(rebuildIndex().find((sheet) => sheet.anims));
    if (!added.length) throw new Error("Nothing could be added.");
    log(`Ready: ${added.join(", ")}`);
    return added;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
