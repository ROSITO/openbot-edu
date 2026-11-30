// Host side (macOS, Linux, Windows), run by Electron as Node (ELECTRON_RUN_AS_NODE=1).
// LocalServers spawns it in place of a "server on this computer": it runs that server inside the VM.
//
// - The OPENBOT_LOCAL_SERVER_* values go to the VM on standard input, before the control stream,
//   so the server password never appears in a command line on the host or in the VM.
// - The control stream of the app (standard input, or fd 3 on Windows) is passed on after them.
// - The ready line goes to the app only once the server port answers on the host: Lima and WSL
//   forward it a moment after the server is ready, and the app connects as soon as it reads the line.
"use strict";
const { spawn, spawnSync } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const readline = require("node:readline");

const windows = process.platform === "win32";
const vm = process.env.OPENBOT_EDU_VM || "openbot-edu";
const tool = process.env.OPENBOT_EDU_VM_TOOL || (windows ? "wsl.exe" : "limactl");
const GUEST_ENTRY = "/opt/openbot-edu/child";
// Windows: the shared folder is mounted at this path in WSL (setup-vm.ps1). Lima mounts it at its host path.
const WSL_SHARE = "/mnt/openbot-partage";
const READY = "OPENBOT_LOCAL_SERVER_READY ";

const userData = (process.argv.find((argument) => argument.startsWith("--user-data-dir=")) || "").slice(16);
if (!userData) {
  process.stderr.write("vm-child: no --user-data-dir\n");
  process.exit(2);
}
const agentRoot = process.env.OPENBOT_LOCAL_SERVER_ROOT || "";
const guestRoot = windows ? `${WSL_SHARE}/${path.win32.basename(agentRoot)}` : agentRoot;
const values = {
  OPENBOT_EDU_SERVER_ID: path.basename(userData),
  OPENBOT_LOCAL_SERVER_CHILD: process.env.OPENBOT_LOCAL_SERVER_CHILD || "1",
  OPENBOT_LOCAL_SERVER_ROOT: guestRoot,
  OPENBOT_LOCAL_SERVER_NAME: process.env.OPENBOT_LOCAL_SERVER_NAME || "",
  OPENBOT_LOCAL_SERVER_SECRET: process.env.OPENBOT_LOCAL_SERVER_SECRET || "",
};
for (const [name, value] of Object.entries(values)) {
  if (/[\r\n]/.test(value)) {
    process.stderr.write(`vm-child: ${name} has a line break\n`);
    process.exit(2);
  }
}

// Lima starts its VM on request; WSL starts its distribution on the first command.
if (!windows) spawnSync(tool, ["start", "--tty=false", vm], { stdio: "ignore" });
const guestCommand = windows
  ? ["--distribution", vm, "--cd", "/", "--exec", GUEST_ENTRY]
  : ["shell", "--tty=false", "--workdir", "/", vm, "--", GUEST_ENTRY];
const environment = { ...process.env };
for (const name of Object.keys(values)) delete environment[name];
delete environment.ELECTRON_RUN_AS_NODE;
const child = spawn(tool, guestCommand, { stdio: ["pipe", "pipe", "inherit"], env: environment, windowsHide: true });

child.stdin.on("error", () => undefined);
child.stdin.write(
  `${Object.entries(values)
    .map(([name, value]) => `${name}=${value}`)
    .join("\n")}\n\n`,
);
const control = windows ? new net.Socket({ fd: 3, readable: true, writable: false }) : process.stdin;
control.on("error", () => child.stdin.end());
control.pipe(child.stdin);

function portAnswers(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    socket.setTimeout(1000);
    socket.once("connect", () => resolve(socket.destroy() || true));
    socket.once("error", () => resolve(false));
    socket.once("timeout", () => resolve(socket.destroy() && false));
  });
}

async function waitForPort(port) {
  for (let attempt = 0; attempt < 300; attempt++) {
    if (await portAnswers(port)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

// Lines stay in order: each one waits for the one before it.
let queue = Promise.resolve();
readline.createInterface({ input: child.stdout }).on("line", (line) => {
  queue = queue.then(async () => {
    if (line.startsWith(READY)) {
      const port = /"apiUrl":"http:\/\/(?:localhost|127\.0\.0\.1):(\d+)/.exec(line)?.[1];
      if (port) await waitForPort(Number(port));
    }
    process.stdout.write(`${line}\n`);
  });
});

for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => queue.then(() => process.exit(code ?? (signal ? 1 : 0))));
