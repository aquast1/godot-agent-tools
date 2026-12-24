# Project management

How bugs, features and ideas are tracked and prioritized (a starting point: adapt it to how you work, or delete it and its AGENTS.md `tracking-work` section). The user doesn't hand-order anything: severities are set by whoever triages, priorities come from the rules below, and agents flag what matters instead of reordering lists.

## Where things live

| File | Holds | Order |
|---|---|---|
| `NOTES.md` | The user's inbox: quick captures and ideas, in their own words. **Gitignored** (private, never committed) | none |
| `BUGS.md` | Things already built that misbehave | by severity |
| `ROADMAP.md` | Features and polish the user has decided they want | none, except **Before** items (below) |
| `CHANGELOG.md` | Done items and fixed bugs, newest first | by date |
| `docs/design.md` | What the game is: decided, leaning and open design | by topic |
| `AGENTS.md`, Project overview | Map of the project: one line per system | kept current in the same commit |

## Understanding the user comes first

Notes are often a few words written mid-playtest. When moving anything out of `NOTES.md` or writing up a report, the goal is to capture what the user had in mind, not to guess:

- Restate the item only as far as the words support. Anything with more than one reading (which object, when it happens, bug or feature, what "fix" means) gets a question.
- Ask in numbered batches (about 10 at a time), quoting the user's words, so they can answer in a line each.
- Something the user has noticed may already be fixed: check `CHANGELOG.md` and recent `git log` first, and ask "is this still happening?" rather than assuming.
- Keep the user's details in the written-up entry (where, when, what they saw); add code pointers only when known for certain.

## Design discussions

When brainstorming design, write what comes out into `docs/design.md` with its status: **Decided** only when the user confirms it, **Leaning** for proposals they haven't confirmed, **Open** for questions. Don't promote Leaning to Decided on your own. A decided design that needs building becomes a `ROADMAP.md` item.

## Reporting a bug

When the user says "I'd like to report a bug" (or describes one):

1. Ask only what's missing to understand and reproduce it: what happened vs. what should happen, where/when, how often, a screenshot if it's visual. Don't ask what can be read from the code or the description.
2. Check `BUGS.md` for a duplicate (add details to it instead) and `CHANGELOG.md` for an earlier fix (then it's a regression; say so).
3. Set the area (a short name, usually the `game/<area>/` folder) and the severity yourself, by the scale below. Ask only when the severity turns on something you can't tell (how often it happens, whether progress is lost).
4. Add `needs repro` if it was seen once and you can't reproduce it, `needs discussion` if the fix is a design decision. Never delete a bug for not reproducing.
5. Screenshots: move them to `docs/bugs/<what-it-shows>.png` and link them from the entry.
6. Insert it in `BUGS.md` at its severity, commit (`git add` by path), and tell the user the area and severity you gave it.

### Severity

- **S1**: breaks play or loses progress (crash, stuck, save corruption, a level or quest made unfinishable)
- **S2**: noticeable every session (constant visual artifact, an action that misbehaves every time)
- **S3**: noticeable but occasional, or only in some situations
- **S4**: cosmetic and rare

Severity is impact, not priority. A once-seen bug that loses progress is still S1, marked `needs repro`.

## Triaging NOTES.md

When asked to triage (or "go through my notes"), take the notes in batches and sort each one, asking per "Understanding the user":

- **Bug** → `BUGS.md`, as in "Reporting a bug".
- **Feature/polish the user confirms they want** → `ROADMAP.md`, fleshed out with what they told you.
- **Design idea** → `docs/design.md`, with its status.
- **Idea** (not committed to, or "maybe") → stays in `NOTES.md`, rewritten with their clarifications so the meaning isn't lost.
- **Already done, or no longer wanted** → delete.

## Fixing a bug

Fix it, verify (harness, or the user checks it in the running project for anything visual), then delete it from `BUGS.md` and add a `- [area] Fixed: ...` line at the top of `CHANGELOG.md` in the same commit.

## Priorities

Nobody hand-sorts the roadmap. Priority comes from:

1. **S1 bugs**, always worth raising.
2. **Before items**: roadmap entries marked `**Before <what>:**` are foundations that should land before anything in `<what>` is built (e.g. `**Before more enemy types:**`). Mark an item this way when the user says something should come first, or when you find that later work would be costly to redo on top of the current state (propose the mark; the user confirms).
3. **The vertical slice**: while the project isn't usable end to end, work that gets it there comes before widening any one system.
4. **Cheaper now than later**: changes that break saves (while saves are disposable) or reshape core data.
5. **S2 bugs** in whatever area is being worked on.
6. Otherwise: whatever the user wants to work on.

### Flagging while working

At the start of a task, check `ROADMAP.md` for **Before** items covering the system the task builds on, and `BUGS.md` for S1/S2 bugs in the same area. If any apply, mention them in a line or two before starting. Then do what the user decides. Flag, don't block and don't reorder.

While working:
- A bug you notice but aren't fixing goes into `BUGS.md` (tell the user).
- A feature idea that comes up in conversation goes into `NOTES.md` only if the user asks; otherwise just mention it.
- Scope creep: if a task starts pulling in a new system or widening the project, say so and let the user decide.

### "What should I work on?"

Suggest two or three options using the order above, each with one line on why. The user picks.
