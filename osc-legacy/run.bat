@echo off
rem osc-legacy one-click launcher (Python 2.6 / 2.7 only)
setlocal
cd /d "%~dp0"

set "PYEXE="

if exist "%~dp0runtime\python.exe" (
    set "PYEXE=%~dp0runtime\python.exe"
    goto run
)

py -2.7 -c "import sys" >nul 2>&1
if not errorlevel 1 (
    set "PYEXE=py -2.7"
    goto run
)

py -2.6 -c "import sys" >nul 2>&1
if not errorlevel 1 (
    set "PYEXE=py -2.6"
    goto run
)

python -c "import sys;sys.exit(0 if sys.version_info[0]==2 else 1)" >nul 2>&1
if not errorlevel 1 (
    set "PYEXE=python"
    goto run
)

echo.
echo [osc-legacy] Python 2.6 / 2.7 was not found.
echo   - Install Python 2.7, or
echo   - put a portable python.exe into .\runtime\, or
echo   - run: py -2.7 osc_server.py
echo   This backend is Python 2 only (Python 3 cannot run it).
echo.
pause
exit /b 1

:run
echo [osc-legacy] interpreter: %PYEXE%
echo [osc-legacy] starting, the effective port is written back to config.json
echo.
%PYEXE% "%~dp0osc_server.py" %*
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
    echo.
    echo [osc-legacy] server exited with code %RC%
    pause
)
exit /b %RC%
