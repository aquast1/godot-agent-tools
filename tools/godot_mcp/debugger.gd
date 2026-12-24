@tool
extends EditorDebuggerPlugin

# godot_mcp's link to the running game over Godot's own debugger connection: sends requests to the GodotMcpAgent
# autoload (game_agent.gd) and hands its replies and ready signal to server.gd. Errors don't come this way: the
# debugger drops messages a game sends in its last frame, so the agent writes them to a file (server.gd reads it).
# Added by plugin.gd.

signal agent_ready
signal reply(id: int, ok: bool, result: Variant)
## A game's debugger session ended, whether or not its agent had connected
signal game_stopped

const PREFIX := "godot_mcp"

## The session whose game agent said it's ready, or -1 while no game runs with one
var ready_session := -1


func _setup_session(session_id: int) -> void:
	var session := get_session(session_id)
	session.stopped.connect(_on_stopped.bind(session_id))


func _has_capture(prefix: String) -> bool:
	return prefix == PREFIX


func _capture(message: String, data: Array, session_id: int) -> bool:
	match message:
		"godot_mcp:ready":
			ready_session = session_id
			agent_ready.emit()
		"godot_mcp:reply":
			reply.emit(data[0], data[1], data[2])
		_:
			return false
	return true


func send(id: int, command: String, args: Dictionary) -> void:
	get_session(ready_session).send_message("godot_mcp:request", [id, command, args])


func _on_stopped(session_id: int) -> void:
	if session_id == ready_session:
		ready_session = -1
	game_stopped.emit()
