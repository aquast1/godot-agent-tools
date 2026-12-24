# Testing from the command line

`sh addons/kit_core/godot.sh` runs this machine's Godot editor (AGENTS.md, "Working with this project"). The installed tools (script_check, probe_harness, precommit_checks, background_window...) are described in AGENTS.md, "Agent tools"; this file is for the project's own harnesses, probes and test scenes.

## Regression probes (`tests/probes/`)

One line per probe kept in the repo: what it checks, its options, and how long it takes. Throwaway probes go in a scratch folder under `.godot/` (e.g. `.godot/scratch/<name>/`), not here.

## Test scenes

One entry per debug or lab scene: how to run it (F6, or `sh addons/kit_core/godot.sh --path . res://tests/scenes/<scene>.tscn -- <options>`), its controls and command-line options.
