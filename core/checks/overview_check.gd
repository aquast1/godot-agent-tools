extends SceneTree

# Checks that the agent instructions' "## Project overview" is filled in and names every game/<area>/ folder and every
# autoload, and no folder that is gone (the format is in that file's Project layout section). The file is AGENTS.md,
# or CLAUDE.md in a project that keeps its instructions there (whichever exists; AGENTS.md first). Exits 1 with what
# disagrees. Reads what is being committed: git's index (staged files), or the working tree outside git, so another
# agent's unstaged edits don't count. Run by precommit_checks (kit_core's tool.json); by hand:
# sh addons/kit_core/godot.sh --headless --path . -s res://addons/kit_core/checks/overview_check.gd

const HEADING := "## Project overview"
const FILES := ["AGENTS.md", "CLAUDE.md"]

var _in_git := false


func _initialize() -> void:
	# "false", exit 0, in precommit_checks' snapshot (under .git/), which holds exactly the index: walk it instead
	_in_git = _git(["rev-parse", "--is-inside-work-tree"]).output.strip_edges() == "true"
	var file := ""
	var text := ""
	for candidate in FILES:
		text = _text(candidate)
		if not text.is_empty():
			file = candidate
			break
	if file.is_empty():
		print("overview_check: no AGENTS.md or CLAUDE.md; nothing to check")
		quit(0)
		return
	var problems := _problems(file, text)
	for problem in problems:
		print("overview_check: ", problem)
	if problems.is_empty():
		print("overview_check: ok (%s)" % file)
	else:
		print("overview_check: update %s's Project overview (format: its Project layout section) and commit it with this change" % file)
	quit(1 if not problems.is_empty() else 0)


func _problems(file: String, text: String) -> PackedStringArray:
	var problems := PackedStringArray()
	var start := text.find(HEADING)
	if start < 0:
		problems.append("%s has no \"%s\" section" % [file, HEADING])
		return problems
	var body := text.substr(start + HEADING.length())
	var next := body.find("\n## ")
	if next >= 0:
		body = body.substr(0, next)
	if body.contains("TODO"):
		problems.append("the overview still has a TODO")

	var folders := _game_folders()
	for folder in folders:
		if not body.contains("`game/%s/`" % folder):
			problems.append("game/%s/ isn't in the overview" % folder)
	var mentioned := RegEx.create_from_string("`game/([a-z0-9_]+)/`")
	for found in mentioned.search_all(body):
		if not found.get_string(1) in folders:
			problems.append("the overview names game/%s/, which has no files" % found.get_string(1))

	for autoload in _autoloads():
		if not body.contains("`%s`" % autoload):
			problems.append("autoload %s isn't in the overview" % autoload)
	return problems


# The folders directly under game/ that hold at least one file (a .gitkeep alone doesn't count)
func _game_folders() -> PackedStringArray:
	var files := PackedStringArray()
	if _in_git:
		files = _git(["ls-files", "--", "game/"]).output.split("\n", false)
	else:
		files = _walk("res://game", "game")
	var folders := PackedStringArray()
	for file in files:
		var parts := file.split("/")
		if parts.size() >= 3 and parts[-1] != ".gitkeep" and not parts[1] in folders:
			folders.append(parts[1])
	return folders


func _walk(dir: String, rel: String) -> PackedStringArray:
	var files := PackedStringArray()
	for name in DirAccess.get_files_at(dir):
		files.append(rel.path_join(name))
	for name in DirAccess.get_directories_at(dir):
		if not name.begins_with("."):
			files.append_array(_walk(dir.path_join(name), rel.path_join(name)))
	return files


# Autoload names from project.godot's [autoload] section, as committed
func _autoloads() -> PackedStringArray:
	var names := PackedStringArray()
	var in_section := false
	for line in _text("project.godot").split("\n"):
		line = line.strip_edges()
		if line.begins_with("["):
			in_section = line == "[autoload]"
		elif in_section and line.contains("="):
			if not _is_addon(line.get_slice("=", 1).strip_edges().trim_prefix("\"").trim_prefix("*").trim_suffix("\"")):
				names.append(line.get_slice("=", 0).strip_edges())
	return names


# An autoload an addon brings (a kit tool's agent, say) is the addon's, not a game system the overview maps
func _is_addon(target: String) -> bool:
	if target.begins_with("uid://"):
		var uid := ResourceUID.text_to_id(target)
		target = ResourceUID.get_id_path(uid) if ResourceUID.has_id(uid) else target
	return target.begins_with("res://addons/")


# A file as it will be committed (the index), or the working tree's copy outside git; empty if neither has it
func _text(rel: String) -> String:
	if _in_git:
		var shown := _git(["show", ":" + rel])
		return shown.output if shown.code == 0 else ""
	var path := "res://" + rel
	return FileAccess.get_file_as_string(path) if FileAccess.file_exists(path) else ""


func _git(args: Array) -> Dictionary:
	var output := []
	var full := ["-C", ProjectSettings.globalize_path("res://")]
	full.append_array(args)
	var code := OS.execute("git", full, output, true)
	return {"code": code, "output": "".join(output)}
