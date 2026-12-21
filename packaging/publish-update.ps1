# Publish a new NStudio version so every installed copy auto-updates.
#   powershell -ExecutionPolicy Bypass -File packaging\publish-update.ps1 -Version 1.1 -Notes "Faster timeline"
# 1. Bumps dist\version.json and pushes the readable source to the PRIVATE repo (n1r0ntv/nstudio).
# 2. Builds the protected app files (packaging\make-app.ps1) and pushes them to the PUBLIC
#    repo n1r0ntv/nstudio-releases, which installed copies download updates from.
#    The public repo only ever holds scrambled JavaScript and compiled Python.
param(
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$Notes = ''
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$git = (Get-Command git -ErrorAction SilentlyContinue).Source
if (-not $git) { $git = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\native\git\cmd\git.exe' }
if (-not (Test-Path $git)) { throw 'Git was not found. Install Git for Windows first.' }
if (-not (Test-Path .git)) { throw 'This folder is not connected to GitHub yet.' }
$current = (Get-Content dist\version.json -Raw | ConvertFrom-Json).version
$parse = { param($v) [version](($v.TrimStart('v') + '.0.0').Split('.')[0..2] -join '.') }
if ((& $parse $Version) -le (& $parse $current)) { throw "Version $Version must be newer than $current." }
$utf8 = New-Object Text.UTF8Encoding $false
[IO.File]::WriteAllText((Join-Path $root 'dist\version.json'), (@{ version = $Version; notes = $Notes } | ConvertTo-Json -Compress) + "`n", $utf8)
& $git add -A
& $git commit -m "NStudio v$Version" -m $Notes
& $git push origin main
if ($LASTEXITCODE) { throw 'Pushing the private source repo failed.' }

& (Join-Path $PSScriptRoot 'make-app.ps1')
$app = Join-Path $root 'release\app'
if (-not (Test-Path (Join-Path $app '.git'))) {
  & $git -C $app init -q -b main
  & $git -C $app remote add origin https://github.com/n1r0ntv/nstudio-releases.git
}
& $git -C $app add -A
& $git -C $app commit -q -m "NStudio v$Version" -m $Notes
& $git -C $app push -u origin main
if ($LASTEXITCODE) { throw 'Pushing the public releases repo failed.' }
Write-Host "Published NStudio v$Version. Installed copies update the next time they start."
