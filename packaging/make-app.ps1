# Builds release\app: the files NStudio users get, with the code protected.
#  - dist\*.js (NStudio's own scripts) scrambled by packaging\protect.cjs; third-party bundles unchanged.
#  - the Python engine compiled to _<module>.pyc with tiny loaders (packaging\protect_py.py).
#  - update.json points at the public n1r0ntv/nstudio-releases repo, so updates never expose the source.
# -Lite keeps plain Python, because the Lite installer may download a different Python version.
param([switch]$Lite)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root 'release\app'
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (!$node) { . (Join-Path $root 'development\env.ps1'); $node = (Get-Command node).Source }
if (!(Test-Path (Join-Path $root 'development\obfuscator\node_modules\javascript-obfuscator'))) {
  throw 'javascript-obfuscator is missing: run  node development\npm-tool\package\bin\npm-cli.js install javascript-obfuscator@4  in development\obfuscator.'
}
# Keep a .git folder if release\app is a checkout of nstudio-releases.
if (Test-Path $app) { Get-ChildItem $app -Force | Where-Object Name -ne '.git' | Remove-Item -Recurse -Force }
New-Item -ItemType Directory -Force $app | Out-Null
& $node (Join-Path $PSScriptRoot 'protect.cjs') $root $app
if ($LASTEXITCODE) { throw 'Scrambling the editor code failed.' }
$py = @('app_update', 'credential_store', 'integrations', 'local_server', 'longform', 'startup_tools', 'vision')
if ($Lite) { foreach ($m in $py) { Copy-Item (Join-Path $root "$m.py") $app } }
else { & python (Join-Path $PSScriptRoot 'protect_py.py') $root $app; if ($LASTEXITCODE) { throw 'Compiling the Python engine failed.' } }
foreach ($f in 'START-NSTUDIO.bat', 'README.md', 'THIRD-PARTY-NOTICES.md', 'START-HERE.txt') { Copy-Item (Join-Path $root $f) $app }
'{"repo": "n1r0ntv/nstudio-releases", "branch": "main"}' | Set-Content (Join-Path $app 'update.json') -Encoding ascii
