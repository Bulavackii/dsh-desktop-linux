#requires -Version 5.1
<#
.SYNOPSIS
  Shared environment probe and read-only installation plan for the kit.

.DESCRIPTION
  Dot-source this file from install.ps1 and doctor.ps1:

      . (Join-Path $PSScriptRoot "tools\kit-env.ps1")

  It only reads: profile manifests, skills state, mcp.json, kit.settings.json and
  (unless -SkipExternal) the dsh CLI, git, gh, Chrome/Edge and the DSH process.
  Nothing here writes to disk.

  Exports:
    Get-KitHome, Resolve-KitDsh, Get-KitEnvironment, Get-KitPlan,
    Format-KitPlan, Format-KitDoctor
#>

function Get-KitHome {
  param([string]$DshHome = "")
  if (-not [string]::IsNullOrWhiteSpace($DshHome)) { return $DshHome }
  if (-not [string]::IsNullOrWhiteSpace($env:DSH_HOME)) { return $env:DSH_HOME }
  return (Join-Path $env:USERPROFILE ".dsh")
}

function Resolve-KitDsh {
  $command = Get-Command dsh -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  $localAppData = $env:LOCALAPPDATA
  if (-not [string]::IsNullOrWhiteSpace($localAppData)) {
    $fallback = Join-Path $localAppData "Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"
    if (Test-Path -LiteralPath $fallback) { return $fallback }
  }
  return $null
}

function Find-KitBrowser {
  $candidates = @()
  if (-not [string]::IsNullOrWhiteSpace($env:CHROME_PATH)) { $candidates += @{ Path = $env:CHROME_PATH; Kind = "chrome" } }
  $programFiles = $env:ProgramFiles
  $programFilesX86 = ${env:ProgramFiles(x86)}
  $localAppData = $env:LOCALAPPDATA
  if (-not [string]::IsNullOrWhiteSpace($programFiles)) {
    $candidates += @{ Path = (Join-Path $programFiles "Google\Chrome\Application\chrome.exe"); Kind = "chrome" }
    $candidates += @{ Path = (Join-Path $programFiles "Microsoft\Edge\Application\msedge.exe"); Kind = "edge" }
  }
  if (-not [string]::IsNullOrWhiteSpace($programFilesX86)) {
    $candidates += @{ Path = (Join-Path $programFilesX86 "Google\Chrome\Application\chrome.exe"); Kind = "chrome" }
    $candidates += @{ Path = (Join-Path $programFilesX86 "Microsoft\Edge\Application\msedge.exe"); Kind = "edge" }
  }
  if (-not [string]::IsNullOrWhiteSpace($localAppData)) {
    $candidates += @{ Path = (Join-Path $localAppData "Google\Chrome\Application\chrome.exe"); Kind = "chrome" }
  }
  foreach ($candidate in $candidates) {
    if (-not [string]::IsNullOrWhiteSpace($candidate.Path) -and (Test-Path -LiteralPath $candidate.Path)) {
      return [pscustomobject]@{ found = $true; path = $candidate.Path; kind = $candidate.Kind }
    }
  }
  return [pscustomobject]@{ found = $false; path = $null; kind = $null }
}

