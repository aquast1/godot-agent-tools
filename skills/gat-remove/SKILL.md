---
name: gat-remove
description: Uninstall godot-agent-tools tools from the current Godot project. Use when the user asks to remove one of these tools.
argument-hint: "<tool ...>"
allowed-tools: Bash(godot-agent-tools status*), Bash(godot-agent-tools diff*), Bash(godot-agent-tools remove*)
---
<!-- installed by godot-agent-tools from {{ROOT}}/skills/gat-remove/SKILL.md; edit it there, then run `godot-agent-tools install-skills` -->

# /gat-remove

Commands are `godot-agent-tools`, run from the project root or with `--project <dir>`.

1. Run `godot-agent-tools status`. With no tool names in the arguments, ask which installed tools to remove. `kit_core` can't be removed.
2. Before removing, check what uses the tool, and tell the user in the confirmation:
   - other installed tools that depend on it (from each `addons/*/tool.json`): `godot-agent-tools remove` refuses unless those go too;
   - the project's own uses: search the project outside `addons/` for `addons/<tool>/` and `res://addons/<tool>` (scripts, scenes, docs, `precommit_checks.json`). Removing the tool breaks those.
   Then confirm with the user: the tools to remove and anything that will break. This deletes files, so always confirm.
3. Run `godot-agent-tools remove <tool> ...`. It removes the tool's files and git hooks, disables its plugin in project.godot, keeps files the project owns (like a config the tool seeded) and anything someone added to the folder, and regenerates AGENTS.md's "Agent tools" section.
4. If it refuses because files changed locally, show `godot-agent-tools diff addons/<tool>/<file>` and ask: keep the change (move it into godot-agent-tools, or out of `addons/`), or discard it (`godot-agent-tools remove <tool> --force`).
5. If the editor is open, it may write the plugin back into project.godot on save: tell the user to reload the project.
6. Report what was removed, the project files kept (ask whether to delete them), and any references found in step 2 that now need fixing.
