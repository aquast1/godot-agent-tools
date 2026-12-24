extends Node

# godot_mcp's agent inside the game, the GodotMcpAgent autoload plugin.gd adds: answers the editor's requests over
# Godot's debugger connection (eval, screenshot, step_time, time_scale) and writes the game's errors to
# .godot/godot_mcp/game_errors.jsonl, which the editor reads (the debugger drops what a game sends in its last frame,
# so a file is what survives a crash). Only runs when a debugger is attached (a game run from the editor); anywhere
# else, an exported game included, it frees itself at once. Not run by hand: bridge.mjs drives it through the editor.

const PREFIX := "godot_mcp"
const ERRORS_FILE := "res://.godot/godot_mcp/game_errors.jsonl"
const MAX_ERRORS := 1000


# Writes each error as it's logged: a run id line first, then one JSON object per line, flushed at once
class ErrorLog extends Logger:
	var mutex := Mutex.new()
	var file: FileAccess
	var written := 0
	var writing := false

	func _init() -> void:
		var path := ProjectSettings.globalize_path(ERRORS_FILE)
		DirAccess.make_dir_recursive_absolute(path.get_base_dir())
		file = FileAccess.open(path, FileAccess.WRITE) # null where the project can't be written (a remote device)
		if file != null:
			file.store_line("run %s %d" % [Crypto.new().generate_random_bytes(8).hex_encode(), Time.get_unix_time_from_system()])
			file.flush()

	func _log_error(function: String, file_name: String, line: int, code: String, rationale: String, _editor_notify: bool, error_type: int, script_backtraces: Array[ScriptBacktrace]) -> void:
		var trace := PackedStringArray()
		for backtrace in script_backtraces:
			if not backtrace.is_empty():
				trace.append(backtrace.format())
		var kind: String = ["error", "warning", "script error", "shader error"][error_type]
		_add({ type = kind, message = rationale if not rationale.is_empty() else code, code = code, at = "%s:%d (%s)" % [file_name, line, function], backtrace = "\n".join(trace) })

	func _log_message(message: String, error: bool) -> void:
		if error:
			_add({ type = "stderr", message = message.strip_edges() })

	func _add(entry: Dictionary) -> void:
		mutex.lock()
		# writing: an error raised while writing one would come back here
		if file != null and not writing and written < MAX_ERRORS:
			writing = true
			file.store_line(JSON.stringify(entry))
			file.flush()
			written += 1
			writing = false
		mutex.unlock()


var _log: ErrorLog
var _stepping := false


func _init() -> void:
	if not EngineDebugger.is_active():
		return
	_log = ErrorLog.new()
	OS.add_logger(_log)
	EngineDebugger.register_message_capture(PREFIX, _on_message)


func _ready() -> void:
	if _log == null:
		queue_free()
		return
	process_mode = Node.PROCESS_MODE_ALWAYS
	EngineDebugger.send_message("godot_mcp:ready", [])


func _exit_tree() -> void:
	if _log != null:
		OS.remove_logger(_log)
		EngineDebugger.unregister_message_capture(PREFIX)


func _on_message(message: String, data: Array) -> bool:
	if not message.ends_with("request"):
		return false
	var id: int = data[0]
	var args: Dictionary = data[2]
	match data[1]:
		"eval":
			_eval(id, args)
		"screenshot":
			_screenshot(id, args)
		"step_time":
			_step_time(id, args)
		"time_scale":
			var before := Engine.time_scale
			Engine.time_scale = float(args.get("scale", 1.0))
			_reply(id, true, { time_scale = Engine.time_scale, was = before })
		_:
			_reply(id, false, "the game agent doesn't know %s" % data[1])
	return true


