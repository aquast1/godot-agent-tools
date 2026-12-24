# background_window

Runs Godot windowed without taking focus or covering the user's windows, for screenshots and measurements that need rendering while the user keeps working. Use it for any run that isn't `--headless`.

## Command

Run from the project folder; the arguments are Godot's, and the exit code is Godot's:

```sh
# Linux
sh addons/background_window/run_in_background.sh --path . -s res://addons/probe_harness/harness.gd -- --probe=<path>
# Windows
powershell -NoProfile -ExecutionPolicy Bypass -File addons/background_window/run_in_background.ps1 --path . -s res://addons/probe_harness/harness.gd -- --probe=<path>
```

## How it works

- **Linux with `kwin_wayland` and `Xwayland` installed** (no KDE session needed): Godot runs on a hidden 3840×2880 screen of a nested KWin, renders on the GPU and never appears on the desktop.
- **Linux without them:** it sets Godot's `no_focus` through a temporary `override.cfg`; the window opens on the desktop unfocused but on top, and it says so on stderr.
- **Windows:** `no_focus` through `override.cfg`, then the window is sent to the bottom of the stack. Godot is `$env:GODOT`, else `.godot/gat-editor`; point it at the `_console.exe` build.

## Exit codes

Godot's own, or `1` when it can't start: no display at all on Linux (`DISPLAY` and `WAYLAND_DISPLAY` unset and no KWin: run `--headless` instead), an `override.cfg` already in the project (it refuses rather than overwrite it), or no Godot found on Windows.

## Limits

- macOS isn't supported.
- Sound isn't isolated, but `addons/gat_core/godot.sh` (used on Linux) picks the Dummy audio driver unless you pass `--audio-driver`.
- The Linux script needs `addons/gat_core/godot.sh`.

Found a problem? See CONTRIBUTING.md in the godot-agent-tools repository: https://github.com/aquast1/godot-agent-tools/blob/main/CONTRIBUTING.md
