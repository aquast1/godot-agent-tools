extends RefCounted

# A probe to copy from: `sh addons/gat_core/godot.sh --headless --path . -s res://addons/probe_harness/harness.gd -- --probe=<this file>`.
# Write throwaway probes in your scratchpad; keep regression probes the project reruns in the project (e.g. tests/probes/).

func run(h) -> void:
	h.check(h.root != null, "the tree has a root")
	await h.wait_frames(2)
	h.check(Engine.get_process_frames() >= 2, "frames advance")
	print("example_probe: args were ", h.args)
