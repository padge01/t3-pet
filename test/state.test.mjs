import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { commandFor, failureText } from "../backend/actions.mjs";
import { DEX, STARTERS, gitProblem, parseAnimData } from "../backend/sprites.mjs";
import { activityOf, classify, currentRun, readState } from "../backend/state.mjs";

const NOW = Date.parse("2026-12-21T20:00:00Z");
const at = (minutes) => new Date(NOW + minutes * 60000).toISOString();
const base = { thread: { lastVisitedAt: at(-60) }, run: null, requests: [], helpersRunning: 0, backgroundTasks: 0, errorClass: "", planReady: false, guestRequests: 0, now: NOW };
const done = { status: "completed", completed_at: at(-5), ordinal: 1 };
const section = (over) => classify({ ...base, ...over }).section;

test("finished since your last visit is unread, and seen once you open it", () => {
  assert.equal(section({ run: done }), "unread");
  assert.equal(section({ run: done, thread: { lastVisitedAt: at(-1) } }), "recent");
});

test("a settled thread never counts as finished, even if you never opened the result", () => {
  const result = classify({ ...base, run: done, thread: { lastVisitedAt: at(-60), settledOverride: "settled" } });
  assert.deepEqual([result.section, result.unread], ["settled", false]);
});

test("a snoozed thread stays quiet until its time comes", () => {
  assert.equal(section({ run: done, thread: { lastVisitedAt: at(-60), snoozedUntil: at(30) } }), "snoozed");
  assert.equal(section({ run: done, thread: { lastVisitedAt: at(-60), snoozedUntil: at(-1) } }), "unread");
});

test("a question or approval needs you, wherever the thread is filed", () => {
  const ask = [{ kind: "user_input" }];
  assert.equal(section({ run: { status: "running" }, requests: ask }), "needs");
  assert.equal(section({ run: done, requests: ask, thread: { settledOverride: "settled" } }), "needs");
  assert.equal(classify({ ...base, run: { status: "running" }, requests: [{ kind: "command" }] }).need, "approval");
  assert.equal(classify({ ...base, run: { status: "running" }, requests: [{ kind: "mcp-elicitation" }] }).need, "input");
});

test("running is working, never needs you", () => {
  for (const status of ["preparing", "starting", "running", "waiting", "queued"]) assert.equal(section({ run: { status } }), "working");
});

test("finished but still waiting on helpers or a background command is working", () => {
  assert.equal(section({ run: done, helpersRunning: 2 }), "working");
  assert.equal(section({ run: done, backgroundTasks: 1 }), "working");
});

test("a failure needs you until you look; a usage limit until it is dealt with", () => {
  const failed = { status: "failed", completed_at: at(-5), ordinal: 1 };
  assert.equal(section({ run: failed }), "needs");
  assert.equal(section({ run: failed, thread: { lastVisitedAt: at(0) } }), "recent");
  assert.equal(section({ run: failed, errorClass: "usage_limit", thread: { lastVisitedAt: at(0) } }), "needs");
});

test("stopping a run yourself is not news", () => {
  for (const status of ["interrupted", "cancelled"]) assert.equal(section({ run: { status, completed_at: at(-5) } }), "recent");
});

test("a running run wins over a newer queued one", () => {
  assert.equal(currentRun([{ ordinal: 1, status: "running" }, { ordinal: 2, status: "queued" }]).ordinal, 1);
  assert.equal(currentRun([{ ordinal: 1, status: "completed" }, { ordinal: 2, status: "queued" }]).ordinal, 2);
});

test("tools map to what the pet acts out", () => {
  assert.equal(activityOf({ type: "command_execution" }), "command");
  assert.equal(activityOf({ type: "dynamic_tool", tool: "Read" }), "searching");
  assert.equal(activityOf({ type: "dynamic_tool", tool: "Edit" }), "editing");
  assert.equal(activityOf({ type: "dynamic_tool", tool: "mcp__t3-code__delegate_task" }), "delegating");
  assert.equal(activityOf(null), "thinking");
});

test("menu actions become T3 commands", () => {
  assert.equal(commandFor("mark-read", "t", "", NOW).visitedAt, at(0));
  assert.equal(commandFor("snooze", "t", at(60), NOW).snoozedUntil, at(60));
  assert.equal(commandFor("unsettle", "t").reason, "user");
  assert.throws(() => commandFor("snooze", "t", at(-1), NOW));
  assert.throws(() => commandFor("delete", "t"));
});

test("T3's nested errors come out as a sentence", () => {
  assert.equal(failureText({ cause: [{ error: { cause: "Thread abc is still running. Stop it before settling." } }] }), "This thread is still running. Stop it before settling.");
  assert.equal(failureText({ message: "Failed to dispatch orchestration command thread.settle (x)." }), "");
});

