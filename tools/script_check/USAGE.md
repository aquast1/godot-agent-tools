# script_check

Compiles GDScript files with the project's autoloads in scope and fails if any script doesn't compile. Use it after changing GDScript, before committing or reporting a change as done.

## Command

Run from the project folder:

```sh
# every .gd outside addons/ and folders with a .gdignore
sh addons/gat_core/godot.sh --headless --path . -s res://addons/script_check/check_scripts.gd
# only some files
sh addons/gat_core/godot.sh --headless --path . -s res://addons/script_check/check_scripts.gd -- res://a.gd res://b.gd
```

It prints `check_scripts: N checked, M failed` and each failure with Godot's error above it.

## Exit codes

- `0`: every script compiled.
- `1`: at least one failed.

## Notes and limits

- Don't use Godot's `--check-only` instead: it doesn't load autoloads, so scripts that use them falsely fail, and it exits 0 even on real errors.
- A new `class_name` isn't known until a project scan runs: run `sh addons/gat_core/godot.sh --headless --path . --editor --quit` first, or scripts using it report "Could not find type".
- It compiles; it doesn't run anything. Use probe_harness to check behaviour.
- Needs `addons/gat_core/godot.sh` (or call your Godot executable directly with the same arguments).

Found a problem? See CONTRIBUTING.md in the godot-agent-tools repository: https://github.com/aquast1/godot-agent-tools/blob/main/CONTRIBUTING.md
