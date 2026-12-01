# OpenBot Éducation, Windows: creates the WSL2 distribution where the agents run (Ubuntu 24.04),
# then installs OpenBot in it.
# - From a Git checkout (scripts\vm\setup-vm.ps1): installs this source. Run it again after a `git pull`.
# - From the installed app (...\resources\vm\setup-vm.ps1): downloads the source of the app version from GitHub.
# Needs WSL 2.4.4 or later (wsl --update) for `wsl --install --name`.
#
# The distribution sees only %USERPROFILE%\OpenBot-Partage (mounted at /mnt/openbot-partage): automatic
# drive mounts and Windows interop are off, so an agent can neither read C:\ nor start a Windows program.
# Its firewall lets agents reach the Internet but not the local network nor this computer
# (see resources/vm/openbot-egress).
param([string]$Name = "openbot-edu")
$ErrorActionPreference = "Stop"
$repo = "https://github.com/ROSITO/openbot-edu"
$share = Join-Path $HOME "OpenBot-Partage"
New-Item -ItemType Directory -Force $share | Out-Null

function Test-Distribution {
  $names = (wsl.exe --list --quiet) -replace "`0", "" | ForEach-Object { $_.Trim() }
  return $names -contains $Name
}
function Invoke-Guest([string]$User, [string]$Command) {
  wsl.exe --distribution $Name --user $User --cd / --exec bash -c $Command
  if ($LASTEXITCODE -ne 0) { throw "WSL command failed ($LASTEXITCODE): $Command" }
}

if (-not (Test-Distribution)) {
  wsl.exe --install Ubuntu-24.04 --name $Name --no-launch
  if ($LASTEXITCODE -ne 0 -or -not (Test-Distribution)) { throw "WSL could not install Ubuntu 24.04 as $Name. Run wsl --update, then try again." }
  Invoke-Guest root "id openbot >/dev/null 2>&1 || useradd --create-home --shell /bin/bash openbot; echo 'openbot ALL=(ALL) NOPASSWD:ALL' >/etc/sudoers.d/openbot; chmod 0440 /etc/sudoers.d/openbot"
}

# drvfs takes C:/path with spaces written \040 in fstab.
$shareFs = ($share -replace "\\", "/") -replace " ", "\040"
$wslConf = @"
[boot]
systemd=true
[automount]
enabled=false
mountFsTab=true
[interop]
enabled=false
appendWindowsPath=false
[user]
default=openbot
"@
$fstab = "$shareFs /mnt/openbot-partage drvfs defaults,uid=1000,gid=1000,metadata 0 0"
function ConvertTo-Base64([string]$Text) {
  [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($Text -replace "`r", "") + "`n"))
}
Invoke-Guest root "mkdir -p /mnt/openbot-partage; echo $(ConvertTo-Base64 $wslConf) | base64 -d >/etc/wsl.conf; echo $(ConvertTo-Base64 $fstab) | base64 -d >/etc/fstab"
wsl.exe --terminate $Name | Out-Null

# The source goes through the shared folder: the distribution sees no other Windows folder.
$files = Join-Path $env:TEMP "openbot-edu-files.txt"
$archive = Join-Path $share ".openbot-src.tar.gz"
$checkout = Join-Path $PSScriptRoot "..\.."
if ((Test-Path (Join-Path $checkout ".git")) -and (Test-Path (Join-Path $checkout "resources\vm\provision.sh"))) {
  $root = (Resolve-Path $checkout).Path
  git -C $root ls-files --cached --others --exclude-standard | Set-Content -Encoding ascii $files
  & (Join-Path $env:SystemRoot "System32\tar.exe") -czf $archive -C $root -T $files
  Copy-Item (Join-Path $root "resources\vm\provision.sh") (Join-Path $share ".openbot-provision.sh")
  $strip = 0
} else {
  $version = (Get-Content (Join-Path $PSScriptRoot "VERSION") -Raw).Trim()
  Write-Host "Downloading OpenBot Education $version..."
  $ProgressPreference = "SilentlyContinue"
  Invoke-WebRequest "$repo/archive/refs/tags/v$version.tar.gz" -OutFile $archive -UseBasicParsing
  Copy-Item (Join-Path $PSScriptRoot "provision.sh") (Join-Path $share ".openbot-provision.sh")
  $strip = 1
}
try {
  Invoke-Guest openbot "sed -i 's/\r$//' /mnt/openbot-partage/.openbot-provision.sh && bash /mnt/openbot-partage/.openbot-provision.sh /mnt/openbot-partage/.openbot-src.tar.gz $strip"
} finally {
  Remove-Item -Force (Join-Path $share ".openbot-src.tar.gz"), (Join-Path $share ".openbot-provision.sh"), $files -ErrorAction SilentlyContinue
}
Write-Host "Done. Start OpenBot: the agents of the server ""Machine virtuelle"" run in the WSL distribution ""$Name""."
