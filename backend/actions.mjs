// Things the pet can do in T3 Code. Reading needs no sign-in; changing a thread does.
//
// To change a thread the pet asks T3's own command line for a session token that lasts one minute,
// sends one command over T3's local socket, then revokes the session. Nothing is stored.
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { markSeen, splitId } from "./computers.mjs";
import { CUSTOM_DIR, CONFIG_HOME, T3_USERDATA, findOnPath, readJson, t3App, t3Cli } from "./paths.mjs";

const run = promisify(execFile);
const system = process.platform;

/** What opens a link or a folder the way a double click would. */
export function opener(target, on = system) {
  if (on === "darwin") return ["open", [target]];
  if (on === "win32") return ["rundll32.exe", ["url.dll,FileProtocolHandler", target]];
  return ["xdg-open", [target]];
}

function appEnv() {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

export function threadLink(id) {
  const { computer, thread: threadId } = splitId(id);
  let environmentId = computer;
  try {
    environmentId ||= fs.readFileSync(path.join(T3_USERDATA, "environment-id"), "utf8").trim();
  } catch {
    return "";
  }
  return threadId && environmentId ? `t3code://threads/${environmentId}/${encodeURIComponent(threadId)}` : "";
}

function launch(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true, env: appEnv() });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

export async function openUrl(url) {
  if (!/^https:\/\//.test(url)) throw new Error("Only https links can be opened.");
  await launch(...opener(url));
}

/** The folder for your own GIFs, in the file manager. */
export async function openCompanionFolder() {
  fs.mkdirSync(CUSTOM_DIR, { recursive: true });
  await launch(...opener(CUSTOM_DIR));
}

/**
 * Whether the running T3 can still be handed a link. A second launch passes its link over a socket in the temp folder.
 * If that folder was cleaned, launching T3 again shows an error, and can even end the running app. So look first.
 */
export function canHandOff(profile = path.join(CONFIG_HOME, "t3code-v2"), sockets = "/proc/net/unix") {
  try {
    const socket = fs.readlinkSync(path.join(profile, "SingletonSocket"));
    return fs.existsSync(socket) && fs.readFileSync(sockets, "utf8").split("\n").some((line) => line.endsWith(` ${socket}`));
  } catch {
    return false;
  }
}

function serverRunning() {
  const pid = readJson(path.join(T3_USERDATA, "server-runtime.json"))?.pid;
  return Boolean(pid) && fs.existsSync(`/proc/${pid}`);
}

export async function openThread(threadId) {
  const link = threadLink(threadId);
  if (system !== "linux") return openElsewhere(link);
  const window = await t3Window();
  if (window && !link) return focusT3();
  if ((window || serverRunning()) && !canHandOff()) {
    await focusT3();
    throw new Error(window ? "T3 Code can't open links until you restart it, so this only brought it to the front." : "T3 Code is running without a window, so it can't open this.");
  }
  const app = t3App();
  if (app) await launch(app, link ? [link] : []);
  else if (link && findOnPath("xdg-open")) await launch("xdg-open", [link]);
  else throw new Error("T3 Code was not found on this computer.");
  await focusT3();
}

/** macOS and Windows hand a link to the running T3 and bring it to the front by themselves. */
async function openElsewhere(link) {
  if (link) return launch(...opener(link));
  if (system === "darwin") {
    await run("open", ["-b", "com.t3tools.t3code"]).catch(() => {
      throw new Error("T3 Code was not found on this computer.");
    });
    return;
  }
  const app = t3App();
  if (!app) throw new Error("T3 Code was not found on this computer.");
  await launch(app, []);
}

function hypr(command) {
  const { XDG_RUNTIME_DIR: dir, HYPRLAND_INSTANCE_SIGNATURE: sig } = process.env;
  if (!dir || !sig) return Promise.reject(new Error("Hyprland is not running."));
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(path.join(dir, "hypr", sig, ".socket.sock"));
    let data = "";
    socket.setTimeout(1500, () => socket.destroy(new Error("Hyprland did not answer.")));
    socket.on("connect", () => socket.write(command));
    socket.on("data", (chunk) => (data += chunk));
    socket.on("end", () => resolve(data));
    socket.on("error", reject);
  });
}

