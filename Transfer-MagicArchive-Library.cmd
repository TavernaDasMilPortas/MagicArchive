@echo off
setlocal
if exist "%~dp0MagicArchive-Setup.exe" (
  start "" "%~dp0MagicArchive-Setup.exe" --library-transfer
  exit /b 0
)
if exist "%LOCALAPPDATA%\MagicArchive\runtime\MagicArchive-Setup.exe" (
  start "" "%LOCALAPPDATA%\MagicArchive\runtime\MagicArchive-Setup.exe" --library-transfer
  exit /b 0
)
echo Setup nao encontrado. Instale o MagicArchive ou abra a Central pelo menu Iniciar.
exit /b 2
