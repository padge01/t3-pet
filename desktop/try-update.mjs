// Installs the pet as an old version, offers it a newer one, and waits for it to change over by itself.
//   node desktop/try-update.mjs <the zip, or the .tar.gz on Linux>
// It replaces the T3 Pet of whoever runs it, so this is for test machines, or on Linux for a HOME of its own.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FILES, VERSION, seal } from "../backend/update.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const given = path.resolve(process.argv[2]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const config = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
const { program, pet, state, install } = {
  win32: () => {
    const app = path.join(process.env.LOCALAPPDATA, "Programs/T3 Pet");
    return { program: path.join(app, "t3-pet.exe"), pet: path.join(app, "pet"), state: path.join(process.env.LOCALAPPDATA, "T3 Pet"), install: ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "install-windows.ps1")] };
  },
  darwin: () => ({ program: "/Applications/T3 Pet.app/Contents/MacOS/t3-pet", pet: "/Applications/T3 Pet.app/Contents/Resources/pet", state: path.join(os.homedir(), "Library/Application Support/T3 Pet"), install: ["bash", path.join(here, "install-mac.sh")] }),
  linux: () => ({ program: path.join(os.homedir(), ".local/bin/t3-pet"), pet: path.join(config, "quickshell/t3-pet"), state: path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local/state"), "t3-pet"), install: ["bash", path.join(here, "../install.sh")] }),
}[process.platform]();
const version = () => {
  try {
    return fs.readFileSync(path.join(pet, "VERSION"), "utf8").trim();
  } catch {
    return ""; // just being swapped
  }
};
// Only a pet that is up answers. Outside Linux there is no question to ask, so it is told to keep its list open.
const isUp = () => spawnSync(program, [process.platform === "linux" ? "status" : "toggle"], { timeout: 15000 }).status === 0;

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const data = fs.readFileSync(given);
const name = FILES[`${process.platform}-${process.arch}`];
const files = { [name]: { size: data.length, sha256: createHash("sha256").update(data).digest("hex") } };
const asked = [];
const server = http.createServer((request, response) => {
  asked.push(request.url);
  if (request.url === "/latest/download/update.json") return response.end(seal({ version: VERSION, files }, privateKey));
  if (request.url === `/download/v${VERSION}/${name}`) return response.end(data);
  response.writeHead(404).end();
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

const change = (file, pairs) => {
  let text = fs.readFileSync(path.join(pet, file), "utf8");
  for (const [from, to] of pairs) {
    assert.match(text, from);
    text = text.replace(from, () => to);
  }
  fs.writeFileSync(path.join(pet, file), text);
};
try {
  if (process.platform !== "linux") spawnSync(program, ["stop"], { timeout: 15000 });
  execFileSync(install[0], install.slice(1), { stdio: "inherit", env: { ...process.env, T3_PET_ZIP: given, T3_PET_NO_START: "1", WAYLAND_DISPLAY: "" } });
  fs.rmSync(path.join(state, "update.json"), { force: true });
  // The same pet, but old, in a hurry, and with this test for a home.
  fs.writeFileSync(path.join(pet, "VERSION"), "0.0.1\n");
  change("backend/update.mjs", [
    [/const PLACE = "[^"]+"/, `const PLACE = "http://127.0.0.1:${server.address().port}"`],
    [/const KEY = "[^"]+"/, `const KEY = "${publicKey.export({ format: "der", type: "spki" }).toString("base64")}"`],
    [/const FIRST_LOOK = 60 \* 1000/, "const FIRST_LOOK = 2000"],
  ]);
  change("ui/PetState.qml", [[/interval: 60000/, "interval: 2000"]]);
  if (process.platform === "darwin") execFileSync("open", ["/Applications/T3 Pet.app"]);
  else if (process.platform === "win32") execFileSync("powershell", ["-NoProfile", "-Command", `Start-Process '${program}' -WorkingDirectory '${path.dirname(program)}'`]);
  else execFileSync(program, ["start"], { stdio: "inherit" });
  console.log("ok  an old version is running");

  const until = Date.now() + 90000;
  while (version() !== VERSION) {
    if (Date.now() > until) throw new Error(`It is still ${version() || "gone"}. It asked for: ${asked.join(" ") || "nothing"}`);
    await sleep(500);
  }
  assert.deepEqual(asked, ["/latest/download/update.json", "/latest/download/update.json", `/download/v${VERSION}/${name}`]);
  console.log("ok  it replaced itself");
  for (let tries = 0; !isUp(); tries++) {
    if (tries > 40) throw new Error("The new version was not opened.");
    await sleep(500);
  }
  console.log("ok  the new version is running");
} finally {
  for (const log of ["update-log.txt", "log.txt"]) if (fs.existsSync(path.join(state, log))) console.log(`--- ${log}\n${fs.readFileSync(path.join(state, log), "utf8")}`);
  spawnSync(program, ["stop"], { timeout: 15000 });
  server.close();
}
