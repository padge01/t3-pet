// Reads T3 Code's local database (read-only) and sorts threads the way T3's own sidebar does.
//
// T3's shelf order is: snoozed, settled, pinned, working, active. A thread belongs to exactly one.
// The pet folds that into what you need to know from another screen:
//   needs    you have to act: approval, question, guest request, usage limit, unseen failure, plan ready
//   unread   finished since you last opened it
//   working  running now, or finished but still waiting on its own agents or commands
//   recent   finished and already seen
//   settled / snoozed   put away in T3. Never counted, never nags.
import { DatabaseSync } from "node:sqlite";

const T = (name) => `orchestration_v2_projection_${name}`;
export const RUNNING = new Set(["preparing", "starting", "running", "waiting"]);
const ACTIVE_SQL = "('preparing','starting','running','waiting','queued')";
const RECENT_MS = 6 * 60 * 60 * 1000;
const MAX_SHELF_ROWS = 12;

export const SECTIONS = ["needs", "unread", "working", "recent", "settled", "snoozed"];

export const PROVIDERS = { antigravity: "Antigravity", claudeAgent: "Claude", codex: "Codex" };

export const ms = (value) => {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const clean = (value, max = 140) => {
  if (typeof value !== "string") return "";
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const parse = (raw) => {
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
};

/** What an agent is doing, from the item it is running right now. */
export function activityOf(item) {
  if (!item) return "thinking";
  switch (item.type) {
    case "reasoning":
    case "todo_list":
    case "compaction":
      return "thinking";
    case "command_execution":
      return "command";
    case "file_change":
      return "editing";
    case "web_search":
      return "searching";
    case "assistant_message":
      return "writing";
    case "subagent":
      return "delegating";
    default:
      break;
  }
  const tool = String(item.tool || "").toLowerCase();
  if (/edit|write|patch|notebook|generate_image|imagegen/.test(tool)) return "editing";
  if (/background_wait|task_status|thread_wait/.test(tool)) return "waiting";
  if (/delegate|agent|task|send_message|thread_launch|thread_send/.test(tool)) return "delegating";
  if (/read|grep|glob|search|fetch|list|snapshot|screenshot/.test(tool)) return "searching";
  return "command";
}

export const ACTIVITY_LABEL = {
  thinking: "Thinking",
  command: "Running a command",
  editing: "Editing files",
  searching: "Looking things up",
  writing: "Writing a reply",
  delegating: "Directing agents",
  waiting: "Waiting on helpers",
  background: "Waiting on a background command",
  queued: "Queued",
};

export const NEEDS_LABEL = {
  approval: "Needs your approval",
  input: "Has a question for you",
  request: "Guest is asking to join in",
  plan: "Plan is ready to review",
  limited: "Hit a usage limit",
  failed: "Failed",
};

/** Picks the run that decides a thread's state: one that is running, then one queued, then the newest. */
export function currentRun(runs) {
  const byNewest = [...runs].sort((a, b) => b.ordinal - a.ordinal);
  return byNewest.find((r) => RUNNING.has(r.status)) || byNewest.find((r) => r.status === "queued") || byNewest[0] || null;
}

/** T3's rule: a run is unread when it ended after your last visit. Stopping a run yourself never counts. */
export function isUnread(run, lastVisitedAt) {
  if (!run || !run.completed_at) return false;
  if (run.status === "interrupted" || run.status === "cancelled" || run.status === "rolled_back") return false;
  return ms(run.completed_at) > ms(lastVisitedAt);
}

/** Pure classification, so it can be tested without a database. */
export function classify({ thread, run, requests, helpersRunning, backgroundTasks, errorClass, planReady, guestRequests, now }) {
  const visited = thread.lastVisitedAt;
  const running = run && RUNNING.has(run.status);
  const unread = isUnread(run, visited);

  let need = "";
  if (requests.some((r) => r.kind !== "user_input" && r.kind !== "mcp-elicitation")) need = "approval";
  else if (requests.length) need = "input";
  else if (guestRequests > 0) need = "request";
  else if (!running && run?.status === "failed" && errorClass === "usage_limit") need = "limited";
  else if (!running && run?.status === "failed" && unread) need = "failed";
  else if (!running && planReady) need = "plan";

  const snoozed = ms(thread.snoozedUntil) > now;
  const settled = thread.settledOverride === "settled";
  const busy = running || run?.status === "queued" || helpersRunning > 0 || backgroundTasks > 0;

  // A question or approval blocks an agent, so it surfaces even from a thread you put away.
  const blocking = need === "approval" || need === "input";
  let section;
  if (blocking) section = "needs";
  else if (snoozed) section = "snoozed";
  else if (settled) section = "settled";
  else if (need) section = "needs";
  else if (busy) section = "working";
  else if (unread) section = "unread";
  else section = "recent";

  return { section, need, unread: unread && section !== "settled" && section !== "snoozed", busy: Boolean(busy), running: Boolean(running) };
}

export function openDb(file) {
  return new DatabaseSync(file, { readOnly: true, timeout: 400 });
}

/** The threads of this computer, one row each. */
export function readRows(db, now = Date.now()) {
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const threads = all(
    `SELECT thread_id, project_id, title, default_provider, active_provider_thread_id, updated_at, payload_json
       FROM ${T("threads")}
      WHERE deleted_at IS NULL AND archived_at IS NULL
        AND json_extract(payload_json, '$.lineage.relationshipToParent') IS NOT 'subagent'
      ORDER BY updated_at DESC LIMIT 200`,
  );

  const activeRuns = all(`SELECT run_id, thread_id, ordinal, status FROM ${T("runs")} WHERE status IN ${ACTIVE_SQL} LIMIT 256`);
  const activeRunByThread = new Map();
  for (const run of activeRuns) {
    const prev = activeRunByThread.get(run.thread_id);
    activeRunByThread.set(run.thread_id, prev ? currentRun([prev, run]) : run);
  }

  const requestsByThread = new Map();
  for (const req of all(`SELECT thread_id, kind, created_at FROM ${T("runtime_requests")} WHERE status = 'pending' LIMIT 128`)) {
    if (!requestsByThread.has(req.thread_id)) requestsByThread.set(req.thread_id, []);
    requestsByThread.get(req.thread_id).push(req);
  }

  const itemStmt = db.prepare(
    `SELECT type, json_extract(payload_json, '$.toolName') AS tool FROM ${T("turn_items")}
      WHERE run_id = ? AND status = 'running' AND type NOT IN ('subagent', 'todo_list') ORDER BY ordinal DESC LIMIT 1`,
  );
  const delegatingStmt = db.prepare(`SELECT 1 AS hit FROM ${T("turn_items")} WHERE run_id = ? AND status = 'running' AND type = 'subagent' LIMIT 1`);
  const activityFor = (runId) => activityOf(itemStmt.get(runId) || (delegatingStmt.get(runId) ? { type: "subagent" } : null));

  const childRunStmt = db.prepare(`SELECT 1 AS hit FROM ${T("runs")} WHERE thread_id = ? LIMIT 1`);
  const childTasksStmt = db.prepare(
    `SELECT 1 AS hit FROM ${T("threads")} t JOIN ${T("provider_threads")} p ON p.provider_thread_id = t.active_provider_thread_id
      WHERE t.thread_id = ? AND json_array_length(json_extract(p.payload_json, '$.pendingBackgroundTasks')) > 0`,
  );

  // Running helpers, grouped under the thread that started them.
  const helpersByParent = new Map();
  for (const sub of all(
    `SELECT s.subagent_id, s.thread_id, s.child_thread_id, s.provider, s.started_at,
            json_extract(s.payload_json, '$.title') AS sub_title, t.title AS child_title, t.default_provider AS child_provider
       FROM ${T("subagents")} s LEFT JOIN ${T("threads")} t ON t.thread_id = s.child_thread_id
      WHERE s.status IN ('queued','starting','running') ORDER BY s.started_at LIMIT 128`,
  )) {
    const childRun = sub.child_thread_id ? activeRunByThread.get(sub.child_thread_id) : null;
    const hasRuns = sub.child_thread_id && childRunStmt.get(sub.child_thread_id);
    const childWaits = Boolean(sub.child_thread_id && childTasksStmt.get(sub.child_thread_id));
    // A child whose runs have all ended is finished, even if its row was never closed,
    // unless it is still waiting on a command it left running.
    if (hasRuns && !childRun && !childWaits) continue;
    const list = helpersByParent.get(sub.thread_id) || [];
    const key = sub.child_thread_id || sub.subagent_id;
    if (list.some((h) => h.id === key)) continue;
    const asks = requestsByThread.get(sub.child_thread_id) || [];
    const provider = sub.child_provider || sub.provider || "";
    list.push({
      id: key,
      threadId: sub.child_thread_id || "",
      title: clean(sub.child_title || sub.sub_title) || `${PROVIDERS[provider] || "Agent"} helper`,
      provider,
      activity: asks.length ? "asking" : childRun ? activityFor(childRun.run_id) : childWaits ? "waiting" : "command",
      startedAt: ms(sub.started_at),
    });
    helpersByParent.set(sub.thread_id, list);
  }

  const projects = new Map();
  try {
    for (const p of all("SELECT project_id, title FROM projection_projects")) projects.set(p.project_id, clean(p.title, 48));
  } catch {
    // Older databases have no project table; the project name is only a nicety.
  }

  const runStmt = db.prepare(
    `SELECT run_id, thread_id, ordinal, provider, provider_thread_id, status, requested_at, completed_at
       FROM ${T("runs")} WHERE thread_id = ? ORDER BY ordinal DESC LIMIT 8`,
  );
  const errorStmt = db.prepare(
    `SELECT json_extract(payload_json, '$.failure.class') AS cls FROM ${T("turn_items")}
      WHERE run_id = ? AND type = 'error' ORDER BY ordinal DESC LIMIT 1`,
  );
  const planStmt = db.prepare(`SELECT 1 AS hit FROM ${T("plans")} WHERE run_id = ? AND kind != 'todo_list' AND status = 'active' LIMIT 1`);
  const providerStmt = db.prepare(
    `SELECT json_extract(payload_json, '$.contextUsage.usedTokens') AS used, json_extract(payload_json, '$.contextUsage.maxTokens') AS max,
            json_array_length(json_extract(payload_json, '$.pendingBackgroundTasks')) AS tasks
       FROM ${T("provider_threads")} WHERE provider_thread_id = ?`,
  );

  const rows = [];
  for (const row of threads) {
    const p = parse(row.payload_json);
    const run = currentRun(runStmt.all(row.thread_id));
    if (!run) continue;
    const helpers = helpersByParent.get(row.thread_id) || [];
    const requests = [...(requestsByThread.get(row.thread_id) || []), ...helpers.flatMap((h) => requestsByThread.get(h.threadId) || [])];
    const provThread = providerStmt.get(p.activeProviderThreadId || row.active_provider_thread_id || run.provider_thread_id || "");
    const backgroundTasks = RUNNING.has(run.status) ? 0 : Number(provThread?.tasks || 0);
    const errorClass = run.status === "failed" ? errorStmt.get(run.run_id)?.cls || "" : "";
    const planReady = p.interactionMode === "plan" && run.status === "completed" && Boolean(planStmt.get(run.run_id));
    const guestRequests = (p.guestShare?.messages || []).filter((m) => m?.status === "pending").length;
    const state = classify({ thread: p, run, requests, helpersRunning: helpers.length, backgroundTasks, errorClass, planReady, guestRequests, now });

    const endedAt = ms(run.completed_at);
    let activity = "";
    if (state.section === "working") {
      if (state.running) activity = activityFor(run.run_id);
      else if (helpers.length) activity = "waiting";
      else activity = run.status === "queued" ? "queued" : "background";
      // T3 leaves the last step empty between tools; with helpers out, that means it is waiting for them.
      if (state.running && helpers.length && activity === "thinking" && !itemStmt.get(run.run_id)) activity = "waiting";
    }

    const prs = (p.pullRequests || []).filter((pr) => pr?.url);
    const pr = prs.find((x) => x.snapshot?.state === "open") || prs[prs.length - 1] || null;
    const provider = run.provider || row.default_provider || "";
    const max = Number(provThread?.max || 0);
    rows.push({
      threadId: row.thread_id,
      runId: run.run_id,
      title: clean(row.title) || "Untitled thread",
      project: projects.get(row.project_id) || "",
      provider,
      providerName: PROVIDERS[provider] || provider,
      section: state.section,
      need: state.section === "needs" ? state.need : "",
      unread: state.unread,
      busy: state.busy,
      completed: run.status === "completed",
      pinned: Boolean(p.pinnedAt),
      settled: p.settledOverride === "settled",
      snoozedUntil: ms(p.snoozedUntil) > now ? ms(p.snoozedUntil) : 0,
      activity,
      status: state.section === "needs" ? NEEDS_LABEL[state.need] : state.section === "working" ? ACTIVITY_LABEL[activity] : "",
      since: state.section === "needs" && requests.length ? ms(requests[0].created_at) : state.busy ? ms(run.requested_at) : endedAt,
      context: max > 0 ? Math.min(100, Math.round((Number(provThread.used || 0) / max) * 100)) : -1,
      helpers,
      pr: pr ? { url: pr.url, number: pr.number || 0, state: pr.snapshot?.state || "" } : null,
    });
  }

  return rows;
}

export const readState = (db, now = Date.now()) => summarise(readRows(db, now), now);

export function summarise(rows, now) {
  const shelf = Object.fromEntries(SECTIONS.map((name) => [name, rows.filter((r) => r.section === name)]));
  const newest = (a, b) => b.since - a.since;
  const pinnedFirst = (a, b) => Number(b.pinned) - Number(a.pinned) || newest(a, b);
  for (const name of SECTIONS) shelf[name].sort(name === "snoozed" ? (a, b) => a.snoozedUntil - b.snoozedUntil : name === "working" || name === "recent" ? pinnedFirst : newest);

  const recentAll = shelf.recent.length;
  shelf.recent = shelf.recent.filter((r) => r.pinned || now - r.since < RECENT_MS).slice(0, 6);
  const counts = {
    needs: shelf.needs.length,
    unread: shelf.unread.length,
    working: shelf.working.length,
    recent: recentAll,
    settled: shelf.settled.length,
    snoozed: shelf.snoozed.length,
    helpers: rows.reduce((n, r) => n + r.helpers.length, 0),
  };
  const urgent = ["approval", "input", "request", "failed", "limited", "plan"].find((need) => shelf.needs.some((r) => r.need === need)) || "";
  const mood = counts.needs ? "needs" : counts.working ? "working" : counts.unread ? "unread" : "idle";

  shelf.settled = shelf.settled.slice(0, MAX_SHELF_ROWS);
  shelf.snoozed = shelf.snoozed.slice(0, MAX_SHELF_ROWS);
  return {
    ok: true,
    mood,
    need: urgent,
    activities: shelf.working.map((r) => r.activity).filter((a) => a !== "queued"),
    counts,
    shelf,
  };
}
