#!/bin/sh
# Runs this machine's Godot editor executable with the given arguments: `sh addons/kit_core/godot.sh --headless ...`
# from the project folder. AGENTS.md and the tools call this wrapper rather than "$GODOT", so one command works on
# every machine and can be allowlisted. The path is the GODOT environment variable, else .godot/kit-editor (written
# by the godot-agent-tools CLI), then `godot` on PATH. A project with a .csproj needs the .NET editor: a standard build
# cannot load C# scripts, so a non-mono choice is replaced by godot-mono on PATH when that exists.
if [ -z "$GODOT" ] && [ -f .godot/kit-editor ]; then
	IFS= read -r GODOT < .godot/kit-editor
fi
GODOT=${GODOT:-godot}
csproj=
for f in ./*.csproj; do
	if [ -e "$f" ]; then
		csproj=1
		break
	fi
done
case $(printf '%s' "$GODOT" | tr '[:upper:]' '[:lower:]') in
	*mono*) ;;
	*)
		if [ -n "$csproj" ] && command -v godot-mono >/dev/null 2>&1; then
			GODOT=$(command -v godot-mono)
		fi
		;;
esac
# Agents' runs are silent: use the Dummy audio driver unless the caller passes --audio-driver itself (before "--"),
# so probes, checks and hidden-window runs never play the game's sound on the user's speakers.
audio_driver=1
for arg in "$@"; do
	case "$arg" in
		--) break ;;
		--audio-driver|--audio-driver=*) audio_driver= ;;
	esac
done
if [ -n "$audio_driver" ]; then
	exec "$GODOT" --audio-driver Dummy "$@"
fi
exec "$GODOT" "$@"
