@tool
extends AcceptDialog

# Project > Tools > Agent Tools...: every installed tool from the registry, with its dependency problems and the
# AI usage notes from each tool.json (USAGE.md in the tool folder has the full detail). Layout in tools_dialog.tscn.

const Registry := preload("registry.gd")

@onready var _summary: Label = %Summary
@onready var _tree: Tree = %Tools
@onready var _details: RichTextLabel = %Details

func show_registry(registry: Registry) -> void:
	_tree.clear()
	_tree.set_column_title(0, "Tool")
	_tree.set_column_title(1, "Version")
	_tree.set_column_title(2, "Status")
	_tree.set_column_expand(1, false)
	_tree.set_column_custom_minimum_width(1, 80)
	var root := _tree.create_item()
	var names := registry.tools.keys()
	names.sort()
	var problem_count := 0
	for name: String in names:
		var entry: Dictionary = registry.tools[name]
		var item := _tree.create_item(root)
		item.set_text(0, name)
		item.set_text(1, registry.version_of(name))
		item.set_metadata(0, name)
		var problems: PackedStringArray = entry.problems
		problem_count += problems.size()
		if problems.is_empty():
			item.set_text(2, "ok" + (" (plugin %s)" % ("on" if EditorInterface.is_plugin_enabled(entry.plugin) else "off") if entry.plugin != "" else ""))
		else:
			item.set_text(2, "; ".join(problems))
			item.set_custom_color(2, get_theme_color("warning_color", "Editor"))
	_summary.text = "%d tools from godot-agent-tools (godot-agent-tools.json). %s Install, update and remove them with `godot-agent-tools add`, `update` and `remove` (or the /gat-add, /gat-update and /gat-remove skills)." % [
			names.size(), "No problems." if problem_count == 0 else "%d problem(s), below." % problem_count]
	if not _tree.item_selected.is_connected(_on_selected):
		_tree.item_selected.connect(_on_selected.bind(registry))
	_details.text = "Select a tool for its description and AI usage notes."
	popup_centered()

func _on_selected(registry: Registry) -> void:
	var name: String = _tree.get_selected().get_metadata(0)
	var m: Dictionary = registry.tools[name].manifest
	var text := "[b]%s %s[/b]  %s\n" % [name, registry.version_of(name), str(m.get("description", "")).replace("[", "[lb]")]
	var deps: Dictionary = m.get("dependencies", {})
	if not deps.is_empty():
		var parts := PackedStringArray()
		for d: String in deps:
			parts.append("%s %s" % [d, deps[d]])
		text += "Needs: %s\n" % ", ".join(parts)
	for note in registry.ai_usage(name):
		text += "• %s\n" % note.replace("[", "[lb]")
	_details.text = text
