#requires -Version 5.1
<#
.SYNOPSIS
  Bootstrap the dsh-profile-transfer plugin on a clean DSH machine.

.DESCRIPTION
  1. finds the dsh CLI (PATH or the default Desktop installation);
  2. installs this plugin folder into the chosen profile through DSH's own
     bundled pnpm (`dsh plugin --profile <name> add <path>`);
  3. adds the bundle to the profile's dsh.profile.bundles selection, because the
     `dsh plugin` CLI only installs the package (bundle selection normally
     belongs to the Plugin Manager UI);
  4. prints the next steps: open DSH -> Settings -> Transfer and restore the
     exported archive.

.PARAMETER Profile
  DSH profile name, default "desktop".

.PARAMETER PluginPath
  Plugin source folder; by default the parent of this script's folder.

.PARAMETER DshHome
  DSH home directory; default $env:DSH_HOME or %USERPROFILE%\.dsh.
#>
param(
  [string]$Profile = "desktop",
  [string]$PluginPath = "",
  [string]$DshHome = ""
)

$ErrorActionPreference = "Stop"

function Write-Step([string]$Text) {
  Write-Host ""
  Write-Host "==> $Text" -ForegroundColor Cyan
}

if ([string]::IsNullOrWhiteSpace($PluginPath)) {
  # The same script lives in two layouts:
  #   <archive root>\install-on-clean-machine.ps1      -> bootstrap-plugin\dsh-profile-transfer
  #   <archive root>\payload\local-plugins\...\bootstrap -> parent of this folder
  $candidates = @(
    (Join-Path $PSScriptRoot "bootstrap-plugin\dsh-profile-transfer"),
    (Join-Path $PSScriptRoot "payload\local-plugins\dsh-profile-transfer"),
    (Split-Path -Parent $PSScriptRoot)
  )
  foreach ($candidate in $candidates) {
    if (Test-Path (Join-Path $candidate "package.json")) {
      $PluginPath = $candidate
      break
    }
  }
  if ([string]::IsNullOrWhiteSpace($PluginPath)) {
    throw "Plugin package.json not found next to this script. Expected bootstrap-plugin\dsh-profile-transfer or payload\local-plugins\dsh-profile-transfer."
  }
}
if (-not (Test-Path (Join-Path $PluginPath "package.json"))) {
  throw "Plugin package.json not found: $PluginPath"
}
if ([string]::IsNullOrWhiteSpace($DshHome)) {
  if ($env:DSH_HOME) { $DshHome = $env:DSH_HOME } else { $DshHome = Join-Path $env:USERPROFILE ".dsh" }
}
$profileDir = Join-Path $DshHome "profiles\$Profile"
$profileJson = Join-Path $profileDir "package.json"

Write-Step "Checking DSH environment"
$dsh = $null
$command = Get-Command dsh -ErrorAction SilentlyContinue
if ($command) { $dsh = $command.Source }
if (-not $dsh) {
  $fallback = Join-Path ${env:LOCALAPPDATA} "Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"
  if (Test-Path $fallback) { $dsh = $fallback }
}
if (-not $dsh) {
  throw "dsh CLI not found. Install DeepSeek Harness, run it once, then retry."
}
Write-Host "dsh: $dsh"
Write-Host "DSH_HOME: $DshHome"
Write-Host "Profile: $Profile"
Write-Host "Plugin: $PluginPath"

if (-not (Test-Path $profileJson)) {
  throw "Profile '$Profile' does not exist yet ($profileDir). Run DSH once, close it, then retry."
}

Write-Step "Backing up the profile package.json"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backup = $profileJson + ".bak-transfer-bootstrap-" + $stamp
Write-Host "Copying $profileJson -> $backup"
[System.IO.File]::Copy($profileJson, $backup, $true)
Write-Host "Backup: $backup"

Write-Step "Installing the plugin package through DSH pnpm (dsh plugin add)"
& $dsh plugin --profile $Profile add $PluginPath
if ($LASTEXITCODE -ne 0) {
  throw "dsh plugin add exited with code $LASTEXITCODE. See the output above."
}

Write-Step "Selecting the bundle in the profile manifest"
$json = [System.IO.File]::ReadAllText($profileJson) | ConvertFrom-Json
if ($null -eq $json.dsh) { $json | Add-Member -NotePropertyName dsh -NotePropertyValue ([pscustomobject]@{}) }
if ($null -eq $json.dsh.profile) { $json.dsh | Add-Member -NotePropertyName profile -NotePropertyValue ([pscustomobject]@{}) }
$bundles = @()
if ($json.dsh.profile.bundles) { $bundles = @($json.dsh.profile.bundles) }
if ($bundles -notcontains "dsh-profile-transfer") {
  $bundles += "dsh-profile-transfer"
}
$json.dsh.profile | Add-Member -NotePropertyName bundles -NotePropertyValue $bundles -Force
$jsonText = $json | ConvertTo-Json -Depth 20
[System.IO.File]::WriteAllText($profileJson, $jsonText, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "bundles: $($bundles -join ', ')"

Write-Step "Done"
Write-Host "1. Open DeepSeek Harness (restart it if it was running)." -ForegroundColor Green
Write-Host "2. Settings: Ctrl+Alt+, (or account menu -> Settings)." -ForegroundColor Green
Write-Host "3. Section 'Transfer and backups' -> archive path -> 'Check archive' -> 'Restore archive'." -ForegroundColor Green
Write-Host "4. Restart DSH after the import." -ForegroundColor Green
Write-Host ""
Write-Host "Rollback of this step only: restore package.json from $backup and remove the package from the profile node_modules." -ForegroundColor DarkGray
