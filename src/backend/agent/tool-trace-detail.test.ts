import { describe, expect, it } from "vitest";
import { toolTraceDetail } from "./thread-items";

describe("toolTraceDetail", () => {
  it("names the tools a code-mode execute called, once they are known", () => {
    const running = { type: "toolCall", id: "call-1", name: "execute", arguments: { code: "…" } };
    expect(toolTraceDetail(running).stepTool).toBe("execute");
    const done = {
      ...running,
      result: {
        metadata: {
          toolCalls: [
            { tool: "openbot.tool_call", input: { name: "openbot.web_search" } },
            { tool: "openbot.send_message" },
            { tool: "openbot.tool_call", input: { name: "openbot.web_search" } },
          ],
        },
      },
    };
    expect(toolTraceDetail(done).stepTool).toBe("openbot.web_search, openbot.send_message");
    expect(toolTraceDetail({ ...running, result: { metadata: { toolCalls: [] } } }).stepTool).toBe("code");
    expect(toolTraceDetail({ ...running, result: { content: [{ type: "text", text: "haiku" }] } }).stepTool).toBe(
      "code",
    );
  });

  it("keeps a shell command as a command with no tool name", () => {
    const detail = toolTraceDetail({ type: "commandExecution", id: "command-1", command: "ls" });
    expect(detail).toMatchObject({ command: "ls", stepTool: null });
  });
});
