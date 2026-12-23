// Starts a --testing build with made-up threads, uses it the way a person would, and takes pictures.
//   node desktop/try.mjs mac-arm64|mac-x64|windows [program]
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { fakeComputer } from "./fake-computer.mjs";
import { fakeT3 } from "./fake-t3.mjs";

const run = promisify(execFile);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const work = path.join(path.dirname(fileURLToPath(import.meta.url)), ".build");
const pictures = path.join(work, "pictures");
const [target, given] = process.argv.slice(2);
const program = given || path.join(work, "out-testing", target === "windows" ? "T3 Pet/t3-pet.exe" : "T3 Pet.app/Contents/MacOS/t3-pet");

// A T3 of its own, in a folder with a space: one thread that needs you, one finished, one working with a helper.
const home = fs.mkdtempSync(path.join(os.tmpdir(), "t3 pet-"));
const state = path.join(home, "pet");
fs.mkdirSync(path.join(home, "userdata"));
fs.mkdirSync(state);
fs.writeFileSync(path.join(home, "userdata/environment-id"), "env");
fs.writeFileSync(path.join(state, "prefs.json"), JSON.stringify({ wander: false, announce: false, footX: 600, footY: 500 }));
const P = "orchestration_v2_projection_";
const db = new DatabaseSync(path.join(home, "userdata/statev2.sqlite"));
db.exec(`PRAGMA journal_mode = WAL;
  CREATE TABLE ${P}threads (thread_id, project_id, title, default_provider, active_provider_thread_id, updated_at, archived_at, deleted_at, payload_json);
  CREATE TABLE ${P}runs (run_id, thread_id, ordinal, provider, provider_thread_id, status, requested_at, completed_at);
  CREATE TABLE ${P}runtime_requests (thread_id, kind, status, created_at);
  CREATE TABLE ${P}turn_items (run_id, type, status, ordinal, payload_json);
  CREATE TABLE ${P}subagents (subagent_id, thread_id, child_thread_id, provider, status, started_at, payload_json);
  CREATE TABLE ${P}plans (run_id, kind, status);
  CREATE TABLE ${P}provider_threads (provider_thread_id, payload_json);
  CREATE TABLE peer_environment_links (environment_id, label, urls_json, access);`);
const barn = await fakeComputer();
db.prepare("INSERT INTO peer_environment_links VALUES (?, 'barn', ?, 'full-access')").run(barn.id, JSON.stringify([barn.url]));
const at = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
const thread = (id, title, status, completed, payload = {}) => {
  db.prepare(`INSERT INTO ${P}threads VALUES (?, 'p', ?, 'codex', ?, ?, NULL, NULL, ?)`).run(id, title, `pt-${id}`, at(-1), JSON.stringify({ lineage: {}, lastVisitedAt: at(-60), ...payload }));
  db.prepare(`INSERT INTO ${P}runs VALUES (?, ?, 1, 'codex', ?, ?, ?, ?)`).run(`r-${id}`, id, `pt-${id}`, status, at(-10), completed);
};
thread("done", "Tidy the README", "completed", at(-5));
thread("lead", "Fix the login loop", "running", null);
thread("helper", "Look for the cause", "running", null, { lineage: { relationshipToParent: "subagent", parentThreadId: "lead" } });
db.prepare(`INSERT INTO ${P}subagents VALUES ('s', 'lead', 'helper', 'codex', 'running', ?, '{}')`).run(at(-9));

const env = { ...process.env, T3CODE_HOME: home, T3_PET_DATA: state, T3_PET_STATE: state };
const ask = async (...command) => (await run(program, ["test", ...command.map(String)], { env, timeout: 15000 })).stdout.replaceAll("\r", "").trim();
const shot = async (name) => {
  const from = path.join(home, `${name}-0.png`);
  // A window that has just asked for the keyboard can be between two frames, with nothing to show.
  await until(`there is a picture: ${name}`, async () => (await ask("shot", path.join(home, name))) && fs.existsSync(from));
  fs.copyFileSync(from, path.join(pictures, `${name}.png`));
  return fs.readFileSync(from);
};
const clicks = async () => /clicks=(\w+)/.exec(await ask("windows"))?.[1];
const prefs = () => JSON.parse(fs.readFileSync(path.join(state, "prefs.json"), "utf8"));
/** Slower machines get the time they need, but not forever. */
async function until(what, check, seconds = 15) {
  for (let tries = 0; tries < seconds * 4; tries++) {
    if (await Promise.resolve().then(check).catch(() => false)) return console.log(`ok  ${what}`);
    await sleep(250);
  }
  throw new Error(`Never happened: ${what}`);
}

