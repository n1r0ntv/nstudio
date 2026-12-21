# Builds release\NStudio-Setup.exe with tools that ship with Windows (no downloads).
#   powershell -ExecutionPolicy Bypass -File packaging\build-installer.ps1
# 1. Makes nstudio.ico from dist\nstudio-profile.png.
# 2. Compiles NStudio.exe (Launcher.cs) and the setup program (Setup.cs) with csc.exe.
# 3. Zips the app files + NStudio.exe and appends the ZIP to the setup exe.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'release'
$work = Join-Path $out 'build'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path $csc)) { throw 'The .NET Framework C# compiler was not found.' }
Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $work | Out-Null
Add-Type -AssemblyName System.Drawing, System.IO.Compression, System.IO.Compression.FileSystem

# --- Icon: PNG-compressed ICO with 16-256 px images ---
$src = [Drawing.Image]::FromFile((Join-Path $root 'dist\nstudio-profile.png'))
$sizes = 16, 24, 32, 48, 64, 128, 256
$pngs = foreach ($s in $sizes) {
  $bmp = New-Object Drawing.Bitmap $s, $s
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'HighQuality'; $g.PixelOffsetMode = 'HighQuality'
  $g.DrawImage($src, 0, 0, $s, $s); $g.Dispose()
  $ms = New-Object IO.MemoryStream; $bmp.Save($ms, [Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
  , $ms.ToArray()
}
$src.Dispose()
$ico = Join-Path $work 'nstudio.ico'
$fs = [IO.File]::Create($ico); $w = New-Object IO.BinaryWriter $fs
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $s = $sizes[$i]; $d = $pngs[$i]
  $w.Write([byte]($s % 256)); $w.Write([byte]($s % 256)); $w.Write([byte]0); $w.Write([byte]0)
  $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$d.Length); $w.Write([uint32]$offset)
  $offset += $d.Length
}
foreach ($d in $pngs) { $w.Write($d) }
$w.Close()

# --- Compile ---
$refs = '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll'
$launcher = Join-Path $work 'NStudio.exe'
& $csc /nologo /optimize+ /target:winexe /platform:anycpu "/win32icon:$ico" $refs "/out:$launcher" (Join-Path $PSScriptRoot 'Launcher.cs')
if ($LASTEXITCODE) { throw 'Launcher build failed.' }
$setup = Join-Path $work 'setup-stub.exe'
& $csc /nologo /optimize+ /target:winexe /platform:anycpu "/win32icon:$ico" $refs "/out:$setup" (Join-Path $PSScriptRoot 'Setup.cs')
if ($LASTEXITCODE) { throw 'Setup build failed.' }

# --- Payload: the app files people need (no tests, dev notes, backups or local data) ---
$zip = Join-Path $work 'payload.zip'
$keep = @('dist', 'app_update.py', 'credential_store.py', 'integrations.py', 'local_server.py', 'longform.py',
          'startup_tools.py', 'vision.py', 'START-NSTUDIO.bat', 'update.json', 'README.md', 'THIRD-PARTY-NOTICES.md', 'START-HERE.txt')
$archive = [IO.Compression.ZipFile]::Open($zip, 'Create')
try {
  foreach ($k in $keep) {
    $p = Join-Path $root $k
    if (!(Test-Path $p)) { throw "Missing $k" }
    $files = if ((Get-Item $p).PSIsContainer) { Get-ChildItem $p -Recurse -File } else { Get-Item $p }
    foreach ($f in $files) {
      $rel = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
      if ($rel -match '__pycache__|\.pyc$|\.before-|\.bak$') { continue }
      [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $f.FullName, $rel, 'Optimal')
    }
  }
  [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $launcher, 'NStudio.exe', 'Optimal')
} finally { $archive.Dispose() }

# --- Setup exe = stub + zip + length + marker ---
$final = Join-Path $out 'NStudio-Setup.exe'
$o = [IO.File]::Create($final)
foreach ($part in $setup, $zip) { $b = [IO.File]::OpenRead($part); $b.CopyTo($o); $b.Dispose() }
$len = (Get-Item $zip).Length
$o.Write([BitConverter]::GetBytes([int64]$len), 0, 8)
$m = [Text.Encoding]::ASCII.GetBytes('NSTUDIOZ'); $o.Write($m, 0, 8)
$o.Close()
'{0}  {1:N1} MB' -f $final, ((Get-Item $final).Length / 1MB)
