---
name: gat-update
description: Update the current Godot project's godot-agent-tools tools and templates (AGENTS.md sections, docs) to the latest versions, pulling the godot-agent-tools checkout first if it tracks a remote, and resolve local edits. Use when the user asks to update these tools.
allowed-tools: Bash(godot-agent-tools status*), Bash(godot-agent-tools diff*), Bash(godot-agent-tools update*), Bash(godot-agent-tools install-skills*), Bash(godot-agent-tools layout*)
---
<!-- installed by godot-agent-tools from {{ROOT}}/skills/gat-update/SKILL.md; edit it there, then run `godot-agent-tools install-skills` -->

# /gat-update

Commands are `godot-agent-tools`, run from the project root or with `--project <dir>`. godot-agent-tools is at `{{ROOT}}`.

1. **Newer version**: `godot-agent-tools update --pull` fast-forwards the godot-agent-tools checkout when its branch has an upstream. If it hasn't, carry on with it as it is.
2. **Skills**: run `godot-agent-tools install-skills` (with the same `--codex`/`--dir` it was installed with) so these /gat-* skills match. If one changed, say the new version applies from the next session.
3. **Plan**: `godot-agent-tools status` (if the project has no `godot-agent-tools.json`, it isn't set up here: offer /gat-init instead, and stop if the user declines), then `godot-agent-tools update --dry-run`. Show the user what will change (tools and versions, template files and AGENTS.md sections), and anything reported as changed locally.
4. **Apply**: `godot-agent-tools update`. Exit code 3 means it finished but skipped things changed locally (listed at the end); everything else was applied.
5. **Each conflict**: show `godot-agent-tools diff <file>` (for an AGENTS.md section, diff `AGENTS.md` and look at that section) and ask the user which way:
   - **take the kit's** (their edit is lost): `godot-agent-tools update --take <file|tool|AGENTS.md#section>`
   - **keep it everywhere**: the change belongs in godot-agent-tools; offer to make it there (then bump that tool's version), then take the kit's
   - **keep it here only**: move the local text outside the `kit:begin`/`kit:end` markers (or out of `addons/<tool>/` into the project's own files), then take the kit's
   - **opt out of a section**: delete the whole section, markers included; updates leave it deleted
   Never use `--force` (takes every conflict) without the user agreeing to each.
6. **Folder layout**: updates never create folders. If AGENTS.md has the `project-layout` section and the project lacks those folders (`godot-agent-tools layout --dry-run` lists what it would create and colour), ask whether to run `godot-agent-tools layout`. If the project already has its own layout, offer to delete the `project-layout` section instead. The colours go in project.godot, so the editor should be closed or reloaded after.
7. **Overview**: run `sh addons/kit_core/godot.sh --headless --path . -s res://addons/kit_core/checks/overview_check.gd`. If it reports problems, the next commit touching AGENTS.md, project.godot or `game/` will be refused (with precommit_checks installed): offer to fill in AGENTS.md's Project overview from the code and `docs/`, and show it to the user before committing.
8. **Check**: if `script_check` is installed, run it as AGENTS.md's "Agent tools" says; and if the editor is open, tell the user to reload the project so updated plugins load.
9. Report versions before and after, and how each conflict was resolved. Don't commit unless asked.
