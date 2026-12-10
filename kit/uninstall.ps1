#requires -Version 5.1
<#
.SYNOPSIS
  Remove dsh-desktop-kit from a DSH profile.

.PARAMETER RemoveSkills
  Also delete the bundled skill folders from the DSH home.
#>
param(
  [string]$Profile = "desktop",
  [string]$DshHome = "",
  [switch]$RemoveSkills
)

$ErrorActionPreference = "Stop"

function Write-Step([string]$Text) {
  Write-Host ""
  Write-Host "==> $Text" -ForegroundColor Cyan
}

if ([string]::IsNullOrWhiteSpace($DshHome)) {
  if ($env:DSH_HOME) { $DshHome = $env:DSH_HOME } else { $DshHome = Join-Path $env:USERPROFILE ".dsh" }
}

$profileDir = Join-Path $DshHome "profiles\$Profile"
$profileJson = Join-Path $profileDir "package.json"
if (-not (Test-Path $profileJson)) { throw "Profile manifest not found: $profileJson" }

$dsh = $null
$command = Get-Command dsh -ErrorAction SilentlyContinue
if ($command) { $dsh = $command.Source }
if (-not $dsh) {
  $fallback = Join-Path ${env:LOCALAPPDATA} "Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"
  if (Test-Path $fallback) { $dsh = $fallback }
}

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = Join-Path $profileDir ("backup-kit-remove-" + $stamp)
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
Copy-Item $profileJson (Join-Path $backupDir "package.json") -Force

Write-Step "Disabling the bundle"
$json = [System.IO.File]::ReadAllText($profileJson) | ConvertFrom-Json
if ($json.dsh -and $json.dsh.profile -and $json.dsh.profile.bundles) {
  $json.dsh.profile.bundles = @($json.dsh.profile.bundles | Where-Object { $_ -ne "dsh-desktop-kit" })
}
[System.IO.File]::WriteAllText($profileJson, ($json | ConvertTo-Json -Depth 20), (New-Object System.Text.UTF8Encoding($false)))

Write-Step "Removing the package"
if ($dsh) {
  & $dsh plugin --profile $Profile remove dsh-desktop-kit
  if ($LASTEXITCODE -ne 0) { Write-Host "pnpm remove exited with $LASTEXITCODE; remove the dependency by hand if it stays." -ForegroundColor Yellow }
} else {
  Write-Host "dsh CLI not found; edit package.json by hand." -ForegroundColor Yellow
}

if ($RemoveSkills) {
  Write-Step "Removing bundled skills"
  $skillsDir = Join-Path $DshHome "skills"
  $source = Join-Path $PSScriptRoot "skills"
  if ((Test-Path $skillsDir) -and (Test-Path $source)) {
    foreach ($entry in Get-ChildItem $source -Directory) {
      $target = Join-Path $skillsDir $entry.Name
      if (Test-Path $target) {
        Remove-Item $target -Recurse -Force
        Write-Host "removed $($entry.Name)"
      }
    }
  }
}

Write-Step "Done"
Write-Host "Restart DeepSeek Harness. Backup: $backupDir" -ForegroundColor Green
