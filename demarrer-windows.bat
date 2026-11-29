@echo off
setlocal
cd /d "%~dp0"

if "%~1"=="--setup" goto setup
if not exist ".venv\Scripts\python.exe" goto setup
if not exist "frontend\dist\index.html" goto setup
".venv\Scripts\python.exe" -c "import fastapi, pydantic, uvicorn" >nul 2>&1
if errorlevel 1 goto setup
goto launch

:setup
echo Preparation de MODSCOPE. L'installation initiale peut necessiter Internet.
if exist ".venv\Scripts\python.exe" goto dependencies
if defined MODSCOPE_PYTHON goto explicit_python
py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1
if not errorlevel 1 (
  py -3 -m venv .venv
  if errorlevel 1 goto failure
  goto dependencies
)
python -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1
if errorlevel 1 (
  echo Python 3.11 ou plus recent est requis. Voir README.fr.md.
  goto failure
)
python -m venv .venv
if errorlevel 1 goto failure
goto dependencies

:explicit_python
"%MODSCOPE_PYTHON%" -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)"
if errorlevel 1 goto failure
"%MODSCOPE_PYTHON%" -m venv .venv
if errorlevel 1 goto failure

:dependencies
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto failure
pushd frontend
call npm.cmd ci
if errorlevel 1 goto frontend_failure
call npm.cmd run build
if errorlevel 1 goto frontend_failure
popd

:launch
".venv\Scripts\python.exe" -m backend.launch
if errorlevel 1 goto failure
exit /b 0

:frontend_failure
popd
:failure
echo Le demarrage de MODSCOPE a echoue. Consultez README.fr.md.
if not "%MODSCOPE_NO_BROWSER%"=="1" pause
exit /b 1
