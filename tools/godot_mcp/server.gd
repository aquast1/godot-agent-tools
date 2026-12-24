@tool
extends Node

# godot_mcp's server in the editor: listens on 127.0.0.1 at a free port and writes the port and a random token to
# .godot/godot_mcp/endpoint.json for bridge.mjs. Protocol: one JSON object per line, {token, id, command, args} in,
# {id, ok, result} or {id, ok: false, error} out. Runs play/stop itself, keeps the lock on who owns the running game,
# passes game commands to the game agent through debugger.gd and reads the errors the agent writes to
# .godot/godot_mcp/game_errors.jsonl (a run id line, then one JSON error per line). Added by plugin.gd.

const ENDPOINT_DIR := "res://.godot/godot_mcp"
const PLAY_TIMEOUT := 90.0
const GAME_TIMEOUT := 30.0
const ERRORS_FILE := "res://.godot/godot_mcp/game_errors.jsonl"
## Game commands and whether they change the game (only its owner may send those)
const GAME_COMMANDS := { eval = true, step_time = true, time_scale = true, screenshot = false }

var debugger: EditorDebuggerPlugin

var _tcp := TCPServer.new()
var _token := ""
var _peers: Array[Dictionary] = [] # {peer: StreamPeerTCP, buffer: PackedByteArray}
var _next_game_id := 1
var _waiting: Dictionary = {} # game request id -> {peer, id, deadline}
var _waiting_play: Array[Dictionary] = [] # {peer, id, deadline}
## The owner id that started the running game; "" when none runs or the user started it
var _owner := ""
## Which run's errors file was last read, and how many of its lines
var _errors_run := ""
var _errors_read := 0


func _ready() -> void:
	var err := _tcp.listen(0, "127.0.0.1")
	assert(err == OK, "godot_mcp: can't listen on 127.0.0.1: %s" % error_string(err))
	_token = Crypto.new().generate_random_bytes(16).hex_encode()
	DirAccess.make_dir_recursive_absolute(ENDPOINT_DIR)
	var file := FileAccess.open(_endpoint_path(), FileAccess.WRITE)
	file.store_string(JSON.stringify({ port = _tcp.get_local_port(), token = _token, pid = OS.get_process_id() }))
	file.close()
	debugger.agent_ready.connect(_on_agent_ready)
	debugger.reply.connect(_on_game_reply)
	debugger.game_stopped.connect(_on_game_stopped)


func _exit_tree() -> void:
	_tcp.stop()
	# Only our own endpoint: another editor on the same project may have written its own since
	var text := FileAccess.get_file_as_string(_endpoint_path())
	if text.contains(_token):
		DirAccess.remove_absolute(_endpoint_path())


func _process(_delta: float) -> void:
	while _tcp.is_connection_available():
		_peers.append({ peer = _tcp.take_connection(), buffer = PackedByteArray() })
	for entry: Dictionary in _peers.duplicate():
		var peer: StreamPeerTCP = entry.peer
		peer.poll()
		if peer.get_status() != StreamPeerTCP.STATUS_CONNECTED:
			_peers.erase(entry)
			continue
		var available := peer.get_available_bytes()
		if available > 0:
			entry.buffer.append_array(peer.get_data(available)[1])
		var newline: int = entry.buffer.find(10)
		while newline >= 0:
			var line: String = entry.buffer.slice(0, newline).get_string_from_utf8()
			entry.buffer = entry.buffer.slice(newline + 1)
			_handle(peer, line)
			newline = entry.buffer.find(10)
	_expire()


func _handle(peer: StreamPeerTCP, line: String) -> void:
	var request: Variant = JSON.parse_string(line)
	if not request is Dictionary:
		_send(peer, null, false, "not a JSON object")
		return
	var id: Variant = request.get("id")
	if request.get("token") != _token:
		_send(peer, id, false, "wrong token: read .godot/godot_mcp/endpoint.json again")
		return
	var command: String = request.get("command", "")
	var args: Dictionary = request.get("args", {})
	match command:
		"status":
			_send(peer, id, true, _status())
		"play":
			_play(peer, id, args)
		"stop":
			_stop(peer, id, args)
		"errors":
			_send(peer, id, true, { running = EditorInterface.is_playing_scene(), errors = _new_errors() })
		_:
			if not command in GAME_COMMANDS:
				_send(peer, id, false, "unknown command %s" % command)
				return
			if debugger.ready_session < 0:
				_send(peer, id, false, "no game is running with the godot_mcp agent: start one with play" if not EditorInterface.is_playing_scene() else "the running game has no godot_mcp agent (it started before the plugin added it): stop it and play again")
				return
			if GAME_COMMANDS[command] and not _owner.is_empty() and args.get("owner", "") != _owner:
				_send(peer, id, false, "the running game belongs to owner %s; only that owner can change it" % _owner)
				return
			var game_id := _next_game_id
			_next_game_id += 1
			var timeout := GAME_TIMEOUT
			if command == "step_time":
				timeout += float(args.get("seconds", 0.0))
			_waiting[game_id] = { peer = peer, id = id, deadline = _now() + timeout }
			debugger.send(game_id, command, args)


