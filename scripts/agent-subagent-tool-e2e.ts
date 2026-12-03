import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../src/backend/agent/turn-lifecycle";

const OUT = resolve(import.meta.dirname, "../.openbot-build/agent-subagent-tool-e2e");
const root = await mkdtemp(join(tmpdir(), "openbot-subagent-tool-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const fakeCodex = join(root, "codex");
const fakeLog = join(root, "codex.jsonl");

process.env.HOME = home;
process.env.CODEX_HOME = join(home, ".codex");
process.env.OPENBOT_CODEX_PATH = fakeCodex;
mkdirSync(home, { recursive: true });

const { AgentService } = await import("../src/backend/agent-service");
const { AgentStore } = await import("../src/backend/agent-store");
const { runCauseEffect } = await import("../src/backend/effect-boundary");
const { MailboxStore } = await import("../src/backend/mailbox-store");
const { OpenBotDatabase } = await import("../src/backend/openbot-database");
const { SidebarLayoutStore } = await import("../src/backend/sidebar-layout-store");
const { LibraryFoldersStore } = await import("../src/backend/library-folders-store");

const CALL_MARK = "SUBAGENT-CALL";
const SUBTASK = "SUBTASK-";
const WORK_MS = 5000;
const inputLog = join(root, "inputs.jsonl");
const PERSON = { id: "local", name: "Alex" };

const FAKE_CODEX = `#!/usr/bin/env node
const { appendFileSync } = require("node:fs");
if (process.argv.includes("--version")) {
  process.stdout.write("codex-cli 0.160.1\\n");
  process.exit(0);
}
const LOG = ${JSON.stringify(fakeLog)};
const config = { config: { mcp_servers: {} }, layers: [{ name: { type: "user", file: "/fake/.codex/config.toml", profile: null }, version: "1", config: { mcp_servers: {} } }] };
let buffer = "";
let threads = 0;
let turns = 0;
const waiting = new Map();
const subtaskThreads = new Map();
process.stdout.on("error", (error) => {
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});
const log = (entry) => appendFileSync(LOG, JSON.stringify(entry) + "\\n");
const write = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
const finish = (threadId, turnId, text = "Done.") => {
  const item = { type: "agentMessage", id: "message-" + turnId, text, phase: "final_answer" };
  write({ method: "item/completed", params: { threadId, turnId, item } });
  write({ method: "turn/completed", params: { threadId, turn: { id: turnId, status: "completed" } } });
};
const answer = (message) => {
  const params = message.params || {};
  switch (message.method) {
    case "initialize": return write({ id: message.id, result: {} });
    case "account/read": return write({ id: message.id, result: { account: { type: "chatgpt", email: "codex@example.com" } } });
    case "account/rateLimits/read": return write({ id: message.id, result: { rateLimits: { limitId: "codex", primary: null, secondary: null }, rateLimitsByLimitId: null } });
    case "model/list": return write({ id: message.id, result: { data: [{ model: "gpt-6-luna", displayName: "GPT-6 Luna" }] } });
    case "plugin/list": return write({ id: message.id, result: { marketplaces: [] } });
    case "config/read": return write({ id: message.id, result: config });
    case "config/batchWrite": return write({ id: message.id, result: {} });
    case "thread/start": return write({ id: message.id, result: { thread: { id: "thread-" + (++threads), turns: [] } } });
    case "thread/resume": return write({ id: message.id, result: { thread: { id: params.threadId, turns: [] } } });
    case "thread/unsubscribe": return write({ id: message.id, result: { status: "Unsubscribed" } });
    case "thread/turns/list":
    case "thread/items/list": return write({ id: message.id, result: { data: [], nextCursor: null } });
    case "thread/read": return write({ id: message.id, result: { thread: { id: params.threadId, turns: [] } } });
    case "turn/start": {
      const turnId = "turn-" + (++turns);
      const text = (params.input || []).map((item) => item.text || "").join("\\n");
      write({ id: message.id, result: { turn: { id: turnId, status: "inProgress", items: [] } } });
      write({ method: "turn/started", params: { threadId: params.threadId, turn: { id: turnId } } });
      appendFileSync(${JSON.stringify(inputLog)}, JSON.stringify({ threadId: params.threadId, text }) + "\\n");
      // A thread whose first turn is "Do SUBTASK-x." belongs to a sub-agent; HANG never finishes.
      if (!subtaskThreads.has(params.threadId)) {
        const task = /Do SUBTASK-(\\w+)\\./.exec(text);
        const plain = !text.includes(${JSON.stringify(CALL_MARK)}) && !text.includes("OpenBot note");
        subtaskThreads.set(params.threadId, task && plain ? task[1] : null);
      }
      const subtask = subtaskThreads.get(params.threadId);
      if (subtask === "HANG") return;
      if (subtask === "TOOL") {
        // A sub-agent that runs one shell command before it answers.
        const item = { type: "commandExecution", id: "command-" + turnId, command: "ls", status: "inProgress" };
        write({ method: "item/started", params: { threadId: params.threadId, turnId, item } });
        const done = { ...item, status: "completed", exitCode: 0, aggregatedOutput: "file" };
        write({ method: "item/completed", params: { threadId: params.threadId, turnId, item: done } });
      }
      if (subtask) return setTimeout(() => finish(params.threadId, turnId, "Result " + subtask), ${WORK_MS});
      const calls = text.includes(${JSON.stringify(CALL_MARK)}) ? [...text.matchAll(/<<ARGS([\\s\\S]*?)ARGS>>/g)] : [];
      const match = calls.at(-1);
      if (!match) return setTimeout(() => finish(params.threadId, turnId), 20);
      const id = "tool-" + turnId;
      waiting.set(id, { threadId: params.threadId, turnId });
      const { __tool, ...args } = JSON.parse(match[1].replace(/\\\\"/g, '"'));
      return write({
        id,
        method: "item/tool/call",
        params: {
          threadId: params.threadId,
          turnId,
          callId: "call-" + turnId,
          namespace: "openbot",
          tool: "tool_call",
          arguments: { name: "openbot." + __tool, arguments: args },
        },
      });
    }
    case "turn/interrupt": {
      write({ id: message.id, result: {} });
      return write({ method: "turn/completed", params: { threadId: params.threadId, turn: { id: params.turnId, status: "interrupted" } } });
    }
    default:
      return write({ id: message.id, error: { code: -32601, message: "Method not found: " + message.method } });
  }
};
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let newline = buffer.indexOf("\\n");
  while (newline >= 0) {
    const line = buffer.slice(0, newline);
    buffer = buffer.slice(newline + 1);
    if (line) {
      const message = JSON.parse(line);
      if (message.method && message.id !== undefined) answer(message);
      else if (!message.method && waiting.has(message.id)) {
        const turn = waiting.get(message.id);
        waiting.delete(message.id);
        log({ turnId: turn.turnId, result: message.result ?? null, error: message.error ?? null });
        finish(turn.threadId, turn.turnId);
      }
    }
    newline = buffer.indexOf("\\n");
  }
});
`;

interface ToolLog {
  turnId: string;
  result: { success: boolean; contentItems: { type: string; text: string }[] } | null;
  error: unknown;
}

const unused = () => Effect.die(new Error("Not used by this check."));
const browser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
  onChanged: () => () => {},
  onControlChanged: () => () => {},
  onDocumentChanged: () => () => {},
  clearControls: () => {},
  endControl: () => {},
  close: () => Effect.void,
  clearAgentSession: () => Effect.void,
  shareTab: () => undefined,
  unshareThread: () => undefined,
  agentTab: () => null,
};

async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

function toolLogs(): ToolLog[] {
  let text = "";
  try {
    text = readFileSync(fakeLog, "utf8");
  } catch {
    return [];
  }
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function pass(name: string, condition: boolean, detail?: string) {
  report.checks.push({ name, passed: condition });
  assert.ok(condition, detail ? `${name}: ${detail}` : name);
}

function inputs(): { threadId: string; text: string }[] {
  try {
    return readFileSync(inputLog, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

const report: { checks: { name: string; passed: boolean }[]; passed: boolean; error?: string } = {
  checks: [],
  passed: false,
};

await writeFile(fakeCodex, FAKE_CODEX, { mode: 0o755 });
const database = new OpenBotDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const sidebar = new SidebarLayoutStore(join(userData, "sidebar-layout.json"));
const library = new LibraryFoldersStore(join(userData, "library-folders.json"));
const agents = new AgentService({
  store,
  mailbox,
  browser,
  sidebarLayout: sidebar,
  libraryFolders: {
    getSnapshot: () => library.getSnapshot(),
    placeInPath: (agentId, names, fileIds, context) => library.placeInPath(agentId, names, fileIds, context),
    mutate: (action, context) => library.mutate(action, context),
    removeAgent: (agentId) => library.removeAgent(agentId),
    fileAgents: () => Effect.succeed(new Map<string, string | null>()),
    fileWorkflows: () => Effect.succeed(new Map()),
  },
  preferredProvider: "codex",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "codex"),
  timezone: () => "UTC",
  approvalAutomation: {
    autoApproves: () => true,
    set: () => Effect.succeed({ defaultAutoApprove: true, autoApproveOverrides: {} }),
  },
});

const exists = (agentId: string) => agents.listAgents().some((agent) => agent.id === agentId);

try {
  await runCauseEffect(sidebar.initialize());
  await runCauseEffect(library.initialize());
  await runCauseEffect(agents.initialize());
  const chief = await runCauseEffect(
    agents.createAgent({
      name: "Chief",
      description: "Chief splits work.",
      avatarSeed: "chief",
      avatarHue: null,
      initialMessage: "Hello.",
    }),
  );
  await waitFor("the first turn to end", () =>
    agents
      .listQueue(chief.id)
      .deliveries.every((delivery) => !["queued", "starting", "running"].includes(delivery.status)),
  );
  await runCauseEffect(agents.updateAgent({ agentId: chief.id, access: "workspace", computerUse: false }));
  const before = agents.listAgents().map((agent) => agent.id);

  const callTool = async (tool: string, args: object) => {
    const count = toolLogs().length;
    const call = `${CALL_MARK} <<ARGS${JSON.stringify({ __tool: tool, ...args })}ARGS>>`;
    await runCauseEffect(agents.sendMessage({ agentId: chief.id, text: call }, PERSON));
    const entry = await waitFor(`the ${tool} result`, () => toolLogs()[count]);
    const text = entry.result?.contentItems.map((item) => item.text).join("\n") ?? JSON.stringify(entry.error);
    return { ok: entry.result?.success === true, text, json: entry.result ? JSON.parse(text) : null };
  };
  const runs = () => agents.listSubagentRuns().filter((run) => run.callerAgentId === chief.id);
  const byName = (name: string) => runs().find((run) => run.name === name);

  const started = await callTool("start_subagent", {
    tasks: [
      { name: "Alpha", task: `Do ${SUBTASK}A.` },
      { name: "Beta", task: `Do ${SUBTASK}B.` },
      { name: "Gamma", task: `Do ${SUBTASK}HANG.` },
    ],
    timeoutMinutes: 5,
    waitForAll: false,
  });
  const subagents: { name: string; status: string; runId: string; agentId: string }[] = started.json?.subagents ?? [];
  pass(
    "start_subagent starts the three sub-agents of one call",
    started.ok && subagents.length === 3 && subagents.every((subagent) => subagent.status === "started"),
    started.text,
  );
  const ids = subagents.map((subagent) => subagent.agentId);
  pass("Each sub-agent is a new agent", new Set(ids).size === 3 && ids.every((id) => !before.includes(id)));
  const helpers = agents.listAgents().filter((agent) => ids.includes(agent.id));
  pass(
    "The sub-agents have the caller's provider, model, access and Computer Use limits",
    helpers.length === 3 &&
      helpers.every(
        (helper) =>
          helper.provider === chief.provider &&
          helper.model === chief.model &&
          helper.access === "workspace" &&
          helper.computerUse === false &&
          helper.title === "Temporary sub-agent",
      ),
    JSON.stringify(helpers),
  );
  pass(
    "The board lists the three tasks as soon as they start",
    runs().length === 3 && runs().every((run) => run.state === "todo" || run.state === "running"),
    JSON.stringify(runs()),
  );

  await waitFor(
    "the three sub-agents to run at the same time",
    () => runs().filter((run) => run.state === "running").length === 3,
  );
  pass("The three sub-agents run in parallel (three cards in Running)", true);

  const listed = await callTool("list_subagents", {});
  pass(
    "list_subagents shows the caller's sub-agents and their state",
    listed.ok &&
      listed.json.subagents.length === 3 &&
      listed.json.subagents.every((run: { state: string }) => run.state),
    listed.text,
  );

  await waitFor(
    "Alpha and Beta to finish",
    () => byName("Alpha")?.state === "done" && byName("Beta")?.state === "done",
    30_000,
  );
  pass(
    "Finished tasks move to Done with their result",
    byName("Alpha")?.result === "Result A" && byName("Beta")?.result === "Result B",
  );
  pass("A sub-agent still working stays in Running", byName("Gamma")?.state === "running");

  const gamma = byName("Gamma");
  if (!gamma) throw new Error("Gamma is missing.");
  await agents.stopSubagentRun(gamma.id);
  pass(
    "Stopping a sub-agent moves its task to Failed",
    byName("Gamma")?.state === "failed" && !!byName("Gamma")?.error,
  );
  await waitFor("the caller to hear of the stopped sub-agent", () =>
    inputs().find((input) => input.text.includes("OpenBot note, not written by this sub-agent")),
  );
  pass("The caller is told that the sub-agent was stopped", true);
  await waitFor(
    "both results to reach the caller",
    () =>
      inputs().some((input) => input.text.includes("Result A")) &&
      inputs().some((input) => input.text.includes("Result B")),
  );
  pass("The caller receives each sub-agent's result", true);

  await waitFor("the sub-agents to be deleted", () => ids.every((id) => !exists(id)), 30_000);
  pass(
    "OpenBot deletes every sub-agent once its task is over",
    ids.every((id) => !exists(id)),
  );
  pass("The caller stays", exists(chief.id));
  const columns = Object.fromEntries(
    ["todo", "running", "done", "failed"].map((state) => [state, runs().filter((run) => run.state === state).length]),
  );
  pass(
    "The board keeps the cards after the sub-agents are gone",
    columns.todo === 0 && columns.running === 0 && columns.done === 2 && columns.failed === 1,
    JSON.stringify(columns),
  );
  const again = await callTool("stop_subagent", { runId: gamma.id });
  pass("stop_subagent on a finished task changes nothing", again.ok && again.json.stopped === false, again.text);

  // A batch of three, two at a time, with one summary at the end.
  const batch = await callTool("start_subagent", {
    tasks: [
      { name: "Delta", task: `Do ${SUBTASK}TOOL.` },
      { name: "Echo", task: `Do ${SUBTASK}E.` },
      { name: "Foxtrot", task: `Do ${SUBTASK}F.` },
    ],
    maxParallel: 2,
  });
  const statuses = (batch.json?.subagents ?? []).map((subagent: { status: string }) => subagent.status);
  pass(
    "With maxParallel 2, two tasks start and the third waits",
    batch.ok && JSON.stringify(statuses) === JSON.stringify(["started", "started", "waiting"]),
    batch.text,
  );
  const batchNames = ["Delta", "Echo", "Foxtrot"];
  let mostAtWork = 0;
  await waitFor(
    "the batch to end",
    () => {
      const batchRuns = batchNames.map(byName);
      mostAtWork = Math.max(mostAtWork, batchRuns.filter((run) => run?.state === "running").length);
      return batchRuns.every((run) => run?.state === "done");
    },
    45_000,
  );
  pass("Never more than two sub-agents of the batch work at once", mostAtWork === 2, String(mostAtWork));
  const summary = await waitFor("the batch summary", () =>
    inputs().find((input) => input.text.includes("all 3 sub-agents of your start_subagent call are over")),
  );
  pass(
    "The summary carries every result",
    ["Result TOOL", "Result E", "Result F"].every((result) => summary.text.includes(result)),
    summary.text,
  );
  pass(
    "The caller is woken once, by the summary, not by each result",
    ["Result TOOL", "Result E", "Result F"].every(
      (result) => inputs().filter((input) => input.text.includes(result)).length === 1,
    ),
  );
  pass(
    "The board shows the tools each sub-agent called",
    JSON.stringify(byName("Delta")?.toolsUsed) === JSON.stringify(["shell"]) &&
      byName("Delta")?.toolCalls === 1 &&
      JSON.stringify(byName("Echo")?.toolsUsed) === "[]",
    JSON.stringify(batchNames.map(byName)),
  );
  pass(
    "The summary flags a result that rests on no tool",
    summary.text.includes("Tools called: shell (1 calls)") &&
      summary.text.includes("Tools called: none. Treat this result as unchecked."),
    summary.text,
  );

  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  report.error += `\nBoard: ${JSON.stringify(agents.listSubagentRuns())}\nQueues: ${JSON.stringify(agents.listSubagentRuns().map((run) => (exists(run.subagentId) ? agents.listQueue(run.subagentId).deliveries.map((d) => [run.name, d.status]) : [run.name, "gone"])))}`;
  process.exitCode = 1;
} finally {
  await runCauseEffect(agents.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  for (const check of report.checks) process.stdout.write(`${check.passed ? "ok" : "KO"} ${check.name}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
