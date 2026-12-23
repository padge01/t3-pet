// Every path the pet uses, in one place. Nothing here is specific to one machine or user.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const env = process.env;
const home = os.homedir();
const xdg = (name, fallback) => (env[name] && path.isAbsolute(env[name]) ? env[name] : path.join(home, fallback));

export const APP_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const CONFIG_HOME = xdg("XDG_CONFIG_HOME", ".config");
// The Mac and Windows app says where its folders are.
export const DATA_DIR = env.T3_PET_DATA || path.join(xdg("XDG_DATA_HOME", ".local/share"), "t3-pet");
export const STATE_DIR = env.T3_PET_STATE || path.join(xdg("XDG_STATE_HOME", ".local/state"), "t3-pet");
export const SPRITES_DIR = path.join(DATA_DIR, "sprites");
export const CUSTOM_DIR = path.join(DATA_DIR, "companions");
export const PREFS_PATH = path.join(STATE_DIR, "prefs.json");
/** One file for each other computer whose threads you see. They hold keys. */
export const COMPUTERS_DIR = path.join(STATE_DIR, "computers");
export const REMOVED_PATH = path.join(STATE_DIR, "removed-computers.json");
export const SEEN_PATH = path.join(STATE_DIR, "seen.json");

export const T3_HOME = env.T3CODE_HOME && path.isAbsolute(env.T3CODE_HOME) ? env.T3CODE_HOME : path.join(home, ".t3");
export const T3_USERDATA = path.join(T3_HOME, "userdata");
export const T3_DB = path.join(T3_USERDATA, "statev2.sqlite");

export function findOnPath(name) {
  for (const dir of (env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    const file = path.join(dir, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return file;
    } catch {
      // Keep looking.
    }
  }
  return "";
}

export function firstExisting(candidates) {
  return candidates.find((file) => file && fs.existsSync(file)) || "";
}

/** T3's own command line, which the app writes to ~/.t3/bin. */
export const t3Cli = () => firstExisting([path.join(T3_HOME, "bin", process.platform === "win32" ? "t3.cmd" : "t3"), findOnPath("t3")]);

/** The app's place on Windows, which its command line file mentions. */
export const exeIn = (text) => /"([^"\r\n]+\.exe)"/i.exec(text)?.[1] || "";

/** The desktop app, which owns the t3code:// links. */
export const t3App = () => {
  if (process.platform === "win32") return firstExisting([exeIn(readText(t3Cli()))]);
  return firstExisting([findOnPath("t3code"), "/opt/t3code-bin/t3code", "/usr/bin/t3code", path.join(home, ".local/bin/t3code")]);
};

function readText(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

export function writeJsonAtomic(file, value, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true, ...(mode ? { mode: 0o700 } : {}) });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}
