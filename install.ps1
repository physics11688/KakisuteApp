#requires -Version 5.1
param([switch]$Uninstall,[string]$InstallDir=(Join-Path $env:LOCALAPPDATA 'Programs\KakisuteRust'))
$ErrorActionPreference='Stop'
$exe=Join-Path $InstallDir 'KakisuteRust.exe'
if($Uninstall){if(Test-Path -LiteralPath $exe){Remove-Item -LiteralPath $exe -Force};Write-Host 'Removed Rust version; settings preserved.';return}
if(-not (Get-Command cargo -ErrorAction SilentlyContinue)){throw 'Install Rust stable: https://rustup.rs/'}
Push-Location $PSScriptRoot
try {
    cargo build --release
    if($LASTEXITCODE -ne 0){throw 'Build failed; installation unchanged.'}
    New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'target\release\KakisuteRust.exe') -Destination $exe -Force
} finally {Pop-Location}
Write-Host "Installed: $exe"
