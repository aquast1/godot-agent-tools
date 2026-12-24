@tool
extends EditorPlugin

# godot_mcp's editor plugin: hosts the server bridge.mjs talks to (server.gd), the debugger link to the running game
# (debugger.gd) and the GodotMcpAgent autoload that runs inside the game (game_agent.gd). Enabled by gat_core like
# every tool plugin; nothing to run by hand. The MCP side: node addons/godot_mcp/bridge.mjs (see tool.json ai_usage).

const AUTOLOAD := "GodotMcpAgent"
const AGENT_PATH := "res://addons/godot_mcp/game_agent.gd"
const Server := preload("res://addons/godot_mcp/server.gd")
const Debugger := preload("res://addons/godot_mcp/debugger.gd")

var _debugger: EditorDebuggerPlugin
var _server: Node


func _enter_tree() -> void:
	# The godot-agent-tools CLI enables plugins by editing project.godot, so _enable_plugin doesn't always run: add the autoload here
	if not ProjectSettings.has_setting("autoload/" + AUTOLOAD):
		add_autoload_singleton(AUTOLOAD, AGENT_PATH)
	_debugger = Debugger.new()
	add_debugger_plugin(_debugger)
	_server = Server.new()
	_server.debugger = _debugger
	add_child(_server)


func _exit_tree() -> void:
	remove_debugger_plugin(_debugger)
	_server.queue_free()


func _disable_plugin() -> void:
	remove_autoload_singleton(AUTOLOAD)
