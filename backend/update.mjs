// Keeps the pet up to date by itself. Nothing is installed unless it was signed with the release key,
// which is not on GitHub: someone who gets into the repository still cannot put a program on your computer.
import { execFileSync } from "node:child_process";
import { createHash, createPublicKey, sign, verify } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { APP_DIR, CONFIG_HOME, STATE_DIR, findOnPath, readJson, writeJsonAtomic } from "./paths.mjs";

const PLACE = "https://github.com/padge01/t3-pet/releases";
const KEY = "MCowBQYDK2VwAyEAq7Z+xLw3QT+EW78ExBhUGtpSb+q1ontvm6Z7Wi3/O3U=";
const FIRST_LOOK = 60 * 1000;
const EVERY = 6 * 3600 * 1000;
const AFTER_FAILURE = 1800 * 1000;
const TRIES = 5;

const WORK = path.join(STATE_DIR, "update");
const TRIED = path.join(STATE_DIR, "update.json");
const LOG = path.join(STATE_DIR, "update-log.txt");

export const VERSION = fs.readFileSync(path.join(APP_DIR, "VERSION"), "utf8").trim();
export const FILES = { "linux-x64": "T3-Pet-linux.tar.gz", "linux-arm64": "T3-Pet-linux.tar.gz", "darwin-arm64": "T3-Pet-mac-arm64.zip", "darwin-x64": "T3-Pet-mac-x64.zip", "win32-x64": "T3-Pet-windows.zip", "win32-arm64": "T3-Pet-windows.zip" };
const FILE = FILES[`${process.platform}-${process.arch}`];

/** Only a copy the install script put in its place: never a clone someone works in, or an app opened from Downloads. */
export const INSTALLED = (() => {
  try {
    let place = path.join(CONFIG_HOME, "quickshell/t3-pet");
    if (process.platform === "win32") place = path.join(process.env.LOCALAPPDATA, "Programs/T3 Pet/pet");
    if (process.platform === "darwin") {
      let apps = "/Applications";
      try {
        fs.accessSync(apps, fs.constants.W_OK);
      } catch {
        apps = path.join(os.homedir(), "Applications");
      }
      place = path.join(apps, "T3 Pet.app/Contents/Resources/pet");
    }
    return Boolean(FILE) && !fs.lstatSync(place).isSymbolicLink() && fs.realpathSync(place) === fs.realpathSync(APP_DIR) && !fs.existsSync(path.join(APP_DIR, ".git"));
  } catch {
    return false;
  }
})();

export function newer(a, b) {
  const [x, y] = [a, b].map((version) => version.split(".").map(Number));
  const at = x.findIndex((part, i) => part !== y[i]);
  return at >= 0 && x[at] > y[at];
}

export function seal(feed, privateKey) {
  const signed = JSON.stringify(feed);
  return JSON.stringify({ signed, signature: sign(null, Buffer.from(signed), privateKey).toString("base64") });
}

/** What a release holds, once it is certain who wrote it: { version, files: { name: { size, sha256 } } }. */
export function unseal(text, key = KEY) {
  const { signed, signature } = JSON.parse(text);
  const publicKey = createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" });
  if (!verify(null, Buffer.from(signed), publicKey, Buffer.from(signature, "base64"))) throw new Error("The update is not signed by T3 Pet, so it was not installed.");
  const feed = JSON.parse(signed);
  if (!/^\d+\.\d+\.\d+$/.test(feed.version)) throw new Error("The update has no version.");
  return feed;
}

const get = async (url, ms) => {
  const answer = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!answer.ok) throw new Error(`The update could not be downloaded (${answer.status}).`);
  return answer;
};

export const latest = async (place = PLACE, key = KEY) => unseal(await (await get(`${place}/latest/download/update.json`, 20000)).text(), key);

