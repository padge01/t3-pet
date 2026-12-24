import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { FILES, INSTALLED, VERSION, download, latest, mayTry, newer, seal, unseal } from "../backend/update.mjs";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const key = publicKey.export({ format: "der", type: "spki" }).toString("base64");
const program = Buffer.from("a new pet");
const feed = { version: "9.0.0", files: { "pet.zip": { size: program.length, sha256: createHash("sha256").update(program).digest("hex") } } };

test("versions are compared as numbers", () => {
  for (const [a, b] of [["1.3.1", "1.3.0"], ["1.10.0", "1.9.9"], ["2.0.0", "1.99.99"]]) {
    assert.ok(newer(a, b));
    assert.ok(!newer(b, a));
  }
  assert.ok(!newer("1.3.1", "1.3.1"));
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
});

test("only a release signed with the right key counts", () => {
  const text = seal(feed, privateKey);
  assert.deepEqual(unseal(text, key), feed);
  assert.throws(() => unseal(text), /not signed/); // by someone else
  assert.throws(() => unseal(text.replace("9.0.0", "9.0.1"), key), /not signed/);
  assert.throws(() => unseal(seal({ ...feed, version: "../../evil/1.0.0" }, privateKey), key), /no version/);
});

test("a file is only kept when it is exactly the one that was signed for", async (t) => {
  let body = program;
  const server = http.createServer((request, response) => {
    if (request.url === "/latest/download/update.json") return response.end(seal(feed, privateKey));
    if (request.url === "/download/v9.0.0/pet.zip") return response.end(body);
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pet-update-"));
  t.after(() => (server.close(), fs.rmSync(folder, { recursive: true })));
  const place = `http://127.0.0.1:${server.address().port}`;
  const file = path.join(folder, "pet.zip");

  const found = await latest(place, key);
  await download(found, "pet.zip", file, place);
  assert.deepEqual(fs.readFileSync(file), program);
  fs.rmSync(file);
  for (const wrong of ["a bad pet", "a new", "a new pet and more"]) {
    body = Buffer.from(wrong);
    await assert.rejects(download(found, "pet.zip", file, place), /one piece/);
    assert.deepEqual(fs.readdirSync(folder), []);
  }
  await assert.rejects(download(found, "other.zip", file, place), /not available/);
  await assert.rejects(latest(`${place}/nowhere`, key), /404/);
});

test("an update that keeps failing is left alone after a while", () => {
  const hour = 3600 * 1000;
  assert.ok(mayTry("2.0.0", 0, {}));
  assert.ok(!mayTry("2.0.0", hour, { version: "2.0.0", tries: 1, at: 0 }));
  assert.ok(mayTry("2.0.0", 7 * hour, { version: "2.0.0", tries: 1, at: 0 }));
  assert.ok(!mayTry("2.0.0", 700 * hour, { version: "2.0.0", tries: 5, at: 0 }));
  assert.ok(mayTry("2.0.1", hour, { version: "2.0.0", tries: 5, at: 0 }));
});

test("a clone never replaces itself", () => {
  assert.equal(INSTALLED, false);
  assert.ok(FILES[`${process.platform}-${process.arch}`]);
});
