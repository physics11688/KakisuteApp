#requires -Version 5.1
[CmdletBinding()]
param(
    [switch]$Uninstall,
    [switch]$NoPath,
    [switch]$NoShortcut,
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\Kakisute')
)

$ErrorActionPreference = 'Stop'
$InstallDir = [IO.Path]::GetFullPath($InstallDir)
$exe = Join-Path $InstallDir 'Kakisute.exe'
$defaultDir = Join-Path $env:LOCALAPPDATA 'Programs\Kakisute'
$isDefault = [string]::Equals($InstallDir.TrimEnd('\'), $defaultDir.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase)
$menu = [Environment]::GetFolderPath('Programs')
$link = Join-Path $menu 'Kakisute.lnk'

function Set-UserPath([bool]$Remove) {
    $old = [Environment]::GetEnvironmentVariable('Path', 'User')
    $parts = @($old -split ';' | Where-Object { $_ -ne '' })
    $matches = @($parts | Where-Object {
        [string]::Equals([Environment]::ExpandEnvironmentVariables($_).Trim('"').TrimEnd('\'), $InstallDir.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase)
    })
    if ($Remove) {
        if ($matches.Count -eq 0) { return }
        $parts = @($parts | Where-Object { $matches -notcontains $_ })
    } else {
        if ($matches.Count -gt 0) { return }
        $parts += $InstallDir
    }
    [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')
}
if ($Uninstall) {
    if (Test-Path -LiteralPath $exe) { Remove-Item -LiteralPath $exe -Force }
    if (Test-Path -LiteralPath "$exe.old") { Remove-Item -LiteralPath "$exe.old" -Force -ErrorAction SilentlyContinue }
    if ($isDefault -and -not $NoPath) { Set-UserPath $true }
    if ($isDefault -and -not $NoShortcut -and (Test-Path -LiteralPath $link)) {
        $shell = New-Object -ComObject WScript.Shell
        $shortcut = $shell.CreateShortcut($link)
        if ($shortcut.TargetPath -eq $exe) { Remove-Item -LiteralPath $link -Force }
    }
    Write-Host 'Kakisute removed. Settings and drafts preserved.'
    return
}
$go = Get-Command go -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $go) { throw 'Install Go 1.23 or later from https://go.dev/dl/ and reopen PowerShell.' }
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'go.mod'))) { throw 'Use the complete source checkout.' }

$vars = @('GOTOOLCHAIN','GOWORK','GOFLAGS','CGO_ENABLED','GOOS','GOARCH')
$saved = @{}
foreach ($v in $vars) { $saved[$v] = [Environment]::GetEnvironmentVariable($v, 'Process') }
$tmp = $null
try {
    $env:GOTOOLCHAIN = 'local'
    $env:GOWORK = 'off'
    $env:GOFLAGS = ''
    $env:CGO_ENABLED = '0'
    Remove-Item Env:GOOS,Env:GOARCH -ErrorAction SilentlyContinue
    $version = & $go.Source env GOVERSION
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^go1\.(\d+)' -or [int]$Matches[1] -lt 23) { throw "Go 1.23 or later required (found $version)." }
    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
    $tmp = Join-Path $InstallDir ('.kakisute-' + [Guid]::NewGuid().ToString('N') + '.exe')
    Write-Host "Building Kakisute with $version..."
    Push-Location -LiteralPath $PSScriptRoot
    try {
        & $go.Source build -trimpath -buildvcs=false "-ldflags=-s -w -H=windowsgui" -o $tmp .
        if ($LASTEXITCODE -ne 0) { throw 'Build failed. Existing installation was not changed.' }
    } finally { Pop-Location }
    if (Test-Path -LiteralPath $exe) {
        # PowerShell 5.1 converts a null string argument to an invalid empty path.
        $backup = $tmp + '.bak'
        try { [IO.File]::Replace($tmp, $exe, $backup) }
        catch {
            if ((Test-Path -LiteralPath $backup) -and -not (Test-Path -LiteralPath $exe)) {
                [IO.File]::Move($backup, $exe)
            }
            throw "Could not replace $exe. Close the running Kakisute application and retry. $($_.Exception.Message)"
        }
        if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue }
    } else { [IO.File]::Move($tmp, $exe) }
} finally {
    if ($tmp -and (Test-Path -LiteralPath $tmp)) { Remove-Item -LiteralPath $tmp -Force }
    foreach ($v in $vars) { [Environment]::SetEnvironmentVariable($v, $saved[$v], 'Process') }
}

if ($isDefault -and -not $NoPath) {
    Set-UserPath $false
    if (($env:Path -split ';') -notcontains $InstallDir) { $env:Path += ";$InstallDir" }
}
if ($isDefault -and -not $NoShortcut) {
    New-Item -ItemType Directory -Path $menu -Force | Out-Null
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($link)
    $shortcut.TargetPath = $exe
    $shortcut.IconLocation = "$exe,0"
    $shortcut.WorkingDirectory = $InstallDir
    $shortcut.Description = 'Kakisute programming editor'
    $shortcut.Save()
}
Write-Host "Installed: $exe"
Write-Host 'Start from the Start menu or run the installed executable.'
Write-Host 'Re-run this installer after git pull to update, or use the update button in the app.'
