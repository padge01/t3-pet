// Threads on your other computers, over T3 Code's own network connection.
//
// You give the pet a pairing link from the other computer. It trades the link's one-time code for
// a session that may only read threads, whatever more the link would allow, and that only works
// together with a key that never leaves this computer. Then it listens for changes.
import { createHash, createPrivateKey, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { COMPUTERS_DIR, REMOVED_PATH, SEEN_PATH, T3_USERDATA, readJson, writeJsonAtomic } from "./paths.mjs";
import { ACTIVITY_LABEL, NEEDS_LABEL, PROVIDERS, RUNNING, classify, clean, ms } from "./state.mjs";

const SCOPE = "orchestration:read";
const PROTOCOL = "2";
const ACCESS_TOKEN = "urn:ietf:params:oauth:token-type:access_token";
const PAIRING_CODE = "urn:t3:params:oauth:token-type:environment-bootstrap";
const QUIET_MS = 45000;
const GRACE_MS = 30000;

// --- Names ---

/** A thread on another computer is "<that computer>/<thread>" to the pet. */
export const joinId = (computer, thread) => `${computer}/${thread}`;
export function splitId(id) {
  const [, computer = "", thread = id] = /^([0-9a-f]{8}-[0-9a-f-]{27})\/(.+)$/.exec(id) || [];
  return { computer, thread };
}

const CODE = /^[2-9A-HJ-NP-Z]{12}$/i;

/**
 * What someone pasted: a pairing link, a code on its own, or an address and a code. T3 has three
 * kinds of links: to the computer itself, through its website, and for its app.
 */
export function readLink(text) {
  const bad = new Error("That is not a pairing link or code from T3 Code.");
  const words = String(text).trim().split(/\s+/);
  if (words.length === 2 && CODE.test(words[1])) return { bases: basesOf(words[0], bad), code: words[1].toUpperCase() };
  if (words.length === 1 && CODE.test(words[0])) return { bases: [], code: words[0].toUpperCase() };
  let url;
  try {
    url = new URL(words[0]);
  } catch {
    throw bad;
  }
  if (/^t3code[a-z-]*:$/.test(url.protocol)) {
    const inner = url.host === "pair" ? [...url.searchParams.values()].find((v) => /^https?:/.test(v)) : "";
    if (!inner) throw bad;
    return readLink(inner);
  }
  const code = (new URLSearchParams(url.hash.slice(1)).get("token") || url.searchParams.get("token") || "").trim();
  if (!code) throw bad;
  return { bases: basesOf(url.searchParams.get("host")?.trim() || url.origin, bad), code };
}

/** An address without http:// or https:// may be either. */
function basesOf(address, bad) {
  try {
    const urls = (/^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? [address] : [`https://${address}`, `http://${address}`]).map((a) => new URL(a));
    if (urls.every((url) => /^https?:$/.test(url.protocol))) return urls.map((url) => `${url.origin}/`);
  } catch {}
  throw bad;
}

// --- Signing in ---

const b64 = (value) => Buffer.from(value).toString("base64url");

/** Proof that this request comes from whoever holds the key (DPoP, RFC 9449). */
export function proofFor(key, method, url, token) {
  const { kty, crv, x, y } = key;
  const target = new URL(url);
  target.search = target.hash = "";
  const head = b64(JSON.stringify({ typ: "dpop+jwt", alg: "ES256", jwk: { kty, crv, x, y } }));
  const ath = token ? { ath: createHash("sha256").update(token).digest("base64url") } : {};
  const body = b64(JSON.stringify({ htm: method, htu: target.href, jti: randomUUID(), iat: Math.floor(Date.now() / 1000), ...ath }));
  const signature = sign("sha256", Buffer.from(`${head}.${body}`), { key: createPrivateKey({ key, format: "jwk" }), dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${b64(signature)}`;
}

class Refused extends Error {}

async function ask(url, options = {}) {
  let answer;
  try {
    answer = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(12000) });
  } catch {
    throw new Error(`${new URL(url).host} did not answer.`);
  }
  if (answer.status === 400 || answer.status === 401 || answer.status === 403) throw new Refused("It did not accept the pairing.");
  if (!answer.ok) throw new Error(`${new URL(url).host} answered with an error (${answer.status}).`);
  return answer.json().catch(() => {
    throw new Error(`${new URL(url).host} is not T3 Code.`);
  });
}

const describe = (base) => ask(new URL("/.well-known/t3/environment", base));

async function token(base, key, subject, type) {
  const url = new URL("/oauth/token", base);
  const answer = await ask(url, {
    method: "POST",
    headers: { dpop: proofFor(key, "POST", url) },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: subject,
      subject_token_type: type,
      requested_token_type: ACCESS_TOKEN,
      ...(type === PAIRING_CODE ? { scope: SCOPE, client_label: `T3 Pet on ${os.hostname().replace(/\.local$/, "")}`, client_device_type: "desktop" } : {}),
    }),
  });
  if (answer.token_type !== "DPoP" || !answer.access_token) throw new Error("This T3 Code is too old for the pet. Update it on that computer.");
  return { token: answer.access_token, expiresAt: Date.now() + answer.expires_in * 1000, scope: answer.scope };
}

const fileOf = (id) => path.join(COMPUTERS_DIR, `${id}.json`);
const save = (computer) => writeJsonAtomic(fileOf(computer.id), computer, 0o600);

function localId() {
  try {
    return fs.readFileSync(path.join(T3_USERDATA, "environment-id"), "utf8").trim();
  } catch {
    return "";
  }
}

/**
 * The computers T3 Code on this one is linked to. T3 knows where they answer, so a code is enough
 * to add them, and with full access it can fetch the code too.
 */
export function linkedComputers(db) {
  try {
    return db
      .prepare("SELECT environment_id AS id, label, urls_json AS urls, access FROM peer_environment_links ORDER BY label")
      .all()
      .map(({ id, label, urls, access }) => ({ id, label: clean(label, 40) || "Unnamed computer", urls: JSON.parse(urls), full: access === "full-access" }));
  } catch {
    return []; // An older T3 Code, without links between computers.
  }
}

/** A computer that was added before or that T3 Code is linked to. */
export function knownComputer(id, linked) {
  const saved = savedComputers().find((c) => c.id === id);
  return linked.find((c) => c.id === id) || (saved && { id, label: saved.label, urls: [saved.base] });
}

/** The first of these addresses where T3 Code answers, and is the one it should be. */
async function reach(bases, known) {
  let problem;
  for (const base of bases) {
    try {
      const there = await describe(base);
      if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(there.environmentId || "")) throw new Error(`${new URL(base).host} is not T3 Code.`);
      if (!known || there.environmentId === known.id) return { base, there };
    } catch (error) {
      problem = error;
    }
  }
  throw Object.assign(known ? new Error(`${known.label} did not answer.`) : problem, { unreached: true });
}

const rooted = (urls) => urls.map((url) => new URL("/", url).href);

/** `known` is the computer the code is for, if one was chosen. */
export async function addComputer(text, known) {
  const { bases: given, code } = readLink(text);
  const bases = [...new Set([...rooted(known?.urls || []), ...given])];
  if (!bases.length) throw new Error("That is only the code. Paste the whole link, or the computer's address and then the code.");
  const { base, there } = await reach(bases, known);
  // Before the code is spent, so the link still works for something else.
  if (there.environmentId === localId()) throw new Error("That link leads to this computer. Use one with the other computer's own address.");

  const key = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });
  let session;
  try {
    session = await token(base, key, code, PAIRING_CODE);
  } catch (error) {
    if (error instanceof Refused) throw new Error(`That code has expired, was already used, or is not from ${clean(there.label, 40) || new URL(base).host}. Make a new one.`);
    throw error;
  }
  const computer = { id: there.environmentId, label: clean(there.label, 40) || new URL(base).host, base, key, ...session, pairedAt: Date.now() };
  setRemoved(computer.id, false);
  save(computer);
  return computer;
}

/** Without a code from you: `codeFrom` has T3 Code fetch one. */
export async function addKnown(computer, codeFrom) {
  await reach(rooted(computer.urls), computer);
  return addComputer(await codeFrom(computer.id), computer);
}

const removedIds = () => new Set(readJson(REMOVED_PATH, []) || []);
function setRemoved(id, removed) {
  const ids = removedIds();
  if (ids.has(id) === removed) return;
  if (removed) ids.add(id);
  else ids.delete(id);
  writeJsonAtomic(REMOVED_PATH, [...ids]);
}

export function removeComputer(id) {
  if (!splitId(`${id}/x`).computer) return;
  setRemoved(id, true);
  fs.rmSync(fileOf(id), { force: true });
}

/** Adds the computers T3 Code is linked to by itself. One you removed stays away until you add it again. */
export class Linked {
  #tries = new Map();

  constructor(codeFrom, changed) {
    this.codeFrom = codeFrom;
    this.changed = changed;
  }

  /** Answers with the ones that are not here yet: { id, label, state }. */
  look(linked, now = Date.now()) {
    const added = new Set(savedComputers().map((c) => c.id));
    const removed = removedIds();
    return linked.filter((c) => !added.has(c.id)).map((c) => ({ id: c.id, label: c.label, state: c.full && !removed.has(c.id) ? this.#add(c, now) : "" }));
  }

  #add(computer, now) {
    const attempt = this.#tries.get(computer.id) || { state: "connecting", next: 0, wait: 60000 };
    this.#tries.set(computer.id, attempt);
    if (attempt.busy || now < attempt.next) return attempt.state;
    attempt.busy = addKnown(computer, this.codeFrom)
      .then(
        () => this.#tries.delete(computer.id),
        (error) => {
          if (process.env.T3_PET_DEBUG) console.error(`${computer.label}: ${error.message}`);
          attempt.state = error.unreached ? "offline" : "";
          attempt.next = Date.now() + attempt.wait;
          attempt.wait = Math.min(3600000, attempt.wait * 2);
          attempt.busy = null;
        },
      )
      .then(() => this.changed());
    return attempt.state;
  }
}

function savedComputers() {
  try {
    return fs.readdirSync(COMPUTERS_DIR).filter((f) => /^[0-9a-f-]{36}\.json$/.test(f)).map((f) => readJson(path.join(COMPUTERS_DIR, f))).filter((c) => c?.id && c.base && c.key);
  } catch {
    return [];
  }
}

// --- Marked as read here ---

// The pet may not change anything over there, so it remembers this itself. Opening the thread in T3 counts too.
export function markSeen(ids, now = Date.now()) {
  const month = now - 30 * 86400000;
  const kept = Object.entries(readJson(SEEN_PATH, {})).filter(([, at]) => at > month);
  writeJsonAtomic(SEEN_PATH, { ...Object.fromEntries(kept), ...Object.fromEntries(ids.map((id) => [id, now])) });
}

// --- Threads ---

const providerOf = (instance = "") => Object.keys(PROVIDERS).find((id) => instance.toLowerCase().includes(id.replace("Agent", "").toLowerCase())) || instance;

/** Turns T3's list of threads into the rows readState makes from the local database. */
export function rowsFrom({ threads, projects, computer, label, seen = {}, now = Date.now() }) {
  const active = (t) => RUNNING.has(t.status) || t.status === "queued";
  const waiting = (t) => (active(t) ? 0 : t.pendingBackgroundTasks?.length || 0);
  const helpersOf = new Map();
  for (const t of threads) {
    const { relationshipToParent, parentThreadId } = t.lineage || {};
    if (relationshipToParent !== "subagent" || t.archivedAt || t.deletedAt || !(active(t) || waiting(t) || t.pendingRuntimeRequest)) continue;
    helpersOf.set(parentThreadId, [...(helpersOf.get(parentThreadId) || []), t]);
  }

  const rows = [];
  for (const t of threads) {
    const line = t.lineage || {};
    if (line.relationshipToParent === "subagent" || line.sideChat || line.workflowStep || t.archivedAt || t.deletedAt || t.status === "idle") continue;
    const id = joinId(computer, t.id);
    const helpers = (helpersOf.get(t.id) || []).sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
    const requests = [t, ...helpers].map((x) => x.pendingRuntimeRequest).filter(Boolean);
    const provider = providerOf(t.providerInstanceId);
    const state = classify({
      thread: { ...t, lastVisitedAt: Math.max(ms(t.lastVisitedAt), seen[id] || 0) },
      run: { status: t.status, completed_at: t.latestRunCompletedAt },
      requests,
      helpersRunning: Math.max(helpers.length, t.runningSubagentCount || 0),
      backgroundTasks: waiting(t),
      errorClass: t.lastErrorClass || "",
      planReady: Boolean(t.hasActionableProposedPlan),
      guestRequests: t.pendingGuestMessageCount || 0,
      now,
    });
    // T3 sends which threads run, not which tool each one is using.
    const activity = state.section !== "working" ? "" : t.status === "queued" ? "queued" : helpers.length || t.runningSubagentCount ? "waiting" : state.running ? "command" : "background";
    const prs = (t.pullRequests || []).filter((x) => x?.url);
    const pr = prs.find((x) => x.snapshot?.state === "open") || prs.at(-1) || t.linkedPullRequest;
    // Some subagents have no thread of their own. T3 only says how many there are.
    const unnamed = Math.min(8, Math.max(0, (t.runningSubagentCount || 0) - helpers.length));
    rows.push({
      threadId: id,
      runId: joinId(computer, t.latestRunId || t.id),
      computer,
      computerName: label,
      title: clean(t.title) || "Untitled thread",
      project: clean(projects.get(t.projectId)?.title, 48),
      provider,
      providerName: PROVIDERS[provider] || provider,
      section: state.section,
      need: state.section === "needs" ? state.need : "",
      unread: state.unread,
      busy: state.busy,
      completed: t.status === "completed",
      pinned: Boolean(t.pinnedAt),
      settled: t.settledOverride === "settled",
      snoozedUntil: ms(t.snoozedUntil) > now ? ms(t.snoozedUntil) : 0,
      activity,
      status: state.section === "needs" ? NEEDS_LABEL[state.need] : activity === "command" ? "Working" : ACTIVITY_LABEL[activity] || "",
      since: state.section === "needs" && requests.length ? ms(requests[0].createdAt) : state.busy ? ms(t.latestRunRequestedAt || t.updatedAt) : ms(t.latestRunCompletedAt || t.updatedAt),
      context: -1,
      helpers: [
        ...helpers.map((h) => ({
          id: joinId(computer, h.id),
          threadId: joinId(computer, h.id),
          title: clean(h.title) || "Subagent",
          provider: providerOf(h.providerInstanceId),
          activity: h.pendingRuntimeRequest ? "asking" : active(h) ? "command" : "waiting",
          startedAt: ms(h.latestRunStartedAt || h.createdAt),
        })),
        ...Array.from({ length: unnamed }, (_, i) => ({ id: `${id}+${i + 1}`, threadId: "", title: `${PROVIDERS[provider] || "Agent"} helper`, provider, activity: "command", startedAt: ms(t.latestRunStartedAt) })),
      ],
      pr: pr ? { url: pr.url, number: pr.number || 0, state: pr.state || pr.snapshot?.state || "" } : null,
    });
  }
  return rows;
}

/** Applies one message of T3's thread stream. */
export function follow(known, item) {
  // A later snapshot can come without threads, only to name the repositories of the projects.
  if (item.resolvedRepositoryIdentityRoots) return false;
  if (item.kind === "snapshot") {
    known.threads = new Map(item.snapshot.threads.map((t) => [t.id, t]));
    known.projects = new Map(item.snapshot.projects.map((p) => [p.id, p]));
  } else if (item.kind === "thread.updated" && item.location === "active") known.threads.set(item.thread.id, item.thread);
  else if (item.kind === "thread.updated") known.threads.delete(item.thread.id);
  else if (item.kind === "thread.removed" && item.location === "active") known.threads.delete(item.threadId);
  else if (item.kind === "project.updated") known.projects.set(item.project.id, item.project);
  else if (item.kind === "project.removed") known.projects.delete(item.projectId);
  else return false;
  return true;
}

// --- Staying connected ---

class Connection {
  constructor(computer, changed) {
    this.computer = computer;
    this.changed = changed;
    this.known = { threads: new Map(), projects: new Map() };
    this.state = "connecting";
    this.lostAt = Date.now();
    this.wait = 2000;
    this.run();
  }

  set(state) {
    if (state !== "online" && this.state === "online") this.lostAt = Date.now();
    if (state !== this.state) this.changed();
    this.state = state;
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.socket?.close();
  }

  async run() {
    try {
      await this.connect();
      this.wait = 2000;
    } catch (error) {
      if (process.env.T3_PET_DEBUG) console.error(`${this.computer.label}: ${error.message}`);
      if (this.stopped) return;
      this.set(error instanceof Refused ? "signed out" : "offline");
      if (error instanceof Refused) this.wait = 60000;
    }
    if (this.stopped) return;
    this.timer = setTimeout(() => this.run(), this.wait);
    this.wait = Math.min(60000, this.wait * 2);
  }

  async renew() {
    const { base, key, token: old } = this.computer;
    const next = { ...this.computer, ...(await token(base, key, old, ACCESS_TOKEN)) };
    // Gone if you removed it meanwhile.
    if (this.stopped || !fs.existsSync(fileOf(next.id))) return;
    this.computer = next;
    save(next);
  }

  /** Lasts as long as the connection does. */
  async connect() {
    const { base, key, id } = this.computer;
    const there = await describe(base);
    if (there.environmentId !== id) throw new Error("Another computer answers at this address now.");
    if (this.computer.expiresAt - Date.now() < 20 * 60000) await this.renew();
    const access = this.computer.token;
    const ticketUrl = new URL("/api/auth/websocket-ticket", base);
    const { ticket } = await ask(ticketUrl, { method: "POST", headers: { authorization: `DPoP ${access}`, dpop: proofFor(key, "POST", ticketUrl, access) } });
    if (this.stopped) return;

    const url = new URL("/ws", base);
    const proof = proofFor(key, "GET", url, ticket);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.search = new URLSearchParams({ orchestrationProtocol: PROTOCOL, wsTicket: ticket, dpop: proof });
    const can = there.capabilities || {};
    const payload = { ...(can.shellThreadFamilies ? { omitIdleSubagents: true } : {}), ...(can.shellOlderSettled ? { omitOlderSettled: true } : {}) };

    await new Promise((resolve, reject) => {
      const socket = (this.socket = new WebSocket(url));
      let heard = Date.now();
      // A laptop that slept has a dead connection nobody told it about.
      const pulse = setInterval(() => {
        if (Date.now() - heard > QUIET_MS) return end(new Error("The connection went quiet."));
        if (socket.readyState === WebSocket.OPEN) socket.send('{"_tag":"Ping"}');
        if (this.computer.expiresAt - Date.now() < 15 * 60000 && !this.renewing) {
          this.renewing = this.renew().catch(() => {}).finally(() => (this.renewing = null));
        }
      }, 15000);
      const end = (error) => {
        clearInterval(pulse);
        socket.close();
        if (error) reject(error);
        else resolve();
      };
      socket.onerror = () => end(new Error("The connection failed."));
      socket.onclose = () => end(new Error("The connection closed."));
      socket.onopen = () => socket.send(JSON.stringify({ _tag: "Request", id: "1", tag: "orchestration.subscribeShell", payload, headers: [] }));
      socket.onmessage = async (event) => {
        heard = Date.now();
        try {
          const raw = typeof event.data === "string" ? event.data : await new Response(event.data).text();
          for (const message of [JSON.parse(raw)].flat()) {
            if (message._tag === "Ping") socket.send('{"_tag":"Pong"}');
            if (message._tag === "Exit" || message._tag === "Defect") return end(new Error("T3 Code ended the connection."));
            if (message._tag !== "Chunk") continue;
            if (message.values.map((item) => follow(this.known, item)).some(Boolean)) this.changed();
            this.set("online");
            this.wait = 2000;
            socket.send(JSON.stringify({ _tag: "Ack", requestId: message.requestId }));
          }
        } catch (error) {
          end(error);
        }
      };
    });
  }

  rows(seen, now) {
    const { id: computer, label } = this.computer;
    const rows = rowsFrom({ threads: [...this.known.threads.values()], projects: this.known.projects, computer, label, seen, now });
    // What waited for you still waits when that computer is off. Whether anything still runs, nobody knows.
    return this.state === "online" || now - this.lostAt < GRACE_MS ? rows : rows.filter((r) => r.section !== "working");
  }
}

/** This computer, among the ones you switched off in the pet. */
export const HERE = "here";
export const shownRows = (rows, hidden) => rows.filter((row) => !hidden.includes(row.computer || HERE));

/** When a file last changed, or 0 without one. */
export function changedAt(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

/** Every paired computer. `dirty` says whether anything changed since the last look. */
export class Computers {
  connections = new Map();
  dirty = false;
  #folder = -1;
  #seen = { at: -1, values: {} };

  /** Notices computers added or removed, and threads marked as read, by another process. */
  refresh() {
    const folder = changedAt(COMPUTERS_DIR);
    if (folder !== this.#folder) {
      this.#folder = folder;
      const saved = new Map(savedComputers().map((c) => [c.id, c]));
      for (const [id, connection] of this.connections) {
        if (saved.get(id)?.pairedAt === connection.computer.pairedAt) continue;
        connection.stop();
        this.connections.delete(id);
        this.dirty = true;
      }
      for (const [id, computer] of saved) {
        if (this.connections.has(id)) continue;
        this.connections.set(id, new Connection(computer, () => (this.dirty = true)));
        this.dirty = true;
      }
    }
    const at = changedAt(SEEN_PATH);
    if (at !== this.#seen.at) {
      this.#seen = { at, values: readJson(SEEN_PATH, {}) || {} };
      this.dirty = true;
    }
  }

  rows(now) {
    return [...this.connections.values()].flatMap((c) => c.rows(this.#seen.values, now));
  }

  list() {
    return [...this.connections.values()].map(({ computer, state }) => ({ id: computer.id, label: computer.label, state })).sort((a, b) => a.label.localeCompare(b.label));
  }
}
