---
name: gat-init
description: Set up godot-agent-tools in a new or existing Godot 4 project - project.godot if missing, the gat_core addon and the chosen tools. Use when the user wants to start a new Godot project or add godot-agent-tools to one.
argument-hint: "[project folder]"
allowed-tools: Bash(godot-agent-tools *)
---
<!-- installed by godot-agent-tools from {{ROOT}}/skills/gat-init/SKILL.md; edit it there, then run `godot-agent-tools install-skills` -->

# /gat-init

godot-agent-tools is at `{{ROOT}}` (its README.md explains the conventions). Commands are `godot-agent-tools` (or `node {{ROOT}}/bin/godot-agent-tools.mjs`).

1. **Target folder**: the argument, else the current directory. Never the godot-agent-tools folder itself, and never a project the user didn't name. If the folder holds an existing game (has `project.godot` with scenes/scripts), say the tools will be added alongside it in `addons/`, that `.gitignore`/`.gitattributes` are created only if missing, and get a yes first.
2. **Defaults, not questions.** `godot-agent-tools init` alone does the whole setup: project.godot named after the folder (Forward+) if there is none, `git init -b main` unless the folder is already in a repository, every tool for this platform, `.gitignore`/`.gitattributes` if missing, and a first headless import. Ask only about what the user has said they want different, or, for a new project, whether the folder name and Forward+ are right. Flags: `--name "<name>"`, `--renderer forward_plus|mobile|compatibility`, `--tools a,b|all|none` (dependencies are added automatically), `--no-git`, `--no-import`. Opt-ins, only if the user wants them: `--claude-permissions` (Claude Code allow rules for the tools' commands) and `--agents-snippet [file]` (a short list of the installed tools for an agent instructions file; printed, or written to a file that doesn't exist yet).
3. Run `godot-agent-tools init --project <dir> [flags]`. It prints what it did, ending with the import: `ERROR`/`SCRIPT ERROR` lines, or a note that gat_core printed no `godot-agent-tools:` summary, are problems to fix or report (it exits 1 then), not to ignore. If it says Godot wasn't found, ask the user for the editor executable path and rerun with `--godot <path>`.
4. Don't write or edit the project's agent instructions (AGENTS.md, CLAUDE.md...) on your own. If the user wants their agent told about the tools, show `godot-agent-tools snippet` and let them choose where it goes.
5. Don't commit unless the user asks. Report: the folder, tools installed (and which came as dependencies), that each tool's `addons/<tool>/USAGE.md` explains it, Project > Tools > Agent Tools..., and that /gat-add, /gat-remove and /gat-update manage it from here.