fs.rmSync(pictures, { recursive: true, force: true });
fs.mkdirSync(pictures, { recursive: true });
const t3 = await fakeT3(home);
const pet = spawn(program, [], { env: { ...env, ...t3?.env }, stdio: "ignore" });
const ended = new Promise((resolve) => pet.once("exit", resolve));
try {
  await until("the window opens", async () => (await ask("windows")).includes("visible=1"));
  console.log((await ask("windows")).replace(/^/gm, "    "));
  await until("the companion is there to point at", async () => (await ask("move", 600, 485)) === "sent" && (await clicks()) === "taken");
  await ask("move", 60, 60);
  await until("clicks elsewhere go to what is behind it", async () => (await clicks()) === "through" && (await ask("press", 60, 60)) === "falls through");

  const first = await shot("idle");
  await until("it moves by itself", async () => !(await shot("moving")).equals(first));

  if (t3) {
    // The badge that counts finished threads opens the first of them.
    await ask("press", 674, 410);
    await ask("release", 674, 410);
    await until("a click opens the thread in T3 Code", () => t3.opened() === "t3code://threads/env/done");
    await ask("press", 705, 485);
    await ask("release", 705, 485);
    await until("a click on a subagent opens its own thread", () => t3.opened() === "t3code://threads/env/helper");
    await ask("move", 60, 60);
  } else console.log("--  opening a thread was not tried");

  await ask("move", 600, 485);
  await sleep(1500);
  await shot("list");
  await ask("move", 60, 60);
  await sleep(800);
  await ask("press", 600, 485, "right");
  await ask("release", 600, 485, "right");
  await sleep(700);
  await shot("menu");
  await ask("press", 60, 60);
  await ask("release", 60, 60);
  await sleep(300);

  await ask("press", 600, 485);
  await ask("move", 500, 430);
  await ask("move", 300, 200);
  await shot("carried");
  await ask("release", 300, 200);
  await until("it stays where it is put down", () => Math.abs(prefs().footX - 300) < 30 && Math.abs(prefs().footY - 215) < 30);
  await sleep(1500);

  // Several settings in one go, then another computer. There is no T3 Code here to fetch a code, so it takes one: its name, its code, Add.
  await ask("press", 300, 200, "right");
  await ask("release", 300, 200, "right");
  await sleep(700);
  for (const [setting, y] of [["wander", 409], ["announce", 441], ["wander", 409]]) {
    const before = prefs()[setting];
    await ask("press", 340, y);
    await ask("release", 340, y);
    await until(`the menu stays open to change ${setting}`, () => prefs()[setting] === !before);
  }
  await ask("press", 340, 285);
  await ask("release", 340, 285);
  await sleep(500);
  await ask("press", 400, 269);
  await ask("release", 400, 269);
  await sleep(3000);
  await ask("type", barn.code);
  await sleep(500);
  await shot("code");
  // Between where the button is with two lines of text above it and with three.
  await ask("press", 660, 364);
  await ask("release", 660, 364);
  await until("a code is enough to follow another computer", () => barn.followed() && fs.existsSync(path.join(state, `computers/${barn.id}.json`)));
  await sleep(1500);
  await shot("computers");
  // This computer and the new one are the first two rows, each with a switch.
  for (const [who, y] of [[barn.id, 305], ["here", 269], ["here", 269], [barn.id, 305]]) {
    const before = (prefs().hidden ?? []).includes(who);
    await ask("press", 640, y);
    await ask("release", 640, y);
    await until(`a switch turns ${who === "here" ? "this" : "the other"} computer ${before ? "on" : "off"}`, () => prefs().hidden.includes(who) !== before);
    if (who === "here" && !before) await sleep(1500);
    if (who === "here" && !before) await shot("off");
  }
  await ask("press", 60, 60);
  await ask("release", 60, 60);
  await ask("move", 300, 200);
  await sleep(1500);
  await shot("both");
  await ask("move", 60, 60);
  await sleep(800);

  // Someone's first Pokémon: Companion, part of a name, a click.
  await ask("press", 300, 200, "right");
  await ask("release", 300, 200, "right");
  await sleep(700);
  await ask("press", 340, 253);
  await ask("release", 340, 253);
  await sleep(700);
  await shot("companions");
  await ask("type", "bulba");
  await sleep(500);
  await shot("search");
  // The window opens where the menu was, moved in from the edges of a small screen (see Picker.qml).
  const [, wide, high] = (await ask("windows")).match(/window on .* (\d+)x(\d+) /).map(Number);
  const result = [Math.max(8, Math.min(wide - 582, 305)) + 56, Math.max(8, Math.min(high - Math.min(high - 16, 620) - 8, 205)) + 105];
  await ask("press", ...result);
  await ask("release", ...result);
  await until("a Pokémon is downloaded and becomes the pet", () => prefs().companion === "0001" && fs.existsSync(path.join(state, "sprites/0001/sheet.json")), 90);
  await sleep(1500);
  await shot("pokemon");

  assert.match((await run(program, [], { env, timeout: 15000 }).catch((e) => e)).stdout ?? "", /already running/);
  console.log("ok  a second start leaves it alone");
  await run(program, ["stop"], { env, timeout: 15000 });
  assert.equal(await Promise.race([ended, sleep(8000).then(() => "still running")]), 0);
  console.log("ok  it stops when told to");
  const log = fs.readFileSync(path.join(state, "log.txt"), "utf8");
  assert.equal(log, "", "nothing went wrong along the way");
  console.log("ok  its log is empty");
} finally {
  pet.kill();
  t3?.remove();
  barn.remove();
  const log = path.join(state, "log.txt");
  if (fs.existsSync(log)) fs.copyFileSync(log, path.join(pictures, "log.txt"));
  db.close();
  await sleep(500);
  // Windows may still hold a file of a pet that was cut short; that must not hide what went wrong.
  try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { console.log(`--  ${e.message}`); }
}
