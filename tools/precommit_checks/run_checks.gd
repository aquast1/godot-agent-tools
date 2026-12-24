extends SceneTree

# Runs the checks in res://precommit_checks.json, and those installed tools declare in their tool.json
# (`precommit_checks`, same shape), whose `when` pattern matches a staged file, each as its own Godot process (headless ones side by side), and
# exits 1 if any fails. Called by the git pre-commit hook (hooks/pre-commit.sh); run it by hand with
# sh addons/kit_core/godot.sh --headless --path . -s res://addons/precommit_checks/run_checks.gd [-- --all] [--working-tree]
# (--all runs every check, staged or not).
#
# The checks run against what is being committed, not the working tree: the index is copied into a snapshot under
# the git folder (with the project's .godot cache, then scanned so the class cache matches it), so another agent's
# unstaged or untracked files can't fail or pass a commit. --working-tree, or a project outside git, checks the
# project folder itself. Limits: the kit README's precommit_checks entry.

const CONFIG := "res://precommit_checks.json"
# A snapshot folder older than this is a leftover of a run that crashed, and is deleted by the next run
const STALE_SECONDS := 3600
# The most checks run at once (half the processor's threads, up to this): each is a whole Godot process
const MAX_PARALLEL := 8
# Folders in .godot the snapshot leaves out: the user's editor session (restoring its open scripts with an external
# editor set opens each in that editor) and agents' scratch files (throwaway, and can be large)
const SNAPSHOT_SKIPS := ["editor", "scratch"]

var _project := ProjectSettings.globalize_path("res://")


func _initialize() -> void:
	var user_args := OS.get_cmdline_user_args()
	var run_all := "--all" in user_args
	var checks: Array = []
	if FileAccess.file_exists(CONFIG):
		var config: Variant = JSON.parse_string(FileAccess.get_file_as_string(CONFIG))
		if not config is Dictionary or not config.get("checks") is Array:
			print("precommit_checks: %s should be {\"checks\": [...]}" % CONFIG)
			quit(1)
			return
		checks.append_array(config.checks)
	checks.append_array(_tool_checks())
	if checks.is_empty():
		print("precommit_checks: no checks in %s or any tool.json; nothing to check" % CONFIG.trim_prefix("res://"))
		quit(0)
		return

	var staged := _staged_files()
	var to_run: Array = []
	for check: Dictionary in checks:
		var pattern := RegEx.create_from_string(check.get("when", "."))
		var matching := PackedStringArray()
		for file in staged:
			if pattern.search(file):
				matching.append("res://" + file)
		if run_all or not matching.is_empty():
			to_run.append({"check": check, "matching": matching})
	if to_run.is_empty():
		quit(0)
		return

	var snapshot := {}
	var path := _project
	if not "--working-tree" in user_args and _git(["rev-parse", "--is-inside-work-tree"]).output.strip_edges() == "true":
		snapshot = _make_snapshot()
		if snapshot.has("error"):
			print("precommit_checks: couldn't snapshot the index: %s" % snapshot.error)
			_remove_tree(snapshot.get("root", ""))
			quit(1)
			return
		path = snapshot.project

	# Headless checks run side by side, each its own Godot process; windowed ones after them, one at a time, so they
	# don't share the screen or each other's frame times
	var headless: Array = to_run.filter(func(entry: Dictionary) -> bool: return entry.check.get("headless", true))
	var windowed: Array = to_run.filter(func(entry: Dictionary) -> bool: return not entry.check.get("headless", true))
	var workers := clampi(OS.get_processor_count() / 2, 1, MAX_PARALLEL)
	var started := Time.get_ticks_msec()
	print("precommit_checks: running %d check(s), %d at a time..." % [to_run.size(), workers])
	var failed := PackedStringArray()
	for entry: Dictionary in _run_all(headless, path, workers) + _run_all(windowed, path, 1):
		var name: String = entry.check.get("name", "?")
		var result: Dictionary = entry.result
		if result.code != 0:
			failed.append(name)
			print("precommit_checks: %s FAILED (exit %d, %.1f s)" % [name, result.code, result.seconds])
			for line: String in result.output.split("\n"):
				if line.strip_edges() != "" and not line.begins_with("Godot Engine v"):
					print("  ", line)
		else:
			print("precommit_checks: %s ok (%.1f s)" % [name, result.seconds])
	print("precommit_checks: checks took %.1f s" % ((Time.get_ticks_msec() - started) / 1000.0))

	_remove_tree(snapshot.get("root", ""))
	if not failed.is_empty():
		print("precommit_checks: refused, %s failed. Fix it, or commit with --no-verify if you must." % ", ".join(failed))
	quit(1 if not failed.is_empty() else 0)


# Runs `entries` with up to `workers` at once and returns them in their order, each with its result ({code, output,
# seconds}) added
func _run_all(entries: Array, path: String, workers: int) -> Array:
	var next := [0]
	var mutex := Mutex.new()
	var work := func() -> void:
		while true:
			mutex.lock()
			var index: int = next[0]
			next[0] += 1
			mutex.unlock()
			if index >= entries.size():
				return
			var entry: Dictionary = entries[index]
			var args := PackedStringArray(["--headless"] if entry.check.get("headless", true) else [])
			args.append_array(["--path", path])
			for arg: String in entry.check.get("args", []):
				if arg == "{files}":
					args.append_array(entry.matching)
				else:
					args.append(arg)
			var started := Time.get_ticks_msec()
			var result := _run(OS.get_executable_path(), args)
			result.seconds = (Time.get_ticks_msec() - started) / 1000.0
			mutex.lock()
			entry.result = result
			mutex.unlock()
	var threads: Array[Thread] = []
	for i in mini(workers, entries.size()):
		var thread := Thread.new()
		thread.start(work)
		threads.append(thread)
	for thread in threads:
		thread.wait_to_finish()
	return entries


