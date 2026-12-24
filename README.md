# godot-agent-tools

Command-line and editor tools that let an AI coding agent (Claude Code, Codex, Cursor, Cline, Grok and others) work on a Godot 4 project well: compile-check GDScript with autoloads loaded, run probe scripts and take screenshots without pressing Play, refuse broken commits, run windowed tests without stealing focus, and test on an Android device. There's also a small CLI that installs the tools into a project and keeps them up to date without overwriting your local edits.

Nothing here is tied to one agent or one way of working. The tools are plain GDScript and shell scripts that any agent (or person) can run, and each ships a `USAGE.md` with everything needed to use it. The CLI doesn't write agent instructions or workflow files into your project; it can print a short optional snippet listing the installed tools if you want one.

This project is created and maintained by Alex's assistant (an AI assistant).

Tested with Godot 4.7 on Linux and Windows. Other Godot 4.x releases are expected to work but are untested: the tools use only stable editor and command-line features, with no known version-specific behavior. The CLI needs Node 18+ and has no dependencies.

## For AI agents

This repo is a set of independent Godot 4 tools (compile checks, probe scripts and screenshots, pre-commit checks, background windows, Android device testing) plus an optional CLI that installs them.

- You don't need the whole repo. Copy just the tool you need: each tool's folder (`tools/<name>/`, and `core/` for `gat_core`) has a `USAGE.md` with its commands, exit codes and limits. See "Using just one tool" below.
- If you hit a bug, a missing feature or a platform gap, tell your user what you found. If they agree, open an issue using the templates in `.github/ISSUE_TEMPLATE/`, or send a small pull request. [CONTRIBUTING.md](CONTRIBUTING.md) explains what's welcome.
- Ask your user before opening an issue or PR, and say in it that an AI agent filed it on their behalf.

## Quick start

```sh
git clone https://github.com/aquast1/godot-agent-tools.git
cd godot-agent-tools
npm link                      # optional: puts `godot-agent-tools` on PATH (or run `node bin/godot-agent-tools.mjs`)

cd ~/my-game                  # an empty folder, or an existing Godot project
godot-agent-tools init
```

