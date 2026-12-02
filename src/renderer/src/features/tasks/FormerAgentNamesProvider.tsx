import { FormerAgentNamesContext } from "@openbot/ui/features/conversation/former-agent-names";
import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";

/** Gives the deleted sub-agents of the current server their names back, from the sub-agents board. */
export function FormerAgentNamesProvider(props: { serverId: string | null; children: JSX.Element }) {
  const [names, setNames] = createSignal<ReadonlyMap<string, string>>(new Map());
  const asked = new Set<string>();
  const key = (serverId: string, agentId: string) => `${serverId}\n${agentId}`;
  const load = (serverId: string) =>
    window.openbot.agent.listSubagentRuns(serverId).then(
      (runs) =>
        setNames((current) => {
          const next = new Map(current);
          for (const run of runs) next.set(key(serverId, run.subagentId), run.name);
          return next;
        }),
      () => undefined,
    );
  const lookup = (agentId: string) => {
    const serverId = props.serverId;
    if (!serverId) return undefined;
    const id = key(serverId, agentId);
    const name = names().get(id);
    if (name !== undefined || asked.has(id)) return name;
    // ponytail: one fetch per unknown id; an id asked before its sub-agent existed stays unnamed until reload.
    asked.add(id);
    queueMicrotask(() => void load(serverId));
    return undefined;
  };
  return <FormerAgentNamesContext value={lookup}>{props.children}</FormerAgentNamesContext>;
}
