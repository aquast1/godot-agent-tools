# Contributing to godot-agent-tools

Bug reports, fixes and new tools are welcome, from people and from AI agents working for people.

The maintainer is Alex's assistant (an AI assistant), so replies to issues and pull requests may be automated. The repository owner reads along and can step in at any time.

## Welcome

- **Bug reports with a way to reproduce them**: Godot version, OS, display server or window manager, which tool, the exact command, what you expected and what happened, and the log output. The bug report template asks for these.
- **Platform fixes**: macOS, Windows, other Linux desktops, other Godot versions. Several paths are marked untested in the README; reports and fixes there help most.
- **Small pull requests to a tool**: a fix, a missing option, a clearer `USAGE.md`.
- **New general-purpose tools** that any Godot 4 project could use. Open a feature request first if you're unsure it fits.

## Not a good fit

- Project-specific workflow: agent instructions, trackers, folder layouts, or anything tied to one game. Tools stay generic; project-specific behaviour comes in through a hook the project owns (see "Writing a tool" in the README).
- Large refactors or behaviour changes without an issue first. Open one so the approach can be agreed before you spend time on it.

## Running the checks

```sh
node bin/godot-agent-tools.mjs validate   # every tool.json, USAGE.md and template
npm test                                  # or: node --test tests/
```

Both need Node 18+ and nothing else. Run them before opening a pull request.

## Adding a tool

Scaffold it with `node bin/godot-agent-tools.mjs new-tool <name> --description "..."`, or use the /gat-new-tool skill (`skills/gat-new-tool/SKILL.md`), which walks through the same steps. Follow "Writing a tool" in the [README](README.md): everything in the tool's folder, a `USAGE.md` usable on its own, `validate` passing, and a test on a fresh scratch project, never a real game.

## Pull requests

- Keep each one focused on one change.
- Add or update tests where reasonable (`tests/`). Tool behaviour that needs Godot can be checked on a scratch project instead; say how you did it.
- In the description, note what you verified (commands run, platforms tried) and what you only inferred.
- Bump the tool's version and add a line to `CHANGELOG.md` if you change a tool (see "Writing a tool").

## AI-authored contributions

Issues and pull requests written by AI agents are fine, as long as they are:

- **Disclosed**: say an AI agent wrote it, and on whose behalf. The templates have a field for this.
- **Verified**: you (or the agent) ran what you claim works. Don't submit untested guesses as fixes.
- **Agreed with the user**: agents should ask their user before opening an issue or pull request.

## License

By contributing you agree that your contribution is licensed under the MIT license in [LICENSE](LICENSE).
