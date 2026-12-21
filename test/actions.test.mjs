import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { canHandOff } from "../backend/actions.mjs";

test("a link is only handed over while the running app's socket is really there", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pet-"));
  const socket = path.join(dir, "s");
  const profile = path.join(dir, "profile");
  fs.mkdirSync(profile);
  assert.equal(canHandOff(profile), false, "no profile link");
  fs.symlinkSync(socket, path.join(profile, "SingletonSocket"));
  assert.equal(canHandOff(profile), false, "link to nothing");
  const server = net.createServer().listen(socket);
  await new Promise((resolve) => server.once("listening", resolve));
  assert.equal(canHandOff(profile), true, "live socket");
  fs.renameSync(socket, `${socket}.gone`);
  assert.equal(canHandOff(profile), false, "temp folder cleaned under the running app");
  await new Promise((resolve) => server.close(resolve));
  fs.writeFileSync(socket, "");
  assert.equal(canHandOff(profile), false, "leftover file nobody listens on");
  fs.rmSync(dir, { recursive: true });
});
