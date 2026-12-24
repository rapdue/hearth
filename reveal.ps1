# Opens a folder in Explorer and brings that window to the front.
# The Hearth server starts this script hidden (no console flash). A folder opened with
# `Start-Process explorer` inherits that hidden state and stays invisible, so the folder is
# opened through the running Explorer (Shell.Application COM) instead, and the window is made
# visible explicitly. Windows also keeps background processes from taking the foreground;
# attaching to the foreground thread plus a synthetic Alt key press lift that lock.
# Reuses an Explorer window already showing the folder.
# The folder comes from $env:HEARTH_REVEAL, never from the command line.
$ErrorActionPreference = 'SilentlyContinue'
$dir = $env:HEARTH_REVEAL
if (-not $dir) { exit 1 }
$shell = New-Object -ComObject Shell.Application
$want = $dir.TrimEnd('\').ToLower()
function Find-Win { foreach ($w in $shell.Windows()) { try { if ($w.Document.Folder.Self.Path.TrimEnd('\').ToLower() -eq $want) { return $w } } catch {} } }
$win = Find-Win
if (-not $win) {
  $shell.Open($dir)
  for ($i = 0; $i -lt 100 -and -not $win; $i++) { Start-Sleep -Milliseconds 50; $win = Find-Win }
}
if (-not $win) { exit 0 }
# Compiled only now (about half a second): the folder is already on its way to the screen.
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class HearthWin {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, int e);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  // Windows lets a window take the foreground from a thread attached to the current foreground thread.
  public static void Front(IntPtr h) {
    uint fg = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero), me = GetCurrentThreadId();
    bool att = fg != 0 && fg != me && AttachThreadInput(me, fg, true);
    keybd_event(0x12, 0, 0, 0); keybd_event(0x12, 0, 2, 0);
    BringWindowToTop(h); SetForegroundWindow(h);
    if (att) AttachThreadInput(me, fg, false);
  }
}
'@
$h = [IntPtr]$win.HWND
# Explorer may apply its own show state a moment after the window appears: keep it visible for a while.
for ($i = 0; $i -lt 10; $i++) {
  if ([HearthWin]::IsIconic($h)) { [void][HearthWin]::ShowWindow($h, 9) }
  elseif (-not [HearthWin]::IsWindowVisible($h)) { [void][HearthWin]::ShowWindow($h, 5) }
  if ($i -eq 0) { [HearthWin]::Front($h) }
  Start-Sleep -Milliseconds 100
}
if ([HearthWin]::GetForegroundWindow() -ne $h) { [HearthWin]::Front($h) }
