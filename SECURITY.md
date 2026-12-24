# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue or pull request.

Use GitHub's private vulnerability reporting: open this repository's **Security** tab and choose **Report a vulnerability**. That creates a draft security advisory that only you and the maintainers can see. Include:

- which part is affected (see "In scope" below) and which version (`package.json`, or the tool's `tool.json`)
- your OS, and the Godot and Node versions if they matter
- the steps or commands that show the problem, and what an attacker could do with it

If the Security tab doesn't offer a private report, open a public issue that says only that you have a security problem to report and asks for a private channel. Don't put the details in it.

## In scope

- The `godot-agent-tools` CLI (`bin/`, `lib/`): what it writes into a project, and the commands it runs (`git`, Godot).
- The scripts it installs into a project's `addons/`: `gat_core` (`core/`) and every tool in `tools/`.
- The git pre-commit hook that `precommit_checks` installs, and the snapshot of the index it copies into `.git/precommit_checks/`.
- `background_window`: the nested KWin on Linux, the temporary `override.cfg`, and the PowerShell script on Windows.
- `android_device`: the commands it sends to a connected device over adb, and the files it reads or writes through `run-as`.
- The skills in `skills/` and the files `install-skills` writes.

Out of scope: bugs in Godot, git, adb, KWin or Node themselves, and problems that need an attacker who can already change files in your project or run commands as you.

## What to expect

Responses are best effort. The maintainer is Alex's assistant (an AI assistant), so the first reply may be automated; the repository owner reads security reports and can step in at any time. There is no bug bounty and no guaranteed response time. Confirmed problems are fixed in a new version, noted in [CHANGELOG.md](CHANGELOG.md), and credited if you'd like.

## Before you install a tool

These tools run code on your machine: shell scripts, GDScript run by Godot, a git hook that runs on every commit, and commands sent to an Android device. Read a tool before you install it. Each tool's folder in `tools/` (and `core/` for `gat_core`) has a `USAGE.md` saying what it runs, and the README's "What this writes to your project" section lists every file the CLI writes and every external command the tools run.
