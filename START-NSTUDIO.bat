@echo off
setlocal
cd /d "%~dp0"
title NStudio v1.0 - MADE BY n1r0ntv
echo NStudio v1.0 - MADE BY n1r0ntv - one-click setup and launch
echo This launcher checks existing free media tools and installs missing ones locally.
if not exist "dist\index.html" (
  echo Extract the entire ZIP first.
  if /i "%~1"=="--check-only" exit /b 1
  goto finish
)
call :find_python
if /i "%~1"=="--check-only" goto check
if defined PYEXE goto launch
echo Python 3.11 or newer is required. Installing into this NStudio folder...
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference = 'Stop'; $root = (Get-Location).Path; $installer = Join-Path $root '.nstudio-python-installer.exe'; $target = Join-Path $root '.nstudio-python'; try { Invoke-WebRequest -UseBasicParsing -Uri 'https://www.python.org/ftp/python/3.13.17/python-3.13.17-amd64.exe' -OutFile $installer -TimeoutSec 120; $sig = Get-AuthenticodeSignature $installer; if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Python Software Foundation') { throw 'Python installer signature could not be verified.' }; $args = @('/quiet', 'InstallAllUsers=0', ('TargetDir=' + [char]34 + $target + [char]34), 'PrependPath=0', 'Include_launcher=0', 'Include_test=0', 'Include_doc=0', 'Include_tcltk=0', 'Include_pip=1', 'Shortcuts=0', 'AssociateFiles=0'); $p = Start-Process -FilePath $installer -ArgumentList $args -Wait -PassThru; if ($p.ExitCode -ne 0 -or !(Test-Path (Join-Path $target 'python.exe'))) { throw 'Local Python installation failed.' } } finally { Remove-Item $installer -Force -ErrorAction SilentlyContinue }"
call :find_python
if not defined PYEXE (
  echo Local Python setup could not be verified. Check the error above; if Windows blocks setup, install compatible Python manually.
  goto finish
)
goto launch
:check
if not defined PYEXE exit /b 1
"%PYEXE%" %PYARGS% -B startup_tools.py --check-only
exit /b %errorlevel%
:launch
"%PYEXE%" %PYARGS% startup_tools.py
goto finish
:find_python
set "PYEXE="
set "PYARGS="
if exist "%~dp0.nstudio-python\python.exe" (
  "%~dp0.nstudio-python\python.exe" -c "import pip; import sys; assert sys.version_info >= (3,11)" >nul 2>nul
  if not errorlevel 1 (
    set "PYEXE=%~dp0.nstudio-python\python.exe"
    exit /b 0
  )
)
if exist "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" (
  "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" -c "import pip; import sys; assert sys.version_info >= (3,11)" >nul 2>nul
  if not errorlevel 1 (
    set "PYEXE=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
    exit /b 0
  )
)
where py >nul 2>nul
if not errorlevel 1 (
  py -3.13 -c "import pip; import sys; assert sys.version_info >= (3,11)" >nul 2>nul
  if not errorlevel 1 (
    set "PYEXE=py"
    set "PYARGS=-3.13"
    exit /b 0
  )
  py -3 -c "import pip; import sys; assert sys.version_info >= (3,11)" >nul 2>nul
  if not errorlevel 1 (
    set "PYEXE=py"
    set "PYARGS=-3"
    exit /b 0
  )
)
where python >nul 2>nul
if not errorlevel 1 (
  python -c "import pip; import sys; assert sys.version_info >= (3,11)" >nul 2>nul
  if not errorlevel 1 set "PYEXE=python"
)
exit /b 0
:finish
pause
