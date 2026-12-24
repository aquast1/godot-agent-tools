---
name: gat-new-tool
description: Create a new godot-agent-tools tool (an addon in the tools/ folder with a tool.json manifest) following the conventions, and test it on a fresh scratch project. Use when the user wants a new reusable tool for their Godot projects, or to move a project's tooling into godot-agent-tools.
argument-hint: "<tool_name> [what it does]"
allowed-tools: Bash(godot-agent-tools *)
---
<!-- installed by godot-agent-tools from {{ROOT}}/skills/gat-new-tool/SKILL.md; edit it there, then run `godot-agent-tools install-skills` -->

# /gat-new-tool

godot-agent-tools is at `{{ROOT}}`. Read `{{ROOT}}/README.md`, "Writing a tool", before starting, and look at an existing tool in `{{ROOT}}/tools/` as a model (`probe_harness` for a command-line script, `precommit_checks` for hooks and project files).

1. **Pin down the tool** with the user: its snake_case name; what it does in one sentence; whether it's an editor plugin, a command-line script (`sh addons/gat_core/godot.sh -s res://addons/<name>/...`), or both; which tools it builds on; platforms if not all. If it generalizes something from one of the user's projects, show what you'd take from that project and get a yes before copying any of it.
2. Check it fits the convention (README.md): everything it ships lives in `addons/<name>/`; anything a project edits (config) is a `project_files` entry seeded once; nothing project-specific (names, paths, game systems) inside the tool; hooks for project-specific behaviour (a setup script, a config file) instead. If it doesn't fit, say so and propose how it could, before building.
3. Scaffold: `godot-agent-tools new-tool <name> --description "..." [--depends a,b] [--plugin]`.
4. Write the tool in `{{ROOT}}/tools/<name>/`. GDScript, typed, tabs, no `class_name` (use `preload`), `@tool` on editor scripts, editor UI as `.tscn` scenes. Script files start with a comment saying what the tool does and how to run it.
5. Write `USAGE.md` in the tool's folder: what it does, the exact commands (run from the project folder), what its output and exit codes mean, requirements and limits. An agent that copies only this folder must be able to use the tool from it. Then fill in `tool.json`: `description` (one sentence), `dependencies` (`"tool": "^x.y.z"`), `command` (one line for the agent snippet: what it's for and the exact command) and `ai_usage` (short notes shown in the editor's Agent Tools dialog), consistent with USAGE.md.
6. `godot-agent-tools validate` until it passes.
7. **Test on a fresh scratch project, never one of the user's games**: `godot-agent-tools init --project <scratch>/test-<name> --tools <name>`, then, from that folder, `sh addons/gat_core/godot.sh --headless --path . --editor --quit` (no errors in the output), then exercise the tool the way its `USAGE.md` says, including a failure case. Then `godot-agent-tools sync-uids --project <that> <name>` so the repo ships Godot's `.uid` files, and reference them in any hand-written `ext_resource` lines.
8. Record it: add a line to `{{ROOT}}/CHANGELOG.md` and bump the minor version in `{{ROOT}}/package.json`. For a change to an existing tool instead: bump that tool's version (patch for fixes, minor for additions, major for breaking changes to its commands or API) in `tool.json` and `plugin.cfg`.
9. Report the tool and how to get it into a project (/gat-add <name>, or /gat-update for a changed tool).
