extends SceneTree

# Runs a probe script against the project from the command line and turns what happened into an exit code, so
# an agent (or a pre-commit hook) can check behaviour without anyone pressing Play.
# Usage: sh addons/kit_core/godot.sh [--headless] --path . -s res://addons/probe_harness/harness.gd -- --probe=<path> [--scene=<res path>]
#   [--setup=<path>] [--timeout=120] [any --key=value of your own, read by the probe from h.args]
# A probe is a script with `func run(h) -> void` (awaited); a setup script has `func setup(h) -> void` and runs
# first, for project-specific booting (build a world, load a save); the probe reaches it as `h.setup`, and its
# optional `func teardown(h) -> void` runs as the run ends, however it ends (to free what setup made). Exit codes: 0 ok; 1 on a failed check, a
# probe that didn't load, or any engine/script error logged during the run (listed at the end); 2 on a timeout.
# Probe API (below): check, fail, wait_*, resize, screenshot (the window or an area of it), compare (two PNGs, with a
# difference sheet), measure.

class ErrorLog extends Logger:
	var errors: PackedStringArray = []
	# Called (deferred) on a script error: an errored probe coroutine never returns, so the run would hang
	var on_script_error: Callable
	var _mutex := Mutex.new()

	func _log_error(_function: String, file: String, line: int, code: String, rationale: String, _editor_notify: bool,
			error_type: int, _script_backtraces: Array[ScriptBacktrace]) -> void:
		if error_type == ERROR_TYPE_WARNING:
			return
		_mutex.lock()
		errors.append("%s (%s:%d)" % [rationale if rationale != "" else code, file, line])
		if error_type == ERROR_TYPE_SCRIPT and on_script_error.is_valid():
			on_script_error.call_deferred()
		_mutex.unlock()

	func _log_message(_message: String, _error: bool) -> void:
		pass

# Options after `--`, as strings ("" for a bare --flag); probes read their own from here too
var args: Dictionary = {}
# The scene from --scene, once it's in the tree
var scene: Node
# The --setup script's instance, once loaded: what it built is reached through it
var setup: Object
var failures: PackedStringArray = []
var _log := ErrorLog.new()
var _finished := false

func _initialize() -> void:
	_log.on_script_error = _finish.bind(1, "stopped on a script error")
	OS.add_logger(_log)
	for arg in OS.get_cmdline_user_args():
		var parts := arg.trim_prefix("--").split("=", true, 1)
		args[parts[0]] = parts[1] if parts.size() > 1 else ""
	create_timer(float(args.get("timeout", "120")), true, false, true).timeout.connect(
			_finish.bind(2, "timed out after %s s" % args.get("timeout", "120")))
	_run()

func _run() -> void:
	var probe := _instance(args.get("probe", ""), "run")
	setup = _instance(args.get("setup", ""), "setup")
	if _finished:
		return
	if probe == null:
		_finish(1, "nothing to run: give --probe=<script with func run(h)>")
		return
	await process_frame # the root isn't ready for children while _initialize runs
	if args.has("scene"):
		var packed := load(args.scene) as PackedScene
		if packed == null:
			_finish(1, "scene failed to load: %s" % args.scene)
			return
		scene = packed.instantiate()
		root.add_child(scene)
		current_scene = scene
		await process_frame
	if setup != null:
		await setup.setup(self)
	var started := Time.get_ticks_msec()
	await probe.run(self)
	print("harness: probe finished in %d ms" % (Time.get_ticks_msec() - started))
	_finish(0)

func _instance(path: String, method: String) -> Object:
	if path == "":
		return null
	var script := load(path) as GDScript
	if script == null or not script.can_instantiate():
		_finish(1, "%s failed to load" % path)
		return null
	var object: Object = script.new()
	if not object.has_method(method):
		_finish(1, "%s has no func %s(h)" % [path, method])
		return null
	return object

# --- Probe API ---

# Records a failure (exit 1) without stopping the probe; returns the condition, for `if not h.check(...)`
func check(condition: bool, message: String) -> bool:
	if not condition:
		failures.append(message)
	return condition

# Records a failure and stops the run now
func fail(message: String) -> void:
	failures.append(message)
	_finish(1)

func wait_frames(count: int) -> void:
	for i in count:
		await process_frame

func wait_physics_frames(count: int) -> void:
	for i in count:
		await physics_frame

func wait_seconds(seconds: float) -> void:
	await create_timer(seconds).timeout

# Saves what the window shows, or only `area` of it: a Control (where it is on screen) or a Rect2/Rect2i in window
# pixels, clipped to the window. Makes the PNG's folder if needed. Needs a windowed run (no --headless).
func screenshot(path: String, area: Variant = null) -> void:
	if DisplayServer.get_name() == "headless":
		check(false, "screenshots need a windowed run (drop --headless)")
		return
	await RenderingServer.frame_post_draw
	var image := root.get_texture().get_image()
	if area != null:
		var rect := Rect2i(_window_rect(area)).intersection(Rect2i(Vector2i.ZERO, image.get_size()))
		if not check(rect.has_area(), "screenshot %s: the area %s is off the window" % [path, area]):
			return
		image = image.get_region(rect)
	DirAccess.make_dir_recursive_absolute(path.get_base_dir())
	var error := image.save_png(path)
	if not check(error == OK, "couldn't save %s: %s" % [path, error_string(error)]):
		return
	print("harness: screenshot ", path)

# Sets the window's size in pixels and waits two frames for layout to follow; headless too, where layout code sees
# the size. Through the root Window: DisplayServer.window_set_size moves the OS window but not the root viewport.
# A windowed run can't outgrow the screen (background_window's on Linux is 3840×2880); the window manager clamps it.
func resize(size: Vector2i) -> void:
	root.size = size
	await process_frame
	await process_frame

