extends SceneTree

# Compiles GDScript files with autoloads in scope (unlike --check-only) and exits 1 on any failure.
# Usage: sh addons/kit_core/godot.sh --headless --path . -s res://addons/script_check/check_scripts.gd [-- res://a.gd res://b.gd]
# With no paths, checks every .gd in the project outside addons/ and folders with a .gdignore.

func _initialize() -> void:
	var paths := OS.get_cmdline_user_args()
	if paths.is_empty():
		paths = _find_scripts("res://")
	var failed: PackedStringArray = []
	for path in paths:
		var script := load(path) as Script
		if script == null or not script.can_instantiate():
			failed.append(path)
	print("check_scripts: %d checked, %d failed" % [paths.size(), failed.size()])
	for path in failed:
		print("  FAILED ", path)
	quit(1 if failed else 0)

func _find_scripts(dir: String) -> PackedStringArray:
	var found: PackedStringArray = []
	for file in DirAccess.get_files_at(dir):
		if file.get_extension() == "gd":
			found.append(dir.path_join(file))
	for sub in DirAccess.get_directories_at(dir):
		if not sub.begins_with(".") and dir.path_join(sub) != "res://addons" \
				and not FileAccess.file_exists(dir.path_join(sub).path_join(".gdignore")):
			found.append_array(_find_scripts(dir.path_join(sub)))
	return found
