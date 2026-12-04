$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$PyInstaller = Join-Path $RepoRoot ".venv\Scripts\pyinstaller.exe"

Push-Location $PSScriptRoot
try {
    & $PyInstaller --noconfirm --clean "mt5dash-backend.spec"
}
finally {
    Pop-Location
}
