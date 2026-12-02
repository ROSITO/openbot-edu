import { ChatActionMarker } from "@openbot/ui/features/conversation/ChatActionMarker";
import { FormerAgentNamesContext } from "@openbot/ui/features/conversation/former-agent-names";
import { render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

const marker = {
  kind: "agent-message" as const,
  direction: "incoming" as const,
  sourceAgentId: "sub-1",
  targetDeliveries: [{ agentId: "chief", status: "completed" as const }],
  status: "completed" as const,
  timestamp: "2026-12-02T10:00:00.000Z",
  messageId: "message-1",
  replyToMessageId: null,
  expectsReply: false,
};

describe("a message from a deleted sub-agent", () => {
  it("shows the sub-agent's name instead of Unavailable agent", () => {
    render(() => (
      <FormerAgentNamesContext value={(id) => (id === "sub-1" ? "Resumeur" : undefined)}>
        <ChatActionMarker marker={marker} agents={[]} onSelectAgent={vi.fn()} />
      </FormerAgentNamesContext>
    ));
    expect(screen.getAllByText("Resumeur").length).toBeGreaterThan(0);
    expect(screen.queryByText("Unavailable agent")).toBeNull();
  });

  it("still says Unavailable agent for an agent with no known name", () => {
    render(() => <ChatActionMarker marker={marker} agents={[]} onSelectAgent={vi.fn()} />);
    expect(screen.getAllByText("Unavailable agent").length).toBeGreaterThan(0);
  });
});
