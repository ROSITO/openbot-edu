import {
  SUBAGENT_RUNS_CAPABILITY,
  SUBAGENT_RUNS_LIST_LIMIT,
  SUBAGENT_RUNS_ROUTES,
} from "@openbot/contracts/team-protocol/subagent-runs-v1";
import type { TeamApiAgents } from "./dependencies";
import { HttpError } from "./http-error";
import type { RouteOutcome, TeamApiRequestContext } from "./request-context";
import { readJson, requireAgentLevel, stringField } from "./request-helpers";

/** The sub-agents board: runs whose caller this member can chat with, and stopping one of them. */
export async function routeSubagentRuns(
  context: TeamApiRequestContext,
  agents: Pick<TeamApiAgents, "listSubagentRuns" | "stopSubagentRun" | "listAgents">,
  hiddenAgentIds: ReadonlySet<string>,
): Promise<RouteOutcome> {
  const { method, url, capabilities, request, json } = context;
  if (method !== "POST" || (url.pathname !== SUBAGENT_RUNS_ROUTES.list && url.pathname !== SUBAGENT_RUNS_ROUTES.stop))
    return "unmatched";
  if (!capabilities.has(SUBAGENT_RUNS_CAPABILITY))
    throw new HttpError(400, "This client does not support the sub-agents board.");
  const body = await readJson(request);
  const agentIds = new Set(agents.listAgents().map((agent) => agent.id));
  const visible = agents.listSubagentRuns().filter((run) => {
    if (hiddenAgentIds.has(run.callerAgentId) || !agentIds.has(run.callerAgentId)) return false;
    try {
      requireAgentLevel(context, run.callerAgentId, "chat");
      return true;
    } catch {
      return false;
    }
  });
  if (url.pathname === SUBAGENT_RUNS_ROUTES.list) return json(200, { runs: visible.slice(-SUBAGENT_RUNS_LIST_LIMIT) });
  const runId = stringField(body, "runId");
  if (!visible.some((run) => run.id === runId)) throw new HttpError(404, "No sub-agent run has this id.");
  await agents.stopSubagentRun(runId);
  return json(200, {});
}
