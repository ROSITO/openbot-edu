import type { OpenBotMigration } from "./migration";

// Runs started by one `openbot.start_subagent` call share a `batch_id`. `max_parallel` caps how many
// of them get their task at once; the others wait in "todo" with no `message_id`, and `thread_id`,
// `turn_id` and `call_id` keep what is needed to send their task later. With `wait_all`, the caller
// gets one summary when the whole batch is over. `tools_used` (a JSON array) and `tool_calls` come
// from the sub-agent's turn trace, so the board shows whether a result rests on any tool at all.
const COLUMNS = [
  "batch_id TEXT",
  "wait_all INTEGER NOT NULL DEFAULT 0",
  "max_parallel INTEGER NOT NULL DEFAULT 8",
  "timeout_minutes INTEGER NOT NULL DEFAULT 30",
  "thread_id TEXT",
  "turn_id TEXT",
  "call_id TEXT",
  "tools_used TEXT",
  "tool_calls INTEGER",
];

export const migration: OpenBotMigration = {
  version: 72,
  name: "subagent-batches",
  // Adds only the missing columns, so a replayed history does not fail.
  up: (db) => {
    const present = new Set(
      db
        .prepare("PRAGMA table_info(subagent_runs)")
        .all()
        .map((column) => column.name),
    );
    for (const column of COLUMNS)
      if (!present.has(column.split(" ")[0] ?? "")) db.exec(`ALTER TABLE subagent_runs ADD COLUMN ${column}`);
    db.exec("CREATE INDEX IF NOT EXISTS subagent_runs_batch ON subagent_runs(batch_id)");
  },
};
