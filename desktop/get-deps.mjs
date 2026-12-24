// Downloads what the Mac and Windows app is built from: Qt, the Node that reads T3's database, and a compiler for Windows.
// Everything goes in one folder, and nothing is installed on this computer.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const QT = "https://download.qt.io/online/qtsdkrepository";
const NODE = "https://nodejs.org/dist/v24.24.0";

const mac = ["qtbase e62976c77ce878b1aa04eac204a5e77eafe08cba7aae7fbf545f00b7df12978c", "qtdeclarative 08f53c1a370e2f86f9bc5f7c6b4987b385069f1573fc20555208b54040415106", "qtsvg ea786535052c13deea2a54124572df363a5c29d4de0908995f13ce2130df3860"].map((line) => {
  const [name, sum] = line.split(" ");
  return { sum, url: `${QT}/mac_x64/desktop/qt6_6121/qt6_6121/qt.qt6.6121.clang_64/6.12.1-0-202611180803${name}-MacOS-MacOS_26-Clang-MacOS-MacOS_26-X86_64-ARM64.7z` };
});
const windows = ["qtbase 8739227d324c4df3d8c3dcbe9c12fd22123ff16979e0e375050c7c2a4402482a", "qtdeclarative 6a735059bf418e9ec155037dae268fbb2d22a8716e2f17f85bdd367730c1f728", "qtsvg 9b3981ef38956bdf462e6dd6e351315b9870f993dbb71aafbe97b355fedaf27c"].map((line) => {
  const [name, sum] = line.split(" ");
  return { sum, url: `${QT}/windows_x86/desktop/qt6_6121/qt6_6121_llvm_mingw/qt.qt6.6121.win64_llvm_mingw/6.12.1-0-202611180427${name}-Windows-Windows_11_24H2-Clang-Windows-Windows_11_24H2-X86_64.7z` };
});

const COMPILER = "https://github.com/mstorsjo/llvm-mingw/releases/download/20261215/llvm-mingw-20261215-ucrt";
const compiler =
  process.platform === "win32"
    ? { sum: "3a8a99a53ba23f48e8f9c41214e3170a97aeb1b0b7d9dd2eb4e2c514669a2797", url: `${COMPILER}-x86_64.zip` }
    : { sum: "7f4e94c4c3a22644d55d161c15c3c0cb4aae2373a83af87e460bb8c0af7058be", url: `${COMPILER}-ubuntu-22.04-x86_64.tar.xz` };

const nodeLicense = { sum: "0d3371e921ea91519c5fb046f169eb2fb3ac3a9cee53d06a7e87604425dc491b", url: "https://raw.githubusercontent.com/nodejs/node/v24.24.0/LICENSE" };

const WANTED = {
  "mac-arm64": { qt: mac, node: { sum: "a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14", url: `${NODE}/node-v24.24.0-darwin-arm64.tar.gz` } },
  "mac-x64": { qt: mac, node: { sum: "584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272", url: `${NODE}/node-v24.24.0-darwin-x64.tar.gz` } },
  windows: { qt: windows, node: { sum: "48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e", url: `${NODE}/win-x64/node.exe` }, compiler },
};

export const TARGETS = Object.keys(WANTED);

async function download(folder, { url, sum }) {
  const file = path.join(folder, path.basename(url));
  if (!fs.existsSync(file)) {
    let response = await fetch(url);
    // Busy servers turn a build away for a moment.
    for (let wait = 5; (response.status === 429 || response.status >= 500) && wait <= 45; wait *= 3) {
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
      response = await fetch(url);
    }
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const found = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  if (found !== sum) throw new Error(`${path.basename(file)} is not the file that was expected (${found}).`);
  return file;
}

// macOS and Windows both ship bsdtar as tar, which opens 7z files too.
const tar = process.platform === "linux" ? "bsdtar" : process.platform === "win32" ? `${process.env.SystemRoot}\\System32\\tar.exe` : "tar";
const unpack = (file, into, ...options) => {
  fs.mkdirSync(into, { recursive: true });
  execFileSync(tar, ["-xf", file, "-C", into, ...options], { stdio: "inherit" });
};

export async function getDeps(target, folder) {
  const done = path.join(folder, "ready");
  if (fs.existsSync(done)) return;
  const { node, qt, compiler: tools } = WANTED[target];
  fs.mkdirSync(folder, { recursive: true });
  const [nodeFile, , toolsFile, ...qtFiles] = await Promise.all([node, nodeLicense, tools, ...qt].map((item) => item && download(folder, item)));
  for (const file of qtFiles) unpack(file, path.join(folder, "qt"));
  if (toolsFile) unpack(toolsFile, path.join(folder, "compiler"), "--strip-components=1");
  if (target === "windows") fs.copyFileSync(nodeFile, path.join(folder, "node.exe"));
  else unpack(nodeFile, folder, "--strip-components=2", "*/bin/node");
  fs.writeFileSync(done, "");
}
