@echo off
title Whoop Sim
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
if errorlevel 1 (
  echo.
  echo Whoop Sim server exited with an error.
  pause
)
