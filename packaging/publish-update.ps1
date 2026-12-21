# Publish a new NStudio version so every installed copy auto-updates.
#   powershell -ExecutionPolicy Bypass -File packaging\publish-update.ps1 -Version 1.1 -Notes "Faster timeline"
# Bumps dist\version.json and pushes to n1r0ntv/nstudio, the one NStudio repo.
# Installed copies read dist/version.json from it and download the new files, NStudio.exe included.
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
# Rebuild NStudio.exe into packaging\bin when its code changed, so installed copies get it too.
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build-installer.ps1') -LauncherOnly
if ($LASTEXITCODE) { throw 'Building NStudio.exe failed.' }
& $git add -A
& $git commit -m "NStudio v$Version" -m $Notes
& $git push origin main
if ($LASTEXITCODE) { throw 'Pushing to GitHub failed.' }

Write-Host "Published NStudio v$Version. Installed copies update the next time they start."
