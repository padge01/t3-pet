import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const state = fs.mkdtempSync(path.join(os.tmpdir(), "pet-computers-"));
process.env.T3_PET_STATE = state;
process.env.T3CODE_HOME = state;
const { Linked, addComputer, addKnown, follow, knownComputer, joinId, linkedComputers, markSeen, proofFor, readLink, removeComputer, rowsFrom, shownRows, splitId } = await import("../backend/computers.mjs");
const { threadLink } = await import("../backend/actions.mjs");
test.after(() => fs.rmSync(state, { recursive: true, force: true }));

const THERE = "11111111-2222-3333-4444-555555555555";
const CODE = "ABCDEFGHJKLM";
const NOW = Date.parse("2026-12-22T12:00:00Z");
const at = (minutes) => new Date(NOW + minutes * 60000).toISOString();

test("a pairing link says where to go and which code to use", () => {
  const direct = { bases: ["http://pc.example:3773/"], code: CODE };
  assert.deepEqual(readLink(` http://pc.example:3773/pair#token=${CODE}\n`), direct);
  assert.deepEqual(readLink(`http://pc.example:3773/pair?token=${CODE}`), direct);
  assert.deepEqual(readLink(`https://app.t3.codes/pair?host=http%3A%2F%2Fpc.example%3A3773%2F#token=${CODE}`), direct);
  assert.deepEqual(readLink(`https://app.t3.codes/pair?host=pc.example#token=${CODE}`), { bases: ["https://pc.example/", "http://pc.example/"], code: CODE });
  assert.deepEqual(readLink(`t3code://pair?url=${encodeURIComponent(`http://pc.example:3773/pair#token=${CODE}`)}`), direct);
  assert.deepEqual(readLink(`pc.example ${CODE}`), { bases: ["https://pc.example/", "http://pc.example/"], code: CODE });
  assert.deepEqual(readLink(CODE.toLowerCase()), { bases: [], code: CODE });
  for (const text of ["", "hello", "https://pc.example/", `ftp://pc.example/pair#token=${CODE}`, "t3code://threads/a/b", `file:///x ${CODE}`]) assert.throws(() => readLink(text), /not a pairing link/, text);
});

test("threads of other computers keep their computer in their name", () => {
  assert.deepEqual(splitId(joinId(THERE, "thread:1/2")), { computer: THERE, thread: "thread:1/2" });
  assert.deepEqual(splitId("thread:1/2"), { computer: "", thread: "thread:1/2" });
  assert.ok(threadLink(joinId(THERE, "abc")).includes(THERE), "opens the thread over there");
});

test("the proof is signed with the key it names, for one address and one token", () => {
  const key = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });
  const [head, body, signature] = proofFor(key, "GET", "wss://pc.example/ws?ticket=1#x", "secret").split(".");
  const { jwk } = JSON.parse(Buffer.from(head, "base64url"));
  assert.equal(jwk.d, undefined, "the private part stays here");
  assert.ok(verify("sha256", Buffer.from(`${head}.${body}`), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")));
  const said = JSON.parse(Buffer.from(body, "base64url"));
  assert.equal(said.htu, "wss://pc.example/ws");
  assert.ok(said.ath && !JSON.stringify(said).includes("secret"));
});

const thread = (id, more = {}) => ({ id, projectId: "p", title: id, status: "completed", providerInstanceId: "codex", lineage: {}, latestRunId: `run-${id}`, latestRunCompletedAt: at(-5), lastVisitedAt: at(-60), updatedAt: at(-5), createdAt: at(-90), ...more });
const rows = (threads, seen) => Object.fromEntries(rowsFrom({ threads, projects: new Map([["p", { title: "Farm" }]]), computer: THERE, label: "barn", seen, now: NOW }).map((r) => [r.title, r]));

test("their threads land where they would have here", () => {
  const all = rows([
    thread("done"),
    thread("read", { lastVisitedAt: at(-1) }),
    thread("busy", { status: "running", latestRunCompletedAt: null, latestRunRequestedAt: at(-3), runningSubagentCount: 2 }),
    thread("asks", { status: "running", pendingRuntimeRequest: { kind: "command", createdAt: at(-2) } }),
    thread("helper", { status: "running", lineage: { relationshipToParent: "subagent", parentThreadId: "busy" } }),
    thread("idle helper", { lineage: { relationshipToParent: "subagent", parentThreadId: "busy" } }),
    thread("gone", { archivedAt: at(-1) }),
    thread("tidy", { settledOverride: "settled" }),
  ]);
  assert.deepEqual(Object.fromEntries(Object.entries(all).map(([title, r]) => [title, r.section])), { done: "unread", read: "recent", busy: "working", asks: "needs", tidy: "settled" });
  assert.equal(all.busy.helpers.length, 2, "one with a thread, one T3 only counts");
  assert.equal(all.busy.helpers[0].title, "helper");
  assert.deepEqual([all.done.project, all.done.computerName, all.done.threadId], ["Farm", "barn", joinId(THERE, "done")]);
});

test("a computer switched off keeps its threads to itself", () => {
  const all = [{ threadId: "mine" }, ...Object.values(rows([thread("theirs")]))];
  const shown = (...hidden) => shownRows(all, hidden).map((r) => r.title || r.threadId).join();
  assert.equal(shown(), "mine,theirs");
  assert.equal(shown(THERE), "mine");
  assert.equal(shown("here"), "theirs");
  assert.equal(shown("here", THERE), "");
});

test("marked as read here holds until it runs again", () => {
  const id = joinId(THERE, "done");
  markSeen([id], NOW - 60000);
  const seen = JSON.parse(fs.readFileSync(path.join(state, "seen.json"), "utf8"));
  assert.equal(rows([thread("done")], seen).done.section, "recent");
  assert.equal(rows([thread("done", { latestRunCompletedAt: at(0) })], seen).done.section, "unread");
});

test("the list follows what T3 sends", () => {
  const known = { threads: new Map(), projects: new Map() };
  const names = () => [...known.threads.keys()].join();
  assert.ok(follow(known, { kind: "snapshot", snapshot: { threads: [thread("a"), thread("b")], projects: [{ id: "p" }] } }));
  assert.ok(!follow(known, { kind: "snapshot", snapshot: { threads: [], projects: [] }, resolvedRepositoryIdentityRoots: ["/x"] }), "only names repositories");
  assert.equal(names(), "a,b");
  follow(known, { kind: "thread.updated", location: "active", thread: thread("c") });
  follow(known, { kind: "thread.updated", location: "archived", thread: thread("a") });
  follow(known, { kind: "thread.removed", location: "active", threadId: "b" });
  assert.equal(names(), "c");
  assert.ok(!follow(known, { kind: "something new" }));
});

test("a linked computer needs only a code, at whichever of its addresses answers", async () => {
  const asked = [];
  const serve = (id) =>
    new Promise((resolve) => {
      const server = http.createServer(async (request, response) => {
        let body = "";
        for await (const part of request) body += part;
        const form = new URLSearchParams(body);
        if (request.url === "/oauth/token") asked.push(form.get("scope"));
        const good = request.url !== "/oauth/token" || form.get("subject_token") === CODE;
        response.writeHead(good ? 200 : 400).end(JSON.stringify(request.url === "/oauth/token" ? { token_type: "DPoP", access_token: "t", expires_in: 3600, scope: form.get("scope") } : { environmentId: id, label: "barn" }));
      });
      server.listen(0, "127.0.0.1", () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
    });
  const [other, right] = [await serve("99999999-2222-3333-4444-555555555555"), await serve(THERE)];
  const linked = { id: THERE, label: "barn", urls: ["http://127.0.0.1:1", other.url, right.url] };
  try {
    await assert.rejects(addComputer("ZZZZZZZZZZZZ", linked), /expired, was already used, or is not from barn/);
    await assert.rejects(addComputer(CODE, { ...linked, urls: [other.url] }), /barn did not answer/);
    await assert.rejects(addComputer(CODE), /only the code/);
    assert.equal((await addComputer(`${new URL(right.url).host} ${CODE}`)).base, `${right.url}/`, "an address without http://");
    const added = await addComputer(CODE, linked);
    assert.equal(added.base, `${right.url}/`);
    assert.deepEqual(new Set(asked), new Set(["orchestration:read"]), "asks to read threads and nothing else");
    const file = path.join(state, "computers", `${THERE}.json`);
    if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);

    const db = new DatabaseSync(":memory:");
    assert.deepEqual(linkedComputers(db), [], "an older T3 Code");
    assert.equal(knownComputer(THERE, []).urls[0], added.base, "can be connected again without a link in T3 Code");
    db.exec("CREATE TABLE peer_environment_links (environment_id, label, urls_json, access)");
    const insert = db.prepare("INSERT INTO peer_environment_links VALUES (?, ?, ?, ?)");
    insert.run(THERE, "barn", JSON.stringify([right.url]), "full-access");
    insert.run("99999999-2222-3333-4444-555555555555", "attic", JSON.stringify([other.url]), "supervised");
    insert.run("88888888-2222-3333-4444-555555555555", "cellar", '["http://127.0.0.1:1"]', "full-access");

    // Linked with full access: no code from you. The others wait for you, or for the computer to answer.
    const codes = [];
    const codeFrom = async (id) => (codes.push(id), CODE);
    let settled;
    const others = new Linked(codeFrom, () => settled?.());
    const look = () => Object.fromEntries(others.look(linkedComputers(db)).map((c) => [c.label, c.state]));
    const twice = () => new Promise((resolve) => ((left) => (settled = () => --left || resolve()))(2));
    assert.deepEqual(look(), { attic: "", cellar: "connecting" }, "barn is here already");
    await new Promise((resolve) => (settled = resolve));
    fs.rmSync(file);
    const both = twice();
    assert.deepEqual(look(), { attic: "", barn: "connecting", cellar: "offline" });
    settled(); // The cellar is not asked again so soon.
    await both;
    assert.deepEqual(look(), { attic: "", cellar: "offline" });
    assert.deepEqual(codes, [THERE], "no code is fetched from a computer that does not answer");

    removeComputer(THERE);
    assert.equal(fs.existsSync(file), false);
    assert.equal(look().barn, "", "one you removed stays away");
    await addKnown(knownComputer(THERE, linkedComputers(db)), codeFrom);
    assert.equal(look().barn, undefined, "until you add it again");
    fs.rmSync(file);
    const again = new Promise((resolve) => (settled = resolve));
    assert.equal(look().barn, "connecting");
    await again;
    db.close();
  } finally {
    other.server.close();
    right.server.close();
  }
});
