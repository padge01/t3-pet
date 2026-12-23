// For try.mjs: something that takes t3code:// links and writes them down, on a computer without T3 Code.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const quiet = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
const KEY = "HKCU\\Software\\Classes\\t3code";

function onWindows(folder, file) {
  try {
    execFileSync("reg", ["query", "HKCR\\t3code"], quiet);
    return null; // The real one is here: leave it alone.
  } catch {
    // Nobody takes these links yet.
  }
  const script = path.join(folder, "fake-t3.cjs");
  fs.writeFileSync(script, `require("fs").writeFileSync(${JSON.stringify(file)}, process.argv[2] || "");`);
  execFileSync("reg", ["add", KEY, "/ve", "/d", "URL:t3code", "/f"], quiet);
  execFileSync("reg", ["add", KEY, "/v", "URL Protocol", "/d", "", "/f"], quiet);
  execFileSync("reg", ["add", `${KEY}\\shell\\open\\command`, "/ve", "/d", `"${process.execPath}" "${script}" "%1"`, "/f"], quiet);
  return () => execFileSync("reg", ["delete", KEY, "/f"], quiet);
}

function onMac(file) {
  const who = `ObjC.import("AppKit"); $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString("t3code://x")).isNil()`;
  if (execFileSync("osascript", ["-l", "JavaScript", "-e", who], quiet).trim() !== "true") return null;
  const register = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
  // macOS does not look for apps in temporary folders.
  const folder = fs.mkdtempSync(path.join(os.homedir(), "Library/Caches/t3-pet-"));
  const app = path.join(folder, "Fake T3.app");
  const plist = path.join(app, "Contents/Info.plist");
  execFileSync("osacompile", ["-o", app, "-e", `on open location link\ndo shell script "printf %s " & quoted form of link & " > " & quoted form of ${JSON.stringify(file)}\nend open location`], quiet);
  execFileSync("plutil", ["-replace", "CFBundleIdentifier", "-string", "com.padge01.t3-pet.fake-t3", plist], quiet);
  execFileSync("plutil", ["-replace", "LSUIElement", "-bool", "true", plist], quiet);
  execFileSync("plutil", ["-replace", "CFBundleURLTypes", "-json", '[{"CFBundleURLName":"T3","CFBundleURLSchemes":["t3code"]}]', plist], quiet);
  execFileSync("codesign", ["--force", "--sign", "-", app], quiet);
  execFileSync(register, ["-f", app], quiet);
  return () => {
    execFileSync(register, ["-u", app], quiet);
    fs.rmSync(folder, { recursive: true, force: true });
  };
}

/** Answers with { opened(), remove(), env }, or null where there is a real T3 Code. */
export async function fakeT3(folder) {
  const file = path.join(folder, "opened.txt");
  const remove = process.platform === "win32" ? onWindows(folder, file) : process.platform === "darwin" ? onMac(file) : null;
  if (!remove) return null;
  const opened = () => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");
  if (process.platform === "darwin") {
    // Its first start can take a while, so get that over with. It also shows whether the stand-in itself works.
    const start = Date.now();
    execFileSync("open", ["t3code://ready"], quiet);
    while (opened() !== "t3code://ready") {
      if (Date.now() - start > 30000) {
        // GitHub's Intel Macs do not start it. Then look at what the pet asks macOS to open instead.
        console.log("    the stand-in for T3 Code does not start here, so only what the pet asks for is looked at");
        remove();
        const bin = path.join(folder, "bin");
        fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, "open"), `#!/bin/sh\nprintf %s "$1" > '${file}'\n`, { mode: 0o755 });
        return { opened, remove: () => {}, env: { PATH: `${bin}:${process.env.PATH}` } };
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    console.log(`    the stand-in for T3 Code answered after ${((Date.now() - start) / 1000).toFixed(1)} s`);
    fs.rmSync(file);
  }
  return { opened, remove, env: {} };
}
