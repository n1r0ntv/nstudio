# Builds release\NStudio-Setup.exe. Needs Inno Setup 6.7 or newer (free, https://jrsoftware.org/isdl.php).
#   powershell -ExecutionPolicy Bypass -File packaging\build-installer.ps1
# 1. Makes nstudio.ico from dist\nstudio-profile.png.
# 2. Compiles NStudio.exe (Launcher.cs) and the setup program (Setup.cs) with csc.exe.
# 3. Collects the app files + NStudio.exe and packs them into the setup with Inno Setup.
#   Add -Lite for a small installer that downloads Python, tools and models on first start instead.
#   -FfmpegDir picks the FFmpeg build to bundle. The "essentials" build (about 100 MB per exe) has every codec and
#   filter NStudio uses and is half the size of the "full" build; it is used automatically when found.
param([switch]$Lite, [switch]$LauncherOnly, [switch]$Classic, [string]$OutName = 'NStudio-Setup.exe', [string]$FfmpegDir = (Join-Path $env:USERPROFILE 'Desktop\ffmpeg-9.0.2-essentials_build\bin'))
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
$wv2 = Join-Path $PSScriptRoot 'webview2'  # Microsoft WebView2 SDK: NStudio's own app window
$logo = Join-Path $work 'logo.png'
Add-Type -AssemblyName System.Drawing
$src = [Drawing.Image]::FromFile((Join-Path $root 'dist\nstudio-profile.png')); $bm = New-Object Drawing.Bitmap 512, 512
$gr = [Drawing.Graphics]::FromImage($bm); $gr.InterpolationMode = 'HighQualityBicubic'; $gr.DrawImage($src, 0, 0, 512, 512); $bm.Save($logo, [Drawing.Imaging.ImageFormat]::Png); $gr.Dispose(); $bm.Dispose(); $src.Dispose()
& $csc /nologo /optimize+ /target:winexe /platform:anycpu "/win32icon:$ico" $refs "/resource:$logo,logo.png" "/r:$wv2\Microsoft.Web.WebView2.Core.dll" "/r:$wv2\Microsoft.Web.WebView2.WinForms.dll" "/out:$launcher" (Join-Path $PSScriptRoot 'Launcher.cs') (Join-Path $PSScriptRoot 'WizardUi.cs')
if ($LASTEXITCODE) { throw 'Launcher build failed.' }
# packaging\bin\NStudio.exe is the copy installed PCs update to (app_update.py). Only replaced when the
# launcher source changed, so publishing an editor update does not make everyone download a new exe.
$bin = Join-Path $PSScriptRoot 'bin'; New-Item -ItemType Directory -Force $bin | Out-Null
$hashFile = Join-Path $bin 'source.sha256'
$srcHash = (Get-FileHash -Algorithm SHA256 -InputStream ([IO.MemoryStream]::new([Text.Encoding]::UTF8.GetBytes(((Get-ChildItem $PSScriptRoot -Filter *.cs | Where-Object { $_.Name -ne 'Setup.cs' } | Sort-Object Name | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n") + (Get-FileHash (Join-Path $root 'dist\nstudio-profile.png')).Hash)))).Hash
if (!(Test-Path (Join-Path $bin 'NStudio.exe')) -or !(Test-Path $hashFile) -or (Get-Content $hashFile -Raw).Trim() -ne $srcHash) {
  Copy-Item $launcher (Join-Path $bin 'NStudio.exe') -Force
  Set-Content $hashFile $srcHash -Encoding ascii
  Write-Host 'packaging\bin\NStudio.exe updated (launcher changed).'
}
$launcher = Join-Path $bin 'NStudio.exe'
if ($LauncherOnly) { return }
$setup = Join-Path $work 'NStudio-Setup.exe'
& $csc /nologo /optimize+ /target:winexe /platform:anycpu "/win32icon:$ico" "/win32manifest:$(Join-Path $PSScriptRoot 'Setup.manifest')" $refs "/resource:$logo,logo.png" "/out:$setup" (Join-Path $PSScriptRoot 'Setup.cs') (Join-Path $PSScriptRoot 'WizardUi.cs')
if ($LASTEXITCODE) { throw 'Setup build failed.' }

# --- App files (release\app): the same open-source files as the repo ---
& (Join-Path $PSScriptRoot 'make-app.ps1') -Lite:$Lite
$app = Join-Path $out 'app'

# --- Payload: the app files people need (no tests, dev notes, backups or local data) ---
$zip = Join-Path $work 'payload.zip'
$archive = [IO.Compression.ZipFile]::Open($zip, 'Create')
try {
  foreach ($f in Get-ChildItem $app -Recurse -File) {
    $rel = $f.FullName.Substring($app.Length + 1).Replace('\', '/')
    if ($rel -match '^\.git/') { continue }
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $f.FullName, $rel, 'Optimal')
  }
  [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $launcher, 'NStudio.exe', 'Optimal')
  foreach ($w in Get-ChildItem $wv2 -Recurse -File | Where-Object { $_.Extension -eq '.dll' }) { [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $w.FullName, $w.FullName.Substring($wv2.Length + 1).Replace('\', '/'), 'Optimal') }

  if (!$Lite) {
    # Everything NStudio needs, so it works straight away without downloads.
    $add = {
      param($file, $rel)
      [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file, $rel.Replace('\', '/'), 'Optimal')
    }
    # 1. Python (same version the bundled packages were built for), without docs, tests, IDLE/Tk or other site-packages.
    $pyHome = (& python -c "import sys;print(sys.base_prefix)").Trim()
    $pyVer = (& python -c "import sys;print('%d%d'%sys.version_info[:2])").Trim()
    $tag = (Get-ChildItem (Join-Path $root '.nstudio-tools') -Filter '*.cp*-win_amd64.pyd' | Select -First 1).Name
    if ($tag -and $tag -notmatch "cp$pyVer-") { throw "Bundled packages ($tag) do not match Python $pyVer." }
    Get-ChildItem $pyHome -Recurse -File -Force | ForEach-Object {
      $rel = $_.FullName.Substring($pyHome.Length).TrimStart('\')
      # Scripts\ holds pip/yt-dlp launchers that hard-code this PC's Python path (and username); NStudio runs everything with python -m.
      if ($rel -match '^(Doc|tcl|include|Scripts)\\|\\__pycache__\\|^Lib\\(test|idlelib|tkinter|turtledemo|ensurepip)\\|^Lib\\site-packages\\(?!pip)|\\distlib\\([tw]32|[tw]64-arm)\.exe$|^NEWS\.txt$|^DLLs\\(tcl|tk)[^\\]*\.dll$|^DLLs\\_tkinter\.pyd$') { return }
      & $add $_.FullName ('.nstudio-python\' + $rel)
    }
    # 2. FFmpeg + FFprobe (GPL build; licence in dist\ffmpeg-license.txt) and Deno.
    foreach ($t in 'ffmpeg', 'ffprobe') {
      $exe = Join-Path $FfmpegDir "$t.exe"
      if (!(Test-Path $exe)) { $exe = (& python -c "import sys;sys.path.insert(0,r'$root');import integrations;print(integrations.find_tool('$t') or '')").Trim() }
      if (!$exe) { throw "$t not found on this PC." }
      & $add $exe ".nstudio-bin\$t.exe"
    }
    & $add (Join-Path $root '.nstudio-bin\deno.exe') '.nstudio-bin\deno.exe'
    # 3. Python tools (yt-dlp, faster-whisper, OpenCV...) and 4. AI models.
    #    yolo11n.onnx is AGPL-3.0, so it is not bundled; NStudio downloads it from Ultralytics only if auto-reframe needs it.
    #    Only the fast "tiny" speech model is bundled (75 MB). Bigger models (small 480 MB and up) download the first time they are picked.
    foreach ($d in '.nstudio-tools', '.nstudio-models') {
      $base = Join-Path $root $d
      Get-ChildItem $base -Recurse -File -Force | ForEach-Object {
        $rel = $_.FullName.Substring($root.Length + 1)
        # Left out to keep the install small, none of it is used by NStudio:
        #   PyAV (av, av.libs: 80 MB of FFmpeg DLLs; faster-whisper gets decoded samples, see longform._av_shim),
        #   OpenCV's video-reading FFmpeg DLL (40 MB; vision.py only runs face detection on frames it is given),
        #   command-line .exe shortcuts in bin\ (NStudio runs the packages with python -m),
        #   packages' own test suites (including PyCryptodome's SelfTest with its sample keys), type stubs and C headers.
        if ($rel -match '\\__pycache__\\|\.pyc$|\\\.locks\\|yolo11n|faster-whisper-(?!tiny)') { return }
        if ($rel -match '^\.nstudio-tools\\(bin|av|av\.libs|av-[^\\]+\.dist-info)\\|opencv_videoio_ffmpeg|\\tests?\\|\\SelfTest\\|\.pyi$|\\include\\') { return }
        & $add $_.FullName $rel
      }
    }
  }
} finally { $archive.Dispose() }

# --- Build the setup with Inno Setup (packaging\NStudio.iss). -Classic builds the older setup program (Setup.cs) instead ---
if (!$Classic) {
  $iscc = "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (!$iscc) { throw 'Inno Setup 6.7 or newer is needed: https://jrsoftware.org/isdl.php' }
  $stage = Join-Path $work 'stage'
  [IO.Compression.ZipFile]::ExtractToDirectory($zip, $stage)
  $kb = [int]((Get-ChildItem $stage -Recurse -File -Force | Measure-Object Length -Sum).Sum / 1KB)
  # Terms: the same text the old setup showed (Setup.cs).
  $cs = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'Setup.cs'))
  $lit = $cs.Substring($cs.IndexOf('const string Terms =')); $lit = $lit.Substring(0, $lit.IndexOf('agree to these terms.";') + 24)
  $terms = (([regex]::Matches($lit, '"((?:[^"\\]|\\.)*)"') | ForEach-Object { $_.Groups[1].Value }) -join '').Replace('\r\n', "`r`n").Replace('\"', '"')
  [IO.File]::WriteAllText((Join-Path $work 'terms.txt'), $terms, (New-Object Text.UTF8Encoding $true))
  # Pictures: brand panel (welcome and last page) and the small logo (other pages).
  $src = [Drawing.Image]::FromFile($logo)
  $round = { param($x, $y, $w, $r) $p = New-Object Drawing.Drawing2D.GraphicsPath; $d = 2 * $r; $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90); $p.AddArc($x + $w - $d, $y + $w - $d, $d, $d, 0, 90); $p.AddArc($x, $y + $w - $d, $d, $d, 90, 90); $p.CloseFigure(); $p }
  $im = New-Object Drawing.Bitmap 656, 1256; $g = [Drawing.Graphics]::FromImage($im)
  $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'; $g.TextRenderingHint = 'AntiAliasGridFit'
  $rect = New-Object Drawing.Rectangle 0, 0, 656, 1256
  $grad = New-Object Drawing.Drawing2D.LinearGradientBrush $rect, ([Drawing.Color]::FromArgb(8, 48, 54)), ([Drawing.Color]::FromArgb(10, 12, 15)), 90; $g.FillRectangle($grad, $rect)
  $g.SetClip((& $round 118 250 420 70)); $g.DrawImage($src, 118, 250, 420, 420); $g.ResetClip()
  $mid = New-Object Drawing.StringFormat; $mid.Alignment = 'Center'
  $line = { param($text, $size, $style, $y, $c) $f = New-Object Drawing.Font 'Segoe UI', $size, $style, ([Drawing.GraphicsUnit]::Pixel); $g.DrawString($text, $f, (New-Object Drawing.SolidBrush $c), (New-Object Drawing.RectangleF 0, $y, 656, 100), $mid) }
  & $line 'NStudio' 74 'Bold' 716 ([Drawing.Color]::FromArgb(240, 244, 248))
  & $line ("v1.0  " + [char]0xB7 + "  MADE BY n1r0ntv") 38 'Regular' 824 ([Drawing.Color]::FromArgb(120, 214, 208))
  & $line 'Made by a Clipper for a Clipper' 38 'Italic' 890 ([Drawing.Color]::FromArgb(200, 214, 224))
  $g.Dispose(); $im.Save((Join-Path $work 'side.png'), [Drawing.Imaging.ImageFormat]::Png); $im.Dispose()
  $im = New-Object Drawing.Bitmap 256, 256; $g = [Drawing.Graphics]::FromImage($im); $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'
  $g.SetClip((& $round 0 0 256 44)); $g.DrawImage($src, 0, 0, 256, 256); $g.Dispose(); $im.Save((Join-Path $work 'small.png'), [Drawing.Imaging.ImageFormat]::Png); $im.Dispose(); $src.Dispose()
  & $iscc /Qp "/DOut=$out" "/DName=$([IO.Path]::GetFileNameWithoutExtension($OutName))" "/DWork=$work" "/DStage=$stage" "/DSizeKb=$kb" (Join-Path $PSScriptRoot 'NStudio.iss')
  if ($LASTEXITCODE) { throw 'Inno Setup build failed.' }
  Remove-Item $stage -Recurse -Force
  $final = Join-Path $out $OutName
  '{0}  {1:N1} MB' -f $final, ((Get-Item $final).Length / 1MB)
  return
}

# --- Setup exe = stub + zip + length + marker ---
$final = Join-Path $out $OutName
$o = [IO.File]::Create($final)
foreach ($part in $setup, $zip) { $b = [IO.File]::OpenRead($part); $b.CopyTo($o); $b.Dispose() }
$len = (Get-Item $zip).Length
$o.Write([BitConverter]::GetBytes([int64]$len), 0, 8)
$m = [Text.Encoding]::ASCII.GetBytes('NSTUDIOZ'); $o.Write($m, 0, 8)
$o.Close()
'{0}  {1:N1} MB' -f $final, ((Get-Item $final).Length / 1MB)