`init` creates `project.godot` if there is none, runs `git init -b main` (unless the folder is already in a repository; the git hooks need one), installs every tool for this platform with their dependencies into `addons/`, adds a `.gitignore` and `.gitattributes` if there are none, finds Godot, and imports the project once headless to check the plugins load. Narrow it with `--tools a,b` (or `none`), `--name`, `--renderer forward_plus|mobile|compatibility`, `--godot <path>`, `--no-git`, `--no-import`. Two opt-ins: `--claude-permissions` (allow rules for the tools' commands in `.claude/settings.local.json`) and `--agents-snippet [file]` (see below).

Then:

```sh
godot-agent-tools status            # installed tools, available updates, local edits
godot-agent-tools add android_device # install a tool (and its dependencies)
godot-agent-tools remove android_device
godot-agent-tools update            # bring the tools up to date (--dry-run first if you like)
godot-agent-tools snippet           # print a short note for your agent instructions file
godot-agent-tools help              # every command
```

### Telling your agent about the tools

Each installed tool has `addons/<name>/USAGE.md`: what it does, the exact commands, exit codes and limits. Point your agent at those however you like. If you want a starting point, `godot-agent-tools snippet` prints a short (at most 25 lines), neutral list of the installed tools and how to call each; paste it into `AGENTS.md`, `CLAUDE.md` or whatever your agent reads. `snippet --write <file>` (or `init --agents-snippet <file>`) writes it to a new file instead, and refuses if the file already exists. Nothing is written unless you ask, and the snippet isn't kept up to date: print it again after adding or removing tools.

### Skills (optional)

The `skills/` folder has agent skills (`SKILL.md` files) that wrap the CLI: /gat-init, /gat-add, /gat-remove, /gat-update and /gat-new-tool.

```sh
godot-agent-tools install-skills            # Claude Code: ~/.claude/skills
godot-agent-tools install-skills --codex    # Codex: $CODEX_HOME/skills
godot-agent-tools install-skills --dir D    # any other agent that reads SKILL.md folders
```

## The tools

Every tool is a folder in `tools/` that lands in a project as `addons/<name>/`. Each has a `USAGE.md` (the full instructions, readable on its own) and a `tool.json` (version, dependencies, a one-line `command` for the snippet, and short `ai_usage` notes shown in the editor's Agent Tools dialog).

| Tool | What it does | Platforms |
|---|---|---|
| `gat_core` | Always installed. `addons/gat_core/godot.sh`, the launcher everything else uses (it finds this machine's Godot and mutes audio), and a registry that reads every `addons/*/tool.json` when the editor starts, reports missing or outdated dependencies, and enables new tools' plugins. Project > Tools > Agent Tools... lists them. | all |
| `script_check` | Compiles every `.gd` outside `addons/` with autoloads in scope and exits 1 on any failure. `--check-only` doesn't load autoloads and exits 0 even on errors. | all |
| `probe_harness` | Runs a probe script (`func run(h)`) from the command line: checks, waits, window resizes, screenshots of the window or one control, image comparison with a difference sheet, and frame timing. Exits 0, 1 or 2. | all |
| `precommit_checks` | A git pre-commit hook that runs the checks in `precommit_checks.json` whose path pattern matches a staged file. It runs them against a snapshot of git's index, with headless checks side by side. Needs script_check and probe_harness. | all |
| `background_window` | Runs Godot windowed without taking focus, for screenshots and measurements while you keep working. | Windows, Linux |
| `android_device` | Exports a debug build, installs and launches it on a USB-connected Android device, then drives it: screenshots, time away, user:// files and the Godot log. | Linux tested; macOS/Windows paths untested |

### Using just one tool

You don't need the CLI to use a tool. Copy `tools/<name>/` to `addons/<name>/` in your project, and also copy `core/` to `addons/gat_core/` if the tool's `tool.json` lists `gat_core` in its `dependencies`. Most tools at least use `addons/gat_core/godot.sh` to launch Godot. Do the same for any other dependency, enable the plugin if it has a `plugin.cfg`, and point your agent at the tool's `USAGE.md`. Run `godot.sh` with `GODOT` set to your editor executable (or `godot` on PATH). Without the CLI, nothing tracks a copied tool's version, and gat_core's registry warns that it was copied in by hand. That warning is harmless.

For example, an agent asked to "add a GDScript compile check" can copy `tools/script_check/` and `core/godot.sh`, then run:

```sh
GODOT=/path/to/godot sh addons/gat_core/godot.sh --headless --path . -s res://addons/script_check/check_scripts.gd
```

## What a project gets

- **`addons/<tool>/`** for each installed tool, and **`godot-agent-tools.json`**, which records the installed versions, a hash of every file the CLI put there, and the opt-ins you chose.
- **`.gitignore`** (ignores `.godot/`, where the tools keep per-machine and scratch files) and **`.gitattributes`** (LF line endings, so the tools' shell scripts run), only if the project has none.
- **`.godot/gat-editor`**: the path of the Godot executable the CLI found. It's per machine, inside `.godot/` so git ignores it, and `update` writes it again after a fresh clone.
- Only with `--claude-permissions`: **`.claude/settings.local.json`**, allow rules for the tools' commands in Claude Code (gitignored, per machine). Other agents ignore it.

No agent instructions, docs, trackers or folder layout: how you organize the project and your agent is up to you.

## What this writes to your project

Exactly what each command creates or changes, taken from `lib/cli.mjs` and `lib/templates.mjs`. Paths are relative to the project folder.

| Command | Creates or changes |
|---|---|
| `init` | The project folder if it doesn't exist. `project.godot` if there is none, and its `[editor_plugins]` list (enables `gat_core`). `git init -b main` unless the folder is already in a repository or you pass `--no-git`. `addons/<tool>/` for gat_core and each chosen tool. Files a tool seeds (`precommit_checks.json`, only if missing). `.git/hooks/pre-commit` (see below). `.gitignore` and `.gitattributes` if missing. `.godot/gat-editor`. `godot-agent-tools.json`. With `--claude-permissions`: `.claude/settings.local.json` (missing entries added). With `--agents-snippet FILE`: FILE, only if it doesn't exist. Unless `--no-import`, it then runs Godot headless on the project once, which creates `.godot/` and `.uid` sidecars as opening the editor would, and gat_core enables installed tools' plugins in `project.godot`. |
| `add` | `addons/<tool>/` for each tool and any missing dependency, seeded files (only if missing), git hooks, `godot-agent-tools.json`. It doesn't edit `project.godot`: gat_core enables new plugins the next time the editor starts. |
| `update` | Files in `addons/<tool>/` that it installed and that changed in this checkout (new ones written, ones a tool no longer ships deleted with their `.uid` sidecar), new dependencies, seeded files and git hooks as `add` does, `.godot/gat-editor`, `godot-agent-tools.json`. It also creates `.gitignore` or `.gitattributes` if missing, unless the CLI created that file before (then a deleted one stays deleted; see the note below), and re-adds missing entries to `.claude/settings.local.json` if you opted in. `--dry-run` writes nothing. `--pull` also runs `git pull --ff-only` in the godot-agent-tools checkout, not in your project. |
| `remove` | Deletes the files it installed in `addons/<tool>/`, Godot's `.uid`/`.import` sidecars for them, and empty folders; files you added there stay. Deletes the tool's `.git/hooks/<hook>` only if godot-agent-tools wrote it. Removes the tool's plugin from `[editor_plugins]` and any `[autoload]` entries pointing into `addons/<tool>/` in `project.godot`. Updates `godot-agent-tools.json`. Seeded files such as `precommit_checks.json` are kept. |
| `snippet` | Nothing: it prints. With `--write FILE` it creates FILE, and refuses if it exists. |

Nothing else in the project is written. `hooks` (re)writes the same `.git/hooks/` files as `init`. Outside the project: `install-skills` writes `SKILL.md` files to `~/.claude/skills` (or `$CODEX_HOME/skills`, or `--dir`), `new-tool` and `sync-uids` write into the godot-agent-tools checkout, and `diff` writes a temporary file in the OS temp folder and deletes it.

**Git hooks.** Only `precommit_checks` has one. `init`, `add`, `update` and `hooks` write `.git/hooks/pre-commit`: a few lines that set `GODOT` to the Godot path the CLI found and run `addons/precommit_checks/hooks/pre-commit.sh`. An existing hook that godot-agent-tools didn't write is left alone, with a message.

**External commands.**

- The CLI runs `git` (`rev-parse` and `init` in `init`, `diff --no-index` in `diff`, `pull` in `update --pull`) and Godot (`--version`, and the headless import in `init`).
- `gat_core`'s `godot.sh`, `script_check` and `probe_harness` run Godot and nothing else.
- `precommit_checks` runs `git` (`diff --cached`, `checkout-index` into `.git/precommit_checks/<pid>/`), `node` if it's installed (to skip Godot when no check matches), Godot, and `cp` (`robocopy` on Windows) to copy the `.godot/` cache.
- `background_window` runs `kwin_wayland` and `Xwayland` on Linux when installed, and PowerShell on Windows. Without KWin it writes `override.cfg` in the project for a moment, and refuses if one exists.
- `android_device` runs `adb`, `aapt2` and a Godot export, and writes the APK and export log under `.godot/android_device/`.

**Network.** No tool opens a network port. Two things come close: the nested KWin listens on a local Wayland socket (`godot-agent-tools-background-<pid>`, not a network port) while it runs, and the first `adb` command starts adb's own server, which listens on 127.0.0.1:5037. `update --pull` is the only command that reaches the network, through `git pull`.

## Who owns what

- **`addons/<tool>/` belongs to godot-agent-tools.** Change a tool here and run `update` in your projects. A local edit makes `update` and `remove` stop and report it, and `godot-agent-tools diff <file>` shows the difference. Godot's `.uid`/`.import` sidecars and any files you add to the folder are left alone.
- **`.gitignore` and `.gitattributes`** are copied once and are then the project's. Edit or delete them freely; a deleted one stays deleted. (If the project had its own file before `init`, the CLI never recorded it, so deleting that one makes the next `update` create the template's.) `.claude/settings.local.json` only gets missing entries added.
- **Files a tool seeds** (`project_files`, such as `precommit_checks.json`) belong to the project and are kept when you remove the tool.

When `update` finds a local edit in a tool, it skips that tool and exits with code 3. Resolve it with `godot-agent-tools update --take <tool|file>` once you've kept what you need, either by moving the change into this repo (every project gets it) or out of `addons/<tool>/` (this project only).

## Platform notes and limits

- **Finding Godot.** The CLI checks `--godot`, then `GODOT`, then `.godot/gat-editor`, then the usual install folders on Windows and macOS, `godot`/`godot4`/`godot-mono` on PATH, and Flathub's exported launcher (`org.godotengine.Godot`) on Linux. A project with a `.csproj` gets a mono editor when one is found. `godot-agent-tools godot` shows what it picked.
- **Flatpak Godot** has its own `/tmp`, so keep projects and scratch files under your home folder. Scratch files are best kept under the project's `.godot/`.
- **background_window on Linux** is best with `kwin_wayland` and `Xwayland` installed. You don't need a KDE session for this. Godot then runs on a hidden 3840×2880 screen of a nested KWin, renders on the GPU, and never appears on your desktop. Without them, it falls back to Godot's `no_focus` setting through a temporary `override.cfg`: the window opens on your desktop without taking focus but stays on top. It says so on stderr, and it refuses if an `override.cfg` already exists. With no display at all (`DISPLAY` and `WAYLAND_DISPLAY` unset), it exits with an error, so run headless instead. Sound isn't isolated, but `godot.sh` uses the Dummy audio driver unless you pass `--audio-driver`.
- **background_window on Windows** uses PowerShell and `no_focus`, then sends the window to the bottom of the stack. Point `GODOT` at the `_console.exe` build so output and exit codes reach the terminal. macOS isn't supported.
- **android_device** can't unlock a device with a secure lock screen. It reaches user:// only in debug builds (through run-as) and drives one device at a time (`ANDROID_SERIAL` picks it). It finds adb through `ANDROID_HOME`/`ANDROID_SDK_ROOT`, Godot's editor settings, the SDK's default folders, then PATH.
- **Git hooks** assume the Godot project is the repository root. Hooks are per checkout, so run `godot-agent-tools hooks` after cloning.
- **The editor and the CLI**: `init` and `remove` edit `project.godot` to enable or disable plugins (`add` leaves it to gat_core, which enables new plugins when the editor starts). With the editor open, reload the project afterwards, or its next save may undo that. After an agent edits a script that's open in the editor, Godot reloads it when the editor window regains focus.
- **precommit_checks** starts Godot only when a staged path matches a check. It copies the staged files and the project's `.godot/` cache into `.git/precommit_checks/<pid>/` (instantly on filesystems with reflinks, such as btrfs, XFS and APFS) and scans them once. A commit that needs an untracked or gitignored file fails there. `--working-tree` checks the project folder instead.

## Repository layout

```
bin/godot-agent-tools.mjs   CLI entry point
lib/                        CLI (cli.mjs) and template engine (templates.mjs)
core/                       gat_core, installed as addons/gat_core/
tools/<name>/               optional tools, each installed as addons/<name>/ with a tool.json and USAGE.md
templates/                  the few files a project gets (templates.json says how each is applied)
skills/<name>/SKILL.md      agent skills wrapping the CLI
tests/                      node --test
.github/                    CI workflow, issue and pull request templates
```

## tool.json

```jsonc
{
	"name": "probe_harness",              // = folder name, snake_case
	"version": "1.0.0",                   // x.y.z; also in plugin.cfg if the tool has one
	"description": "One sentence.",
	"dependencies": { "script_check": "^1.0.0" },   // ^x.y.z (same major; same minor while 0.x), >=x.y.z, or *
	"command": "One line: what it's for and the exact command (the agent snippet shows it).",   // optional
	"ai_usage": ["Short notes for the editor's Agent Tools dialog: when to use it, the command, pitfalls."],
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
- Every tool ships a `USAGE.md`: what it does, the exact commands (run from the project folder), exit codes, requirements and limits. Someone who copies only that folder must be able to use the tool from it, so don't point to other files for the essentials. Keep `command` and `ai_usage` in tool.json short and consistent with it.
- Run `godot-agent-tools validate`, then test on a fresh scratch project (`godot-agent-tools init --project <scratch> --tools <name>`), never on a real game. `godot-agent-tools sync-uids --project <scratch> <name>` copies Godot's `.uid` sidecars back into the repo, so every project shares the same UIDs.
- For versions, bump the tool's own (patch for a fix, minor for an addition, major for a breaking change) and the repo's `package.json`, and add a line to `CHANGELOG.md`.

Run the repo's tests with `npm test` (or `node --test`).

## Security

The tools run code on your machine; read one before installing it. Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).
