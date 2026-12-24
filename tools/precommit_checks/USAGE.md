# precommit_checks

A git pre-commit hook that runs Godot checks (script compiles, regression probes) when matching files are staged, and refuses the commit if one fails. Needs script_check and probe_harness, and `addons/gat_core/godot.sh`.

## Setup

- The checks are listed in `precommit_checks.json` at the project root (the project's file; the CLI seeds it with a script_check entry).
- The hook is installed per checkout as `.git/hooks/pre-commit` by `godot-agent-tools hooks` (or `add`/`init`). Without the CLI, make `.git/hooks/pre-commit` run `sh addons/precommit_checks/hooks/pre-commit.sh` with `GODOT` set. It assumes the Godot project is the repository root.

## precommit_checks.json

```json
{ "checks": [
	{ "name": "scripts compile", "when": "\\.gd$", "args": ["-s", "res://addons/script_check/check_scripts.gd"] },
	{ "name": "combat probe", "when": "^game/combat/", "args": ["-s", "res://addons/probe_harness/harness.gd", "--", "--probe=res://tests/probes/combat.gd"] }
] }
```

Each check runs as `godot [--headless] --path <project> <args>` when a staged path (relative to the project) matches the `when` regex. `"headless": false` for a check that renders; `{files}` in `args` becomes the matching staged files as res:// paths. Tools can ship checks too (`precommit_checks` in their `tool.json`, same shape).

## Running by hand

```sh
sh addons/gat_core/godot.sh --headless --path . -s res://addons/precommit_checks/run_checks.gd -- --all
# --all: every check, staged or not. --working-tree: check the project folder as it is instead of git's index.
```

## Behaviour

- Godot starts only when a staged path matches a check (that test needs Node; without Node it always starts Godot). A commit that matches nothing is allowed at once.
- Checks run against what is being committed: a snapshot of git's index under `.git/precommit_checks/`, with the project's `.godot/` cache, scanned first (about 4 s; instant copies on btrfs, XFS and APFS). Unstaged and untracked files don't count, so a commit that needs an untracked or gitignored file fails.
- Headless checks run side by side (half the processor threads, up to 8), windowed ones after, one at a time. Each prints its time.

## Exit codes

- `0`: every matching check passed (or none matched): the commit goes ahead.
- `1`: a check failed: the commit is refused. Fix the cause and commit again; don't use `git commit --no-verify` unless the user says so.

Found a problem? See CONTRIBUTING.md in the godot-agent-tools repository: https://github.com/aquast1/godot-agent-tools/blob/main/CONTRIBUTING.md
