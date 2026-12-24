# gat_core

The core of godot-agent-tools, always installed as `addons/gat_core/`. Two parts:

- **`godot.sh`**, the Godot launcher every other tool uses. Run all Godot commands through it from the project folder.
- **An editor plugin** (`plugin.cfg`) with a registry that reads every `addons/*/tool.json` when the editor starts, reports missing or outdated dependencies in the Output panel, and enables each new tool's plugin once. Project > Tools > Agent Tools... lists the installed tools, their versions, problems and AI usage notes.

## Running Godot

```sh
sh addons/gat_core/godot.sh <godot arguments>
# e.g. a headless project scan (also refreshes class_name and imported resources):
sh addons/gat_core/godot.sh --headless --path . --editor --quit
```

- **Which Godot:** the `GODOT` environment variable, else the path in `.godot/gat-editor` (written by the godot-agent-tools CLI), else `godot` on PATH. On Windows point `GODOT` at the `_console.exe` build so output and exit codes reach the terminal.
- **C# projects:** with a `.csproj` in the folder and a non-mono `GODOT`, it runs `godot-mono` from PATH when there is one. The command line doesn't build C#: run `dotnet build` after changing a `.cs` file.
- **Silent:** it adds `--audio-driver Dummy` unless you pass `--audio-driver` yourself (before `--`).
- **Exit code:** Godot's.

## Scratch files

Put throwaway probes, screenshots and logs in a folder under the project's `.godot/` (e.g. `.godot/scratch/<your-name>/`, reachable as `res://.godot/scratch/<your-name>/...`), not in `/tmp` or the project tree: Godot doesn't import `.godot/`, git ignores it, and a sandboxed (Flatpak) Godot can read it. Delete it when done.

## Using it without the CLI

Copy this folder to `addons/gat_core/`. `godot.sh` works on its own. The plugin is optional; enable it in Project Settings > Plugins if you want the registry. Without the CLI's `godot-agent-tools.json`, the registry notes that tools were copied by hand; that's harmless.

## Limits

- POSIX `sh` script: on Windows run it from Git Bash or another `sh`.
- The registry checks only what `tool.json` files declare; it never installs anything.

Found a problem? See CONTRIBUTING.md in the godot-agent-tools repository: https://github.com/aquast1/godot-agent-tools/blob/main/CONTRIBUTING.md
