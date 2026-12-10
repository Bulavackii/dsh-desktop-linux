#requires -Version 5.1
<#
.SYNOPSIS
  Report whether dsh-desktop-kit is installed and enabled.

.PARAMETER Json
  Print the full environment probe and the install plan as JSON (exit 0 when
  no blocking problem, 1 otherwise). Used by tools/onboarding-tests.mjs.

.PARAMETER SkipExternal
  Do not probe dsh/gh/processes (tests).
#>
param(
  [string]$Profile = "desktop",
  [string]$DshHome = "",
  [switch]$Json,
  [switch]$SkipExternal
)

$ErrorActionPreference = "Continue"

# Delegate to the cross-platform Node driver when the PowerShell environment helper is not present
# (the npm package did not ship tools/kit-env.ps1 before 2.40.1).
$kitEnvScriptEarly = Join-Path $PSScriptRoot "tools\kit-env.ps1"
if (-not (Test-Path $kitEnvScriptEarly)) {
  $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCommand) {
    $doctorArgs = @()
    if ($Json) { $doctorArgs += "--json" }
    if ($SkipExternal) { $doctorArgs += "--skip-external" }
    if (-not [string]::IsNullOrWhiteSpace($DshHome)) { $doctorArgs += @("--dsh-home", $DshHome) }
    if ($Profile -ne "desktop") { $doctorArgs += @("--profile", $Profile) }
    & $nodeCommand.Source (Join-Path $PSScriptRoot "tools\doctor.mjs") @doctorArgs
    exit $LASTEXITCODE
  }
}

if ([string]::IsNullOrWhiteSpace($DshHome)) {
  if ($env:DSH_HOME) { $DshHome = $env:DSH_HOME } else { $DshHome = Join-Path $env:USERPROFILE ".dsh" }
}

if ($Json) {
  $kitEnvScript = Join-Path $PSScriptRoot "tools\kit-env.ps1"
  if (-not (Test-Path $kitEnvScript)) { throw "tools\kit-env.ps1 not found" }
  . $kitEnvScript
  $environment = Get-KitEnvironment -DshHome $DshHome -ProfileName $Profile -RepoPath $PSScriptRoot -SkipExternal:$SkipExternal
  $plan = Get-KitPlan -Environment $environment
  [pscustomobject]@{ environment = $environment; plan = $plan } | ConvertTo-Json -Depth 12
  if ($environment.ok) { exit 0 } else { exit 1 }
}

$profileDir = Join-Path $DshHome "profiles\$Profile"
$profileJson = Join-Path $profileDir "package.json"

Write-Host "DSH home:  $DshHome"
Write-Host "Profile:   $profileDir"

$dsh = $null
$command = Get-Command dsh -ErrorAction SilentlyContinue
if ($command) { $dsh = $command.Source }
if (-not $dsh) {
  $fallback = Join-Path ${env:LOCALAPPDATA} "Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"
  if (Test-Path $fallback) { $dsh = $fallback }
}
if ($dsh) {
  $version = & $dsh --version 2>$null
  Write-Host "DSH CLI:   $version"
} else {
  Write-Host "DSH CLI:   not found" -ForegroundColor Yellow
}

if (-not (Test-Path $profileJson)) {
  Write-Host "Profile manifest not found." -ForegroundColor Red
  exit 1
}

$profileData = [System.IO.File]::ReadAllText($profileJson) | ConvertFrom-Json
$issues = 0

$dependency = $null
if ($profileData.dependencies) { $dependency = $profileData.dependencies.'dsh-desktop-kit' }
if ($dependency) {
  Write-Host "Dependency: $dependency" -ForegroundColor Green
} else {
  Write-Host "Dependency: not installed" -ForegroundColor Red
  $issues += 1
}

$bundles = @()
if ($profileData.dsh -and $profileData.dsh.profile -and $profileData.dsh.profile.bundles) { $bundles = @($profileData.dsh.profile.bundles) }
if ($bundles -contains "dsh-desktop-kit") {
  Write-Host "Bundle:    enabled" -ForegroundColor Green
} else {
  Write-Host "Bundle:    not enabled" -ForegroundColor Red
  $issues += 1
}

