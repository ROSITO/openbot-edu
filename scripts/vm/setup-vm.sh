#!/bin/bash
# OpenBot Éducation, macOS and Linux: creates the Lima VM where the agents run, then installs this
# OpenBot source in it. Run it again after a `git pull` to update OpenBot in the VM.
#
# The VM shares only ~/OpenBot-Partage with this computer, and its firewall lets out only the allowed
# AI services (see resources/vm/openbot-egress). The app finds the VM by its name (openbot-edu) at start.
set -euo pipefail
VM=${OPENBOT_EDU_VM:-openbot-edu}
SHARE=$HOME/OpenBot-Partage
root=$(cd "$(dirname "$0")/../.." && pwd)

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
git -C "$root" ls-files --cached --others --exclude-standard >"$work/files"
tar -czf "$work/openbot-src.tar.gz" -C "$root" -T "$work/files"
limactl copy "$work/openbot-src.tar.gz" "$root/resources/vm/provision.sh" "$VM:/tmp/"
limactl shell --tty=false --workdir / "$VM" -- bash /tmp/provision.sh /tmp/openbot-src.tar.gz
limactl shell --tty=false --workdir / "$VM" -- rm -f /tmp/provision.sh /tmp/openbot-src.tar.gz
echo "Done. Start OpenBot: the agents of the server \"Machine virtuelle\" run in the VM \"$VM\"."
