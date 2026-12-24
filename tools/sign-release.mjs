#!/usr/bin/env node
// Installed pets only accept a release signed here. Put the three zips in a folder, then:
//   node tools/sign-release.mjs <folder>
// adds the Linux download and update.json. Upload everything in the folder to the release for this version.
import { execFileSync } from "node:child_process";
import { createHash, createPrivateKey } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FILES, VERSION, seal, unseal } from "../backend/update.mjs";

// Without this key nobody can update the pets that are out there. Keep a copy somewhere safe, never in the repository.
const KEY = process.env.T3_PET_RELEASE_KEY || path.join(os.homedir(), ".config/t3-pet-release/update-key.pem");
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();

const folder = path.resolve(process.argv[2] || "");
if (!process.argv[2] || !fs.existsSync(folder)) {
  console.error("Usage: node tools/sign-release.mjs <folder with the three zips>");
  process.exit(2);
}
if (git("status", "--porcelain")) throw new Error("Commit first: the Linux download is made from the last commit.");
git("archive", "--format=tar.gz", "-o", path.join(folder, FILES["linux-x64"]), "HEAD", ...["install.sh", "VERSION", "LICENSE", "shell.qml", "ui", "backend", "emotes", "icons", "pets", "bin"]);

const files = {};
for (const name of new Set(Object.values(FILES))) {
  const data = fs.readFileSync(path.join(folder, name));
  files[name] = { size: data.length, sha256: createHash("sha256").update(data).digest("hex") };
}
const text = seal({ version: VERSION, files }, createPrivateKey(fs.readFileSync(KEY)));
unseal(text); // Fails here, not on everyone's computer, when this is not the key the pets know.
fs.writeFileSync(path.join(folder, "update.json"), text);
console.log(`T3 Pet ${VERSION} is signed:`, files);