$link = Join-Path $profileDir "node_modules\dsh-desktop-kit"
if (Test-Path $link) {
  $item = Get-Item -Path $link -Force
  if ($item.LinkType -eq "Junction" -or $item.LinkType -eq "SymbolicLink") {
    Write-Host "Package:   linked -> $($item.Target)" -ForegroundColor Yellow
    Write-Host "           development link; production installs use a real directory"
  } else {
    Write-Host "Package:   real directory" -ForegroundColor Green
  }
  $kitPackage = Join-Path $link "package.json"
  if (Test-Path $kitPackage) {
    try {
      $kit = [System.IO.File]::ReadAllText($kitPackage) | ConvertFrom-Json
      Write-Host "Kit:       $($kit.version)" -ForegroundColor Green
    } catch {
      Write-Host "Kit:       package.json is unreadable" -ForegroundColor Red
      $issues += 1
    }
  } else {
    Write-Host "Kit:       package.json missing" -ForegroundColor Red
    $issues += 1
  }
  $tmp = @(Get-ChildItem -Path (Join-Path $profileDir "node_modules") -Directory -Filter "dsh-desktop-kit_tmp_*" -ErrorAction SilentlyContinue)
  if ($tmp.Count -gt 0) {
    Write-Host "Stale:     $($tmp.Count) dsh-desktop-kit_tmp_* folder(s); pnpm may fail with EPERM" -ForegroundColor Yellow
    Write-Host "           remove them, then re-run the install"
    $issues += 1
  }
} else {
  Write-Host "Package:   missing (run install.ps1 again)" -ForegroundColor Red
  $issues += 1
}

$statePath = Join-Path $DshHome "skills\.dsh-kit-skills.json"
if (Test-Path $statePath) {
  try {
    $state = [System.IO.File]::ReadAllText($statePath) | ConvertFrom-Json
    $skillNames = @()
    if ($state.skills) { $skillNames = @($state.skills.PSObject.Properties | ForEach-Object { $_.Name } | Where-Object { $_ }) }
    $conflictNames = @()
    if ($state.conflicts) { $conflictNames = @($state.conflicts.PSObject.Properties | ForEach-Object { $_.Name } | Where-Object { $_ }) }
    Write-Host "Skill sync: $($skillNames.Count) packaged, $($conflictNames.Count) conflicts, updated $($state.updatedAt)" -ForegroundColor Green
    if ($conflictNames.Count -gt 0) {
      Write-Host "Skill conflicts (your edits were kept): $($conflictNames -join ', ')" -ForegroundColor Yellow
      Write-Host "  /kit conflicts - list; /kit sync - update without overwriting"
    }
  } catch {
    Write-Host "Skill sync: state file is unreadable ($($_.Exception.Message))" -ForegroundColor Yellow
  }
} else {
  Write-Host "Skill sync: not written yet (start DSH once or run /kit sync)" -ForegroundColor Yellow
}

$pinned = @()
foreach ($name in @($profileData.dependencies.PSObject.Properties.Name)) {
  if ($name -like "@deepseek-ai/*") { $pinned += $name }
}
if ($pinned.Count -gt 0) {
  Write-Host "Pinned @deepseek-ai packages (possible 'incompatible plugins' after a DSH update):" -ForegroundColor Yellow
  $pinned | ForEach-Object { Write-Host "  $_" }
} else {
  Write-Host "Pinned packages: none" -ForegroundColor Green
}

$skillsDir = Join-Path $DshHome "skills"
if (Test-Path $skillsDir) {
  $count = (Get-ChildItem $skillsDir -Directory | Measure-Object).Count
  Write-Host "Skills:    $count" -ForegroundColor Green
} else {
  Write-Host "Skills:    folder missing (the kit creates it on first start)" -ForegroundColor Yellow
}

if ($issues -eq 0) {
  Write-Host ""
  Write-Host "Everything is in place." -ForegroundColor Green
  exit 0
}
Write-Host ""
Write-Host "$issues problem(s) found." -ForegroundColor Red
exit 1