function Get-KitDisk {
  param([string]$Target)
  try {
    $qualifier = Split-Path -Qualifier $Target
    if ([string]::IsNullOrWhiteSpace($qualifier)) { return [pscustomobject]@{ freeGb = $null; totalGb = $null } }
    $driveName = $qualifier.TrimEnd(":", "\")
    $drive = Get-PSDrive -Name $driveName -ErrorAction SilentlyContinue
    if (-not $drive -or $null -eq $drive.Free) { return [pscustomobject]@{ freeGb = $null; totalGb = $null } }
    $freeGb = [math]::Round($drive.Free / 1GB, 1)
    $totalGb = $null
    if ($null -ne $drive.Used) { $totalGb = [math]::Round(($drive.Free + $drive.Used) / 1GB, 1) }
    return [pscustomobject]@{ freeGb = $freeGb; totalGb = $totalGb }
  } catch {
    return [pscustomobject]@{ freeGb = $null; totalGb = $null }
  }
}

function Get-KitProfiles {
  param([string]$KitHome)
  $root = Join-Path $KitHome "profiles"
  $items = @()
  if (-not (Test-Path -LiteralPath $root)) { return $items }
  foreach ($directory in (Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue)) {
    $manifestFile = Join-Path $directory.FullName "package.json"
    $bundles = @()
    $dependency = $null
    $installed = $null
    $linked = $false
    if (Test-Path -LiteralPath $manifestFile) {
      try {
        $manifest = Get-Content -LiteralPath $manifestFile -Raw | ConvertFrom-Json
      } catch {
        $manifest = $null
      }
      if ($manifest) {
        if ($manifest.dsh -and $manifest.dsh.profile -and $manifest.dsh.profile.bundles) {
          $bundles = @($manifest.dsh.profile.bundles | Where-Object { $_ })
        }
        if ($manifest.dependencies -and $manifest.dependencies.PSObject.Properties.Name -contains "dsh-desktop-kit") {
          $dependency = $manifest.dependencies."dsh-desktop-kit"
        }
      }
    }
    $nodeModule = Join-Path $directory.FullName "node_modules\dsh-desktop-kit"
    if (Test-Path -LiteralPath $nodeModule) {
      $item = Get-Item -LiteralPath $nodeModule -Force
      if ($item.LinkType) { $linked = $true }
      $packageFile = Join-Path $nodeModule "package.json"
      if (Test-Path -LiteralPath $packageFile) {
        try { $installed = (Get-Content -LiteralPath $packageFile -Raw | ConvertFrom-Json).version } catch { $installed = $null }
      }
    }
    $items += [pscustomobject]@{
      name = $directory.Name
      directory = $directory.FullName
      manifestFile = $manifestFile
      exists = (Test-Path -LiteralPath $manifestFile)
      bundles = $bundles
      dependency = $dependency
      installedKitVersion = $installed
      linked = $linked
    }
  }
  return $items
}

function Get-KitMcp {
  param([string]$KitHome)
  $file = Join-Path $KitHome "mcp.json"
  $servers = @()
  $enabled = @()
  $trusted = @()
  $pending = @()
  if (Test-Path -LiteralPath $file) {
    try { $json = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json } catch { $json = $null }
    if ($json -and $json.mcpServers) {
      foreach ($property in $json.mcpServers.PSObject.Properties) {
        $servers += $property.Name
        $config = $property.Value
        $isEnabled = -not ($config.enabled -eq $false)
        $isTrusted = ($config.trusted -eq $true)
        if ($isEnabled) { $enabled += $property.Name }
        if ($isTrusted) { $trusted += $property.Name }
        if ($isEnabled -and -not $isTrusted) { $pending += $property.Name }
      }
    }
  }
  return [pscustomobject]@{ file = $file; exists = (Test-Path -LiteralPath $file); servers = $servers; enabled = $enabled; trusted = $trusted; pending = $pending }
}

function Get-KitSkills {
  param([string]$KitHome)
  $directory = Join-Path $KitHome "skills"
  $count = 0
  if (Test-Path -LiteralPath $directory) {
    $count = @(Get-ChildItem -LiteralPath $directory -Directory -ErrorAction SilentlyContinue).Count
  }
  $packaged = 0
  $conflicts = @()
  $updatedAt = $null
  $stateFile = Join-Path $directory ".dsh-kit-skills.json"
  if (Test-Path -LiteralPath $stateFile) {
    try { $state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json } catch { $state = $null }
    if ($state) {
      if ($state.skills) { $packaged = @($state.skills.PSObject.Properties).Count }
      if ($state.conflicts) { $conflicts = @($state.conflicts.PSObject.Properties | ForEach-Object { $_.Name }) }
      if ($state.updatedAt) { $updatedAt = $state.updatedAt }
    }
  }
  return [pscustomobject]@{ directory = $directory; count = $count; packaged = $packaged; conflicts = $conflicts; updatedAt = $updatedAt; stateFile = $stateFile }
}

function Get-KitEnvironment {
  param(
    [string]$DshHome = "",
    [string]$ProfileName = "desktop",
    [string]$RepoPath = "",
    [switch]$SkipExternal
  )
  $kitHome = Get-KitHome -DshHome $DshHome
  if ([string]::IsNullOrWhiteSpace($RepoPath)) { $RepoPath = (Get-Location).Path }
  $repoPackageFile = Join-Path $RepoPath "package.json"
  $kitVersion = "unknown"
  if (Test-Path -LiteralPath $repoPackageFile) {
    try { $kitVersion = (Get-Content -LiteralPath $repoPackageFile -Raw | ConvertFrom-Json).version } catch { $kitVersion = "unknown" }
  }

  $profiles = Get-KitProfiles -KitHome $kitHome
  $selectedProfile = $null
  foreach ($item in $profiles) { if ($item.name -eq $ProfileName) { $selectedProfile = $item; break } }
  if (-not $selectedProfile) {
    $selectedProfile = [pscustomobject]@{
      name = $ProfileName
      directory = (Join-Path $kitHome "profiles\$ProfileName")
      manifestFile = (Join-Path $kitHome "profiles\$ProfileName\package.json")
      exists = $false
      bundles = @()
      dependency = $null
      installedKitVersion = $null
      linked = $false
    }
  }

  $dshFound = $false
  $dshCommand = $null
  $dshVersion = $null
  $dshRunning = $null
  $gitFound = $false
  $gitVersion = $null
  $ghFound = $false
  $ghAuthed = $false
  $browser = [pscustomobject]@{ found = $false; path = $null; kind = $null; skipped = [bool]$SkipExternal }
  if (-not $SkipExternal) {
    $dshCommand = Resolve-KitDsh
    if ($dshCommand) {
      $dshFound = $true
      try { $dshVersion = (& $dshCommand --version 2>$null | Select-Object -First 1) } catch { $dshVersion = $null }
    }
    $dshRunning = [bool](Get-Process -Name "DeepSeek Harness" -ErrorAction SilentlyContinue)
    $gitCommand = Get-Command git -ErrorAction SilentlyContinue
    if ($gitCommand) {
      $gitFound = $true
      try { $gitVersion = (& git --version 2>$null | Select-Object -First 1) } catch { $gitVersion = $null }
    }
    $ghCommand = Get-Command gh -ErrorAction SilentlyContinue
    if ($ghCommand) {
      $ghFound = $true
      try { & gh auth status *> $null; $ghAuthed = ($LASTEXITCODE -eq 0) } catch { $ghAuthed = $false }
    }
    $browser = Find-KitBrowser
    $browser | Add-Member -NotePropertyName skipped -NotePropertyValue $false -Force
  }

  $nodeFound = $false
  $nodeVersion = $null
  $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCommand) {
    $nodeFound = $true
    try { $nodeVersion = (& node --version 2>$null | Select-Object -First 1) } catch { $nodeVersion = $null }
  }
  $nodeMajor = 0
  if ($nodeVersion) { $nodeMajor = [int]($nodeVersion.TrimStart("v").Split(".")[0]) }

  $disk = Get-KitDisk -Target $kitHome
  $skills = Get-KitSkills -KitHome $kitHome
  $mcp = Get-KitMcp -KitHome $kitHome
  $settingsFile = Join-Path $kitHome "kit.settings.json"
  $settingsExists = Test-Path -LiteralPath $settingsFile

  $pinned = @()
  if (Test-Path -LiteralPath $selectedProfile.manifestFile) {
    try { $profileManifest = Get-Content -LiteralPath $selectedProfile.manifestFile -Raw | ConvertFrom-Json } catch { $profileManifest = $null }
    if ($profileManifest -and $profileManifest.dependencies) {
      foreach ($dependencyName in $profileManifest.dependencies.PSObject.Properties.Name) {
        if ($dependencyName -like "@deepseek-ai/*") { $pinned += $dependencyName }
      }
    }
  }

  $problems = @()
  if (-not $SkipExternal -and -not $dshFound) {
    $problems += [pscustomobject]@{ level = "error"; code = "dsh-missing"; message = "CLI dsh не найден: установите DeepSeek Harness и запустите его один раз." }
  }
  if (-not $selectedProfile.exists) {
    $problems += [pscustomobject]@{ level = "error"; code = "profile-missing"; message = ("Профиль «{0}» не найден: {1}" -f $ProfileName, $selectedProfile.directory) }
  }
  if (-not $nodeFound) {
    $problems += [pscustomobject]@{ level = "error"; code = "node-missing"; message = "Node.js не найден: нужен >= 20." }
  } elseif ($nodeMajor -lt 20) {
    $problems += [pscustomobject]@{ level = "error"; code = "node-old"; message = ("Node.js {0}: нужен >= 20." -f $nodeVersion) }
  }
  if ($dshRunning -eq $true) {
    $problems += [pscustomobject]@{ level = "warn"; code = "dsh-running"; message = "DSH запущен: закройте окно, чтобы профиль не переписывался на лету." }
  }
  if ($selectedProfile.exists -and -not $selectedProfile.dependency) {
    $problems += [pscustomobject]@{ level = "warn"; code = "kit-missing"; message = "dsh-desktop-kit не установлен в этом профиле." }
  }
  if ($selectedProfile.dependency -and $selectedProfile.installedKitVersion -and $selectedProfile.installedKitVersion -ne $kitVersion) {
    $problems += [pscustomobject]@{ level = "warn"; code = "kit-version"; message = ("Установлен kit {0}, в источнике {1}." -f $selectedProfile.installedKitVersion, $kitVersion) }
  }
  if ($skills.conflicts.Count -gt 0) {
    $problems += [pscustomobject]@{ level = "warn"; code = "skill-conflicts"; message = ("Конфликты навыков: {0} (ваши правки сохранены)." -f ($skills.conflicts -join ", ")) }
  }
  if ($mcp.pending.Count -gt 0) {
    $problems += [pscustomobject]@{ level = "warn"; code = "mcp-untrusted"; message = ("MCP-серверы без доверия не запустятся: {0}." -f ($mcp.pending -join ", ")) }
  }
  if ($pinned.Count -gt 0) {
    $problems += [pscustomobject]@{ level = "warn"; code = "pinned-dsh-packages"; message = ("Закреплены пакеты @deepseek-ai/*: {0} — после обновления DSH возможна несовместимость." -f ($pinned -join ", ")) }
  }
  if (-not $SkipExternal -and $ghFound -and -not $ghAuthed) {
    $problems += [pscustomobject]@{ level = "info"; code = "gh-anonymous"; message = "gh не авторизован: github_review/PR-проверки ограничены." }
  }
  if (-not $SkipExternal -and -not $browser.found) {
    $problems += [pscustomobject]@{ level = "info"; code = "browser-missing"; message = "Chrome/Edge не найден: browser_qa будет недоступен." }
  }
  if ($null -ne $disk.freeGb -and $disk.freeGb -lt 2) {
    $problems += [pscustomobject]@{ level = "warn"; code = "disk-low"; message = ("Свободно {0} ГБ: установка/обновление может не пройти." -f $disk.freeGb) }
  }

  $ok = $true
  foreach ($problem in $problems) { if ($problem.level -eq "error") { $ok = $false } }

  return [pscustomobject]@{
    schema = 1
    generatedAt = (Get-Date).ToString("o")
    home = $kitHome
    profile = $selectedProfile
    profiles = $profiles
    kit = [pscustomobject]@{ version = $kitVersion; root = $RepoPath; settingsFile = $settingsFile; settingsExists = $settingsExists }
    dsh = [pscustomobject]@{ found = $dshFound; command = $dshCommand; version = $dshVersion; running = $dshRunning; skipped = [bool]$SkipExternal }
    node = [pscustomobject]@{ found = $nodeFound; version = $nodeVersion; ok = ($nodeFound -and $nodeMajor -ge 20) }
    git = [pscustomobject]@{ found = $gitFound; version = $gitVersion; skipped = [bool]$SkipExternal }
    gh = [pscustomobject]@{ found = $ghFound; authed = $ghAuthed; skipped = [bool]$SkipExternal }
    browser = $browser
    disk = $disk
    skills = $skills
    mcp = $mcp
    pinned = $pinned
    problems = $problems
    ok = $ok
  }
}