async function t3Window() {
  try {
    return JSON.parse(await hypr("j/clients")).find((c) => /t3\s?code/i.test(`${c.class} ${c.initialClass}`)) || null;
  } catch {
    return null;
  }
}

export async function focusT3() {
  if (system !== "linux") return openElsewhere("");
  const win = await t3Window();
  if (!win) return;
  // Hyprland with a Lua config takes the first form, classic hyprland.conf the second.
  const lua = await hypr(`eval hl.dispatch(hl.dsp.focus({ window = "address:${win.address}" }))`).catch(() => "");
  if (!/^ok/.test(lua.trim())) await hypr(`dispatch focuswindow address:${win.address}`).catch(() => "");
}

/** Builds a cmd.exe invocation for Windows .cmd/.bat scripts without shell:true. */
export function winCmdInvocation(cli, args, comspec = process.env.ComSpec || "cmd.exe") {
  const quote = (word) => {
    const text = String(word);
    if (/[\0\r\n"%]/.test(text)) throw new Error("Refusing to pass unsafe characters to Windows command shell.");
    return `"${text}"`;
  };
  return [comspec, ["/d", "/s", "/c", `"${[cli, ...args].map(quote).join(" ")}"`]];
}

/** Runs T3's command line. On Windows, .cmd wrappers require cmd.exe. */
function t3(cli, args) {
  const options = { timeout: 15000, windowsHide: true, env: { ...process.env, NO_COLOR: "1" } };
  if (system !== "win32" || !/\.(cmd|bat)$/i.test(cli)) return run(cli, args, options);
  const [comspec, cmdArgs] = winCmdInvocation(cli, args);
  return run(comspec, cmdArgs, { ...options, windowsVerbatimArguments: true });
}

async function withSession(cli, scopes, use) {
  const { stdout } = await t3(cli, ["auth", "session", "issue", ...scopes.flatMap((scope) => ["--scope", scope]), "--ttl", "1m", "--label", "T3 Pet", "--json"]);
  const session = JSON.parse(stdout.slice(stdout.indexOf("{")));
  const token = session.token || session.accessToken || session.bearerToken || session.access_token;
  if (!token) throw new Error("T3 Code did not return a session.");
  try {
    return await use(token);
  } finally {
    const id = session.sessionId || session.id || session.session?.sessionId || session.session?.id;
    if (id) await t3(cli, ["auth", "session", "revoke", String(id)]).catch(() => {});
  }
}

/** Digs the human sentence out of T3's nested error values. */
export function failureText(exit) {
  const found = [];
  const visit = (value, depth) => {
    if (!value || depth > 8) return;
    if (Array.isArray(value)) return value.forEach((v) => visit(v, depth + 1));
    if (typeof value !== "object") return;
    for (const [key, inner] of Object.entries(value)) {
      if ((key === "message" || key === "cause" || key === "detail") && typeof inner === "string") found.push(inner);
      else visit(inner, depth + 1);
    }
  };
  visit(exit, 0);
  const useful = found.filter((text) => !/^Failed to dispatch orchestration command/.test(text));
  const text = useful.sort((a, b) => b.length - a.length)[0] || "";
  return text.replace(/^Thread \S+ /, "This thread ").slice(0, 240);
}

// T3 sends its reason to its log, not to clients, so these say what its rules are.
const REFUSED = {
  "thread.settle": "T3 only settles threads that have stopped. This one is still working or has a question open.",
  "thread.snooze": "T3 can't snooze a thread while it is starting or waiting for your approval.",
  "thread.mark-unread": "There is no finished run in this thread to mark unread.",
};

function send(origin, token, tag, payload) {
  const url = new URL("/ws", origin.replace(/^http/, "ws"));
  url.searchParams.set("orchestrationProtocol", "2");
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { headers: { authorization: `Bearer ${token}` } });
    const timer = setTimeout(() => finish(new Error("T3 Code did not answer in time.")), 12000);
    let done = false;
    function finish(error, value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // Already closed.
      }
      if (error) reject(error);
      else resolve(value);
    }
    socket.onerror = () => finish(new Error("Could not reach T3 Code. Is it running?"));
    socket.onclose = () => finish(new Error("T3 Code closed the connection."));
    socket.onopen = () =>
      socket.send(JSON.stringify({ _tag: "Request", id: "1", tag, payload, headers: [] }));
    socket.onmessage = async (event) => {
      const raw = typeof event.data === "string" ? event.data : await new Response(event.data).text();
      for (const message of [JSON.parse(raw)].flat()) {
        if (message._tag === "Ping") socket.send(JSON.stringify({ _tag: "Pong" }));
        if (message._tag === "Defect") finish(new Error(failureText(message)));
        if (message._tag !== "Exit") continue;
        if (message.exit?._tag === "Success") finish(null, message.exit.value);
        else finish(new Error(failureText(message.exit) || REFUSED[payload.type] || "T3 Code refused that change."));
      }
    };
  });
}

