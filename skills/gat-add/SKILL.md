---
name: gat-add
description: Install godot-agent-tools tools (and their dependencies) into the current Godot project. Use when the user asks to add one of these tools or asks for something one of them provides.
argument-hint: "[tool ...]"
allowed-tools: Bash(godot-agent-tools *)
---
<!-- installed by godot-agent-tools from {{ROOT}}/skills/gat-add/SKILL.md; edit it there, then run `godot-agent-tools install-skills` -->

# /gat-add

Commands are `godot-agent-tools` (or `node {{ROOT}}/bin/godot-agent-tools.mjs`). Run them from the project root (the folder with `godot-agent-tools.json`) or pass `--project <dir>`. If there is no `godot-agent-tools.json`, it isn't set up here: suggest /gat-init instead.

1. Run `godot-agent-tools list --json`. With no tool names in the arguments, ask which to add (one option per tool not yet installed, its description as the option text). Mention dependencies that will come with them, and platform limits (`platforms`).
2. Run `godot-agent-tools add <tool> ...`. It installs dependencies first, seeds any project files the tool reads (the project owns those), installs its git hooks, and regenerates the "Agent tools" section of AGENTS.md.
3. If it reports a tool NOT installed because files changed locally, show `godot-agent-tools diff addons/<tool>/<file>` and ask the user before rerunning with `--force` (that overwrites their change).
4. If the project isn't a git repository yet, hooks are skipped: say so (`godot-agent-tools hooks` installs them later).
5. Tools with an editor plugin are enabled by kit_core the next time the editor starts. If the editor is open, tell the user to reload the project (Project > Reload Current Project).
6. Report what was installed and what each new tool is for, using the notes now in AGENTS.md's "Agent tools" section (and each tool's `ai_usage` in `addons/<tool>/tool.json`); follow those notes from now on.
