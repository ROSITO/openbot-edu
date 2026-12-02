import { createContext, useContext } from "solid-js";

/** Name of an agent that no longer exists (a finished temporary sub-agent), for the markers that still show it. */
export const FormerAgentNamesContext = createContext<(agentId: string) => string | undefined>(() => undefined);

export function useFormerAgentName(): (agentId: string) => string | undefined {
  return useContext(FormerAgentNamesContext);
}