/** Downloads one file of a release, and keeps it only if it is exactly the file that was signed for. */
export async function download(feed, name, to, place = PLACE) {
  const { size, sha256 } = feed.files[name] || {};
  if (!sha256) throw new Error(`Version ${feed.version} is not available for this computer.`);
  const hash = createHash("sha256");
  const part = `${to}.part`;
  const file = fs.openSync(part, "w");
  let got = 0;
  try {
    for await (const chunk of (await get(`${place}/download/v${feed.version}/${name}`, 600000)).body) {
      got += chunk.length;
      if (got > size) break;
      hash.update(chunk);
      fs.writeSync(file, chunk);
    }
  } finally {
    fs.closeSync(file);
  }
  if (got !== size || hash.digest("hex") !== sha256) {
    fs.rmSync(part);
    throw new Error("The update did not arrive in one piece, so it was not installed.");
  }
  fs.renameSync(part, to);
}

/** The install script, as a command that outlives the pet: it closes the pet, swaps it and opens the new one. */
function installer(file) {
  if (process.platform === "win32") {
    const script = path.join(WORK, "install.ps1");
    fs.copyFileSync(path.join(APP_DIR, "install-windows.ps1"), script);
    const quote = (text) => `'${text.replaceAll("'", "''")}'`;
    // Windows refuses to move a folder that any program was started in.
    const run = `[Environment]::CurrentDirectory = $env:SystemRoot; $env:T3_PET_ZIP = ${quote(file)}; try { & ${quote(script)} *> ${quote(LOG)} } catch { $_ | Out-File -Append ${quote(LOG)} }`;
    return [path.join(process.env.SystemRoot || "C:\\Windows", "System32/WindowsPowerShell/v1.0/powershell.exe"), "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", run];
  }
  if (process.platform === "darwin") {
    const script = path.join(WORK, "install.sh");
    fs.copyFileSync(path.join(APP_DIR, "install-mac.sh"), script);
    return ["/bin/bash", "-c", 'T3_PET_ZIP="$1" T3_PET_UPDATE=1 /bin/bash "$0" > "$2" 2>&1', script, file, LOG];
  }
  const fresh = path.join(WORK, "new");
  fs.mkdirSync(fresh);
  execFileSync("tar", ["-xzf", file, "-C", fresh]);
  const run = ["bash", "-c", 'bash "$0/install.sh" > "$1" 2>&1', fresh, LOG];
  // Stopping the pet's service ends everything it started, so the installer gets a place of its own.
  const scope = findOnPath("systemd-run") && fs.existsSync(path.join(process.env.XDG_RUNTIME_DIR || "/nowhere", "systemd/private"));
  return scope ? ["systemd-run", "--user", "--scope", "--collect", "--quiet", ...run] : ["setsid", "-f", ...run];
}

/** Gets the newest version ready, and answers with the command that installs it. */
export async function prepare() {
  if (!INSTALLED) throw new Error("This copy of T3 Pet was not put here by the install script, so it cannot update itself.");
  const feed = await latest();
  if (!newer(feed.version, VERSION)) throw new Error("This is the latest version.");
  const before = readJson(TRIED, {});
  writeJsonAtomic(TRIED, { version: feed.version, tries: (before.version === feed.version ? before.tries : 0) + 1, at: Date.now() });
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  const file = path.join(WORK, FILE);
  await download(feed, FILE, file);
  return { version: feed.version, run: installer(file) };
}

/** An update that keeps failing is left for you to start, instead of closing the pet over and over. */
export function mayTry(version, now, tried = readJson(TRIED, {})) {
  return tried.version !== version || (tried.tries < TRIES && now - tried.at > EVERY);
}

/** Looks for a new version a few times a day. */
export class Updates {
  version = "";
  next = Date.now() + FIRST_LOOK;

  constructor(changed) {
    this.changed = changed;
  }

  look(now) {
    if (!INSTALLED || now < this.next) return;
    this.next = now + EVERY;
    if (!this.version) fs.rmSync(WORK, { recursive: true, force: true });
    latest().then(
      ({ version }) => {
        this.version = newer(version, VERSION) ? version : "";
        this.changed();
      },
      () => (this.next = now + AFTER_FAILURE),
    );
  }

  /** null when this copy cannot update itself. */
  state(now) {
    return INSTALLED ? { version: this.version, auto: Boolean(this.version) && mayTry(this.version, now) } : null;
  }
}
