import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { canHandOff, opener, winCmdInvocation } from "../backend/actions.mjs";
import { exeIn } from "../backend/paths.mjs";

test("a link is only handed over while the running app's socket is really there", { skip: process.platform !== "linux" }, async () => {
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

test("each system opens links its own way", () => {
  const link = "t3code://threads/env/thread";
  assert.deepEqual(opener(link, "linux"), ["xdg-open", [link]]);
  assert.deepEqual(opener(link, "darwin"), ["open", [link]]);
  assert.deepEqual(opener(link, "win32"), ["rundll32.exe", ["url.dll,FileProtocolHandler", link]]);
});

test("T3's Windows command file says where the app is", () => {
  const file = [
    "@echo off",
    'set "T3CODE_CLI_PATH=C:\\Users\\me\\.t3\\bin\\t3.cmd"',
    'if exist "C:\\Program Files (x86)\\T3 Code\\T3 Code.exe" goto run',
    '"C:\\Program Files (x86)\\T3 Code\\T3 Code.exe" "C:\\Program Files (x86)\\T3 Code\\resources\\app.asar" %*',
  ].join("\r\n");
  assert.equal(exeIn(file), "C:\\Program Files (x86)\\T3 Code\\T3 Code.exe");
  assert.equal(exeIn("@echo off"), "");
});

test("Windows .cmd invocation quotes paths/args safely and rejects shell-breaking chars", () => {
  assert.deepEqual(
    winCmdInvocation("C:\\Users\\Jane & Joe\\.t3\\bin\\t3.cmd", ["auth", "session", "issue", "--label", "T3 Pet"], "cmd.exe"),
    ["cmd.exe", ["/d", "/s", "/c", '""C:\\Users\\Jane & Joe\\.t3\\bin\\t3.cmd" "auth" "session" "issue" "--label" "T3 Pet""']],
  );
  for (const bad of ['bad"arg', "line1\nline2", "has%PATH%", "nul\0byte"]) {
    assert.throws(() => winCmdInvocation("C:\\t3.cmd", [bad], "cmd.exe"), /unsafe characters/i);
  }
});
