import { INPUT_LIMITS } from "./input-limits";
import { isBoundedString, isIdentifier } from "./ipc-bounded-values";
import { isDynamicRecord, isOneOf } from "./runtime-values";

/** Kanban columns of the tasks an agent gave to temporary sub-agents. */
export const SUBAGENT_RUN_STATES = ["todo", "running", "done", "failed"] as const;
export type SubagentRunState = (typeof SUBAGENT_RUN_STATES)[number];

export const SUBAGENT_RESULT_LIMIT = 4000;

export interface SubagentRun {
  id: string;
  callerAgentId: string;
  subagentId: string;
  name: string;
  task: string;
  state: SubagentRunState;
  result: string | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  deadlineAt: string;
}

function isSubagentRun(value: unknown): value is SubagentRun {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.id) &&
    isIdentifier(value.callerAgentId) &&
    isIdentifier(value.subagentId) &&
    isBoundedString(value.name, 200) &&
    isBoundedString(value.task, INPUT_LIMITS.messageText) &&
    isOneOf(SUBAGENT_RUN_STATES, value.state) &&
    (value.result === null || isBoundedString(value.result, SUBAGENT_RESULT_LIMIT)) &&
    (value.error === null || isBoundedString(value.error, SUBAGENT_RESULT_LIMIT)) &&
    isBoundedString(value.createdAt, 160) &&
    (value.startedAt === null || isBoundedString(value.startedAt, 160)) &&
    (value.finishedAt === null || isBoundedString(value.finishedAt, 160)) &&
    isBoundedString(value.deadlineAt, 160)
  );
}

export function isSubagentRuns(value: unknown): value is SubagentRun[] {
  return Array.isArray(value) && value.every(isSubagentRun);
}
