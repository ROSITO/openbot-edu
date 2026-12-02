import type { OpenBotMigration } from "./migration";

// One row per task an agent gave to a temporary sub-agent with `openbot.start_subagent`: the
// sub-agents board. The row outlives the sub-agent, which OpenBot deletes after its answer, so the
// board keeps its name, task and result. `caller_agent_id` carries no foreign key, as in every table
// keyed by an agent: `hardDeleteAgent` removes the rows of a deleted caller.
export const V71_SUBAGENT_RUNS_SQL = `
  CREATE TABLE IF NOT EXISTS subagent_runs (
    run_id TEXT PRIMARY KEY,
    caller_agent_id TEXT NOT NULL,
    subagent_id TEXT NOT NULL,
    name TEXT NOT NULL,
    task TEXT NOT NULL,
    message_id TEXT,
    state TEXT NOT NULL CHECK(state IN ('todo', 'running', 'done', 'failed')),
    result TEXT,
    error TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT,
    deadline_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS subagent_runs_caller ON subagent_runs(caller_agent_id);
`;

export const migration: OpenBotMigration = {
  version: 71,
  name: "subagent-runs",
  up: (db) => db.exec(V71_SUBAGENT_RUNS_SQL),
};

/** The empty table that migration tests expect after this migration. */
export const SUBAGENT_RUN_TABLES_AFTER_MIGRATION: Record<string, never[]> = { subagent_runs: [] };
