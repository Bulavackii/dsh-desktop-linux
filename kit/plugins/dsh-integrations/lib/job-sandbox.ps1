$ErrorActionPreference = "Stop"
$spec = $env:DSH_JOB_SPEC | ConvertFrom-Json
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class DshJob {
  [StructLayout(LayoutKind.Sequential)] public struct IO_COUNTERS { public ulong ReadOperationCount; public ulong WriteOperationCount; public ulong OtherOperationCount; public ulong ReadTransferCount; public ulong WriteTransferCount; public ulong OtherTransferCount; }
  [StructLayout(LayoutKind.Sequential)] public struct JOBOBJECT_BASIC_LIMIT_INFORMATION { public long PerProcessUserTimeLimit; public long PerJobUserTimeLimit; public uint LimitFlags; public UIntPtr MinimumWorkingSetSize; public UIntPtr MaximumWorkingSetSize; public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass; public uint SchedulingClass; }
  [StructLayout(LayoutKind.Sequential)] public struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION { public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation; public IO_COUNTERS IoInfo; public UIntPtr ProcessMemoryLimit; public UIntPtr JobMemoryLimit; public UIntPtr PeakProcessMemoryUsed; public UIntPtr PeakJobMemoryUsed; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr CreateJobObject(IntPtr a, string name);
  [DllImport("kernel32.dll")] public static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION info, int length);
  [DllImport("kernel32.dll")] public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")] public static extern bool TerminateJobObject(IntPtr job, uint exitCode);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
}
"@

$job = [DshJob]::CreateJobObject([IntPtr]::Zero, $null)
if ($job -eq [IntPtr]::Zero) { throw "CreateJobObject failed" }
$out = [System.IO.Path]::GetTempFileName()
$err = [System.IO.Path]::GetTempFileName()
try {
  $info = New-Object DshJob+JOBOBJECT_EXTENDED_LIMIT_INFORMATION
  $info.BasicLimitInformation.LimitFlags = 0x2000 -bor 0x100 -bor 0x8
  $info.BasicLimitInformation.ActiveProcessLimit = [uint32]$spec.processLimit
  $info.ProcessMemoryLimit = [UIntPtr]([uint64]([int64]$spec.memoryMb * 1MB))
  $size = [System.Runtime.InteropServices.Marshal]::SizeOf($info)
  if (-not [DshJob]::SetInformationJobObject($job, 9, [ref]$info, $size)) { throw "SetInformationJobObject failed" }
  $started = Get-Date
  $process = Start-Process -FilePath $spec.command -ArgumentList $spec.args -WorkingDirectory $spec.cwd -PassThru -NoNewWindow -RedirectStandardOutput $out -RedirectStandardError $err
  if (-not [DshJob]::AssignProcessToJobObject($job, $process.Handle)) { throw "AssignProcessToJobObject failed" }
  $finished = $process.WaitForExit([int]$spec.timeoutMs)
  if (-not $finished) { [void][DshJob]::TerminateJobObject($job, 124); $process.WaitForExit(2000) | Out-Null }
  $stdout = if (Test-Path $out) { [System.IO.File]::ReadAllText($out) } else { "" }
  $stderr = if (Test-Path $err) { [System.IO.File]::ReadAllText($err) } else { "" }
  [pscustomobject]@{
    supported = $true
    exitCode = if ($finished) { $process.ExitCode } else { 124 }
    timedOut = -not $finished
    stdout = $stdout
    stderr = $stderr
    durationMs = [int]((Get-Date) - $started).TotalMilliseconds
    limits = @{ memoryMb = [int]$spec.memoryMb; processLimit = [int]$spec.processLimit }
  } | ConvertTo-Json -Compress -Depth 5
} catch {
  [pscustomobject]@{ supported = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
} finally {
  [void][DshJob]::CloseHandle($job)
  Remove-Item $out, $err -Force -ErrorAction SilentlyContinue
}
