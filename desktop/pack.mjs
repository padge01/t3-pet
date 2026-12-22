// Turns a build into something to download: only the parts of Qt the pet uses, then a zip.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const run = (command, args) => execFileSync(command, args, { stdio: "inherit" });

/** The parts of QtQuick the interface imports. */
function qmlFiles(qt) {
  return ["QtQml", "QtQml/Base", "QtQml/Models", "QtQml/WorkerScript", "QtQuick", "QtQuick/Window", "QtQuick/Effects"].flatMap((module) => {
    const from = path.join(qt, "qml", module);
    if (!fs.existsSync(from)) return [];
    const files = fs.readdirSync(from, { withFileTypes: true }).filter((entry) => entry.isFile() && !/\.qmltypes$/.test(entry.name));
    return files.map(({ name }) => [path.join(from, name), path.join(module, name)]);
  });
}

function copyLicenses(deps, to) {
  fs.cpSync(fileURLToPath(new URL("licenses", import.meta.url)), to, { recursive: true });
  fs.copyFileSync(path.join(deps, "LICENSE"), path.join(to, "Node.txt"));
  const compiler = path.join(deps, "compiler/LICENSE.TXT");
  if (fs.existsSync(compiler)) fs.copyFileSync(compiler, path.join(to, "Compiler.txt"));
}

/** The DLLs a Windows program or library asks for, read from its import table. */
function importsOf(file) {
  const data = fs.readFileSync(file);
  const pe = data.readUInt32LE(0x3c);
  const sections = pe + 24 + data.readUInt16LE(pe + 20);
  const offset = (address) => {
    for (let at = sections, n = data.readUInt16LE(pe + 6); n > 0; n--, at += 40) {
      const [size, start, , raw] = [8, 12, 16, 20].map((field) => data.readUInt32LE(at + field));
      if (address >= start && address < start + size) return address - start + raw;
    }
    throw new Error(`${file}: unreadable import table`);
  };
  const table = data.readUInt32LE(pe + 24 + 112 + 8);
  const names = [];
  for (let at = table ? offset(table) : data.length; at < data.length && data.readUInt32LE(at + 12); at += 20) {
    const name = offset(data.readUInt32LE(at + 12));
    names.push(data.toString("latin1", name, data.indexOf(0, name)));
  }
  return names;
}

function packWindows({ build, deps, out, zip }) {
  const qt = path.join(deps, "qt");
  const places = [path.join(qt, "bin"), path.join(deps, "compiler/x86_64-w64-mingw32/bin")];
  const app = path.join(out, "T3 Pet");
  fs.rmSync(app, { recursive: true, force: true });
  fs.mkdirSync(app, { recursive: true });
  for (const part of ["t3-pet.exe", "node.exe", "pet"]) fs.cpSync(path.join(build, part), path.join(app, part), { recursive: true });
  const todo = [path.join(app, "t3-pet.exe")];
  const take = (from, to) => {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    if (/\.dll$/i.test(to)) todo.push(to);
  };
  for (const plugin of ["platforms/qwindows.dll", "imageformats/qgif.dll", "imageformats/qsvg.dll"]) take(path.join(qt, "plugins", plugin), path.join(app, "plugins", plugin));
  for (const [from, to] of qmlFiles(qt)) take(from, path.join(app, "qml", to));
  fs.writeFileSync(path.join(app, "qt.conf"), "[Paths]\nPrefix = .\nPlugins = plugins\nQmlImports = qml\n");
  copyLicenses(deps, path.join(app, "licenses"));
  const seen = new Set();
  while (todo.length) {
    for (const name of importsOf(todo.pop())) {
      if (seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      const from = places.map((place) => path.join(place, name)).find((file) => fs.existsSync(file));
      if (from) take(from, path.join(app, name));
      else if (/^(Qt6|lib)/i.test(name)) throw new Error(`${name} is needed but was not found.`);
    }
  }
  fs.rmSync(zip, { force: true });
  const tar = process.platform === "win32" ? `${process.env.SystemRoot}\\System32\\tar.exe` : "bsdtar";
  run(tar, ["-a", "-cf", zip, "-C", out, "T3 Pet"]);
}

function packMac({ arch, build, deps, out, zip }) {
  const qt = path.join(deps, "qt");
  const app = path.join(out, "T3 Pet.app");
  const inside = (...parts) => path.join(app, "Contents", ...parts);
  const program = inside("MacOS/t3-pet");
  fs.rmSync(app, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  run("ditto", [path.join(build, "t3-pet.app"), app]);
  const libraries = [];
  const take = (from, to) => {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    if (/\.dylib$/.test(to)) libraries.push(to);
  };
  for (const plugin of ["platforms/libqcocoa.dylib", "imageformats/libqgif.dylib", "imageformats/libqsvg.dylib"]) take(path.join(qt, "plugins", plugin), inside("PlugIns", plugin));
  for (const [from, to] of qmlFiles(qt)) take(from, inside("Resources/qml", to));
  fs.writeFileSync(inside("Resources/qt.conf"), "[Paths]\nPlugins = PlugIns\nQmlImports = Resources/qml\n");

  copyLicenses(deps, inside("Resources/licenses"));

  const frameworks = new Set();
  for (const todo = [program, ...libraries]; todo.length; ) {
    const needs = execFileSync("otool", ["-L", todo.pop()], { encoding: "utf8" });
    for (const [, name] of needs.matchAll(/@rpath\/(Qt\w+)\.framework/g)) {
      if (frameworks.has(name)) continue;
      frameworks.add(name);
      const to = inside("Frameworks", `${name}.framework`);
      run("ditto", ["--arch", arch, path.join(qt, "lib", `${name}.framework`), to]);
      for (const extra of ["Headers", "Versions/A/Headers", `${name}.prl`, `Versions/A/${name}.prl`]) fs.rmSync(path.join(to, extra), { recursive: true, force: true });
      todo.push(path.join(to, "Versions/A", name));
    }
  }
  for (const library of libraries) run("lipo", [library, "-thin", arch, "-output", library]);
  // Look for Qt inside the app instead of where it was built.
  for (const [, rpath] of execFileSync("otool", ["-l", program], { encoding: "utf8" }).matchAll(/cmd LC_RPATH\n.*\n\s+path (.+) \(offset/g)) run("install_name_tool", ["-delete_rpath", rpath, program]);
  run("install_name_tool", ["-add_rpath", "@executable_path/../Frameworks", program]);

  // Without a paid Apple certificate this is the most a Mac accepts: signed, but by nobody in particular. Inside first, app last.
  const parts = [...libraries, ...[...frameworks].map((name) => inside("Frameworks", `${name}.framework`)), inside("Helpers/node"), app];
  for (const part of parts) execFileSync("codesign", ["--force", "--sign", "-", part], { stdio: ["ignore", "ignore", "pipe"] });
  run("codesign", ["--verify", "--deep", "--strict", app]);
  fs.rmSync(zip, { force: true });
  run("ditto", ["-c", "-k", "--keepParent", app, zip]);
}

export function pack(target, build, deps, out) {
  const zip = path.resolve(out, `T3-Pet-${target}.zip`);
  if (target === "windows") packWindows({ build, deps, out, zip });
  else packMac({ arch: target === "mac-x64" ? "x86_64" : "arm64", build, deps, out, zip });
  return zip;
}
