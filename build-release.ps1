$ErrorActionPreference = "Stop"

Write-Host "=== 1/2 Compilation du backend autonome (PyInstaller) ===" -ForegroundColor Cyan
& (Join-Path $PSScriptRoot "backend\build_backend.ps1")

Write-Host "=== 2/2 Compilation de l'installeur Windows (Electron + Vite) ===" -ForegroundColor Cyan
Push-Location (Join-Path $PSScriptRoot "frontend")
try {
    & npm.cmd run dist:win
}
finally {
    Pop-Location
}

Write-Host "=== Terminé ! Livrables dans frontend\release\ ===" -ForegroundColor Green
Get-ChildItem (Join-Path $PSScriptRoot "frontend\release") -Filter "*.exe" | Select-Object Name, Length, FullName