func _eval(id: int, args: Dictionary) -> void:
	var tree := get_tree()
	var names := PackedStringArray(["root", "scene", "tree"])
	var values: Array = [tree.root, tree.current_scene, tree]
	# Autoloads by name, as scripts see them; Expression only knows engine singletons
	for property in ProjectSettings.get_property_list():
		var setting: String = property.name
		if setting.begins_with("autoload/"):
			var node := tree.root.get_node_or_null(setting.trim_prefix("autoload/"))
			if node != null:
				names.append(node.name)
				values.append(node)
	var expression := Expression.new()
	if expression.parse(args.get("expression", ""), names) != OK:
		_reply(id, false, "parse error: " + expression.get_error_text())
		return
	var base: Node = tree.current_scene if tree.current_scene != null else tree.root
	var result: Variant = expression.execute(values, base, false)
	if expression.has_execute_failed():
		_reply(id, false, "failed: " + expression.get_error_text())
		return
	_reply(id, true, _describe(result, 0))


func _screenshot(id: int, args: Dictionary) -> void:
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	var limit := int(args.get("max_size", 1280))
	var longest := maxi(image.get_width(), image.get_height())
	if limit > 0 and longest > limit:
		var scale := float(limit) / longest
		image.resize(roundi(image.get_width() * scale), roundi(image.get_height() * scale), Image.INTERPOLATE_LANCZOS)
	var path: String = args.path
	DirAccess.make_dir_recursive_absolute(path.get_base_dir())
	var err := image.save_png(path)
	if err != OK:
		_reply(id, false, "couldn't save %s: %s" % [path, error_string(err)])
		return
	_reply(id, true, { path = path, width = image.get_width(), height = image.get_height() })


# Raises the time scale until `seconds` of game time have passed, then puts it back
func _step_time(id: int, args: Dictionary) -> void:
	if _stepping:
		_reply(id, false, "already stepping")
		return
	var seconds := float(args.get("seconds", 1.0))
	var scale := float(args.get("scale", 10.0))
	_stepping = true
	var old_scale := Engine.time_scale
	var old_steps := Engine.max_physics_steps_per_frame
	Engine.time_scale = scale
	# Physics runs scale times as many ticks per frame; the default cap of 8 would hold it back
	Engine.max_physics_steps_per_frame = maxi(old_steps, ceili(scale * Engine.physics_ticks_per_second / 20.0))
	var started := Time.get_ticks_msec()
	var elapsed := 0.0
	var frames := 0
	while elapsed < seconds and is_inside_tree():
		await get_tree().process_frame
		elapsed += get_process_delta_time()
		frames += 1
	Engine.time_scale = old_scale
	Engine.max_physics_steps_per_frame = old_steps
	_stepping = false
	_reply(id, true, {
		game_seconds = snappedf(elapsed, 0.001),
		real_seconds = snappedf((Time.get_ticks_msec() - started) / 1000.0, 0.001),
		frames = frames,
		paused = get_tree().paused,
	})


func _reply(id: int, ok: bool, result: Variant) -> void:
	EngineDebugger.send_message("godot_mcp:reply", [id, ok, result])


# A value as JSON-friendly data: objects by name and class, everything else non-JSON as Godot's text form
func _describe(value: Variant, depth: int) -> Variant:
	match typeof(value):
		TYPE_NIL, TYPE_BOOL, TYPE_INT, TYPE_FLOAT, TYPE_STRING:
			return value
		TYPE_STRING_NAME, TYPE_NODE_PATH:
			return str(value)
		TYPE_OBJECT:
			if not is_instance_valid(value):
				return "<freed object>"
			if value is Node:
				return "<%s %s>" % [value.get_class(), value.get_path() if value.is_inside_tree() else value.name]
			if value is Resource and not value.resource_path.is_empty():
				return "<%s %s>" % [value.get_class(), value.resource_path]
			return str(value)
		TYPE_ARRAY:
			if depth > 4:
				return "[...]"
			return (value as Array).map(func(item: Variant) -> Variant: return _describe(item, depth + 1))
		TYPE_DICTIONARY:
			if depth > 4:
				return "{...}"
			var out := {}
			for key: Variant in value:
				out[str(key)] = _describe(value[key], depth + 1)
			return out
	return var_to_str(value)
