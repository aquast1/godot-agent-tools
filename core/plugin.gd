@tool
extends EditorPlugin

# godot-agent-tools core. When the editor starts: reads every addons/*/tool.json (registry.gd), reports problems,
# and enables the plugin of each tool it hasn't seen before (later you can disable one and it stays off). Adds
# Project > Tools > Agent Tools...

const Registry := preload("registry.gd")
const ToolsDialogScene := preload("tools_dialog.tscn")
const TOOLS_MENU := "Agent Tools..."
const META_SECTION := "godot_agent_tools"
const META_SEEN := "seen_plugins"

var registry := Registry.new()
var _tools_dialog: AcceptDialog

func _enter_tree() -> void:
	registry.scan()
	_report()
	_enable_new_plugins.call_deferred()
	add_tool_menu_item(TOOLS_MENU, _show_tools)

func _exit_tree() -> void:
	remove_tool_menu_item(TOOLS_MENU)
	if _tools_dialog != null:
		_tools_dialog.queue_free()

func _report() -> void:
	print_rich("[color=gray]godot-agent-tools: %s[/color]" % registry.summary())
	for problem in registry.problems():
		push_warning("godot-agent-tools: " + problem)

func _enable_new_plugins() -> void:
	var settings := EditorInterface.get_editor_settings()
	var seen: Array = settings.get_project_metadata(META_SECTION, META_SEEN, [])
	for name: String in registry.tools:
		var plugin: String = registry.tools[name].plugin
		if plugin == "" or name == "gat_core" or plugin in seen:
			continue
		seen.append(plugin)
		if not EditorInterface.is_plugin_enabled(plugin) and registry.tools[name].problems.is_empty():
			EditorInterface.set_plugin_enabled(plugin, true)
			print_rich("[color=gray]godot-agent-tools: enabled the %s plugin[/color]" % name)
	settings.set_project_metadata(META_SECTION, META_SEEN, seen)

func _show_tools() -> void:
	registry.scan()
	if _tools_dialog == null:
		_tools_dialog = ToolsDialogScene.instantiate()
		EditorInterface.get_base_control().add_child(_tools_dialog)
	_tools_dialog.show_registry(registry)
