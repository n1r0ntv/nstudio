@echo off
rem Runs NStudio's unit tests and the Node tests. Browser (Playwright) UI tests are separate.
cd /d "%~dp0.."
set "PY=python"
where python >nul 2>nul || set "PY=py"
echo === Python unit tests ===
%PY% -m unittest discover -s tests -p "test_*.py"
set PYERR=%ERRORLEVEL%
echo === Node tests ===
node tests\v16_speech.cjs dist\speech.js || set NODEERR=1
node tests\gameplay-source-test.cjs dist\gameplay.js || set NODEERR=1
node tests\gameplay-source-test.cjs dist\gameplay.js web || set NODEERR=1
node tests\kick-feed.cjs || set NODEERR=1
if "%PYERR%"=="0" if not defined NODEERR (echo All tests passed.& pause & exit /b 0)
echo Some tests failed. See the output above.
pause
exit /b 1