# Compares two PNGs pixel by pixel over the area they share, and returns {pixels (how many differ by more than
# `threshold`, 0..1 per channel), fraction (of the shared area), max (the largest channel difference)}. With `out`,
# saves them side by side with a third panel: `b` greyed, differing pixels red. Works headless.
func compare(a: String, b: String, out: String = "", threshold: float = 0.0) -> Dictionary:
	var first := Image.load_from_file(a)
	var second := Image.load_from_file(b)
	if not check(first != null and second != null, "compare: couldn't load %s or %s" % [a, b]):
		return {pixels = -1, fraction = 1.0, max = 1.0}
	for image in [first, second]:
		image.convert(Image.FORMAT_RGBA8)
	var size := Vector2i(mini(first.get_width(), second.get_width()), mini(first.get_height(), second.get_height()))
	var one := first.get_data()
	var two := second.get_data()
	var mask := PackedByteArray()
	mask.resize(size.x * size.y)
	var limit := int(threshold * 255.0)
	var differing := 0
	var largest := 0
	for y in size.y:
		var i := y * first.get_width() * 4
		var j := y * second.get_width() * 4
		for x in size.x:
			var delta := maxi(maxi(absi(one[i] - two[j]), absi(one[i + 1] - two[j + 1])),
					maxi(absi(one[i + 2] - two[j + 2]), absi(one[i + 3] - two[j + 3])))
			largest = maxi(largest, delta)
			if delta > limit:
				differing += 1
				mask[y * size.x + x] = 1
			i += 4
			j += 4
	if out != "":
		_save_comparison(first, second, size, mask, out)
	return {pixels = differing, fraction = float(differing) / maxi(size.x * size.y, 1), max = largest / 255.0}

# Frame times over `count` frames with vsync and the fps cap off: avg, p95 and max in ms, and gpu (ms, average)
func measure(count: int) -> Dictionary:
	var vsync := DisplayServer.window_get_vsync_mode()
	var max_fps := Engine.max_fps
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	Engine.max_fps = 0
	RenderingServer.viewport_set_measure_render_time(root.get_viewport_rid(), true)
	for i in 10:
		await process_frame
	var times: Array[float] = []
	var gpu := 0.0
	for i in count:
		var start := Time.get_ticks_usec()
		await process_frame
		times.append((Time.get_ticks_usec() - start) / 1000.0)
		gpu += RenderingServer.viewport_get_measured_render_time_gpu(root.get_viewport_rid())
	times.sort()
	DisplayServer.window_set_vsync_mode(vsync)
	Engine.max_fps = max_fps
	var total := 0.0
	for t in times:
		total += t
	return { avg = total / count, p95 = times[int(count * 0.95)], max = times[-1], gpu = gpu / count }

# --- Helpers ---

# A screenshot area in window pixels: a Rect2/Rect2i as given, or a Control's on-screen rectangle (through its canvas
# layer, camera and the window's stretch)
func _window_rect(area: Variant) -> Rect2:
	if area is Control:
		var control := area as Control
		var on_canvas := control.get_global_transform_with_canvas() * Rect2(Vector2.ZERO, control.size)
		return (control.get_viewport().get_final_transform() * on_canvas).abs()
	return Rect2(area)

const _GAP := 8

func _save_comparison(first: Image, second: Image, size: Vector2i, mask: PackedByteArray, out: String) -> void:
	var height := maxi(first.get_height(), second.get_height())
	var sheet := Image.create_empty(first.get_width() + second.get_width() + size.x + _GAP * 2, height, false,
			Image.FORMAT_RGBA8)
	sheet.fill(Color.BLACK)
	sheet.blit_rect(first, Rect2i(Vector2i.ZERO, first.get_size()), Vector2i.ZERO)
	sheet.blit_rect(second, Rect2i(Vector2i.ZERO, second.get_size()), Vector2i(first.get_width() + _GAP, 0))
	var diff := second.get_region(Rect2i(Vector2i.ZERO, size))
	var data := diff.get_data()
	for p in size.x * size.y:
		var i := p * 4
		if mask[p] == 1:
			data[i] = 255
			data[i + 1] = 0
			data[i + 2] = 0
		else:
			var grey := (data[i] + data[i + 1] + data[i + 2]) / 6  # greyed and dimmed, so red stands out
			data[i] = grey
			data[i + 1] = grey
			data[i + 2] = grey
		data[i + 3] = 255
	diff.set_data(size.x, size.y, false, Image.FORMAT_RGBA8, data)
	sheet.blit_rect(diff, Rect2i(Vector2i.ZERO, size), Vector2i(first.get_width() + second.get_width() + _GAP * 2, 0))
	DirAccess.make_dir_recursive_absolute(out.get_base_dir())
	var error := sheet.save_png(out)
	if check(error == OK, "couldn't save %s: %s" % [out, error_string(error)]):
		print("harness: comparison ", out)

func _finish(code: int, message: String = "") -> void:
	if _finished:
		return
	_finished = true
	# Before the error log is read, so an error freeing what setup made fails the run too
	if setup != null and setup.has_method("teardown"):
		setup.teardown(self)
	if message != "":
		print("harness: ", message)
	if not failures.is_empty():
		print("harness: %d failed check(s)" % failures.size())
		for f in failures:
			print("  FAILED ", f)
		code = maxi(code, 1)
	if not _log.errors.is_empty():
		print("harness: %d error(s) logged" % _log.errors.size())
		for e in _log.errors:
			print("  ", e)
		code = maxi(code, 1)
	print("harness: exit ", code)
	OS.remove_logger(_log)
	if scene != null:
		scene.queue_free()
	quit(code)
