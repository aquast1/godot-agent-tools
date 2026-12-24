# AGENTS.md

This file gives guidance to AI coding agents (Claude Code, Codex, Cursor, Cline and others) when working with code in this repository.

## Project overview

{{PROJECT_NAME}} is a Godot 4 game. TODO: what it is, in two or three sentences.

- TODO: one bullet per `game/<area>/` folder and per autoload, then an `Engine:` bullet, as Project layout below describes.

See `docs/design.md` for what the game is, `ROADMAP.md` for what's next and `CHANGELOG.md` for what's done. This file covers conventions, not status.

Sections between `kit:begin` and `kit:end` markers come from godot-agent-tools and are updated by `{{UPDATE_COMMAND}}`; edit one and the update leaves it alone and reports it. Delete a section to opt out of it. Everything outside them is this project's.

<!-- kit:begin project-layout -->
## Project layout

Organised by system, not by file type: a system's scenes, scripts and resources live together, so one folder holds everything about it and matches its `docs/<area>.md`.

- `game/<area>/`: one folder per game system (`game/player/player.tscn` next to `player.gd`, its resources and sub-scenes). Name the folder after the system, snake_case.
- `ui/`: menus, HUD and shared widgets as scenes; `ui/theme.tres` is the theme.
- `autoload/`: singletons registered in `project.godot`.
- `data/`: `.tres` content shared by several systems and edited in the inspector (items, levels, tuning). Data only one system uses stays in its `game/<area>/`.
- `assets/`: imported files, by type: `textures/`, `models/`, `audio/`, `fonts/`, `shaders/`. Binaries here are tracked by Git LFS.
- `tests/`: `probes/` for regression probes, `scenes/` for debug and lab scenes; not part of the game, leave it out of export presets.
- `addons/`: godot-agent-tools and third-party addons. `docs/`: design and per-area notes.

**The Project overview above is the map of the game**: what the game is in two or three sentences, then one bullet per `game/<area>/` folder (`` - `game/combat/`: what it does (`docs/combat.md`) ``), one per autoload (`` - `Name` (`autoload/name.gd`): what it holds ``) and an `Engine:` bullet for anything unusual in `project.godot` (renderer, physics engine, rendering driver). Adding, renaming or removing a system folder or autoload updates it in the same commit; with precommit_checks installed, a pre-commit check refuses a commit where the overview misses one, names one that's gone, or still has a TODO.

Put a new file where this says before creating a new top-level folder; if something fits nowhere, ask. The FileSystem dock colours are `file_customization/folder_colors` in `project.godot`.
<!-- kit:end project-layout -->

<!-- kit:begin working-with-godot -->
## Working with this project

- Run Godot from the command line as `sh addons/kit_core/godot.sh <args>` from the project folder: it finds this machine's editor executable (the `GODOT` environment variable, else `.godot/kit-editor` written by godot-agent-tools, else `godot` on PATH; on Windows point it at the `_console.exe` build). Always go through the wrapper rather than calling Godot directly. If the project has C# (a `.csproj`), it needs the .NET (mono) editor, and the wrapper runs `godot-mono` when `GODOT` points at a standard build.
- **The CLI doesn't build C#**: after changing a `.cs` file, run `dotnet build` before `sh addons/kit_core/godot.sh -s ...`, or it runs the last build. Don't use `--build-solutions` headless: it hangs.
- To catch GDScript errors, use the `script_check` tool (Agent tools, below), not `--check-only`: that doesn't load autoloads, so scripts using them falsely fail, and it exits 0 even on real errors.
- Newly added `class_name` scripts aren't recognized by the CLI until a project scan runs: `sh addons/kit_core/godot.sh --headless --path . --editor --quit`. Imported resources (shaders run as compute `.glsl`, textures, models) are the same: after changing one, scan before a CLI run, or it silently uses the last imported version.
- **Prefer your file-reading and search tools over `cat`/`grep`/`sed` through the shell**, and use your file-editing tool for multi-line changes: quotes in GDScript and shaders break heredoc quoting. When you do need the shell, batch commands into one call.
- **Keep testing cheap, and build the test tooling early.** Before the first run, pick the cheapest setup that still exercises the change: a small test scene over the whole game, headless unless you need a screenshot, one probe that checks everything over several runs. A harness and small test scenes should come with each system, not after. If verifying one change has taken 3+ runs, or each run spends over a minute booting or reaching the thing under test, propose a tooling improvement rather than paying the cost silently.
- **Keep logic testable without rendering.** Game rules and simulation should run headless and be steppable faster than real time, separate from presentation, so a probe can advance time and assert on the result.
<!-- kit:end working-with-godot -->

