#requires -Version 5.1
<#
.SYNOPSIS
  Install dsh-desktop-kit into a DeepSeek Harness profile.

.DESCRIPTION
  Copies nothing into the profile outside pnpm's own dependency install:
  the kit is linked from this repository, the bundle is added to
  dsh.profile.bundles, and the DSH launcher is asked to run pnpm.
  Skills are copied by the kit itself on its first start.

  Two safe modes run before anything is written:
    -Plan        print the environment and the exact plan, change nothing
    -Interactive one question after the plan, then the usual install

  The legacy behaviour (no parameters) used to install silently. Now a bare
  run is interactive; scripts and CI keep the old path with -Yes.

.PARAMETER Profile
  DSH profile name, default "desktop".

.PARAMETER DshHome
  DSH home; defaults to $env:DSH_HOME or %USERPROFILE%\.dsh.

.PARAMETER RepoPath
  Repository root; defaults to this script's folder.

.PARAMETER Interactive
  Print the plan and ask one confirmation question. Implied by a bare run.

.PARAMETER Plan
  Print the plan and exit. Writes nothing.

.PARAMETER Json
  With -Plan, print a machine-readable JSON (used by tools/onboarding-tests.mjs).

.PARAMETER Yes
  Non-interactive install (the pre-2.31 behaviour) for scripts and CI.

.PARAMETER SkipExternal
  Do not probe dsh/gh/processes; used by tests on machines without DSH.
#>
param(
  [string]$Profile = "desktop",
  [string]$DshHome = "",
  [string]$RepoPath = "",
  [switch]$Interactive,
  [switch]$Plan,
  [switch]$Json,
  [switch]$Yes,
  [switch]$SkipExternal
)

$ErrorActionPreference = "Stop"

# The published package may not carry tools/kit-env.ps1 (it was missing from npm `files` until 2.40.1).
# When that helper is absent, hand the work to the cross-platform Node driver instead of failing.
$kitEnvHelper = Join-Path $PSScriptRoot "tools\kit-env.ps1"
if (-not (Test-Path $kitEnvHelper)) {
  $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCommand) {
    & $nodeCommand.Source (Join-Path $PSScriptRoot "tools\install.mjs") @args
    exit $LASTEXITCODE
  }
}

function Write-Step([string]$Text) {
  Write-Host ""
  Write-Host "==> $Text" -ForegroundColor Cyan
}

if ([string]::IsNullOrWhiteSpace($RepoPath)) { $RepoPath = $PSScriptRoot }
if (-not (Test-Path (Join-Path $RepoPath "package.json"))) {
  throw "package.json not found in $RepoPath"
}
if ([string]::IsNullOrWhiteSpace($DshHome)) {
  if ($env:DSH_HOME) { $DshHome = $env:DSH_HOME } else { $DshHome = Join-Path $env:USERPROFILE ".dsh" }
}

# A bare double-click (01-INSTALL.cmd) should ask one question, not install silently.
$noArguments = ($PSBoundParameters.Count -eq 0)
if (-not $Plan -and -not $Yes -and -not $Interactive -and $noArguments) { $Interactive = $true }

$kitEnvScript = Join-Path $PSScriptRoot "tools\kit-env.ps1"
if (-not (Test-Path $kitEnvScript)) { throw "tools\kit-env.ps1 not found in $RepoPath" }
. $kitEnvScript

$environment = Get-KitEnvironment -DshHome $DshHome -ProfileName $Profile -RepoPath $RepoPath -SkipExternal:$SkipExternal
$kitPlan = Get-KitPlan -Environment $environment

if ($Plan) {
  if ($Json) {
    [pscustomobject]@{ environment = $environment; plan = $kitPlan } | ConvertTo-Json -Depth 12
  } else {
    Write-Host (Format-KitDoctor -Environment $environment)
    Write-Host ""
    Write-Host (Format-KitPlan -Plan $kitPlan -Environment $environment)
  }
  exit 0
}

