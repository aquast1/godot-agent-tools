@tool
extends RefCounted

# The godot-agent-tools registry: every addons/<name>/tool.json in the project, read when the editor starts. Checks each
# manifest and its dependencies; the CLI (godot-agent-tools) does the installing. See its README.md.

const ADDONS := "res://addons"
const LOCK := "res://godot-agent-tools.json"

# name -> { manifest: Dictionary, dir: String, plugin: String ("" if none), problems: PackedStringArray }
var tools: Dictionary = {}
# Versions godot-agent-tools.json says were installed, by name (empty when there's no lock)
var installed: Dictionary = {}

func scan() -> void:
	tools.clear()
	installed.clear()
	if FileAccess.file_exists(LOCK):
		var lock: Variant = JSON.parse_string(FileAccess.get_file_as_string(LOCK))
		if lock is Dictionary:
			var listed: Variant = lock.get("tools", {})
			if listed is Dictionary:
				for name: String in listed:
					installed[name] = str(listed[name].get("version", ""))
	if not DirAccess.dir_exists_absolute(ADDONS):
		return
	for dir_name in DirAccess.get_directories_at(ADDONS):
		var dir := ADDONS.path_join(dir_name)
		var path := dir.path_join("tool.json")
		if not FileAccess.file_exists(path):
			continue
		var entry := { manifest = {}, dir = dir, plugin = "", problems = PackedStringArray() }
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
		if parsed is Dictionary:
			entry.manifest = parsed
		else:
			entry.problems.append("tool.json isn't valid JSON")
		if FileAccess.file_exists(dir.path_join("plugin.cfg")):
			entry.plugin = dir_name
		tools[dir_name] = entry
	for name: String in tools:
		_check(name)

func _check(name: String) -> void:
	var entry: Dictionary = tools[name]
	var m: Dictionary = entry.manifest
	if m.is_empty():
		return
	if m.get("name") != name:
		entry.problems.append("tool.json names it \"%s\", but its folder is %s" % [m.get("name"), name])
	if not m.get("version", "") is String or not is_version(m.get("version", "")):
		entry.problems.append("version should be x.y.z")
	var deps: Variant = m.get("dependencies", {})
	if deps is Dictionary:
		for dep: String in deps:
			if not tools.has(dep):
				entry.problems.append("needs %s %s, which isn't installed (godot-agent-tools add %s)" % [dep, deps[dep], dep])
				continue
			var have: String = tools[dep].manifest.get("version", "0.0.0")
			if not satisfies(have, str(deps[dep])):
				entry.problems.append("needs %s %s, but %s is installed (godot-agent-tools update)" % [dep, deps[dep], have])
	if not installed.is_empty() and not installed.has(name):
		entry.problems.append("isn't in godot-agent-tools.json: it was copied in by hand, so `godot-agent-tools update` won't update it")

func problems() -> PackedStringArray:
	var out := PackedStringArray()
	for name: String in tools:
		for p in tools[name].problems:
			out.append("%s: %s" % [name, p])
	for name: String in installed:
		if not tools.has(name):
			out.append("%s: listed in godot-agent-tools.json but addons/%s/tool.json is missing (reinstall with `godot-agent-tools add %s`)" % [name, name, name])
	return out

func version_of(name: String) -> String:
	return tools[name].manifest.get("version", "?") if tools.has(name) else ""

func ai_usage(name: String) -> PackedStringArray:
	var notes: Variant = tools[name].manifest.get("ai_usage", [])
	return PackedStringArray([notes]) if notes is String else PackedStringArray(notes)

func summary() -> String:
	var parts := PackedStringArray()
	var names := tools.keys()
	names.sort()
	for name: String in names:
		parts.append("%s %s" % [name, version_of(name)])
	return ", ".join(parts)

static func is_version(v: String) -> bool:
	var parts := v.split(".")
	return parts.size() == 3 and Array(parts).all(func(p: String) -> bool: return p.is_valid_int())

static func compare(a: String, b: String) -> int:
	var x := a.split(".")
	var y := b.split(".")
	for i in 3:
		var d := x[i].to_int() - y[i].to_int()
		if d != 0:
			return d
	return 0

# The same ranges as the CLI: "^1.2.0" or "1.2.0" (same major, or same minor while major is 0), ">=1.2.0", "*"
static func satisfies(version: String, range_text: String) -> bool:
	if range_text in ["*", ""]:
		return true
	if not is_version(version):
		return false
	if range_text.begins_with(">="):
		return compare(version, range_text.substr(2)) >= 0
	var minimum := range_text.trim_prefix("^")
	if not is_version(minimum) or compare(version, minimum) < 0:
		return false
	var v := version.split(".")
	var m := minimum.split(".")
	return v[0] == m[0] and (m[0] != "0" or v[1] == m[1])
