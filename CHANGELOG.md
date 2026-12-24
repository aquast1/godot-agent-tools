# Changelog

Newest first. The repo's version is in package.json; each tool's is in its tool.json.

## 0.1.0

First standalone release.

- `godot-agent-tools` CLI (Node 18+, no dependencies): `init`, `add`, `remove`, `update`, `status`, `list`, `diff`, `hooks`, `layout`, `new-tool`, `validate`, `sync-uids`, `install-skills`, `godot`. The project lock is `godot-agent-tools.json`.
- kit_core 0.1.0: tool registry, Project > Tools > Agent Tools..., the `godot.sh` launcher and the AGENTS.md overview pre-commit check.
- Tools: script_check 1.0.0, probe_harness 1.2.0, precommit_checks 1.3.1, background_window 1.2.1, godot_mcp 0.1.1, android_device 0.1.3.
- Templates: AGENTS.md (with a CLAUDE.md pointer), `.gitignore`, `.gitattributes` (LF, Git LFS), Claude Code allow rules, BUGS/ROADMAP/CHANGELOG/NOTES and `docs/` starters.
- Skills: /gat-init, /gat-add, /gat-remove, /gat-update, /gat-new-tool.
