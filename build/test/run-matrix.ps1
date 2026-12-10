# Acceptance matrix runner for the DSH Desktop Linux packages.
#
# Runs the in-container acceptance suite (`build/test/in-container.sh`) against one .deb and/or
# one .rpm in every supported distribution image, in parallel batches, and stores logs and
# screenshots under `releases/qa/<distro>/`.
#
#   pwsh build/test/run-matrix.ps1 -Deb releases/update/deepseek-harness-*.deb -Rpm releases/update/deepseek-harness-*.rpm
#   pwsh build/test/run-matrix.ps1 -Rpm releases/ref/*.rpm -Only fed40,altp10 -BatchSize 1
#
# Images are built with `build/test/Dockerfile.qa-generic` and `build/test/qa-provision.sh`:
#   docker build -f build/test/Dockerfile.qa-generic --build-arg BASE=fedora:40 --build-arg FAMILY=fedora -t dsh-qa:fed40 build/test
param(
  [string]$Deb = '',
  [string]$Rpm = '',
  [string]$Only = '',
  [int]$BatchSize = 3,
  [switch]$KeepRunning
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

$debDistros = @(
  @{ Id = 'u2204'; Label = 'Ubuntu 22.04'; Image = 'dsh-qa:u2204' },
  @{ Id = 'u2404'; Label = 'Ubuntu 24.04'; Image = 'dsh-qa:u2404' },
  @{ Id = 'd12';   Label = 'Debian 12';    Image = 'dsh-qa:d12' },
  @{ Id = 'd13';   Label = 'Debian 13';    Image = 'dsh-qa:d13' },
  @{ Id = 'd10';   Label = 'Debian 10 (Astra 1.7 base)'; Image = 'dsh-qa:d10' }
)
$rpmDistros = @(
  @{ Id = 'fed40';  Label = 'Fedora 40'; Image = 'dsh-qa:fed40' },
  @{ Id = 'fed41';  Label = 'Fedora 41'; Image = 'dsh-qa:fed41' },
  @{ Id = 'rocky9'; Label = 'Rocky Linux 9 (RED OS 8 proxy)'; Image = 'dsh-qa:rocky9' },
  @{ Id = 'alma8';  Label = 'AlmaLinux 8 (glibc 2.28 floor)'; Image = 'dsh-qa:alma8' },
  @{ Id = 'altp10'; Label = 'ALT Linux p10'; Image = 'dsh-qa:altp10' },
  @{ Id = 'altp11'; Label = 'ALT Linux p11'; Image = 'dsh-qa:altp11' }
)

function Resolve-Package([string]$path) {
  if ([string]::IsNullOrWhiteSpace($path)) { return $null }
  $resolved = Resolve-Path $path
  return $resolved.Path
}

$debPath = Resolve-Package $Deb
$rpmPath = Resolve-Package $Rpm
if (-not $debPath -and -not $rpmPath) { throw 'Pass -Deb and/or -Rpm' }

$runs = @()
if ($debPath) { foreach ($d in $debDistros) { $runs += @{ Distro = $d; Package = $debPath } } }
if ($rpmPath) { foreach ($d in $rpmDistros) { $runs += @{ Distro = $d; Package = $rpmPath } } }
if ($Only) {
  $ids = $Only.Split(',') | ForEach-Object { $_.Trim() }
  $runs = $runs | Where-Object { $ids -contains $_.Distro.Id }
}
if (-not $runs) { throw 'No runs selected' }

$scriptDir = Join-Path $root 'build/test'

function Start-Run($run) {
  $id = $run.Distro.Id
  $outDir = Join-Path $root "releases/qa/$id"
  if (Test-Path $outDir) { Remove-Item -Recurse -Force $outDir }
  New-Item -ItemType Directory -Force -Path $outDir | Out-Null
  $log = Join-Path $outDir 'test-console.log'
  $pkg = $run.Package
  $name = Split-Path $pkg -Leaf
  $containerName = "qa-$id"

  $args = @(
    'run', '--rm', '--name', $containerName,
    '-v', "${pkg}:/debs/$name`:ro",
    '-v', "${scriptDir}:/scripts:ro",
    '-v', "${outDir}:/out",
    '-v', (Join-Path $root 'releases/feed-test') + ':/feed:ro',
    '-v', (Join-Path $root 'releases/feed-test-tampered') + ':/feed-tampered:ro',
    $run.Distro.Image, 'bash', '/scripts/in-container.sh'
  )

  $process = Start-Process -FilePath 'docker' -ArgumentList $args -NoNewWindow -PassThru `
    -RedirectStandardOutput $log -RedirectStandardError (Join-Path $outDir 'test-stderr.log')
  return @{ Distro = $run.Distro; Package = $pkg; Process = $process; Log = $log }
}

$results = @()
$batch = @()
foreach ($run in $runs) {
  Write-Host "==> $($run.Distro.Label): $(Split-Path $run.Package -Leaf)"
  $batch += Start-Run $run
  if ($batch.Count -ge $BatchSize) {
    foreach ($b in $batch) {
      $b.Process.WaitForExit()
      $pass = 0; $fail = 0
      if (Test-Path $b.Log) {
        $text = Get-Content $b.Log -Raw
        if ($text -match 'PASS=(\d+) FAIL=(\d+)') { $pass = [int]$Matches[1]; $fail = [int]$Matches[2] }
      }
      $results += @{ Distro = $b.Distro; Pass = $pass; Fail = $fail; Exit = $b.Process.ExitCode; Log = $b.Log }
    }
    $batch = @()
  }
}
foreach ($b in $batch) {
  $b.Process.WaitForExit()
  $pass = 0; $fail = 0
  if (Test-Path $b.Log) {
    $text = Get-Content $b.Log -Raw
    if ($text -match 'PASS=(\d+) FAIL=(\d+)') { $pass = [int]$Matches[1]; $fail = [int]$Matches[2] }
  }
  $results += @{ Distro = $b.Distro; Pass = $pass; Fail = $fail; Exit = $b.Process.ExitCode; Log = $b.Log }
}

Write-Host ''
Write-Host '================ SUMMARY ================'
foreach ($r in $results) {
  $status = if ($r.Fail -eq 0 -and $r.Exit -eq 0) { 'PASS' } else { 'FAIL' }
  Write-Host ("{0,-46} {1}  PASS={2} FAIL={3} exit={4}" -f $r.Distro.Label, $status, $r.Pass, $r.Fail, $r.Exit)
}
$bad = @($results | Where-Object { $_.Fail -ne 0 -or $_.Exit -ne 0 })
if ($bad.Count -gt 0) {
  Write-Host ''
  Write-Host 'Failed runs:'
  foreach ($r in $bad) { Write-Host "  $($r.Distro.Label) -> $($r.Log)" }
  exit 1
}
Write-Host ''
Write-Host 'All selected distributions passed.'
