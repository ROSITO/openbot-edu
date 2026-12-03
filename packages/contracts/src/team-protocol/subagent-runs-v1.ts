import { INPUT_LIMITS } from "../input-limits";
import {
  isSubagentRuns,
  SUBAGENT_RESULT_LIMIT,
  SUBAGENT_RUN_STATES,
  SUBAGENT_TOOLS_LIMIT,
  type SubagentRun,
} from "../ipc-subagent-runs";
import { isDynamicRecord } from "../runtime-values";
import {
  adminRoute,
  count,
  empty,
  fields,
  identifier,
  list,
  nullable,
  type OptionalRouteCodec,
  oneOf,
  string,
} from "./admin-wire";

/** The sub-agents board of a remote server: list its runs and stop one. */
export const SUBAGENT_RUNS_CAPABILITY = "subagent-runs-v1";

export const SUBAGENT_RUNS_ROUTES = {
  list: "/v1/subagent-runs/list",
  stop: "/v1/subagent-runs/stop",
} as const;

/** The host sends the newest runs only. */
export const SUBAGENT_RUNS_LIST_LIMIT = 200;

// The optional fields came after the first release of the route: older hosts leave them out.
const run = fields(
  {
    id: identifier,
    callerAgentId: identifier,
    subagentId: identifier,
    name: string(200),
    task: string(INPUT_LIMITS.messageText),
    state: oneOf(...SUBAGENT_RUN_STATES),
    result: nullable(string(SUBAGENT_RESULT_LIMIT)),
    error: nullable(string(SUBAGENT_RESULT_LIMIT)),
    createdAt: string(160),
    startedAt: nullable(string(160)),
    finishedAt: nullable(string(160)),
    deadlineAt: string(160),
  },
  {
    batchId: nullable(identifier),
    toolsUsed: nullable(list(string(200), SUBAGENT_TOOLS_LIMIT)),
    toolCalls: nullable(count),
  },
);

export const SUBAGENT_RUNS_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [SUBAGENT_RUNS_ROUTES.list, adminRoute(empty, fields({ runs: list(run, SUBAGENT_RUNS_LIST_LIMIT) }))],
  [SUBAGENT_RUNS_ROUTES.stop, adminRoute(fields({ runId: identifier }), empty)],
]);

export function decodeSubagentRunsResponse(value: unknown): SubagentRun[] {
  if (!isDynamicRecord(value) || !isSubagentRuns(value.runs)) throw new Error("Invalid sub-agent runs.");
  return value.runs;
}
