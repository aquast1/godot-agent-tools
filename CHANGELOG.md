# Changelog

Newest first. The repo's version is in package.json; each tool's is in its tool.json.

## 0.1.0

First standalone release.

- `godot-agent-tools` CLI (Node 18+, no dependencies): `init`, `add`, `remove`, `update`, `status`, `list`, `snippet`, `diff`, `hooks`, `new-tool`, `validate`, `sync-uids`, `install-skills`, `godot`. The project lock is `godot-agent-tools.json`.
- gat_core 0.1.0: the `godot.sh` launcher, the tool registry and Project > Tools > Agent Tools....
- Tools: script_check 1.0.0, probe_harness 1.2.0, precommit_checks 1.3.1, background_window 1.2.1, godot_mcp 0.1.1, android_device 0.1.3. Each ships a standalone `USAGE.md`.
- Project files: only what the tools need (`.gitignore`, `.gitattributes`, seeded once). Opt-in: Claude Code allow rules for the tools' commands (`init --claude-permissions`) and a short agent snippet listing the installed tools (`snippet`, `init --agents-snippet`), written only on request and never over an existing file. No agent instructions, workflow documents or folder layout are generated.
- Skills: /gat-init, /gat-add, /gat-remove, /gat-update, /gat-new-tool.