if ($Interactive) {
  Write-Host ""
  Write-Host (Format-KitDoctor -Environment $environment)
  Write-Host ""
  Write-Host (Format-KitPlan -Plan $kitPlan -Environment $environment)
  Write-Host ""
  if ($kitPlan.blocked) {
    Write-Host "Есть блокеры — исправьте их и запустите снова." -ForegroundColor Red
    exit 1
  }
  if ([Console]::IsInputRedirected) {
    Write-Host "Нет интерактивного ввода: запустите с -Yes (установить) или -Plan (только план)." -ForegroundColor Yellow
    exit 1
  }
  $current = $environment.profile.installedKitVersion
  if ($current -eq $environment.kit.version) {
    $answer = Read-Host ("Kit {0} уже установлен. Переустановить из источника? [y/N]" -f $current)
    $confirmed = ($answer -match "^(y|yes|д|да)$")
  } else {
    $answer = Read-Host ("Установить DSH Desktop Kit {0} в профиль '{1}'? [Y/n]" -f $environment.kit.version, $Profile)
    $confirmed = -not ($answer -match "^(n|no|н|нет)$")
  }
  if (-not $confirmed) {
    Write-Host "Отменено. Ничего не изменено." -ForegroundColor Yellow
    exit 0
  }
  Write-Host ""
}

$profileDir = Join-Path $DshHome "profiles\$Profile"
$profileJson = Join-Path $profileDir "package.json"

Write-Step "Checking the DSH environment"
$dsh = $null
$command = Get-Command dsh -ErrorAction SilentlyContinue
if ($command) { $dsh = $command.Source }
if (-not $dsh) {
  $fallback = Join-Path ${env:LOCALAPPDATA} "Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"
  if (Test-Path $fallback) { $dsh = $fallback }
}
if (-not $dsh) { throw "dsh CLI not found. Install DeepSeek Harness, run it once, then retry." }
if (-not (Test-Path $profileJson)) {
  throw "Profile '$Profile' does not exist ($profileDir). Start DSH once, close it, then retry."
}

Write-Host "dsh:        $dsh"
Write-Host "DSH home:   $DshHome"
Write-Host "Profile:    $Profile"
Write-Host "Repository: $RepoPath"

$running = Get-Process -Name "DeepSeek Harness" -ErrorAction SilentlyContinue
if ($running) {
  Write-Host "DSH is running. Close it before installing so the profile is not written twice." -ForegroundColor Yellow
}

Write-Step "Backing up the profile manifest"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = Join-Path $profileDir ("backup-kit-" + $stamp)
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
Copy-Item $profileJson (Join-Path $backupDir "package.json") -Force
$patchFile = Join-Path $profileDir "cordis.patch.yml"
if (Test-Path $patchFile) { Copy-Item $patchFile (Join-Path $backupDir "cordis.patch.yml") -Force }
Write-Host "Backup: $backupDir"

Write-Step "Installing the package through the DSH launcher (pnpm)"
& $dsh plugin --profile $Profile add $RepoPath
if ($LASTEXITCODE -ne 0) {
  throw "dsh plugin add exited with code $LASTEXITCODE. See the output above."
}

Write-Step "Enabling the bundle in the profile manifest"
$profileData = [System.IO.File]::ReadAllText($profileJson) | ConvertFrom-Json
if ($null -eq $profileData.dsh) { $profileData | Add-Member -NotePropertyName dsh -NotePropertyValue ([pscustomobject]@{}) }
if ($null -eq $profileData.dsh.profile) { $profileData.dsh | Add-Member -NotePropertyName profile -NotePropertyValue ([pscustomobject]@{}) }
$bundles = @()
if ($profileData.dsh.profile.bundles) { $bundles = @($profileData.dsh.profile.bundles) }
if ($bundles -notcontains "dsh-desktop-kit") { $bundles += "dsh-desktop-kit" }
$profileData.dsh.profile | Add-Member -NotePropertyName bundles -NotePropertyValue $bundles -Force
$jsonText = $profileData | ConvertTo-Json -Depth 20
[System.IO.File]::WriteAllText($profileJson, $jsonText, (New-Object System.Text.UTF8Encoding($false)))

Write-Step "Done"
Write-Host "1. Start DeepSeek Harness (restart it if it was running)." -ForegroundColor Green
Write-Host "2. Settings -> Plugins: 'dsh-desktop-kit' is enabled." -ForegroundColor Green
Write-Host "3. The kit copies missing skills into $DshHome\skills on first start." -ForegroundColor Green
Write-Host "4. Check the result: /kit doctor   (and /kit plan before the next update)." -ForegroundColor Green
Write-Host ""
Write-Host "Rollback: run uninstall.ps1, or restore package.json from $backupDir." -ForegroundColor DarkGray