func _status() -> Dictionary:
	var playing := EditorInterface.is_playing_scene()
	return {
		running = playing,
		scene = EditorInterface.get_playing_scene() if playing else "",
		owner = _owner if playing else "",
		started_by = ("" if not playing else ("the user" if _owner.is_empty() else "owner " + _owner)),
		agent_connected = debugger.ready_session >= 0,
	}


func _play(peer: StreamPeerTCP, id: Variant, args: Dictionary) -> void:
	var owner: String = args.get("owner", "")
	if owner.is_empty():
		_send(peer, id, false, "play needs owner: a short id you reuse on every call")
		return
	if EditorInterface.is_playing_scene():
		var who := "the user" if _owner.is_empty() else "owner " + _owner
		_send(peer, id, false, "a game is already running, started by %s" % who)
		return
	var scene: String = args.get("scene", "")
	if not scene.is_empty() and not ResourceLoader.exists(scene):
		_send(peer, id, false, "no scene at %s" % scene)
		return
	_owner = owner
	_new_errors() # the last run's, unread: they'd be gone with its file anyway
	_waiting_play.append({ peer = peer, id = id, deadline = _now() + PLAY_TIMEOUT })
	if scene.is_empty():
		EditorInterface.play_main_scene()
	else:
		EditorInterface.play_custom_scene(scene)


func _stop(peer: StreamPeerTCP, id: Variant, args: Dictionary) -> void:
	if not EditorInterface.is_playing_scene():
		_send(peer, id, true, "no game was running")
		return
	var force: bool = args.get("force", false)
	if not force:
		if _owner.is_empty():
			_send(peer, id, false, "the user started this game; pass force only if they asked you to stop it")
			return
		if args.get("owner", "") != _owner:
			_send(peer, id, false, "the running game belongs to owner %s" % _owner)
			return
	EditorInterface.stop_playing_scene()
	_send(peer, id, true, "stopped")


func _on_agent_ready() -> void:
	for wait: Dictionary in _waiting_play:
		_send(wait.peer, wait.id, true, _status())
	_waiting_play.clear()


func _on_game_reply(game_id: int, ok: bool, result: Variant) -> void:
	var wait: Variant = _waiting.get(game_id)
	if wait == null:
		return # timed out already
	_waiting.erase(game_id)
	_send(wait.peer, wait.id, ok, result)


# The errors the game agent has written since the last read: a new run (its first line, a run id) starts over
func _new_errors() -> Array:
	var lines := FileAccess.get_file_as_string(ERRORS_FILE).split("\n")
	var complete := lines.size() - 1 # the last is empty, or a line still being written
	if complete < 1:
		return []
	if lines[0] != _errors_run:
		_errors_run = lines[0]
		_errors_read = 1
	var found := []
	for i in range(_errors_read, complete):
		found.append(JSON.parse_string(lines[i]))
	_errors_read = maxi(_errors_read, complete)
	return found


func _on_game_stopped() -> void:
	_owner = ""
	# A game that dies while loading never connects its agent
	for wait: Dictionary in _waiting_play:
		_send(wait.peer, wait.id, false, { message = "the game exited before it was up", errors = _new_errors() })
	_waiting_play.clear()
	for game_id in _waiting:
		_send(_waiting[game_id].peer, _waiting[game_id].id, false, "the game stopped before replying")
	_waiting.clear()


func _expire() -> void:
	var now := _now()
	for wait: Dictionary in _waiting_play.duplicate():
		if now > wait.deadline:
			_waiting_play.erase(wait)
			_send(wait.peer, wait.id, false, { message = "the game's agent didn't connect within %d s" % PLAY_TIMEOUT, errors = _new_errors() })
	for game_id in _waiting.keys():
		if now > _waiting[game_id].deadline:
			_send(_waiting[game_id].peer, _waiting[game_id].id, false, "the game didn't reply in time")
			_waiting.erase(game_id)


func _send(peer: StreamPeerTCP, id: Variant, ok: bool, payload: Variant) -> void:
	if peer.get_status() != StreamPeerTCP.STATUS_CONNECTED:
		return
	var message := { id = id, ok = ok }
	message["result" if ok else "error"] = payload
	peer.put_data((JSON.stringify(message) + "\n").to_utf8_buffer())


func _endpoint_path() -> String:
	return ProjectSettings.globalize_path(ENDPOINT_DIR.path_join("endpoint.json"))


func _now() -> float:
	return Time.get_ticks_msec() / 1000.0
