# Runs Godot windowed without taking focus, behind other windows, and returns its exit code: for screenshots and
# measurements that need rendering while you keep working. Run from the project folder; the arguments are Godot's.
#   powershell -File addons/background_window/run_in_background.ps1 --path . -s res://addons/probe_harness/harness.gd -- --probe=...
# Godot is $env:GODOT, else .godot/gat-editor (written by the godot-agent-tools CLI). Windows only.
Add-Type @"
using System; using System.Runtime.InteropServices;
public class GatBackgroundWindow {
	[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
}
"@

$godot = $env:GODOT
if (-not $godot -and (Test-Path '.godot/gat-editor')) {
	$godot = (Get-Content '.godot/gat-editor' -Raw -Encoding UTF8).Trim()
}
if (-not $godot -or -not (Test-Path $godot)) {
	Write-Error "Set GODOT to the Godot editor executable (`godot-agent-tools init` or `update` writes it to .godot/gat-editor)."
	exit 1
}
$project = (Get-Location).Path
$override = Join-Path $project 'override.cfg'
if (Test-Path $override) {
	Write-Error "override.cfg already exists in $project; this script needs to write it briefly. Move it aside first."
	exit 1
}
# Silent for agents: the Dummy audio driver, unless the caller passes --audio-driver itself (before "--")
$godotArgs = @($args)
$beforeSeparator = $godotArgs
$sep = [Array]::IndexOf($godotArgs, '--')
if ($sep -ge 0) { $beforeSeparator = $godotArgs[0..($sep)] }
$hasAudioDriver = $beforeSeparator | Where-Object { $_ -eq '--audio-driver' -or $_ -like '--audio-driver=*' }
if (-not $hasAudioDriver) { $godotArgs = @('--audio-driver', 'Dummy') + $godotArgs }
$quoted = $godotArgs | ForEach-Object { '"' + ($_ -replace '"', '\"') + '"' }

$info = New-Object System.Diagnostics.ProcessStartInfo $godot
$info.Arguments = $quoted -join ' '
$info.UseShellExecute = $false
$info.WorkingDirectory = $project

# no_focus has to be set when the window is created, and only project settings can do that
Set-Content $override "[display]`nwindow/size/no_focus=true" -Encoding ascii -NoNewline
try {
	$process = [System.Diagnostics.Process]::Start($info)
	$deadline = (Get-Date).AddSeconds(30)
	while ($process.MainWindowHandle -eq 0 -and -not $process.HasExited -and (Get-Date) -lt $deadline) {
		Start-Sleep -Milliseconds 20
		$process.Refresh()
	}
} finally {
	Remove-Item $override -ErrorAction SilentlyContinue
}
# no_focus also makes the window topmost. HWND_BOTTOM; SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE
if (-not $process.HasExited) {
	[void][GatBackgroundWindow]::SetWindowPos($process.MainWindowHandle, [IntPtr]1, 0, 0, 0, 0, 0x13)
}
$process.WaitForExit()
exit $process.ExitCode
