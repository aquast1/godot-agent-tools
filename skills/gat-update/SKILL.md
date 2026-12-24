---
name: gat-update
description: Update the current Godot project's godot-agent-tools tools to the latest versions, pulling the godot-agent-tools checkout first if it tracks a remote, and resolve local edits. Use when the user asks to update these tools.
allowed-tools: Bash(godot-agent-tools status*), Bash(godot-agent-tools diff*), Bash(godot-agent-tools update*), Bash(godot-agent-tools install-skills*), Bash(godot-agent-tools snippet)
---
<!-- installed by godot-agent-tools from {{ROOT}}/skills/gat-update/SKILL.md; edit it there, then run `godot-agent-tools install-skills` -->

# /gat-update

Commands are `godot-agent-tools`, run from the project root or with `--project <dir>`. godot-agent-tools is at `{{ROOT}}`.

1. **Newer version**: `godot-agent-tools update --pull` fast-forwards the godot-agent-tools checkout when its branch has an upstream. If it hasn't, carry on with it as it is.
2. **Skills**: run `godot-agent-tools install-skills` (with the same `--codex`/`--dir` it was installed with) so these /gat-* skills match. If one changed, say the new version applies from the next session.
3. **Plan**: `godot-agent-tools status` (if the project has no `godot-agent-tools.json`, it isn't set up here: offer /gat-init instead, and stop if the user declines), then `godot-agent-tools update --dry-run`. Show the user what will change (tools and versions), and anything reported as changed locally.
4. **Apply**: `godot-agent-tools update`. Exit code 3 means it finished but skipped tools changed locally (listed at the end); everything else was applied.
5. **Each conflict**: show `godot-agent-tools diff addons/<tool>/<file>` and ask the user which way:
   - **take godot-agent-tools' version** (their edit is lost): `godot-agent-tools update --take <tool or file>`
   - **keep it everywhere**: the change belongs in godot-agent-tools; offer to make it there (then bump that tool's version), then take it
   - **keep it here only**: move the change out of `addons/<tool>/` into the project's own files, then take godot-agent-tools' version
   Never use `--force` (takes every conflict) without the user agreeing to each.
6. **Check**: if `script_check` is installed, run it as its `addons/script_check/USAGE.md` says; and if the editor is open, tell the user to reload the project so updated plugins load. If a tool was added or its commands changed and the user keeps a tool list in their agent instructions, offer `godot-agent-tools snippet` for them to paste.
7. Report versions before and after, and how each conflict was resolved. Don't commit unless asked.
