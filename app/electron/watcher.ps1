# Vigilante de primer plano de TOTEM para Windows.
# Lee la lista de bloqueo de un archivo JSON que escribe TOTEM, informa por stdout de la app
# en primer plano y minimiza las bloqueadas. Termina en cuanto el proceso de TOTEM desaparece.
param(
  [Parameter(Mandatory = $true)][string]$StateFile,
  [Parameter(Mandatory = $true)][int]$ParentPid
)

Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class TotemWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
}
"@

$lastName = ''
$blocked = @()
$allowed = ''
$restore = ''
$restoreDone = ''
$stamp = $null

while ($true) {
  if (-not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { exit 0 }
  try {
    $fi = Get-Item -LiteralPath $StateFile -ErrorAction SilentlyContinue
    if ($fi -and $fi.LastWriteTimeUtc -ne $stamp) {
      $stamp = $fi.LastWriteTimeUtc
      $s = Get-Content -LiteralPath $StateFile -Raw | ConvertFrom-Json
      $blocked = @($s.blocked | ForEach-Object { ([string]$_).ToLower() })
      $allowed = ([string]$s.allowed).ToLower()
      $restore = [string]$s.restore
    }

    # «Abrir igualmente»: devolver una vez la ventana minimizada de la app permitida
    if ($restore -and $restore -ne $restoreDone) {
      $restoreDone = $restore
      Get-Process -Name $allowed -ErrorAction SilentlyContinue |
        Where-Object { $_.MainWindowHandle -ne 0 } |
        ForEach-Object { [void][TotemWin]::ShowWindow($_.MainWindowHandle, 9) }
    }

    $h = [TotemWin]::GetForegroundWindow()
    $fgPid = 0
    [void][TotemWin]::GetWindowThreadProcessId($h, [ref]$fgPid)
    $p = Get-Process -Id $fgPid -ErrorAction SilentlyContinue
    if ($p) {
      $name = $p.ProcessName.ToLower()
      if ($name -ne $lastName) {
        [Console]::Out.WriteLine("FG`t$name")
        [Console]::Out.Flush()
        $lastName = $name
      }
      if ($blocked -contains $name -and $name -ne $allowed) {
        [void][TotemWin]::ShowWindow($h, 6)   # SW_MINIMIZE
        [Console]::Out.WriteLine("BLOCKED`t$name")
        [Console]::Out.Flush()
      }
    }
  } catch { }
  Start-Sleep -Milliseconds 600
}
