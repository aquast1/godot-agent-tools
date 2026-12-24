# godot_mcp

An MCP server for the open Godot editor. While the user has the project open, an agent can run the game, evaluate expressions in it, take screenshots, read errors with backtraces and fast-forward time, without booting Godot for each run.

## Setup

- Enable the plugin (`addons/godot_mcp/plugin.cfg`); the godot-agent-tools registry does it automatically. It adds the `GodotMcpAgent` autoload (`res://addons/godot_mcp/game_agent.gd`), which does nothing unless a debugger is attached and frees itself in exported games.
- Register the server: `node addons/godot_mcp/bridge.mjs` (stdio, run from the project folder; Node 18+). The CLI seeds a project `.mcp.json` with it as the `godot` server, which Claude Code and other clients read (they ask the user to approve it once). If the project already had a `.mcp.json`, add the entry by hand. For other agents, add it to their config, e.g. `codex mcp add godot -- node addons/godot_mcp/bridge.mjs`.

## Tools

- `play` (`owner` = a short id you pick and reuse; optional `scene`), then:
- `eval`: one Godot Expression in the game, current scene as `self` (`get_node("%Money").text`, autoloads by name).
- `screenshot`: returns the image.
- `errors`: errors and warnings with backtraces since the last call or play, kept after a crash.
- `step_time` (fast-forward N game seconds) and `time_scale`.
- `stop`; `status` says whether a game runs and who started it.

## Sharing the editor

`play` is refused while any game runs. A game belongs to its starter: only the same `owner` may `eval`, `step_time`, `time_scale` or `stop` it (`screenshot`, `errors` and `status` are open to all). A game the user started is theirs: read it, but `stop` it (with force) only if they ask. Stop your game when done.

## Limits

- Listens on 127.0.0.1 only, with a random token in `.godot/godot_mcp/endpoint.json`.
- If a tool says the editor isn't reachable, the editor is closed or the plugin is off: ask the user rather than starting an editor yourself.
- The game agent is the last autoload, so errors in earlier autoloads' `_init`/`_ready` show only in the editor's debugger; a game run on a device by remote debug reports none.
- It doesn't replace command-line checks (script_check, probes, pre-commit checks).

Found a problem? See CONTRIBUTING.md in the godot-agent-tools repository: https://github.com/aquast1/godot-agent-tools/blob/main/CONTRIBUTING.md