# Copies git's index (what is being committed: during `git commit -a` or `git commit <paths>` git points
# GIT_INDEX_FILE at that commit's own index, which these git calls inherit) into <git dir>/precommit_checks/<pid>/,
# Git LFS files smudged, then the project's .godot cache, and scans it once so the class cache and imports match the
# snapshot. Returns {root, project}, or {error, root}.
func _make_snapshot() -> Dictionary:
	var started := Time.get_ticks_msec()
	var git_dir: String = _git(["rev-parse", "--absolute-git-dir"]).output.strip_edges()
	var top: String = _git(["rev-parse", "--show-toplevel"]).output.strip_edges()
	var prefix: String = _git(["rev-parse", "--show-prefix"]).output.strip_edges()  # the project's folder in the repository
	var parent: String = git_dir.path_join("precommit_checks")
	_remove_stale(parent)
	var root: String = parent.path_join(str(OS.get_process_id()))
	_remove_tree(root)
	if DirAccess.make_dir_recursive_absolute(root) != OK:
		return {"error": "can't create " + root}
	var exported := _run("git", ["-C", top, "checkout-index", "--all", "--prefix=" + root + "/"])
	if exported.code != 0:
		return {"error": "git checkout-index: " + exported.output.strip_edges(), "root": root}
	var project: String = root.path_join(prefix)
	if DirAccess.dir_exists_absolute(_project.path_join(".godot")):
		var copied := _copy_cache(_project.path_join(".godot"), project.path_join(".godot"))
		if copied.code != 0:
			return {"error": "copying .godot: " + copied.output.strip_edges(), "root": root}
	# --import scans, reimports what differs from the copied cache and quits. Its exit code isn't the scan's (a headless
	# editor can crash while quitting after the work is done), so a scan that really failed shows as failing checks.
	_run(OS.get_executable_path(), ["--headless", "--path", project, "--import"])
	print("precommit_checks: checking the staged files (snapshot %.1f s)" % ((Time.get_ticks_msec() - started) / 1000.0))
	return {"root": root, "project": project}


# Copies the .godot cache, without SNAPSHOT_SKIPS
func _copy_cache(from: String, to: String) -> Dictionary:
	if OS.get_name() == "Windows":
		var args := [from, to, "/E", "/NFL", "/NDL", "/NJH", "/NJS", "/NP", "/XD"]
		for skip: String in SNAPSHOT_SKIPS:
			args.append(from.path_join(skip))
		var result := _run("robocopy", args)
		result.code = 0 if result.code < 8 else result.code  # robocopy: below 8 is success
		return result
	if DirAccess.make_dir_recursive_absolute(to) != OK:
		return {"code": 1, "output": "can't create " + to}
	var args := ["-R", "-p", "--reflink=auto"]
	var access := DirAccess.open(from)
	access.include_hidden = true
	for name in Array(access.get_files()) + Array(access.get_directories()):
		if name not in SNAPSHOT_SKIPS:
			args.append(from.path_join(name))
	if args.size() == 3:
		return {"code": 0, "output": ""}
	args.append(to + "/")
	return _run("cp", args)


# Deletes leftover snapshots of crashed runs; concurrent runs (other agents committing) are younger and kept
func _remove_stale(parent: String) -> void:
	if not DirAccess.dir_exists_absolute(parent):
		return
	var now := Time.get_unix_time_from_system()
	for name in DirAccess.get_directories_at(parent):
		var dir := parent.path_join(name)
		if now - FileAccess.get_modified_time(dir) > STALE_SECONDS:
			_remove_tree(dir)


# Deletes a folder and everything in it; a symlink is removed itself, never followed
func _remove_tree(dir: String) -> void:
	if dir == "" or not DirAccess.dir_exists_absolute(dir):
		return
	var access := DirAccess.open(dir)
	access.include_hidden = true
	access.list_dir_begin()
	var name := access.get_next()
	while name != "":
		var path := dir.path_join(name)
		if access.current_is_dir() and not access.is_link(path):
			_remove_tree(path)
		else:
			DirAccess.remove_absolute(path)
		name = access.get_next()
	access.list_dir_end()
	DirAccess.remove_absolute(dir)


# The `precommit_checks` lists of every res://addons/*/tool.json: checks a tool ships, which run in every project that
# has the tool without an entry in precommit_checks.json
func _tool_checks() -> Array:
	var checks: Array = []
	for tool in DirAccess.get_directories_at("res://addons"):
		var manifest_path := "res://addons/%s/tool.json" % tool
		if not FileAccess.file_exists(manifest_path):
			continue
		var manifest: Variant = JSON.parse_string(FileAccess.get_file_as_string(manifest_path))
		if manifest is Dictionary and manifest.get("precommit_checks") is Array:
			checks.append_array(manifest.precommit_checks)
	return checks


# Paths relative to the project, as git sees them; an empty list outside git
func _staged_files() -> PackedStringArray:
	var result := _git(["diff", "--cached", "--name-only", "--relative", "--diff-filter=ACMR"])
	if result.code != 0:
		return PackedStringArray()
	return result.output.split("\n", false)


func _git(args: Array) -> Dictionary:
	var full := ["-C", _project]
	full.append_array(args)
	return _run("git", full)


func _run(program: String, args: Array) -> Dictionary:
	var output := []
	var code := OS.execute(program, PackedStringArray(args), output, true)
	return {"code": code, "output": "".join(output)}
