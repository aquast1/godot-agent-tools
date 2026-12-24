# probe_harness

Runs a probe script against the project from the command line and turns the result into an exit code, so behaviour can be checked without pressing Play: checks, waits, window resizes, screenshots, image comparison and frame timing.

## Command

Run from the project folder:

```sh
sh addons/gat_core/godot.sh --headless --path . -s res://addons/probe_harness/harness.gd -- --probe=<res:// or project path>
```

Options (after `--`):

- `--scene=res://x.tscn`: instance a scene first; the probe reaches it as `h.scene`.
- `--setup=<path>`: run a script's `func setup(h)` before the probe, for project-specific booting (a world, a save). The probe reaches it as `h.setup`; its `func teardown(h)`, if any, runs when the run ends, however it ends.
- `--timeout=<seconds>`: default 120.
- Any `--key=value` of your own reaches the probe as `h.args`.

## Writing a probe

A probe is `extends RefCounted` with `func run(h) -> void` (awaited). `addons/probe_harness/example_probe.gd` is one to copy. Write throwaway probes under `.godot/` (e.g. `.godot/scratch/<your-name>/probe.gd`, run as `res://.godot/scratch/<your-name>/probe.gd`); keep regression probes in the project.

- `h.check(cond, msg)` records a failure and carries on; `h.fail(msg)` stops.
- `await h.wait_frames(n)`, `await h.wait_physics_frames(n)`, `await h.wait_seconds(s)`. Await `h.process_frame` before adding nodes.
- `await h.resize(Vector2i(w, h))` sets the window size (headless too, for layout checks).
- `await h.screenshot(path, area)` saves the window, or only `area` (a Control, or a Rect2i in window pixels).
- `await h.measure(frames)` returns avg/p95/max/gpu frame times in ms.
- `h.compare(a, b, out, threshold)` compares two PNGs and returns `{pixels, fraction, max}` (pixels differing by more than `threshold`, 0..1 per channel); with `out` it saves one sheet of a, b and the difference in red. Works headless on saved PNGs.

`screenshot` and `measure` need a windowed run: drop `--headless` (and run through background_window if it's installed, so the window doesn't take focus).

## Exit codes

- `0`: ok.
- `1`: a failed check, a probe that didn't load, or any engine or script error logged during the run (listed at the end).
- `2`: timeout.

## Notes and limits

- Any logged error fails the run, and a script error in the probe ends it at once: read the listed errors, not only the exit code.
- Needs `addons/gat_core/godot.sh` (or call your Godot executable directly with the same arguments).

Found a problem? See CONTRIBUTING.md in the godot-agent-tools repository: https://github.com/aquast1/godot-agent-tools/blob/main/CONTRIBUTING.md