function Get-KitPlan {
  param([pscustomobject]$Environment)
  $kitEnv = $Environment
  $steps = @()
  $blockedByEnvironment = $false
  foreach ($problem in $kitEnv.problems) { if ($problem.level -eq "error") { $blockedByEnvironment = $true } }
  $steps += [pscustomobject]@{
    id = "environment"; title = "Окружение"
    status = $(if ($blockedByEnvironment) { "blocked" } else { "done" })
    reason = $(if ($blockedByEnvironment) { "Есть ошибки окружения — см. /kit doctor." } else { "Все обязательные компоненты на месте." })
    command = $null
  }
  $steps += [pscustomobject]@{
    id = "backup"; title = "Бэкап манифеста профиля"; status = "todo"
    reason = "package.json и cordis.patch.yml копируются в backup-kit-<дата> перед изменениями."
    command = $null
  }
  $packageStatus = "todo"
  $packageReason = ("Будет установлен {0} из {1}." -f $kitEnv.kit.version, $kitEnv.kit.root)
  if ($kitEnv.profile.dependency) {
    if ($kitEnv.profile.installedKitVersion -eq $kitEnv.kit.version) {
      $packageStatus = "done"
      $packageReason = ("Уже установлен {0}." -f $kitEnv.profile.installedKitVersion)
    } else {
      $packageReason = ("Установлен {0}, будет {1}." -f $kitEnv.profile.installedKitVersion, $kitEnv.kit.version)
    }
  }
  $steps += [pscustomobject]@{
    id = "package"; title = "Пакет dsh-desktop-kit"; status = $packageStatus
    reason = $packageReason
    command = ("dsh plugin --profile {0} add `"{1}`"" -f $kitEnv.profile.name, $kitEnv.kit.root)
  }
  $bundleStatus = "todo"
  $bundleReason = "Строка dsh-desktop-kit будет добавлена в dsh.profile.bundles."
  if ($kitEnv.profile.bundles -contains "dsh-desktop-kit") {
    $bundleStatus = "done"
    $bundleReason = "dsh-desktop-kit уже включён."
  }
  $steps += [pscustomobject]@{ id = "bundle"; title = "Bundle в dsh.profile.bundles"; status = $bundleStatus; reason = $bundleReason; command = "правка package.json профиля" }
  $restartStatus = "skip"
  $restartReason = "DSH не запущен — перезапуск не нужен."
  if ($kitEnv.dsh.running -eq $true) {
    $restartStatus = "todo"
    $restartReason = "Закройте окно DeepSeek Harness и откройте снова, чтобы kit загрузился."
  }
  $steps += [pscustomobject]@{ id = "restart"; title = "Перезапуск DSH"; status = $restartStatus; reason = $restartReason; command = $null }
  $skillsStatus = "todo"
  $skillsReason = "При первом старте kit скопирует навыки; ваши правки не перезаписываются."
  if ($kitEnv.skills.packaged -gt 0) {
    $skillsStatus = "done"
    $skillsReason = ("{0} навыков уже синхронизировано{1}." -f $kitEnv.skills.packaged, $(if ($kitEnv.skills.conflicts.Count -gt 0) { ", конфликтов $($kitEnv.skills.conflicts.Count)" } else { "" }))
  }
  $steps += [pscustomobject]@{ id = "skills"; title = "Синхронизация навыков"; status = $skillsStatus; reason = $skillsReason; command = $null }
  $steps += [pscustomobject]@{ id = "verify"; title = "Проверка после установки"; status = "todo"; reason = "После старта: /kit doctor и /kit status."; command = $null }

  $summary = [pscustomobject]@{ done = 0; todo = 0; blocked = 0; skip = 0 }
  foreach ($step in $steps) {
    switch ($step.status) {
      "done" { $summary.done += 1 }
      "todo" { $summary.todo += 1 }
      "blocked" { $summary.blocked += 1 }
      "skip" { $summary.skip += 1 }
    }
  }
  return [pscustomobject]@{
    schema = 1; generatedAt = $kitEnv.generatedAt; profile = $kitEnv.profile.name
    kitVersion = $kitEnv.kit.version; blocked = ($summary.blocked -gt 0); changes = $summary.todo
    summary = $summary; steps = $steps
  }
}

function Format-KitPlan {
  param([pscustomobject]$Plan, [pscustomobject]$Environment)
  $kitHome = ""
  if ($Environment) { $kitHome = $Environment.home }
  $token = { param($text) if ([string]::IsNullOrEmpty($text)) { return $text }; if ([string]::IsNullOrEmpty($kitHome)) { return $text }; return $text.Replace($kitHome, "%DSH_HOME%") }
  $lines = @()
  $lines += ("DSH Desktop Kit {0} — план установки" -f $Plan.kitVersion)
  $lines += ("Профиль: {0}" -f $Plan.profile)
  $lines += ""
  foreach ($step in $Plan.steps) {
    $tag = "todo"
    if ($step.status -eq "done") { $tag = "ok" }
    if ($step.status -eq "blocked") { $tag = "blocked" }
    if ($step.status -eq "skip") { $tag = "skip" }
    $lines += ("[{0}] {1} — {2}" -f $tag, $step.title, (& $token $step.reason))
    if ($step.command) { $lines += ("       {0}" -f (& $token $step.command)) }
  }
  $lines += ""
  $lines += ("Итого: изменений {0}, готово {1}, блокеров {2}, пропущено {3}." -f $Plan.summary.todo, $Plan.summary.done, $Plan.summary.blocked, $Plan.summary.skip)
  if ($Plan.blocked) { $lines += "Есть блокеры — установка не начнётся, пока они не устранены." }
  return ($lines -join [Environment]::NewLine)
}

function Format-KitDoctor {
  param([pscustomobject]$Environment)
  $kitEnv = $Environment
  $token = { param($text) if ([string]::IsNullOrEmpty($text)) { return $text }; return $text.Replace($kitEnv.home, "%DSH_HOME%") }
  $lines = @()
  $dshText = "проверка пропущена"
  if (-not $kitEnv.dsh.skipped) { if ($kitEnv.dsh.found) { $dshText = ("{0}" -f $kitEnv.dsh.version) } else { $dshText = "не найден" } }
  $browserText = "проверка пропущена"
  if (-not $kitEnv.browser.skipped) { if ($kitEnv.browser.found) { $browserText = $kitEnv.browser.kind } else { $browserText = "не найден" } }
  $ghText = "проверка пропущена"
  if (-not $kitEnv.gh.skipped) { if ($kitEnv.gh.found) { $ghText = $(if ($kitEnv.gh.authed) { "вход выполнен" } else { "не авторизован" }) } else { $ghText = "не найден" } }
  $gitText = "проверка пропущена"
  if (-not $kitEnv.git.skipped) { if ($kitEnv.git.found) { $gitText = $kitEnv.git.version } else { $gitText = "не найден" } }
  $lines += ("Окружение: dsh {0} · node {1} · git {2} · gh {3} · browser {4}" -f $dshText, $kitEnv.node.version, $gitText, $ghText, $browserText)
  $lines += ("Профиль: {0} — {1}" -f $kitEnv.profile.name, $(if ($kitEnv.profile.exists) { "есть" } else { "не найден" }))
  $lines += ("Kit: установлен {0}, источник {1}" -f $kitEnv.profile.installedKitVersion, $kitEnv.kit.version)
  $lines += ("Навыки: {0} в каталоге, {1} синхронизировано, конфликтов {2}" -f $kitEnv.skills.count, $kitEnv.skills.packaged, $kitEnv.skills.conflicts.Count)
  $lines += ("MCP: {0} серверов, доверено {1}, без доверия {2}" -f $kitEnv.mcp.servers.Count, $kitEnv.mcp.trusted.Count, $kitEnv.mcp.pending.Count)
  if ($null -ne $kitEnv.disk.freeGb) { $lines += ("Диск: {0} ГБ свободно" -f $kitEnv.disk.freeGb) }
  if ($kitEnv.problems.Count -gt 0) {
    $lines += ""
    foreach ($problem in $kitEnv.problems) { $lines += ("[{0}] {1}" -f $problem.level.ToUpperInvariant(), (& $token $problem.message)) }
  }
  return ($lines -join [Environment]::NewLine)
}
