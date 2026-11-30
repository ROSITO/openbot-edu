import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { LOCAL_EDITION } from "../backend/local-edition";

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

/** La commande qui lance un serveur de cet ordinateur dans la VM : Electron en mode Node, avec le lanceur. */
export function localVmLauncher(vm: LocalVm, resourcesRoot: string) {
  return {
    executable: process.execPath,
    args: [join(resourcesRoot, "vm", "vm-child.cjs")],
    env: { ELECTRON_RUN_AS_NODE: "1", OPENBOT_EDU_VM: vm.name, OPENBOT_EDU_VM_TOOL: vm.tool },
  };
}

/** Arrête la VM à la fermeture de l'appli. */
export function stopLocalVm(vm: LocalVm): void {
  const args = process.platform === "win32" ? ["--terminate", vm.name] : ["stop", "--tty=false", vm.name];
  spawnSync(vm.tool, args, { timeout: 60_000, windowsHide: true, stdio: "ignore" });
}
