#!/bin/bash
# Guest side (Ubuntu 24.04 in Lima or WSL2), run by scripts/vm/setup-vm.sh or setup-vm.ps1 as the VM user
# with sudo. Installs the OpenBot packages, Bun and this OpenBot source, builds it, then installs the server
# entry (/opt/openbot-edu/child) and the outbound firewall (openbot-egress, every 10 minutes).
# Usage: provision.sh <source.tar.gz> [path components to strip: 1 for a GitHub archive]
set -euo pipefail
source_archive=${1:?usage: provision.sh <source.tar.gz>}
BUN_VERSION=1.4.2
app=/opt/openbot-edu

sudo install -d -o "$(id -u)" -g "$(id -g)" "$app" "$app/src"
tar -xzf "$source_archive" -C "$app/src" --strip-components="${2:-0}"
sudo DEBIAN_FRONTEND=noninteractive apt-get update -qq
sed -e '/^#/d' -e '/^$/d' -e '/^apparmor$/d' "$app/src/scripts/hosting/packages.txt" |
  xargs sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
    curl unzip nftables ripgrep netcat-openbsd >/dev/null
if [ "$(~/.bun/bin/bun --version 2>/dev/null)" != "$BUN_VERSION" ]; then
  curl -fsSL https://bun.sh/install | bash -s "bun-v$BUN_VERSION" >/dev/null
fi
cd "$app/src"
~/.bun/bin/bun install --frozen-lockfile
~/.bun/bin/bun run build
install -m 0755 resources/vm/child "$app/child"
sudo install -o root -g root -m 0755 resources/vm/openbot-egress "$app/openbot-egress"
sudo tee /etc/systemd/system/openbot-egress.service >/dev/null <<UNIT
[Unit]
Description=OpenBot VM outbound firewall
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
ExecStart=$app/openbot-egress
UNIT
sudo tee /etc/systemd/system/openbot-egress.timer >/dev/null <<UNIT
[Timer]
OnBootSec=0
OnUnitActiveSec=10min
[Install]
WantedBy=timers.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now openbot-egress.timer
sudo systemctl restart openbot-egress.service
echo "OpenBot is ready in this VM."
