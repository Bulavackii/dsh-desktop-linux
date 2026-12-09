# Runs the acceptance suite for one built .deb in several clean distributions.
#
# Usage: pwsh -File build/test/run-all.ps1
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
$deb = Get-ChildItem -Path (Join-Path $root 'releases/artifacts') -Filter '*.deb' -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($null -eq $deb) { throw 'No .deb in releases/artifacts; build it first.' }
Write-Host "Package: $($deb.FullName) ($([math]::Round($deb.Length / 1MB, 1)) MiB)"

$distros = @('ubuntu:22.04', 'ubuntu:24.04', 'debian:12')
$results = @()
foreach ($distro in $distros) {
  $tag = $distro.Replace(':', '-')
  $out = Join-Path $root "releases/qa/$tag"
  New-Item -ItemType Directory -Force -Path $out | Out-Null
  Write-Host "`n===== $distro ====="
  docker run --rm `
    -v "${root}/releases/artifacts:/debs:ro" `
    -v "${out}:/out" `
    -v "${root}/build/test:/scripts:ro" `
    $distro bash /scripts/in-container.sh 2>&1 | Tee-Object -FilePath (Join-Path $out 'test.log')
  $code = $LASTEXITCODE
  $results += [pscustomobject]@{ Distro = $distro; Exit = $code; Log = (Join-Path $out 'test.log') }
  if ($code -ne 0) { Write-Host "FAIL $distro (exit $code)" }
}

$results | Format-Table -AutoSize
if (($results | Where-Object { $_.Exit -ne 0 }).Count -gt 0) { exit 1 }
Write-Host 'All distributions passed.'