<!-- kit:begin architecture -->
## Architecture and code conventions

- **A new feature fits the existing architecture, or it's flagged before anything is built.** If a requested feature would need a special case, a tolerance, a repair pass, a workaround, or a different representation from the one the system uses, say what doesn't fit and why, and the options (fit it differently, change the architecture, or drop it), with a recommendation, before building it.
- **Fix causes, not symptoms.** When something is wrong, find the limitation that causes it and fix it where it starts, rather than tuning a tolerance, adding a clean-up pass or loosening a check until the output looks right. If the real fix is bigger than the task, say so. When a check fails, fix the cause; don't raise its allowance.
- **Know the limits before building.** For any system, write down what it can't do (in its `docs/<area>.md`), so later features are judged against known limits rather than discovered by bugs.
- **Fail fast, don't guard required dependencies.** A required `@export` or a node wired in the scene is not optional: don't guard it with a null check; let a missing one crash at the point of use. Check for null only where absence is an expected, recoverable runtime state.
- **State is data, presentation reads it.** Game state is the source of truth; views render from it and don't hold state of their own that the logic depends on.
- **Build anything visual as editable scenes, not in code.** Layout, node trees, colours, sizes and text go in `.tscn`/`.tres` files that can be opened and changed in the editor: UI as scenes (instanced sub-scenes for repeated pieces), styling in a theme resource (with type variations rather than per-node overrides), data as `Resource` files, and tunables as `@export`s. Scripts hold behaviour and find their nodes by unique name (`%Name`). Only build nodes in code when they're truly dynamic, and instance a scene for each even then.

## Additional context (docs/)

For deeper design rationale on a specific system, check `docs/<area>.md` if one exists for the area you're working in: architecture decisions, non-obvious Godot API behaviour, reasoning behind an implementation choice. `docs/testing.md` lists the project's harnesses, probes and test scenes.

When you hit a non-obvious gotcha or a decision that needs real justification, add it to the relevant `docs/<area>.md` rather than writing a multi-line code comment, and leave at most a short pointer in the code (e.g. `# see docs/combat.md`).
<!-- kit:end architecture -->

<!-- kit:begin tracking-work -->
## Tracking work

Bugs go in `BUGS.md` (by severity), features in `ROADMAP.md`, design in `docs/design.md` (Decided / Leaning / Open), and `NOTES.md` is a private, gitignored inbox for quick captures. `docs/project-management.md` describes how to report bugs, discuss design, triage notes and pick what to work on. At the start of a task, check for `**Before …:**` roadmap items and S1/S2 bugs touching the system you're building on, and mention them before starting. Tag entries with an area: a short name such as a `game/<area>/` folder.
<!-- kit:end tracking-work -->

<!-- kit:begin version-control -->
## Version control

- Git LFS is enabled (`.gitattributes`) for binary asset types: 3D models, images, audio, fonts, video and native libraries. `.svg` stays plain text. If a new binary asset type gets introduced, add an LFS rule for it *before* committing the first file of that type.
- `.gitattributes` normalizes all text files to LF line endings; keep new files consistent with that.
- Never commit `.godot/` or `/android/`; both are gitignored.
- Prefer text `.tscn`/`.tres` over binary `.scn`/`.res` so changes stay reviewable.
- **Hand-written `ext_resource` lines need their `uid="uid://…"`**, or the next editor save adds it and leaves an unowned diff. Take it from the target's `.uid` sidecar (scripts, shaders), its first line (`.tscn`/`.tres`) or its `.import` file (imported assets).
- **Commit `.uid` sidecars with their file.** Godot generates one per script/shader on the next scan; when it appears after your commit, commit it rather than leaving it untracked.
- Stage files by explicit path (`git add <paths>`) rather than `git add -A`, so unrelated changes in the working tree aren't swept into a commit.
<!-- kit:end version-control -->

<!-- kit:begin tools -->
<!-- kit:end tools -->