/** Builds the T3 command for a menu action. */
export function commandFor(action, threadId, arg, now = Date.now()) {
  const base = { commandId: `t3-pet:${randomUUID()}`, threadId };
  switch (action) {
    case "settle":
    case "unsnooze":
    case "pin":
    case "unpin":
    case "mark-unread":
      return { type: `thread.${action}`, ...base, ...(action === "unsnooze" ? { reason: "user" } : {}) };
    case "unsettle":
      return { type: "thread.unsettle", ...base, reason: "user" };
    case "mark-read":
      return { type: "thread.visit", ...base, visitedAt: new Date(now).toISOString() };
    case "snooze": {
      const until = Date.parse(arg);
      if (!(until > now)) throw new Error("Pick a time in the future to snooze until.");
      return { type: "thread.snooze", ...base, snoozedUntil: new Date(until).toISOString() };
    }
    default:
      throw new Error(`Unknown action: ${action}`);
  }
}

function localT3() {
  const cli = t3Cli();
  if (!cli) throw new Error("T3's command line is missing. Open T3 Code once to install it.");
  const origin = readJson(path.join(T3_USERDATA, "server-runtime.json"))?.origin;
  if (!origin) throw new Error("T3 Code is not running.");
  return { cli, origin };
}

/** Has T3 Code here fetch a one-time code from a computer it is linked to, as it does for its own windows. */
export async function codeFrom(environmentId) {
  const { cli, origin } = localT3();
  const answer = await withSession(cli, ["orchestration:read", "access:write"], (token) => send(origin, token, "peerLinks.pairClient", { environmentId }));
  if (answer?.type === "credential") return answer.credential;
  const name = answer?.label || "That computer";
  const why = {
    link_access: `T3 Code's link to ${name} has less than full access, so this needs a code.`,
    version: `T3 Code on ${name} is too old to do this by itself, so this needs a code.`,
    unreachable: `${name} did not answer T3 Code.`,
  };
  throw new Error(why[answer?.reason] || `${name} only lets the pet in with a code.`);
}

export async function changeThreads(action, ids, arg) {
  const elsewhere = ids.filter((id) => splitId(id).computer);
  if (elsewhere.length && action !== "mark-read") throw new Error("The pet can only read threads on your other computers. Open it in T3 Code to change it.");
  if (elsewhere.length) markSeen(elsewhere);
  const threadIds = ids.filter((id) => !splitId(id).computer);
  if (!threadIds.length) return;
  const commands = threadIds.map((id) => commandFor(action, id, arg));
  const { cli, origin } = localT3();
  await withSession(cli, ["orchestration:read", "orchestration:operate"], async (token) => {
    for (const command of commands) await send(origin, token, "orchestration.dispatchCommand", command);
  });
}
