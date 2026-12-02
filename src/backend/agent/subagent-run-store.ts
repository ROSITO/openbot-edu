import { SUBAGENT_RESULT_LIMIT, SUBAGENT_RUN_STATES, type SubagentRun } from "@openbot/contracts/ipc";
import type { DynamicRecord } from "@openbot/contracts/runtime-values";
import {
  checkedColumn,
  databaseRow,
  databaseRows,
  optionalStringColumn,
  requiredStringColumn,
} from "../database/database-rows";
import type { OpenBotDatabase } from "../openbot-database";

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

  insert(run: Omit<SubagentRun, "state" | "result" | "error" | "startedAt" | "finishedAt">): void {
    this.#database.connection
      .prepare(
        `INSERT INTO subagent_runs (run_id, caller_agent_id, subagent_id, name, task, state, created_at, deadline_at)
         VALUES (?, ?, ?, ?, ?, 'todo', ?, ?)`,
      )
      .run(run.id, run.callerAgentId, run.subagentId, run.name, run.task, run.createdAt, run.deadlineAt);
  }

  setMessage(runId: string, messageId: string): void {
    this.#database.connection.prepare("UPDATE subagent_runs SET message_id = ? WHERE run_id = ?").run(messageId, runId);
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
  };
}
