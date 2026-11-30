import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { connect } from "node:net";
import { basename, win32 } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { LOCAL_EDITION } from "../backend/local-edition";
import { LOCAL_SERVER_ENVIRONMENT } from "./local-server-child";
import type { SpawnChild } from "./local-servers/local-servers";

/**
 * Édition locale : la VM où tournent les « serveurs de cet ordinateur ».
 * macOS et Linux : une instance Lima ; Windows : une distribution WSL2.
 * `scripts/vm/setup-vm.sh` ou `setup-vm.ps1` la crée. OPENBOT_EDU_VM=0 garde les serveurs sur l'ordinateur.
 */
export interface LocalVm {
  readonly name: string;
  /** limactl (macOS, Linux) ou wsl.exe (Windows). */
  readonly tool: string;
}

const DEFAULT_VM = "openbot-edu";
const VM_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function findLimactl(): string | null {
  const found = spawnSync(process.platform === "win32" ? "where" : "which", ["limactl"], { encoding: "utf8" });
  const path = found.status === 0 ? found.stdout.split(/\r?\n/)[0]?.trim() : "";
  if (path) return path;
  return ["/opt/homebrew/bin/limactl", "/usr/local/bin/limactl"].find((candidate) => existsSync(candidate)) ?? null;
}

function vmExists(tool: string, name: string): boolean {
  if (process.platform === "win32") {
    // wsl.exe écrit sa liste en UTF-16LE.
    const listed = spawnSync(tool, ["--list", "--quiet"], { encoding: "utf16le", windowsHide: true });
    return listed.status === 0 && listed.stdout.split(/\r?\n/).some((line) => line.replace(/\0/g, "").trim() === name);
  }
  const listed = spawnSync(tool, ["list", "--quiet"], { encoding: "utf8" });
  return listed.status === 0 && listed.stdout.split(/\r?\n/).some((line) => line.trim() === name);
}

function detectLocalVm(): LocalVm | null {
  if (!LOCAL_EDITION) return null;
  const wanted = process.env.OPENBOT_EDU_VM?.trim();
  if (wanted === "0" || wanted === "off") return null;
  const name = wanted || DEFAULT_VM;
  if (!VM_NAME.test(name)) return null;
  const tool = process.platform === "win32" ? "wsl.exe" : findLimactl();
  if (!tool || !vmExists(tool, name)) return null;
  return { name, tool };
}

export const LOCAL_VM: LocalVm | null = detectLocalVm();

const GUEST_ENTRY = "/opt/openbot-edu/child";
/** Windows : setup-vm.ps1 monte le dossier partagé ici. Lima le monte à son chemin sur l'hôte. */
const WSL_SHARE = "/mnt/openbot-partage";

/**
 * Lance un « serveur de cet ordinateur » dans la VM, à la place du processus OpenBot local.
 * Les valeurs OPENBOT_LOCAL_SERVER_* passent sur l'entrée standard avant le flux de contrôle,
 * jamais en argument : le mot de passe du serveur n'apparaît dans aucune ligne de commande.
 */
export function localVmSpawn(vm: LocalVm): SpawnChild {
  return (_command, args, options) => {
    const userData = args.find((argument) => argument.startsWith("--user-data-dir="))?.slice(16) ?? "";
    const env = { ...options.env };
    const agentRoot = env[LOCAL_SERVER_ENVIRONMENT.agentRoot] ?? "";
    const values: Record<string, string> = {
      OPENBOT_EDU_SERVER_ID: basename(userData),
      [LOCAL_SERVER_ENVIRONMENT.child]: env[LOCAL_SERVER_ENVIRONMENT.child] ?? "1",
      [LOCAL_SERVER_ENVIRONMENT.agentRoot]:
        process.platform === "win32" ? `${WSL_SHARE}/${win32.basename(agentRoot)}` : agentRoot,
      [LOCAL_SERVER_ENVIRONMENT.name]: env[LOCAL_SERVER_ENVIRONMENT.name] ?? "",
      [LOCAL_SERVER_ENVIRONMENT.secret]: env[LOCAL_SERVER_ENVIRONMENT.secret] ?? "",
    };
    for (const name of Object.values(LOCAL_SERVER_ENVIRONMENT)) delete env[name];
    if (Object.values(values).some((value) => /[\r\n]/.test(value)))
      throw new Error("A server value has a line break.");
    const guest =
      process.platform === "win32"
        ? ["--distribution", vm.name, "--cd", "/", "--exec", GUEST_ENTRY]
        : ["shell", "--start", "--tty=false", "--workdir", "/", vm.name, "--", GUEST_ENTRY];
    const child = spawn(vm.tool, guest, { stdio: ["pipe", "pipe", "pipe"], env, windowsHide: true });
    child.stdin?.on("error", () => undefined);
    child.stdin?.write(
      `${Object.entries(values)
        .map(([name, value]) => `${name}=${value}`)
        .join("\n")}\n\n`,
    );
    return child;
  };
}

function portAnswers(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const done = (answered: boolean) => {
      socket.destroy();
      resolve(answered);
    };
    socket.setTimeout(1000, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

/** Le serveur de la VM se dit prêt un peu avant que Lima ou WSL transmette son port : on attend qu'il réponde. */
export async function waitForLocalApi(apiUrl: string): Promise<void> {
  const port = Number(URL.parse(apiUrl)?.port);
  if (!port) return;
  for (let attempt = 0; attempt < 300 && !(await portAnswers(port)); attempt++) await sleep(100);
}

/** Arrête la VM à la fermeture de l'appli. */
export function stopLocalVm(vm: LocalVm): void {
  const args = process.platform === "win32" ? ["--terminate", vm.name] : ["stop", "--tty=false", vm.name];
  spawnSync(vm.tool, args, { timeout: 60_000, windowsHide: true, stdio: "ignore" });
}
