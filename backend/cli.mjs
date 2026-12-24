#!/usr/bin/env node
// Entry point for everything the pet's interface asks of the system.
import fs from "node:fs";
import path from "node:path";
import { codeFrom, openCompanionFolder, changeThreads, focusT3, openThread, openUrl, threadLink } from "./actions.mjs";
import { Computers, Linked, addComputer, addKnown, changedAt, knownComputer, linkedComputers, removeComputer, shownRows } from "./computers.mjs";
import { readGif, standing } from "./gif.mjs";
import { CUSTOM_DIR, PREFS_PATH, T3_DB, T3_USERDATA, readJson, writeJsonAtomic } from "./paths.mjs";
import { addSprites } from "./sprites.mjs";
import { openDb, readRows, readState, summarise } from "./state.mjs";
import { Updates, prepare } from "./update.mjs";

const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

/** Prints the state now and again whenever it changes. One quiet process instead of a new one every two seconds. */
async function watch() {
  let db = null;
  let inode = 0;
  let version = -1;
  let last = "";
  let checked = 0;
  let here = [];
  let linked = [];
  let hidden = [];
  let prefsAt = -1;
  const computers = new Computers();
  const others = new Linked(codeFrom, () => (computers.dirty = true));
  const updates = new Updates(() => (computers.dirty = true));
  const tell = (value) => {
    const text = JSON.stringify(value);
    if (text !== last) process.stdout.write(`${text}\n`);
    last = text;
  };
  const tellAll = (now) => {
    computers.dirty = false;
    checked = now;
    tell({ ...summarise(shownRows([...here, ...computers.rows(now)], hidden), now), computers: computers.list(), linked, hidden, update: updates.state(now) });
  };
  const close = () => {
    try {
      db?.close();
    } catch {
      // Already closed.
    }
    db = null;
    version = -1;
  };
  process.stdout.on("error", () => process.exit(0));
  for (;;) {
    computers.refresh();
    updates.look(Date.now());
    if (changedAt(PREFS_PATH) !== prefsAt) {
      prefsAt = changedAt(PREFS_PATH);
      const now = readJson(PREFS_PATH, {})?.hidden || [];
      if (String(now) !== String(hidden)) computers.dirty = true;
      hidden = now;
    }
    try {
      const stat = fs.statSync(T3_DB);
      if (db && stat.ino !== inode) close();
      if (!db) {
        db = openDb(T3_DB);
        inode = stat.ino;
      }
      const now = Date.now();
      const next = db.prepare("PRAGMA data_version").get().data_version;
      // Snoozes end without a write, so look again every 20 seconds regardless.
      if (next !== version || now - checked > 20000) {
        here = readRows(db, now);
        version = next;
        computers.dirty = true;
      }
      if (computers.dirty) {
        linked = others.look(linkedComputers(db), now);
        tellAll(now);
      }
    } catch (error) {
      close();
      // A busy database is normal: keep the last good answer. Only a missing one is worth reporting.
      if (!fs.existsSync(T3_DB)) {
        here = [];
        linked = [];
        if (computers.connections.size) tellAll(Date.now());
        else tell({ ok: false, reason: "T3 Code has not run on this computer yet.", computers: [], linked, update: updates.state(Date.now()) });
      }
      if (process.env.T3_PET_DEBUG) console.error(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

/** Your own GIFs. They are scaled to stand about as tall as a battle sprite. */
function customCompanions() {
  const files = (fs.existsSync(CUSTOM_DIR) ? fs.readdirSync(CUSTOM_DIR).sort() : [])
    .filter((file) => /\.gif$/i.test(file))
    .map((file) => [`file:${file}`, file.replace(/\.gif$/i, "").replace(/[-_]+/g, " "), path.join(CUSTOM_DIR, file)]);
  return files.flatMap(([id, name, file]) => {
    try {
      const gif = readGif(fs.readFileSync(file));
      const scale = 40 / (gif.box.b - gif.box.t);
      return [{ id, name, battle: { file, smooth: scale < 1, ...standing(gif, scale) } }];
    } catch {
      return [];
    }
  });
}

const [command, ...args] = process.argv.slice(2);

async function main() {
  switch (command) {
    case "watch":
      return watch();
    case "state": {
      const db = openDb(T3_DB);
      print(readState(db));
      return db.close();
    }
    case "companions":
      return print(customCompanions());
    case "open":
      return openThread(args[0] || "");
    case "open-url":
      return openUrl(args[0] || "");
    case "folder":
      return openCompanionFolder();
    case "focus":
      return focusT3();
    case "link":
      return process.stdout.write(threadLink(args[0] || ""));
    case "act": {
      // act <action> <thread,thread> [argument]. Always answers with one line so the pet can show the reason.
      try {
        await changeThreads(args[0], args[1].split("\n").filter(Boolean), args[2]);
        return print({ ok: true });
      } catch (error) {
        return print({ ok: false, message: error.message });
      }
    }
    case "computer-add":
      try {
        const [link = "", which] = args;
        const known = which && knownComputer(which, fs.existsSync(T3_DB) ? linkedComputers(openDb(T3_DB)) : []);
        if (which && !known) throw new Error("T3 Code no longer knows that computer. Paste its whole link.");
        const { id, label } = await (link ? addComputer(link, known) : addKnown(known, codeFrom));
        return print({ ok: true, id, label });
      } catch (error) {
        return print({ ok: false, message: error.message });
      }
    case "computer-remove":
      return removeComputer(args[0] || "");
    case "update":
      try {
        return print({ ok: true, ...(await prepare()) });
      } catch (error) {
        return print({ ok: false, message: error.message });
      }
    case "save-prefs":
      return writeJsonAtomic(PREFS_PATH, { ...readJson(PREFS_PATH, {}), ...JSON.parse(args[0]) });
    case "add":
      return void (await addSprites(args, (line) => console.log(line)));
    case "where":
      return print({ database: T3_DB, userdata: T3_USERDATA, prefs: PREFS_PATH });
    default:
      console.error("Usage: cli.mjs watch|state|companions|open|open-url|folder|focus|link|act|computer-add|computer-remove|update|save-prefs|add");
      process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
