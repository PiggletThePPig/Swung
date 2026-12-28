@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy-swung.ps1" %*
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo Deploy failed with error %ERRORLEVEL%.
)
echo.
pause
