# Builds release\app: the files the installer puts on users' PCs.
# NStudio is open source, so these are the same plain files as the repository (no scrambling).
# update.json points at the public n1r0ntv/nstudio repo, which installed copies update from.
param([switch]$Lite)  # kept so older build commands still work; the app files are the same either way.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root 'release\app'
if (Test-Path $app) { Remove-Item $app -Recurse -Force }
New-Item -ItemType Directory -Force $app | Out-Null
Copy-Item (Join-Path $root 'dist') $app -Recurse
$py = @('app_update', 'credential_store', 'integrations', 'joiner', 'local_server', 'longform', 'startup_tools', 'vision')
foreach ($m in $py) { Copy-Item (Join-Path $root "$m.py") $app }
foreach ($f in 'START-NSTUDIO.bat', 'README.md', 'THIRD-PARTY-NOTICES.md', 'LICENSE') {
  $p = Join-Path $root $f
  if (Test-Path $p) { Copy-Item $p $app }
}
'{"repo": "n1r0ntv/nstudio", "branch": "main"}' | Set-Content (Join-Path $app 'update.json') -Encoding ascii
