---
name: gat-init
description: Set up godot-agent-tools in a new or existing Godot 4 project - project.godot if missing, the kit_core addon, chosen tools, AGENTS.md and the workflow templates. Use when the user wants to start a new Godot project or add godot-agent-tools to one.
argument-hint: "[project folder]"
allowed-tools: Bash(godot-agent-tools *)
---
<!-- installed by godot-agent-tools from {{ROOT}}/skills/gat-init/SKILL.md; edit it there, then run `godot-agent-tools install-skills` -->

# /gat-init

godot-agent-tools is at `{{ROOT}}` (its README.md explains the conventions). Commands are `godot-agent-tools` (or `node {{ROOT}}/bin/godot-agent-tools.mjs`).

1. **Target folder**: the argument, else the current directory. Never the godot-agent-tools folder itself, and never a project the user didn't name. If the folder holds an existing game (has `project.godot` with scenes/scripts), say the tools will be added alongside it, that only missing template files are created and existing ones (AGENTS.md, .gitignore) are left as they are apart from the kit's sections being appended to AGENTS.md, and get a yes first.
2. **Defaults, not questions.** `godot-agent-tools init` alone does the whole setup: project.godot named after the folder (Forward+) if there is none, `git init -b main` with Git LFS unless the folder is already in a repository, every tool for this platform, the folder layout (`game/`, `ui/`, `autoload/`, `data/`, `assets/`, `tests/`, with FileSystem dock colours; never moves or recolours anything), the templates, and a first headless import. Ask only about what the user has said they want different, or, for a new project, whether the folder name and Forward+ are right. Flags: `--name "<name>"`, `--renderer forward_plus|mobile|compatibility`, `--tools a,b|all|none` (dependencies are added automatically), `--no-git`, `--no-layout`, `--no-import`. For an existing game with its own folder structure, ask before creating the layout folders (`--no-layout` if not).
3. Run `godot-agent-tools init --project <dir> [flags]`. It prints what it did, ending with the import: `ERROR`/`SCRIPT ERROR` lines, or a note that kit_core printed no `godot-agent-tools:` summary, are problems to fix or report (it exits 1 then), not to ignore. If it says Godot wasn't found, ask the user for the editor executable path and rerun with `--godot <path>`. If it says Git LFS isn't installed, tell the user the .gitattributes LFS rules need it.
4. **AGENTS.md's overview** has TODOs, and with precommit_checks installed the first commit touching AGENTS.md, project.godot or `game/` is refused until it's filled in (format: AGENTS.md's Project layout section). If the conversation says what the game is, offer to fill it in; otherwise tell the user it's there and that the first such commit will need it.
5. Don't commit unless the user asks. Report: the folder, tools installed (and which came as dependencies), Project > Tools > Agent Tools..., and that /gat-add, /gat-remove and /gat-update manage it from here.
