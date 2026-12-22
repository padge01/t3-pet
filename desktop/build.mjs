#!/usr/bin/env node
// Builds the app for macOS or Windows. Needs Node, CMake and Ninja; the rest is downloaded into desktop/.build.
//   node desktop/build.mjs mac-arm64 | mac-x64     on a Mac with Xcode's command line tools
//   node desktop/build.mjs windows                 on Windows, or on Linux with Qt 6.12
// Add --testing for a build that test commands can drive (see src/testing.cpp).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TARGETS, getDeps } from "./get-deps.mjs";
import { pack } from "./pack.mjs";

const args = process.argv.slice(2);
const testing = args.includes("--testing");
const target = args.find((arg) => !arg.startsWith("--"));
if (!TARGETS.includes(target)) {
  console.error(`Usage: node desktop/build.mjs ${TARGETS.join("|")} [--testing]`);
  process.exit(2);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const work = path.join(here, ".build");
const deps = path.join(work, `deps-${target}`);
const build = path.join(work, testing ? `${target}-testing` : target);
const out = path.join(work, testing ? "out-testing" : "out");
const env = { ...process.env };
if (target === "windows" && process.platform === "win32") {
  // Qt's llvm-mingw host tools (moc.exe, rcc.exe) need the bundled mingw runtime DLLs on PATH.
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === "path") || "PATH";
  const dllDirs = [path.join(deps, "compiler/x86_64-w64-mingw32/bin"), path.join(deps, "compiler/bin"), path.join(deps, "qt/bin")];
  env[pathKey] = [...dllDirs, env[pathKey]].filter(Boolean).join(path.delimiter);
}
const cmake = (...options) => execFileSync("cmake", options, { stdio: "inherit", env });

await getDeps(target, deps);
const options = [`-DCMAKE_PREFIX_PATH=${path.join(deps, "qt")}`, `-DTESTING=${testing ? "ON" : "OFF"}`];
if (target === "windows") {
  const tool = (name) => path.join(deps, "compiler/bin", `x86_64-w64-mingw32-${name}${process.platform === "win32" ? ".exe" : ""}`).replaceAll("\\", "/");
  options.push(`-DNODE=${path.join(deps, "node.exe")}`, `-DCMAKE_CXX_COMPILER=${tool("clang++")}`, `-DCMAKE_RC_COMPILER=${tool("windres")}`);
  // From Linux, Qt's own build tools have to come from this computer.
  if (process.platform !== "win32") options.push("-DCMAKE_SYSTEM_NAME=Windows", "-DCMAKE_SYSTEM_PROCESSOR=x86_64", `-DCMAKE_FIND_ROOT_PATH=${path.join(deps, "qt")}`, `-DQT_HOST_PATH=${process.env.QT_HOST_PATH || "/usr"}`);
} else {
  options.push(`-DNODE=${path.join(deps, "node")}`, `-DCMAKE_OSX_ARCHITECTURES=${target === "mac-x64" ? "x86_64" : "arm64"}`, "-DCMAKE_OSX_DEPLOYMENT_TARGET=14.4");
}
cmake("-S", here, "-B", build, "-G", "Ninja", "-Wno-dev", ...options);
cmake("--build", build);
fs.mkdirSync(out, { recursive: true });
const zip = pack(target, build, deps, out);
console.log(`\n${zip}  ${(fs.statSync(zip).size / 1e6).toFixed(0)} MB`);
