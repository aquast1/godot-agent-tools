# android_device

Deploys a debug build to a USB-connected Android device and drives it for testing: install, launch, screenshots, time away, user:// files and the Godot log. Use it rather than raw adb.

## Commands

Run from the project folder: `sh addons/android_device/android.sh <command> [options]`

- `devices`: list connected devices.
- `deploy [--preset=Android]`: export a debug APK with the project's export preset, install it, launch it.
- `install`: install the last exported APK again; `launch`: start the app or bring it to the front; `stop`: force-stop it.
- `screenshot <file.png>`: save what the device shows.
- `away <seconds> [--cold]`: press Home, wait, bring the app back (`--cold` force-stops it first, for a fresh start).
- `user ls [dir]`, `user cat <path>`, `user push <local> <path>`, `user rm <path>`: files under user:// (paths relative to it, e.g. `save.json`).
- `log [--clear]`: the Godot log of the app's current run; `--clear` empties the device's log.

Options for every command: `--package=<id>` (default: the one the last deploy recorded). After a launch (`deploy`, `launch`, `away`) it waits `--settle=<s>` seconds (default 5), or with `--ready=<text>` until the app's log has a line containing `<text>` (up to 60 s), e.g. one the main scene prints in `_ready`. With several devices, set `ANDROID_SERIAL`.

## Exit codes

- `0`: done.
- `1`: failed (no device, unauthorized, export or install failed, adb error); the message says why. A failed export leaves Godot's output in `.godot/android_device/export.log`.
- `2`: bad usage.

## Requirements and limits

- The project's Android export preset, Godot's Android export templates, and the Android SDK. adb and aapt2 come from `ADB`/`ANDROID_HOME`/`ANDROID_SDK_ROOT`, then Godot's editor settings (`export/android/android_sdk_path`), then the SDK's default folder, then PATH.
- The device must be awake and unlocked for screenshots to show the game; a secure lock screen can't be unlocked.
- `user` works only in debug builds (it uses run-as). One device at a time.
- A first launch can outlast the settle time while shaders compile (black screenshot): use `--ready=`. `deploy` and `away` can take a minute; run long ones in the background rather than polling.
- Tested on Linux; macOS and Windows paths are untested. Needs `addons/gat_core/godot.sh` for `deploy`.

Found a problem? See CONTRIBUTING.md in the godot-agent-tools repository: https://github.com/aquast1/godot-agent-tools/blob/main/CONTRIBUTING.md
