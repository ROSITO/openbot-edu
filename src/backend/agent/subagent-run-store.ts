import {
  SUBAGENT_RESULT_LIMIT,
  SUBAGENT_RUN_STATES,
  SUBAGENT_TOOLS_LIMIT,
  type SubagentRun,
} from "@openbot/contracts/ipc";
import { type DynamicRecord, isString } from "@openbot/contracts/runtime-values";
import {
  checkedColumn,
  databaseRow,
  databaseRows,
  optionalNumberColumn,
  optionalStringColumn,
  requiredNumberColumn,
  requiredStringColumn,
} from "../database/database-rows";
import type { OpenBotDatabase } from "../openbot-database";

/** What OpenBot needs to send a waiting task later, as if from the call that started the batch. */
export interface SubagentBatchContext {
  batchId: string;
  waitAll: boolean;
  maxParallel: number;
  timeoutMinutes: number;
  threadId: string;
  turnId: string;
  callId: string;
}

export interface NewSubagentRun {
  id: string;
  callerAgentId: string;
  subagentId: string;
  name: string;
  task: string;
  createdAt: string;
  deadlineAt: string;
  batch: SubagentBatchContext;
}

/** The rows behind the sub-agents board: one per task given with `openbot.start_subagent`. */
export class SubagentRunStore {
  readonly #database: OpenBotDatabase;

  constructor(database: OpenBotDatabase) {
    this.#database = database;
  }

  // ponytail: keeps every finished run; add a purge when boards get long.
  list(callerAgentId?: string): SubagentRun[] {
    const sql = "SELECT * FROM subagent_runs";
    const order = " ORDER BY created_at, run_id";
    const statement = callerAgentId
      ? this.#database.connection.prepare(`${sql} WHERE caller_agent_id = ?${order}`).all(callerAgentId)
      : this.#database.connection.prepare(`${sql}${order}`).all();
    return databaseRows(statement).map(toRun);
  }

  get(runId: string): SubagentRun | null {
    const row = databaseRow(
      this.#database.connection.prepare("SELECT * FROM subagent_runs WHERE run_id = ?").get(runId),
    );
    return row ? toRun(row) : null;
  }

  messageId(runId: string): string | null {
    const row = databaseRow(
      this.#database.connection.prepare("SELECT message_id FROM subagent_runs WHERE run_id = ?").get(runId),
    );
    return row ? optionalStringColumn(row, "message_id") : null;
  }

  /** Runs of a batch in the order they were given, with whether their task was sent. */
  batch(batchId: string): Array<{ run: SubagentRun; sent: boolean }> {
    return databaseRows(
      this.#database.connection
        .prepare("SELECT * FROM subagent_runs WHERE batch_id = ? ORDER BY created_at, rowid")
        .all(batchId),
    ).map((row) => ({ run: toRun(row), sent: optionalStringColumn(row, "message_id") !== null }));
  }

  batchContext(runId: string): SubagentBatchContext | null {
    const row = databaseRow(
      this.#database.connection.prepare("SELECT * FROM subagent_runs WHERE run_id = ?").get(runId),
    );
    const batchId = row && optionalStringColumn(row, "batch_id");
    const threadId = row && optionalStringColumn(row, "thread_id");
    const turnId = row && optionalStringColumn(row, "turn_id");
    const callId = row && optionalStringColumn(row, "call_id");
    if (!row || !batchId || !threadId || !turnId || !callId) return null;
    return {
      batchId,
      waitAll: requiredNumberColumn(row, "wait_all") === 1,
      maxParallel: requiredNumberColumn(row, "max_parallel"),
      timeoutMinutes: requiredNumberColumn(row, "timeout_minutes"),
      threadId,
      turnId,
      callId,
    };
  }

  /** Whether answers to this task wait for the batch summary instead of waking the caller. */
  waitsForAll(messageId: string): boolean {
    return (
      databaseRow(
        this.#database.connection
          .prepare("SELECT 1 AS found FROM subagent_runs WHERE message_id = ? AND wait_all = 1")
          .get(messageId),
      ) !== null
    );
  }

  insert(run: NewSubagentRun): void {
    this.#database.connection
      .prepare(
        `INSERT INTO subagent_runs (run_id, caller_agent_id, subagent_id, name, task, state, created_at, deadline_at,
           batch_id, wait_all, max_parallel, timeout_minutes, thread_id, turn_id, call_id)
         VALUES (?, ?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        run.id,
        run.callerAgentId,
        run.subagentId,
        run.name,
        run.task,
        run.createdAt,
        run.deadlineAt,
        run.batch.batchId,
        run.batch.waitAll ? 1 : 0,
        run.batch.maxParallel,
        run.batch.timeoutMinutes,
        run.batch.threadId,
        run.batch.turnId,
        run.batch.callId,
      );
  }

  /** Records the sent task; the time limit counts from now. */
  setMessage(runId: string, messageId: string, deadlineAt: string): void {
    this.#database.connection
      .prepare("UPDATE subagent_runs SET message_id = ?, deadline_at = ? WHERE run_id = ?")
      .run(messageId, deadlineAt, runId);
  }

  setTools(runId: string, tools: readonly string[], calls: number): void {
    this.#database.connection
      .prepare("UPDATE subagent_runs SET tools_used = ?, tool_calls = ? WHERE run_id = ?")
      .run(JSON.stringify(tools.slice(0, SUBAGENT_TOOLS_LIMIT)), calls, runId);
  }

  markRunning(runId: string, at: string): void {
    this.#database.connection
      .prepare("UPDATE subagent_runs SET state = 'running', started_at = ? WHERE run_id = ? AND state = 'todo'")
      .run(at, runId);
  }

  /** Ends an open run; a run already done or failed keeps its first outcome. */
  finish(runId: string, outcome: { state: "done"; result: string } | { state: "failed"; error: string }, at: string) {
    const text = (outcome.state === "done" ? outcome.result : outcome.error).slice(0, SUBAGENT_RESULT_LIMIT);
    return (
      this.#database.connection
        .prepare(
          `UPDATE subagent_runs SET state = ?, result = ?, error = ?, finished_at = ?,
             started_at = COALESCE(started_at, ?)
           WHERE run_id = ? AND state IN ('todo', 'running')`,
        )
        .run(
          outcome.state,
          outcome.state === "done" ? text : null,
          outcome.state === "failed" ? text : null,
          at,
          at,
          runId,
        ).changes > 0
    );
  }
}

function toRun(row: DynamicRecord): SubagentRun {
  const tools = optionalStringColumn(row, "tools_used");
  return {
    id: requiredStringColumn(row, "run_id"),
    callerAgentId: requiredStringColumn(row, "caller_agent_id"),
    subagentId: requiredStringColumn(row, "subagent_id"),
    name: requiredStringColumn(row, "name"),
    task: requiredStringColumn(row, "task"),
    state: checkedColumn(row, "state", SUBAGENT_RUN_STATES),
    result: optionalStringColumn(row, "result"),
    error: optionalStringColumn(row, "error"),
    createdAt: requiredStringColumn(row, "created_at"),
    startedAt: optionalStringColumn(row, "started_at"),
    finishedAt: optionalStringColumn(row, "finished_at"),
    deadlineAt: requiredStringColumn(row, "deadline_at"),
    batchId: optionalStringColumn(row, "batch_id"),
    toolsUsed: tools === null ? null : toolList(JSON.parse(tools)),
    toolCalls: optionalNumberColumn(row, "tool_calls"),
  };
}

function toolList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(isString) : [];
}
