# godot-agent-tools

Command-line and editor tools that let an AI coding agent (Claude Code, Codex, Cursor, Cline, Grok and others) work on a Godot 4 project well: compile-check GDScript with autoloads loaded, run probe scripts and take screenshots without pressing Play, refuse broken commits, run windowed tests without stealing focus, drive the open editor over MCP, and test on an Android device. There's also a small CLI that installs the tools into a project, writes an `AGENTS.md` that tells agents how to use them, and keeps everything up to date without overwriting your local edits.

Nothing here is tied to one agent. The tools are plain GDScript and shell scripts that any agent (or person) can run. The agent instructions go in `AGENTS.md`, which most agents read by name, and a one-line `CLAUDE.md` points Claude Code at it.

Tested with Godot 4.7–4.8 on Linux and Windows. The CLI needs Node 18+ and has no dependencies.

## Quick start

```sh
git clone <this repo> godot-agent-tools
cd godot-agent-tools
npm link                      # optional: puts `godot-agent-tools` on PATH (or run `node bin/godot-agent-tools.mjs`)

cd ~/my-game                  # an empty folder, or an existing Godot project
godot-agent-tools init
```

`init` creates `project.godot` if there is none, runs `git init -b main` with Git LFS (unless the folder is already in a repository), installs every tool for this platform with their dependencies into `addons/`, creates a folder layout, writes `AGENTS.md` and the other templates, finds Godot, and imports the project once headless to check the plugins load. Narrow it with `--tools a,b` (or `none`), `--name`, `--renderer forward_plus|mobile|compatibility`, `--godot <path>`, `--no-git`, `--no-layout`, `--no-import`.

Then:

```sh
godot-agent-tools status            # installed tools, available updates, local edits
godot-agent-tools add godot_mcp     # install a tool (and its dependencies)
godot-agent-tools remove godot_mcp
godot-agent-tools update            # bring tools and templates up to date (--dry-run first if you like)
godot-agent-tools help              # every command
```

### Skills (optional)

The `skills/` folder has agent skills (`SKILL.md` files) that wrap the CLI: /gat-init, /gat-add, /gat-remove, /gat-update and /gat-new-tool.

```sh
godot-agent-tools install-skills            # Claude Code: ~/.claude/skills
godot-agent-tools install-skills --codex    # Codex: $CODEX_HOME/skills
godot-agent-tools install-skills --dir D    # any other agent that reads SKILL.md folders
```

## The tools

Every tool is a folder in `tools/` that lands in a project as `addons/<name>/`. Each has a `tool.json` whose `ai_usage` notes tell an agent when and how to use it, and those notes are summarized in the project's `AGENTS.md`.

| Tool | What it does | Platforms |
|---|---|---|
| `kit_core` | Always installed. A registry that reads every `addons/*/tool.json` when the editor starts, reports missing or outdated dependencies, and enables new tools' plugins. Project > Tools > Agent Tools... lists them. Also `addons/kit_core/godot.sh`, the launcher everything else uses (it finds this machine's Godot and mutes audio), and a pre-commit check that `AGENTS.md`'s Project overview names every `game/<area>/` folder and autoload. | all |
| `script_check` | Compiles every `.gd` outside `addons/` with autoloads in scope and exits 1 on any failure. `--check-only` doesn't load autoloads and exits 0 even on errors. | all |
| `probe_harness` | Runs a probe script (`func run(h)`) from the command line: checks, waits, window resizes, screenshots of the window or one control, image comparison with a difference sheet, and frame timing. Exits 0, 1 or 2. | all |
| `precommit_checks` | A git pre-commit hook that runs the checks in `precommit_checks.json` whose path pattern matches a staged file. It runs them against a snapshot of git's index, with headless checks side by side. Needs script_check and probe_harness. | all |
| `background_window` | Runs Godot windowed without taking focus, for screenshots and measurements while you keep working. | Windows, Linux |
| `godot_mcp` | An MCP server for the open editor. An agent can play and stop the game, `eval` expressions in it, take screenshots, read errors with backtraces, and fast-forward time. | all (Node 18+) |
| `android_device` | Exports a debug build, installs and launches it on a USB-connected Android device, then drives it: screenshots, time away, user:// files and the Godot log. | Linux tested; macOS/Windows paths untested |

### Using just one tool

