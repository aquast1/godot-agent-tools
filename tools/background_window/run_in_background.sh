#!/bin/sh
# Runs Godot windowed without touching the user's desktop, and returns its exit code: for screenshots and
# measurements that need rendering while you keep working. Run from the project folder; the arguments are Godot's.
#   sh addons/background_window/run_in_background.sh --path . -s res://addons/probe_harness/harness.gd -- --probe=...
# Godot is whatever addons/gat_core/godot.sh runs (GODOT, else the path in .godot/gat-editor). Linux.
#
# With kwin_wayland and Xwayland installed (any desktop; no KDE session needed): Godot runs inside a nested KWin on a
# virtual output (--virtual --xwayland) that is never shown. Its window opens on that hidden screen, so it can't take
# focus or cover anything, and the user's own windows (the game run from the editor too) are untouched. It still
# renders on the GPU. KWin starts Godot as its session and exits with Godot's exit code.
# Elsewhere: no_focus through a temporary override.cfg (it has to be set when the window is created), so the window
# doesn't take focus but stays on top.

# The hidden screen: large enough that a window at the project's size, or a phone or tablet shape a probe resizes to
# (1080×2400, 2048×2732), isn't squeezed to fit
WIDTH=3840
HEIGHT=2880

if command -v kwin_wayland >/dev/null 2>&1 && command -v Xwayland >/dev/null 2>&1; then
	# KWin splits the session command like a shell would: quote each argument
	session="sh addons/gat_core/godot.sh"
	for arg in "$@"; do
		session="$session '$(printf '%s' "$arg" | sed "s/'/'\\\\''/g")'"
	done
	# Godot's stderr goes to fd 3 so it stays visible while KWin's own (keyboard map warnings) is dropped
	exec 3>&2
	kwin_wayland --virtual --xwayland --no-lockscreen --socket="godot-agent-tools-background-$$" \
		--width "$WIDTH" --height "$HEIGHT" --exit-with-session "sh -c 'exec 2>&3 3>&-; exec \"\$0\" \"\$@\"' $session" \
		2>/dev/null
	exit $?
fi

# No KWin: no_focus, set through override.cfg only while Godot starts. The window opens on the user's desktop
# (unfocused, on top), so say so once.
if [ -z "$DISPLAY" ] && [ -z "$WAYLAND_DISPLAY" ]; then
	echo "run_in_background: no display (DISPLAY and WAYLAND_DISPLAY are unset) and no kwin_wayland + Xwayland for a hidden one; a windowed run needs one of them. Install kwin_wayland and Xwayland, or run with --headless." >&2
	exit 1
fi
echo "run_in_background: kwin_wayland or Xwayland not found, so the window opens on your desktop (unfocused, but on top)." >&2
if [ -e override.cfg ]; then
	echo "run_in_background: override.cfg already exists in $(pwd); this script needs to write it briefly. Move it aside first." >&2
	exit 1
fi
printf '[display]\nwindow/size/no_focus=true\n' > override.cfg
trap 'rm -f override.cfg' EXIT
trap 'exit 130' INT TERM
sh addons/gat_core/godot.sh "$@" &
pid=$!
# Godot reads override.cfg as it starts, long before it opens its window
i=0
while kill -0 "$pid" 2>/dev/null && [ $i -lt 30 ]; do sleep 0.1; i=$((i + 1)); done
rm -f override.cfg
wait "$pid"
exit $?
