import { createServer, type Socket } from "node:net";
import { describe, expect, it } from "vitest";
import { waitForLocalApi } from "./local-vm";

describe("waitForLocalApi", () => {
  it("waits for an HTTP answer, not just an accepted connection (Lima's relay accepts at once)", async () => {
    let answering = false;
    const sockets: Socket[] = [];
    const server = createServer((socket) => {
      sockets.push(socket);
      socket.on("error", () => undefined);
      if (answering) socket.end("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    setTimeout(() => {
      answering = true;
    }, 1200);
    const started = Date.now();
    await waitForLocalApi(`http://127.0.0.1:${port}`);
    expect(Date.now() - started).toBeGreaterThanOrEqual(1200);
    for (const socket of sockets) socket.destroy();
    server.close();
  }, 15_000);
});