You don't need the CLI to use a tool. Copy `tools/<name>/` to `addons/<name>/` in your project, and also copy `core/` to `addons/kit_core/` if the tool's `tool.json` lists `kit_core` in its `dependencies`. Most tools at least use `addons/kit_core/godot.sh` to launch Godot. Do the same for any other dependency, enable the plugin if it has a `plugin.cfg`, and tell your agent about it by pasting the tool's `ai_usage` notes into your instructions file. Run `godot.sh` with `GODOT` set to your editor executable (or `godot` on PATH). Without the CLI, nothing tracks a copied tool's version, and kit_core's registry warns that it was copied in by hand. That warning is harmless.

For example, an agent asked to "add a GDScript compile check" can copy `tools/script_check/` and `core/godot.sh`, then run:

```sh
GODOT=/path/to/godot sh addons/kit_core/godot.sh --headless --path . -s res://addons/script_check/check_scripts.gd
```

## What a project gets

- **`addons/<tool>/`** for each installed tool, and **`godot-agent-tools.json`**, which records the installed versions and a hash of every file the CLI put there.
- **`AGENTS.md`**: a Project overview for you to fill in, plus sections between `<!-- kit:begin <id> -->` and `<!-- kit:end <id> -->` markers that `update` maintains: project layout, working with Godot from the command line, architecture conventions, tracking work, version control, and a generated "Agent tools" list. **`CLAUDE.md`** just imports it.
- **`.gitignore`** and **`.gitattributes`** (LF line endings, and Git LFS for images, audio, models, fonts, video and native libraries).
- **`.claude/settings.json`** (read-only git commands) and **`.claude/settings.local.json`** (the tools' own commands), which are allow rules for Claude Code. Other agents ignore them.
- **Starter docs**: `BUGS.md`, `ROADMAP.md`, `CHANGELOG.md`, a gitignored `NOTES.md`, and `docs/design.md`, `docs/testing.md` and `docs/project-management.md`. They're a suggested workflow. Delete any you don't want, and they stay deleted.
- **A folder layout** organized by system: `game/<area>/`, `ui/`, `autoload/`, `data/`, `assets/<type>/`, `tests/probes/` and `tests/scenes/`, with colors in the FileSystem dock. `init` and `layout` only create missing folders and add colors where none are set. Pass `--no-layout` to skip it.
- **`.godot/kit-editor`**: the path of the Godot executable the CLI found. It's per machine, inside `.godot/` so git ignores it, and `update` writes it again after a fresh clone.

## Who owns what

- **`addons/<tool>/` belongs to godot-agent-tools.** Change a tool here and run `update` in your projects. A local edit makes `update` and `remove` stop and report it, and `godot-agent-tools diff <file>` shows the difference. Godot's `.uid`/`.import` sidecars and any files you add to the folder are left alone.
- **`AGENTS.md` is the project's, except the kit sections.** `update` updates a kit section unless you edited it. A section you delete stays deleted, and a new section is appended. The `tools` section is regenerated on every `add`, `remove` and `update`.
- **Other templates** are `seed` (copied once, then the project's), `managed` (updated unless edited locally: `docs/project-management.md`) or `merge-json` (missing entries added, nothing removed: `.claude/*.json`).
- **Files a tool seeds** (`project_files`, such as `precommit_checks.json` or `.mcp.json`) belong to the project and are kept when you remove the tool.

When `update` finds a local edit, it skips that file or section and exits with code 3. Resolve it with `godot-agent-tools update --take <file|tool|AGENTS.md#section>` once you've kept what you need, either by moving the change into this repo (every project gets it) or outside the kit's section (this project only).

## Platform notes and limits

- **Finding Godot.** The CLI checks `--godot`, then `GODOT`, then `.godot/kit-editor`, then the usual install folders on Windows and macOS, `godot`/`godot4`/`godot-mono` on PATH, and Flathub's exported launcher (`org.godotengine.Godot`) on Linux. A project with a `.csproj` gets a mono editor when one is found. `godot-agent-tools godot` shows what it picked.
- **Flatpak Godot** has its own `/tmp`, so keep projects and scratch files under your home folder. Scratch files are best kept under the project's `.godot/`.
- **background_window on Linux** is best with `kwin_wayland` and `Xwayland` installed. You don't need a KDE session for this. Godot then runs on a hidden 3840×2880 screen of a nested KWin, renders on the GPU, and never appears on your desktop. Without them, it falls back to Godot's `no_focus` setting through a temporary `override.cfg`: the window opens on your desktop without taking focus but stays on top. It says so on stderr, and it refuses if an `override.cfg` already exists. With no display at all (`DISPLAY` and `WAYLAND_DISPLAY` unset), it exits with an error, so run headless instead. Sound isn't isolated, but `godot.sh` uses the Dummy audio driver unless you pass `--audio-driver`.
- **background_window on Windows** uses PowerShell and `no_focus`, then sends the window to the bottom of the stack. Point `GODOT` at the `_console.exe` build so output and exit codes reach the terminal. macOS isn't supported.
- **android_device** can't unlock a device with a secure lock screen. It reaches user:// only in debug builds (through run-as) and drives one device at a time (`ANDROID_SERIAL` picks it). It finds adb through `ANDROID_HOME`/`ANDROID_SDK_ROOT`, Godot's editor settings, the SDK's default folders, then PATH.
- **godot_mcp** listens on 127.0.0.1 only, with a random token in `.godot/godot_mcp/endpoint.json`. The game side is an autoload that does nothing unless a debugger is attached.
- **Git hooks** assume the Godot project is the repository root. Hooks are per checkout, so run `godot-agent-tools hooks` after cloning.
- **The editor and the CLI**: `add` and `remove` edit `project.godot` to enable or disable plugins. With the editor open, reload the project afterwards, or its next save may undo that. After an agent edits a script that's open in the editor, Godot reloads it when the editor window regains focus.
- **precommit_checks** starts Godot only when a staged path matches a check. It copies the staged files and the project's `.godot/` cache into `.git/precommit_checks/<pid>/` (instantly on filesystems with reflinks, such as btrfs, XFS and APFS) and scans them once. A commit that needs an untracked or gitignored file fails there. `--working-tree` checks the project folder instead.

## Repository layout

```
bin/godot-agent-tools.mjs   CLI entry point
lib/                        CLI (cli.mjs) and template engine (templates.mjs)
core/                       kit_core, installed as addons/kit_core/
tools/<name>/               optional tools, each installed as addons/<name>/ with a tool.json
templates/                  files a project gets (templates.json says how each is applied)
skills/<name>/SKILL.md      agent skills wrapping the CLI
tests/                      node --test tests/
```

## tool.json

```jsonc
{
	"name": "probe_harness",              // = folder name, snake_case
	"version": "1.0.0",                   // x.y.z; also in plugin.cfg if the tool has one
	"description": "One sentence.",
	"dependencies": { "script_check": "^1.0.0" },   // ^x.y.z (same major; same minor while 0.x), >=x.y.z, or *
	"ai_usage": ["When an agent should use it, the exact command or API, what results mean, pitfalls."],
	"platforms": ["windows"],             // optional; default all
	"git_hooks": { "pre-commit": "hooks/pre-commit.sh" },          // optional; installed per checkout by `hooks`
	"project_files": { "config.json": "config.json" },             // optional; seeded once, then the project's
	"precommit_checks": [{ "name": "...", "when": "^game/", "args": ["-s", "res://addons/<name>/check.gd"] }]
	                                      // optional; run by precommit_checks in every project with the tool
}
```

## Writing a tool

Run `godot-agent-tools new-tool <name> --description "..." [--depends a,b] [--plugin]` (or use /gat-new-tool), then fill it in. The rules:

- Everything a tool ships lives in its folder and is generic: no project names, paths or game systems. Project-specific behavior comes in through a hook the project owns, such as a setup script argument (`probe_harness --setup=`) or a seeded config file (`precommit_checks.json`).
- GDScript is typed and indented with tabs. Don't use `class_name`, because addons share the global namespace; use `preload` instead. Put `@tool` on editor scripts, and build editor UI as `.tscn` scenes with nodes found by `%UniqueName`. Each script starts with a comment saying what it does and how to run it.
- `ai_usage` is what every project's agent will read about the tool, so keep it specific and short.
- Run `godot-agent-tools validate`, then test on a fresh scratch project (`godot-agent-tools init --project <scratch> --tools <name>`), never on a real game. `godot-agent-tools sync-uids --project <scratch> <name>` copies Godot's `.uid` sidecars back into the repo, so every project shares the same UIDs.
- For versions, bump the tool's own (patch for a fix, minor for an addition, major for a breaking change) and the repo's `package.json`, and add a line to `CHANGELOG.md`.

Run the repo's tests with `npm test` (or `node --test tests/`).

## License

MIT. See [LICENSE](LICENSE).
