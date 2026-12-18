@echo off
if not exist "%~dp0InvestigatorArchive.exe" (
  echo InvestigatorArchive.exe was not found in this folder.
  pause
  exit /b 1
)
start "" "%~dp0InvestigatorArchive.exe"