test("sprite sheets: tick durations and copied animations", () => {
  const anims = parseAnimData("<Anims><Anim><Name>Walk</Name><FrameWidth>40</FrameWidth><FrameHeight>32</FrameHeight><Durations><Duration>6</Duration><Duration>3</Duration></Durations></Anim><Anim><Name>Run</Name><CopyOf>Walk</CopyOf></Anim></Anims>");
  assert.deepEqual(anims, { Walk: { fw: 40, fh: 32, dur: [100, 50] }, Run: { copyOf: "Walk" } });
});

test("reads a real database: helpers, forks and stale rows", () => {
  const db = new DatabaseSync(":memory:");
  const P = "orchestration_v2_projection_";
  db.exec(`
    CREATE TABLE ${P}threads (thread_id, project_id, title, default_provider, active_provider_thread_id, updated_at, archived_at, deleted_at, payload_json);
    CREATE TABLE ${P}runs (run_id, thread_id, ordinal, provider, provider_thread_id, status, requested_at, completed_at);
    CREATE TABLE ${P}runtime_requests (thread_id, kind, status, created_at);
    CREATE TABLE ${P}turn_items (run_id, type, status, ordinal, payload_json);
    CREATE TABLE ${P}subagents (subagent_id, thread_id, child_thread_id, provider, status, started_at, payload_json);
    CREATE TABLE ${P}plans (run_id, kind, status);
    CREATE TABLE ${P}provider_threads (provider_thread_id, payload_json);`);
  const thread = (id, payload = {}) => db.prepare(`INSERT INTO ${P}threads VALUES (?, 'p', ?, 'codex', ?, ?, NULL, NULL, ?)`).run(id, id, `pt-${id}`, at(-1), JSON.stringify({ lineage: {}, lastVisitedAt: at(-60), ...payload }));
  const run = (id, status, completed = null) => db.prepare(`INSERT INTO ${P}runs VALUES (?, ?, 1, 'codex', ?, ?, ?, ?)`).run(`r-${id}`, id, `pt-${id}`, status, at(-10), completed);
  const child = { lineage: { relationshipToParent: "subagent", parentThreadId: "lead" } };
  thread("lead"); run("lead", "completed", at(-5));
  thread("busy-child", child); run("busy-child", "running");
  thread("ended-child", child); run("ended-child", "completed", at(-3));
  thread("waiting-child", child); run("waiting-child", "completed", at(-3));
  db.prepare(`INSERT INTO ${P}provider_threads VALUES ('pt-waiting-child', ?)`).run(JSON.stringify({ pendingBackgroundTasks: [{}] }));
  for (const id of ["busy-child", "ended-child", "waiting-child"]) db.prepare(`INSERT INTO ${P}subagents VALUES (?, 'lead', ?, 'codex', 'running', ?, '{}')`).run(`s-${id}`, id, at(-9));
  thread("fork", { lineage: { relationshipToParent: "fork", parentThreadId: "lead" } }); run("fork", "completed", at(-2));

  const state = readState(db, NOW);
  assert.deepEqual(state.shelf.working.map((r) => r.threadId), ["lead"]);
  assert.deepEqual(state.shelf.working[0].helpers.map((h) => [h.id, h.activity]), [["busy-child", "thinking"], ["waiting-child", "waiting"]]);
  assert.deepEqual(state.shelf.unread.map((r) => r.threadId), ["fork"], "a fork is a real thread, not a helper");

  db.prepare(`INSERT INTO ${P}runtime_requests VALUES ('busy-child', 'user_input', 'pending', ?)`).run(at(-1));
  const asking = readState(db, NOW);
  assert.equal(asking.mood, "needs");
  assert.deepEqual(asking.shelf.needs.map((r) => [r.threadId, r.need]), [["lead", "input"]], "a helper's question surfaces on its lead");
});

test("every Pokémon can be searched before anything is downloaded", () => {
  assert.deepEqual(DEX.map(([id]) => Number(id)), Array.from({ length: 1025 }, (_, i) => i + 1));
  assert.equal(new Set(DEX.map(([, name]) => name.toLowerCase().replace(/[^a-z0-9]/g, ""))).size, 1025);
  assert.deepEqual(DEX.filter(([, , starter]) => starter).map(([id, name]) => [Number(id), name]), STARTERS.flatMap(([, set]) => Object.entries(set).map(([id, name]) => [Number(id), name])));
});

test("a computer without Git is told what to do", () => {
  assert.match(gitProblem(Object.assign(new Error("spawn git ENOENT"), { code: "ENOENT" })).message, /needs Git.*git-scm/);
  assert.match(gitProblem(Object.assign(new Error("failed"), { code: 1, stderr: "xcode-select: note: No developer tools were found, requesting install." })).message, /needs Git.*macOS offers/);
  assert.equal(gitProblem(new Error("offline")).message, "offline");
});
