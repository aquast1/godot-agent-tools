#!/bin/sh
# The pre-commit check: runs addons/precommit_checks/run_checks.gd, which runs the checks in precommit_checks.json
# that match the staged files, against a snapshot of git's index. Installed as .git/hooks/pre-commit by `godot-agent-tools hooks` (that shim sets GODOT). Skip once
# with `git commit --no-verify`. Godot starts only when a staged path matches a check; the editor is godot.sh, so a
# C# project gets the .NET build.
staged=$(git diff --cached --name-only --relative --diff-filter=ACMR) || exit 1
if [ -z "$staged" ]; then
	exit 0
fi
if command -v node >/dev/null 2>&1; then
	printf '%s\n' "$staged" | node "addons/precommit_checks/hooks/match.mjs"
	matched=$?
	if [ "$matched" -eq 1 ]; then
		exit 0
	fi
fi
out=$(sh addons/kit_core/godot.sh --headless --path . -s res://addons/precommit_checks/run_checks.gd 2>&1)
status=$?
printf '%s\n' "$out" | grep -v -e '^Godot Engine v' -e '^$'
exit $status
