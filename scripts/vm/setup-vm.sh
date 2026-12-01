#!/bin/bash
# OpenBot Éducation, macOS and Linux: creates the Lima VM where the agents run, then installs OpenBot in it.
# - From a Git checkout (scripts/vm/setup-vm.sh): installs this source. Rerun it after a `git pull`.
# - From the installed app (…/Resources/vm/setup-vm.sh): downloads the source of the app version from GitHub.
#
# The VM shares only ~/OpenBot-Partage with this computer. Its firewall lets agents reach the Internet
# but not the local network nor this computer (see resources/vm/openbot-egress). The app finds the VM by its name (openbot-edu) at start.
set -euo pipefail
VM=${OPENBOT_EDU_VM:-openbot-edu}
SHARE=$HOME/OpenBot-Partage
here=$(cd "$(dirname "$0")" && pwd)
REPO=https://github.com/ROSITO/openbot-edu

if ! command -v limactl >/dev/null; then
  echo "Lima is missing. macOS: brew install lima. Linux: https://lima-vm.io/docs/installation/ (with QEMU and KVM)." >&2
  exit 1
fi
mkdir -p "$SHARE"
if ! limactl list --quiet | grep -qx "$VM"; then
  case $(uname -s) in
    Darwin) engine=(--vm-type vz --mount-type virtiofs) ;;
    *) engine=(--vm-type qemu --mount-type 9p) ;;
  esac
  # Only the shared folder is mounted: Lima mounts the whole home folder by default.
  limactl create --tty=false --name "$VM" template:ubuntu-24.04 "${engine[@]}" --cpus 4 --memory 4 --disk 30 \
    --set ".mounts=[{\"location\":\"$SHARE\",\"writable\":true}] | .containerd.system=false | .containerd.user=false"
fi
limactl start --tty=false "$VM"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if root=$(git -C "$here/../.." rev-parse --show-toplevel 2>/dev/null) && [ -f "$root/resources/vm/provision.sh" ]; then
  git -C "$root" ls-files --cached --others --exclude-standard >"$work/files"
  tar -czf "$work/openbot-src.tar.gz" -C "$root" -T "$work/files"
  cp "$root/resources/vm/provision.sh" "$work/"
  strip=0
else
  version=$(cat "$here/VERSION")
  echo "Downloading OpenBot Éducation $version..."
  curl -fsSL "$REPO/archive/refs/tags/v$version.tar.gz" -o "$work/openbot-src.tar.gz"
  cp "$here/provision.sh" "$work/"
  strip=1
fi
limactl copy "$work/openbot-src.tar.gz" "$work/provision.sh" "$VM:/tmp/"
limactl shell --tty=false --workdir / "$VM" -- bash /tmp/provision.sh /tmp/openbot-src.tar.gz "$strip"
limactl shell --tty=false --workdir / "$VM" -- rm -f /tmp/provision.sh /tmp/openbot-src.tar.gz
echo "Done. Start OpenBot: the agents of the server \"Machine virtuelle\" run in the VM \"$VM\"."
