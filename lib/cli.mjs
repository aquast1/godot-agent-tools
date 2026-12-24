// The godot-agent-tools CLI: installs tools (addons/<name>/) and templates into a Godot project, records what it put
// there in godot-agent-tools.json, and keeps both up to date without overwriting local edits. No dependencies.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createTemplateEngine } from './templates.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT_DIR = ROOT;
const KIT = readJson(path.join(ROOT, 'package.json'));
const CMD = 'godot-agent-tools';
const CORE = 'kit_core';
const LOCK = 'godot-agent-tools.json';
const HOOK_MARKER = '# godot-agent-tools hook';
const SKILL_MARKER = '<!-- installed by godot-agent-tools';
const NAME_RE = /^[a-z][a-z0-9_]*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;

// ---------------------------------------------------------------------------------------------------------------
// Small helpers

class KitError extends Error {}
const fail = (msg) => { throw new KitError(msg); };

function readJson(file) {
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch (e) {
		fail(`can't read ${file}: ${e.message}`);
	}
}

function writeJson(file, data) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, JSON.stringify(data, null, '\t') + '\n');
}

const toPosix = (p) => p.split(path.sep).join('/');
// Hashes ignore line endings, so a checkout with autocrlf doesn't look locally modified
const normalize = (buf) => Buffer.from(buf.toString('binary').replace(/\r\n/g, '\n'), 'binary');
const hashBuf = (buf) => crypto.createHash('sha256').update(normalize(buf)).digest('hex').slice(0, 16);
const hashFile = (file) => fs.existsSync(file) ? hashBuf(fs.readFileSync(file)) : null;
const hashText = (text) => hashBuf(Buffer.from(text, 'utf8'));

function walk(dir, base = dir) {
	const out = [];
	if (!fs.existsSync(dir)) return out;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === '.git' || entry.name === '.godot') continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) out.push(...walk(full, base));
		else out.push(toPosix(path.relative(base, full)));
	}
	return out.sort();
}

function removeEmptyDirs(dir) {
	if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return;
	for (const entry of fs.readdirSync(dir)) removeEmptyDirs(path.join(dir, entry));
	if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}

function parseVersion(v) {
	if (!SEMVER_RE.test(v)) fail(`not a version (want x.y.z): ${v}`);
	return v.split('.').map(Number);
}

function compareVersions(a, b) {
	const [x, y] = [parseVersion(a), parseVersion(b)];
	for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
	return 0;
}

// "^1.2.0" (or a bare "1.2.0"): at least that version, same major (same minor while major is 0). ">=1.2.0": at
// least that version. "*": anything.
function satisfies(version, range) {
	if (range === '*' || range === '') return true;
	if (range.startsWith('>=')) return compareVersions(version, range.slice(2)) >= 0;
	const min = range.replace(/^\^/, '');
	if (compareVersions(version, min) < 0) return false;
	const [v, m] = [parseVersion(version), parseVersion(min)];
	return m[0] === 0 ? v[0] === 0 && v[1] === m[1] : v[0] === m[0];
}

function validRange(range) {
	return range === '*' || SEMVER_RE.test(range.replace(/^(\^|>=)/, ''));
}

// ---------------------------------------------------------------------------------------------------------------
// Arguments

function parseArgs(argv) {
	const opts = { _: [] };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a.startsWith('--')) {
			const eq = a.indexOf('=');
			if (eq > 0) opts[a.slice(2, eq)] = a.slice(eq + 1);
			else if (i + 1 < argv.length && !argv[i + 1].startsWith('--') && VALUE_FLAGS.has(a.slice(2))) opts[a.slice(2)] = argv[++i];
			else opts[a.slice(2)] = true;
		} else {
			opts._.push(a);
		}
	}
	return opts;
}

const VALUE_FLAGS = new Set(['project', 'name', 'godot', 'renderer', 'description', 'depends', 'tools', 'version', 'take', 'dir']);

// ---------------------------------------------------------------------------------------------------------------
// The kit: tools and their manifests

function toolSource(name) {
	return name === CORE ? path.join(KIT_DIR, 'core') : path.join(KIT_DIR, 'tools', name);
}

function availableTools() {
	const names = [CORE];
	const dir = path.join(KIT_DIR, 'tools');
	if (fs.existsSync(dir)) {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			if (entry.isDirectory() && fs.existsSync(path.join(dir, entry.name, 'tool.json'))) names.push(entry.name);
		}
	}
	return names.sort((a, b) => (a === CORE ? -1 : b === CORE ? 1 : a.localeCompare(b)));
}

function manifest(name) {
	const file = path.join(toolSource(name), 'tool.json');
	if (!fs.existsSync(file)) fail(`no tool named "${name}" in the kit (have: ${availableTools().join(', ')})`);
	return readJson(file);
}

// Problems with one manifest, as strings; empty when it follows the convention (README.md, "tool.json")
function manifestProblems(name, m) {
	const p = [];
	if (m.name !== name) p.push(`name "${m.name}" doesn't match its folder "${name}"`);
	if (!NAME_RE.test(m.name ?? '')) p.push('name must be snake_case (a-z, 0-9, _), starting with a letter');
	if (!SEMVER_RE.test(m.version ?? '')) p.push('version must be x.y.z');
	if (typeof m.description !== 'string' || !m.description.trim()) p.push('description is required');
	const notes = m.ai_usage;
	if (!(typeof notes === 'string' ? notes.trim() : Array.isArray(notes) && notes.length && notes.every((n) => typeof n === 'string')))
		p.push('ai_usage is required: a string or a list of strings telling an agent when and how to use the tool');
	const deps = m.dependencies ?? {};
	if (typeof deps !== 'object' || Array.isArray(deps)) p.push('dependencies must be an object of name: version range');
	else for (const [dep, range] of Object.entries(deps)) {
		if (!validRange(String(range))) p.push(`dependency ${dep}: bad range "${range}" (use ^x.y.z, >=x.y.z or *)`);
		if (!availableTools().includes(dep)) p.push(`dependency ${dep} isn't in the kit`);
		else if (!satisfies(manifest(dep).version, String(range))) p.push(`dependency ${dep} ${range} isn't met by the kit's ${manifest(dep).version}`);
	}
	if (m.platforms && !(Array.isArray(m.platforms) && m.platforms.every((x) => ['windows', 'macos', 'linux'].includes(x))))
		p.push('platforms must be a list of windows, macos, linux');
	for (const [hook, script] of Object.entries(m.git_hooks ?? {})) {
		if (!fs.existsSync(path.join(toolSource(name), script))) p.push(`git hook ${hook}: ${script} doesn't exist in the tool`);
	}
	for (const [src] of Object.entries(m.project_files ?? {})) {
		if (!fs.existsSync(path.join(toolSource(name), src))) p.push(`project file ${src} doesn't exist in the tool`);
	}
	const checks = m.precommit_checks ?? [];
	if (!Array.isArray(checks)) p.push('precommit_checks must be a list of { name, when, args }');
	else checks.forEach((c, i) => {
		const ok = c && typeof c.name === 'string' && c.name.trim() && Array.isArray(c.args) && c.args.every((a) => typeof a === 'string')
			&& (c.when === undefined || typeof c.when === 'string');
		if (!ok) p.push(`precommit_checks[${i}] needs a name, an args list of strings and optionally a when regex`);
		else for (const a of c.args) {
			const script = a.match(/^res:\/\/addons\/([^/]+)\/(.+)$/);
			if (script && script[1] === name && !fs.existsSync(path.join(toolSource(name), script[2])))
				p.push(`precommit_checks[${i}] runs ${a}, which doesn't exist in the tool`);
		}
	});
	const plugin = path.join(toolSource(name), 'plugin.cfg');
	if (fs.existsSync(plugin)) {
		const cfg = fs.readFileSync(plugin, 'utf8');
		const v = cfg.match(/^version="([^"]*)"/m);
		if (!v || v[1] !== m.version) p.push(`plugin.cfg version "${v?.[1]}" doesn't match tool.json "${m.version}"`);
	}
	return p;
}

function dependencyCycle(start) {
	const seen = new Set();
	const visit = (name, trail) => {
		if (trail.includes(name)) return [...trail, name];
		if (seen.has(name)) return null;
		seen.add(name);
		for (const dep of Object.keys(manifest(name).dependencies ?? {})) {
			if (!availableTools().includes(dep)) continue;
			const cycle = visit(dep, [...trail, name]);
			if (cycle) return cycle;
		}
		return null;
	};
	return visit(start, []);
}

// Where a tool goes in a project; every file it ships is the kit's (owned), everything else in the folder is the
// project's (Godot's .uid/.import sidecars, or files someone added)
const installDir = (project, name) => path.join(project, 'addons', name);

// ---------------------------------------------------------------------------------------------------------------
// The project

function projectDir(opts) {
	return path.resolve(opts.project ?? process.cwd());
}

function loadLock(project, { required = true } = {}) {
	const file = path.join(project, LOCK);
	if (!fs.existsSync(file)) {
		if (required) fail(`${project} has no ${LOCK}: set it up with \`${CMD} init\` first`);
		return { version: KIT.version, tools: {}, templates: {}, fresh: true };
	}
	const lock = readJson(file);
	lock.version ??= KIT.version;
	lock.tools ??= {};
	lock.templates ??= {};
	return lock;
}

function saveLock(project, lock) {
	const tools = Object.fromEntries(Object.entries(lock.tools ?? {}).sort(([a], [b]) => a.localeCompare(b)));
	const dest = path.join(project, LOCK);
	const tmp = dest + '.' + process.pid + '.tmp';
	writeJson(tmp, { version: lock.version ?? KIT.version, tools, templates: lock.templates ?? {} });
	fs.renameSync(tmp, dest);
}

function readProjectGodot(project) {
	const file = path.join(project, 'project.godot');
	return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

function projectName(project) {
	const text = readProjectGodot(project);
	const m = text?.match(/^config\/name="([^"]*)"/m);
	return m ? m[1] : path.basename(project);
}

// Adds or removes a plugin in [editor_plugins] enabled=PackedStringArray(...). The editor rewrites project.godot
// when it saves, so this is only safe while the project is closed (kit_core enables tools itself in the editor).
function setPluginEnabled(project, name, enabled) {
	const file = path.join(project, 'project.godot');
	let text = readProjectGodot(project);
	if (text === null) return false;
	const entry = `res://addons/${name}/plugin.cfg`;
	const lineRe = /^enabled=PackedStringArray\(([^)]*)\)$/m;
	const section = /^\[editor_plugins\]\s*$/m;
	if (section.test(text) && lineRe.test(text.slice(text.search(section)))) {
		const start = text.search(section);
		const head = text.slice(0, start);
		let tail = text.slice(start);
		tail = tail.replace(lineRe, (_, list) => {
			let items = [...list.matchAll(/"([^"]*)"/g)].map((x) => x[1]).filter((x) => x !== entry);
			if (enabled) items.push(entry);
			items = [...new Set(items)].sort();
			return `enabled=PackedStringArray(${items.map((x) => `"${x}"`).join(', ')})`;
		});
		text = head + tail;
	} else if (enabled) {
		text = text.replace(/\s*$/, '') + `\n\n[editor_plugins]\n\nenabled=PackedStringArray("${entry}")\n`;
	} else {
		return false;
	}
	fs.writeFileSync(file, text);
	return true;
}

// Drops [autoload] entries whose script is in addons/<name>/ (by res:// path, or by a uid one of its .uid sidecars
// holds), which a tool's plugin added: removing the tool disables the plugin by text, so its _disable_plugin never runs.
// Call before the tool's files are deleted. Returns the autoload names removed.
function removeAutoloads(project, name) {
	const text = readProjectGodot(project);
	if (text === null) return [];
	const dest = installDir(project, name);
	const uids = new Set(fs.existsSync(dest) ? walk(dest).filter((rel) => rel.endsWith('.uid')).map((rel) => fs.readFileSync(path.join(dest, rel), 'utf8').trim()) : []);
	const prefix = `res://addons/${name}/`;
	const removed = [];
	let section = '';
	const lines = text.split('\n').filter((line) => {
		const header = line.match(/^\[([^\]]+)\]\s*$/);
		if (header) section = header[1];
		const entry = section === 'autoload' && line.match(/^([A-Za-z0-9_]+)="\*?([^"]*)"/);
		if (entry && (entry[2].startsWith(prefix) || uids.has(entry[2]))) { removed.push(entry[1]); return false; }
		return true;
	});
	if (removed.length) fs.writeFileSync(path.join(project, 'project.godot'), lines.join('\n'));
	return removed;
}

function gitDir(project) {
	const dotGit = path.join(project, '.git');
	if (!fs.existsSync(dotGit)) return null;
	if (fs.statSync(dotGit).isDirectory()) return dotGit;
	const m = fs.readFileSync(dotGit, 'utf8').match(/^gitdir:\s*(.+)$/m); // worktree or submodule
	return m ? path.resolve(project, m[1].trim()) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Finding Godot

function godotCandidates() {
	const found = [];
	const add = (p) => { if (p && fs.existsSync(p) && !found.includes(p)) found.push(p); };
	const scan = (dir, re, depth = 2) => {
		if (!fs.existsSync(dir) || depth < 0) return;
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) scan(full, re, depth - 1);
			else if (re.test(entry.name)) add(full);
		}
	};
	if (process.platform === 'win32') {
		const exe = /^godot.*\.exe$/i;
		for (const root of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')]) {
			if (root) scan(path.join(root, 'Godot'), exe);
		}
		scan(path.join(process.env['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)', 'Steam/steamapps/common/Godot Engine'), exe, 0);
		scan(path.join(os.homedir(), 'scoop/apps/godot'), exe, 2);
	} else if (process.platform === 'darwin') {
		scan('/Applications', /^Godot$/, 3);
	}
	for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
		for (const n of ['godot-mono', 'godot', 'godot4', 'godot-mono.exe', 'godot.exe', 'godot4.exe']) add(path.join(dir, n));
	}
	// Flathub's Godot: the exported launcher runs `flatpak run`, passing arguments, working directory and exit code
	// through, so it works as GODOT like any other executable. User installation first, as flatpak itself prefers it.
	if (process.platform === 'linux') {
		for (const root of [path.join(os.homedir(), '.local/share/flatpak'), '/var/lib/flatpak'])
			add(path.join(root, 'exports/bin/org.godotengine.Godot'));
	}
	// The console build on Windows prints to the terminal and waits for exit, which is what the tools and agents need
	const score = (p) => {
		const v = (path.basename(p).match(/v(\d+)\.(\d+)(?:\.(\d+))?/) ?? []).slice(1).map((x) => Number(x ?? 0));
		return [/console/i.test(p) ? 1 : 0, ...(v.length ? v : [0, 0, 0])];
	};
	return found.sort((a, b) => {
		const [x, y] = [score(a), score(b)];
		for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
		return 0;
	});
}

function isMono(editor) {
	return typeof editor === 'string' && /mono/i.test(editor);
}

// A C# project cannot load on a standard build. An explicit --godot still wins. Otherwise a mono
// editor on PATH beats a GODOT or kit-editor that is not mono.
function findGodot(project, opts) {
	if (opts.godot) return path.resolve(opts.godot);
	const fromEnv = process.env.GODOT && fs.existsSync(process.env.GODOT) ? process.env.GODOT : null;
	const editorFile = project && path.join(project, '.godot', 'kit-editor');
	let saved = null;
	if (editorFile && fs.existsSync(editorFile)) {
		const text = fs.readFileSync(editorFile, 'utf8').trim();
		if (text && fs.existsSync(text)) saved = text;
	}
	const preferMono = project && fs.existsSync(project) && fs.readdirSync(project).some((f) => f.endsWith('.csproj'));
	const all = godotCandidates();
	if (preferMono) return [fromEnv, saved, ...all].find(isMono) || fromEnv || saved || all[0] || null;
	return fromEnv || saved || all[0] || null;
}

function godotVersion(godot) {
	try {
		const out = execFileSync(godot, ['--version'], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'] });
		const m = out.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
		return m ? { major: +m[1], minor: +m[2], patch: +(m[3] ?? 0), text: out.trim() } : null;
	} catch {
		return null;
	}
}

// ---------------------------------------------------------------------------------------------------------------
// Installing, updating and removing tools

// Copies a tool's files into the project. Refuses (returns the conflicts) when a file the kit owns was changed
// locally, unless force. Returns { conflicts, written, removed }.
function syncTool(project, name, lock, { force = false, dryRun = false } = {}) {
	const src = toolSource(name);
	const dest = installDir(project, name);
	const files = walk(src);
	const before = lock.tools[name]?.files ?? {};
	const conflicts = [];
	for (const [rel, recorded] of Object.entries(before)) {
		const now = hashFile(path.join(dest, rel));
		if (now !== null && now !== recorded) conflicts.push(rel);
	}
	// A file the kit didn't install but now ships: keep Godot's own .uid sidecar, refuse to overwrite anything else
	const adopted = {};
	for (const rel of files) {
		if (rel in before) continue;
		const target = path.join(dest, rel);
		if (!fs.existsSync(target)) continue;
		if (hashFile(target) === hashFile(path.join(src, rel))) continue;
		if (rel.endsWith('.uid')) adopted[rel] = hashFile(target);
		else conflicts.push(rel);
	}
	if (conflicts.length && !force) return { conflicts, written: [], removed: [] };
	const written = [];
	const removed = [];
	const record = {};
	for (const rel of files) {
		if (rel in adopted) {
			record[rel] = adopted[rel];
			continue;
		}
		const from = path.join(src, rel);
		const to = path.join(dest, rel);
		const data = fs.readFileSync(from);
		record[rel] = hashBuf(data);
		if (hashFile(to) === record[rel]) continue;
		written.push(rel);
		if (!dryRun) {
			fs.mkdirSync(path.dirname(to), { recursive: true });
			fs.writeFileSync(to, data);
		}
	}
	for (const rel of Object.keys(before)) {
		if (files.includes(rel)) continue;
		const target = path.join(dest, rel);
		if (!fs.existsSync(target)) continue;
		removed.push(rel);
		if (!dryRun) {
			fs.rmSync(target);
			// Godot's sidecar for a script the kit no longer ships
			if (fs.existsSync(target + '.uid')) fs.rmSync(target + '.uid');
		}
	}
	if (!dryRun) {
		removeEmptyDirs(dest);
		lock.tools[name] = { version: manifest(name).version, files: record };
	}
	// Forced: the local edits were overwritten, so they're no longer conflicts
	return { conflicts: [], overwritten: conflicts, written, removed };
}

// Every tool to install for the given names, dependencies first. Fails on a dependency the kit can't meet.
function resolveInstallOrder(names, lock) {
	const order = [];
	const visit = (name, trail) => {
		if (order.includes(name)) return;
		if (trail.includes(name)) fail(`dependency cycle: ${[...trail, name].join(' -> ')}`);
		const m = manifest(name);
		for (const [dep, range] of Object.entries(m.dependencies ?? {})) {
			const have = manifest(dep).version;
			if (!satisfies(have, range)) fail(`${name} needs ${dep} ${range}, but the kit has ${have}`);
			const installed = lock.tools[dep]?.version;
			if (installed && satisfies(installed, range)) continue;
			visit(dep, [...trail, name]);
		}
		order.push(name);
	};
	for (const n of names) visit(n, []);
	return order;
}

function installedDependents(lock, name) {
	return Object.keys(lock.tools).filter((t) => t !== name && Object.keys(manifest(t).dependencies ?? {}).includes(name));
}

function platformName() {
	return { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform] ?? process.platform;
}

function installHooks(project, name, opts, log) {
	const m = manifest(name);
	const hooks = Object.entries(m.git_hooks ?? {});
	if (!hooks.length) return;
	const git = gitDir(project);
	if (!git) {
		log(`  ${name}: not a git repository yet, so its git hooks (${hooks.map(([h]) => h).join(', ')}) aren't installed; run \`${CMD} hooks\` after \`git init\``);
		return;
	}
	const godot = findGodot(project, opts);
	for (const [hook, script] of hooks) {
		const file = path.join(git, 'hooks', hook);
		if (fs.existsSync(file) && !fs.readFileSync(file, 'utf8').includes(HOOK_MARKER)) {
			log(`  ${name}: .git/hooks/${hook} already exists and isn't the kit's; not replaced. To chain them, call addons/${name}/${script} from it.`);
			continue;
		}
		const body = [
			'#!/bin/sh',
			`${HOOK_MARKER} (${name}). Installed per checkout by \`${CMD} hooks\`; the check itself is addons/${name}/${script}.`,
			`GODOT="\${GODOT:-${godot ? toPosix(godot) : 'godot'}}"`,
			'export GODOT',
			`exec sh "addons/${name}/${script}" "$@"`,
			'',
		].join('\n');
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, body, { mode: 0o755 });
		log(`  ${name}: installed .git/hooks/${hook}`);
	}
}

function removeHooks(project, name, log) {
	const git = gitDir(project);
	if (!git) return;
	for (const hook of Object.keys(manifest(name).git_hooks ?? {})) {
		const file = path.join(git, 'hooks', hook);
		if (fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(`${HOOK_MARKER} (${name})`)) {
			fs.rmSync(file);
			log(`  ${name}: removed .git/hooks/${hook}`);
		}
	}
}

// Files a tool seeds into the project (config it reads); the project owns them, so they're never overwritten
function seedProjectFiles(project, name, log) {
	for (const [src, dest] of Object.entries(manifest(name).project_files ?? {})) {
		const to = path.join(project, dest);
		if (fs.existsSync(to)) continue;
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.copyFileSync(path.join(toolSource(name), src), to);
		log(`  ${name}: created ${dest} (the project's to edit)`);
	}
}

function addTools(project, names, lock, opts, log) {
	for (const n of names) manifest(n); // fails early on unknown names
	const order = resolveInstallOrder(names, lock);
	const results = [];
	for (const name of order) {
		const m = manifest(name);
		if (m.platforms && !m.platforms.includes(platformName()))
			log(`  note: ${name} is for ${m.platforms.join('/')} only`);
		const had = lock.tools[name]?.version;
		const r = syncTool(project, name, lock, { force: opts.force });
		if (r.conflicts.length) {
			log(`  ${name}: NOT installed: files changed locally (${r.conflicts.join(', ')}). Rerun with --force to overwrite them.`);
			results.push({ name, ok: false });
			continue;
		}
		log(`  ${name} ${m.version}: ${had ? (had === m.version ? 'reinstalled' : `updated from ${had}`) : 'installed'}${names.includes(name) ? '' : ' (dependency)'}`);
		seedProjectFiles(project, name, log);
		installHooks(project, name, opts, log);
		results.push({ name, ok: true });
	}
	return results;
}

// ---------------------------------------------------------------------------------------------------------------
// Templates

function godotLayout() {
	return readJson(path.join(ROOT, 'templates', 'templates.json')).layout ?? null;
}

function engine() {
	return createTemplateEngine({
		root: ROOT,
		commandName: () => CMD,
		projectName,
		kitVersion: () => KIT.version,
		toolsBlock,
		loadLock: (project) => loadLock(project, { required: false }),
	});
}

// The generated "tools" block in AGENTS.md: one line per installed tool (version, description, and a pointer to its
// tool.json), so the full ai_usage notes load only when an agent is about to use that tool
function toolsBlock(lock) {
	const lines = [
		'<!-- kit:begin tools (generated by godot-agent-tools from each tool\'s tool.json; change the tool in godot-agent-tools, not this block) -->',
		'## Agent tools',
		'',
		`Installed by godot-agent-tools (\`${LOCK}\` lists them). Each lives in \`addons/<name>/\`, which godot-agent-tools owns: a local edit there makes the next update stop and ask. Manage them with \`${CMD} add|remove|update|status\` (or the /gat-add, /gat-remove and /gat-update skills).`,
		'',
	];
	for (const name of Object.keys(lock.tools).sort((a, b) => (a === CORE ? -1 : b === CORE ? 1 : a.localeCompare(b)))) {
		const m = manifest(name);
		const description = m.description.trim().replace(/\s+/g, ' ');
		lines.push(`- **${name}** ${lock.tools[name].version}: ${description} Before using it, read \`ai_usage\` in \`addons/${name}/tool.json\`.`);
	}
	lines.push('', '<!-- kit:end tools -->');
	return lines.join('\n');
}

function applyTemplates(project, lock, opts, log) {
	return engine().applyTemplates(project, lock, opts, log);
}

function refreshToolsBlock(project, lock, log) {
	engine().refreshToolsBlock(project, lock, log);
}

// The project layout (templates.json "layout"): creates missing folders, each with a .gitkeep while it's empty,
// and adds FileSystem dock colours to project.godot for folders that have none. Never removes or recolours.
// Like setPluginEnabled, the project.godot edit is only safe while the project is closed in the editor.
function applyLayout(project, log, { dryRun = false } = {}) {
	const layout = godotLayout();
	if (!layout) return;
	for (const rel of layout.folders ?? []) {
		const dir = path.join(project, rel);
		if (fs.existsSync(dir)) continue;
		if (!dryRun) {
			fs.mkdirSync(dir, { recursive: true });
			fs.writeFileSync(path.join(dir, '.gitkeep'), '');
		}
		log(`  ${rel}/: created`);
	}
	const file = path.join(project, 'project.godot');
	let text = readProjectGodot(project);
	if (text === null) return;
	const keyRe = /^folder_colors=\{([\s\S]*?)^\}/m;
	const section = /^\[file_customization\]\s*$/m;
	const cur = {};
	const at = text.search(section);
	const m = at >= 0 ? text.slice(at).match(keyRe) : null;
	if (m) for (const [, k, v] of m[1].matchAll(/"([^"]+)"\s*:\s*"([^"]+)"/g)) cur[k] = v;
	const added = [];
	for (const [rel, color] of Object.entries(layout.colors ?? {})) {
		const key = `res://${rel}/`;
		if (key in cur) continue;
		cur[key] = color;
		added.push(`${rel} ${color}`);
	}
	if (!added.length) return;
	const entries = Object.keys(cur).sort().map((k) => `"${k}": "${cur[k]}"`);
	const block = `folder_colors={\n${entries.join(',\n')}\n}`;
	if (m) text = text.slice(0, at) + text.slice(at).replace(keyRe, () => block);
	else if (at >= 0) text = text.replace(section, (s) => `${s}\n\n${block}`);
	else text = text.replace(/\s*$/, '') + `\n\n[file_customization]\n\n${block}\n`;
	if (!dryRun) fs.writeFileSync(file, text);
	log(`  project.godot: folder colours ${added.join(', ')}`);
}

function templateText(project, rel) {
	return engine().templateText(project, rel);
}

// ---------------------------------------------------------------------------------------------------------------
// Commands

function cmdInit(opts, log) {
	const project = projectDir(opts);
	fs.mkdirSync(project, { recursive: true });
	const godot = findGodot(project, opts);
	if (!readProjectGodot(project)) {
		const version = godot ? godotVersion(godot) : null;
		const feature = version ? `${version.major}.${version.minor}` : KIT.godot;
		const renderer = { forward_plus: 'Forward Plus', mobile: 'Mobile', compatibility: 'GL Compatibility' }[opts.renderer ?? 'forward_plus'];
		if (!renderer) fail('--renderer must be forward_plus, mobile or compatibility');
		const name = opts.name ?? path.basename(project);
		const lines = [
			'; Engine configuration file.',
			"; It's best edited using the editor UI and not directly,",
			'; since the parameters that go here are not all obvious.',
			';',
			'; Format:',
			';   [section] ; section goes between []',
			';   param=value ; assign values to parameters',
			'',
			'config_version=5',
			'',
			'[application]',
			'',
			`config/name="${name.replace(/"/g, '\\"')}"`,
			`config/features=PackedStringArray("${feature}", "${renderer}")`,
			'',
		];
		if (opts.renderer && opts.renderer !== 'forward_plus') {
			const method = opts.renderer === 'mobile' ? 'mobile' : 'gl_compatibility';
			lines.push('[rendering]', '', `renderer/rendering_method="${method}"`, `renderer/rendering_method.mobile="${method}"`, '');
		}
		fs.writeFileSync(path.join(project, 'project.godot'), lines.join('\n'));
		log(`created project.godot ("${name}", Godot ${feature}, ${renderer})`);
	}
	const lock = loadLock(project, { required: false });
	const fresh = !!lock.fresh;
	delete lock.fresh;
	lock.version = KIT.version;
	log(fresh
		? `installing ${CMD} ${KIT.version} into ${project}`
		: `${CMD} is already set up in ${project}; refreshing`);
	if (!opts['no-git']) initGit(project, log); // before the tools, so their git hooks install
	addTools(project, [CORE, ...initTools(opts, lock, fresh)], lock, opts, log);
	setPluginEnabled(project, CORE, true);
	if (!opts['no-layout']) applyLayout(project, log);
	const conflicts = applyTemplates(project, lock, opts, log);
	setGodotEnv(project, godot, opts, log);
	saveLock(project, lock);
	reportConflicts(conflicts, log);
	const imported = opts['no-import'] ? true : importProject(project, godot, log);
	if (!imported) process.exitCode = 1;
	log(imported
		? 'done. Open the project in Godot: kit_core is enabled, and Project > Tools > Agent Tools... lists what is installed.'
		: 'set up, but the first import reported problems (above): fix them, then open the project in Godot.');
}

// --tools a,b | all | none. Left out: every tool for this platform on a fresh setup, nothing more on a refresh.
function initTools(opts, lock, fresh) {
	const forPlatform = (n) => !manifest(n).platforms || manifest(n).platforms.includes(platformName());
	const spec = opts.tools === undefined ? (fresh ? 'all' : 'none') : String(opts.tools).trim();
	if (spec === 'all') return availableTools().filter((n) => n !== CORE && forPlatform(n));
	if (spec === 'none' || spec === '' || spec === 'true') return [];
	return spec.split(',').map((s) => s.trim()).filter(Boolean);
}

const spawn = (cmd, args, cwd) => spawnSync(cmd, args, { cwd, encoding: 'utf8' });

// git init -b main (and Git LFS for the .gitattributes rules) unless the folder is already inside a repository
function initGit(project, log) {
	const inside = spawn('git', ['rev-parse', '--is-inside-work-tree'], project);
	if (inside.error) { log(`  git not found: skipped git init (rerun \`${CMD} init\` once git is installed, or pass --no-git)`); return; }
	if (inside.status === 0) return;
	if (spawn('git', ['init', '-b', 'main'], project).status !== 0) { log('  git init failed; carrying on without it'); return; }
	log('  git: initialized a repository on main');
	const lfs = spawn('git', ['lfs', 'install', '--local'], project);
	log(lfs.status === 0 ? '  git: Git LFS enabled' : '  git: Git LFS is not installed; the LFS rules in .gitattributes need it (https://git-lfs.com)');
}

// Imports the project once headless, so Godot generates .godot/ and the uid sidecars and the plugins load.
// Returns false when the output shows errors or kit_core didn't report in.
function importProject(project, godot, log) {
	if (!godot) { log('  skipped the first import: Godot not found (see above)'); return true; }
	log(`  importing the project with ${toPosix(godot)} (headless)...`);
	const r = spawnSync(godot, ['--headless', '--path', project, '--editor', '--quit'], { encoding: 'utf8', timeout: 600000 });
	if (r.error) { log(`  import failed to run: ${r.error.message}`); return false; }
	const lines = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.split(/\r?\n/);
	const errors = lines.filter((l) => /^\s*(SCRIPT )?ERROR/.test(l));
	const summary = lines.find((l) => l.includes('godot-agent-tools:'));
	for (const l of errors) log(`  ${l.trim()}`);
	if (summary) log(`  ${summary.replace(/\x1b\[[0-9;]*m|\[\/?color[^\]]*\]/g, '').trim()}`);
	else log('  kit_core printed no "godot-agent-tools:" summary, so the plugin may not have loaded');
	return !errors.length && !!summary;
}

function setGodotEnv(project, godot, opts, log) {
	if (!godot) return log('  Godot not found. Set GODOT or rerun with --godot <path>.');
	const file = path.join(project, '.godot', 'kit-editor');
	const value = toPosix(godot) + '\n';
	const saved = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
	if (saved === value || (!opts.godot && saved && fs.existsSync(saved.trim()))) return;
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, value);
	log('  .godot/kit-editor = ' + toPosix(godot));
}

function cmdLayout(opts, log) {
	const project = projectDir(opts);
	loadLock(project);
	applyLayout(project, log, { dryRun: opts['dry-run'] });
	log(opts['dry-run'] ? 'dry run: nothing written' : 'done. With the editor open, reload the project (Project > Reload Current Project) to see the colours.');
}

function cmdAdd(opts, log) {
	const project = projectDir(opts);
	const names = opts._;
	if (!names.length) fail(`usage: ${CMD} add <tool> [<tool>...]`);
	const lock = loadLock(project);
	const results = addTools(project, names, lock, opts, log);
	refreshToolsBlock(project, lock, log);
	saveLock(project, lock);
	if (results.some((r) => !r.ok)) process.exitCode = 1;
	if (results.some((r) => r.ok && fs.existsSync(path.join(toolSource(r.name), 'plugin.cfg'))))
		log('Plugins are enabled by kit_core the next time the editor starts (or reload the project).');
}

function cmdRemove(opts, log) {
	const project = projectDir(opts);
	const names = opts._;
	if (!names.length) fail(`usage: ${CMD} remove <tool> [<tool>...]`);
	const lock = loadLock(project);
	for (const name of names) {
		if (!lock.tools[name]) fail(`${name} isn't installed`);
		if (name === CORE) fail(`kit_core is always installed; delete addons/kit_core and ${LOCK} by hand to drop ${CMD}`);
		const dependents = installedDependents(lock, name).filter((d) => !names.includes(d));
		if (dependents.length && !opts.force) fail(`${dependents.join(', ')} depend${dependents.length === 1 ? 's' : ''} on ${name}; remove ${dependents.length === 1 ? 'it' : 'them'} too, or use --force`);
	}
	let failed = false;
	for (const name of names) {
		const dest = installDir(project, name);
		const files = lock.tools[name].files;
		const modified = Object.entries(files).filter(([rel, h]) => { const now = hashFile(path.join(dest, rel)); return now !== null && now !== h; }).map(([rel]) => rel);
		if (modified.length && !opts.force) {
			log(`  ${name}: NOT removed: files changed locally (${modified.join(', ')}). Keep them elsewhere first, or use --force.`);
			failed = true;
			continue;
		}
		removeHooks(project, name, log);
		const autoloads = removeAutoloads(project, name);
		if (autoloads.length) log(`  ${name}: removed its autoload${autoloads.length === 1 ? '' : 's'} ${autoloads.join(', ')} from project.godot (close the editor first, or it may write ${autoloads.length === 1 ? 'it' : 'them'} back)`);
		for (const rel of Object.keys(files)) fs.rmSync(path.join(dest, rel), { force: true });
		// Godot's sidecars for the files the kit removed; anything else someone put here stays
		const leftovers = walk(dest).filter((rel) => {
			const owner = rel.replace(/\.(uid|import)$/, '');
			if (owner !== rel && !fs.existsSync(path.join(dest, owner))) { fs.rmSync(path.join(dest, rel)); return false; }
			return true;
		});
		removeEmptyDirs(dest);
		if (setPluginEnabled(project, name, false)) log(`  ${name}: disabled in project.godot (close the editor first, or it may write it back)`);
		delete lock.tools[name];
		log(`  ${name}: removed${leftovers.length ? `; left ${leftovers.length} file(s) the kit didn't install in addons/${name}/: ${leftovers.join(', ')}` : ''}`);
		const kept = Object.values(manifest(name).project_files ?? {}).filter((d) => fs.existsSync(path.join(project, d)));
		if (kept.length) log(`  ${name}: kept the project's ${kept.join(', ')} (delete if no longer wanted)`);
	}
	refreshToolsBlock(project, lock, log);
	saveLock(project, lock);
	if (failed) process.exitCode = 1;
}

function cmdUpdate(opts, log) {
	const project = projectDir(opts);
	const lock = loadLock(project);
	const dryRun = !!opts['dry-run'];
	if (opts.pull) pullKit(log);
	log(`${CMD} ${lock.version} -> ${KIT.version}${dryRun ? ' (dry run: nothing written)' : ''}`);
	const conflicts = [];
	for (const name of Object.keys(lock.tools)) {
		if (!availableTools().includes(name)) {
			log(`  ${name}: no longer in the kit; left as it is (remove with \`${CMD} remove ${name} --force\`)`);
			continue;
		}
		const installed = lock.tools[name].version;
		const latest = manifest(name).version;
		if (compareVersions(latest, installed) < 0) { log(`  ${name}: project has ${installed}, newer than the kit's ${latest}; left alone`); continue; }
		const r = syncTool(project, name, lock, { force: opts.force || takesTool(opts, name), dryRun });
		if (r.conflicts.length) {
			conflicts.push(...r.conflicts.map((f) => `addons/${name}/${f}`));
			log(`  ${name} ${installed} -> ${latest}: SKIPPED, changed locally: ${r.conflicts.join(', ')}`);
			continue;
		}
		if (!r.written.length && !r.removed.length) { if (installed !== latest && !dryRun) lock.tools[name].version = latest; continue; }
		log(`  ${name} ${installed} -> ${latest}: ${r.written.length} file(s) written${r.removed.length ? `, ${r.removed.length} removed` : ''}${r.overwritten.length ? `; local edits replaced by the kit's: ${r.overwritten.join(', ')}` : ''}`);
		if (!dryRun) {
			// A new version can bring new dependencies
			const missing = Object.keys(manifest(name).dependencies ?? {}).filter((d) => !lock.tools[d]);
			if (missing.length) addTools(project, missing, lock, opts, log);
			seedProjectFiles(project, name, log);
			installHooks(project, name, opts, log);
		}
	}
	conflicts.push(...applyTemplates(project, lock, opts, log));
	if (!dryRun) {
		setGodotEnv(project, findGodot(project, opts), opts, log);
		lock.version = KIT.version;
		saveLock(project, lock);
	}
	reportConflicts(conflicts, log);
	if (conflicts.length) process.exitCode = 3;
}

// --take a,b: take the kit's version of these despite local edits. Each is a tool name, a file under addons/<tool>/
// (takes that whole tool), a template file, or AGENTS.md#<section>
function takeSet(opts) {
	return new Set(String(opts.take ?? '').split(',').map((s) => toPosix(s.trim())).filter(Boolean));
}

function takesTool(opts, name) {
	const take = takeSet(opts);
	return take.has(name) || [...take].some((t) => t.startsWith(`addons/${name}/`));
}

function pullKit(log) {
	if (!fs.existsSync(path.join(ROOT, '.git'))) { log(`${CMD} is not a git checkout; nothing to pull`); return; }
	try {
		execFileSync('git', ['-C', ROOT, 'rev-parse', '--abbrev-ref', '@{upstream}'], { stdio: 'ignore' });
	} catch {
		log(`${CMD}: its branch has no remote to pull from; using it as it is`);
		return;
	}
	try {
		const out = execFileSync('git', ['-C', ROOT, 'pull', '--ff-only'], { encoding: 'utf8' });
		log(`${CMD}: ${out.trim()}`);
		Object.assign(KIT, readJson(path.join(ROOT, 'package.json')));
	} catch (e) {
		fail(`git pull in ${ROOT} failed: ${e.message}`);
	}
}

function reportConflicts(conflicts, log) {
	if (!conflicts.length) return;
	log('');
	log(`Changed locally, so not updated. Compare with \`${CMD} diff <file>\`; then take the kit's version with \`${CMD} update --take <file or tool or AGENTS.md#section>\` (after moving any local change you want to keep into the kit, or outside the kit's section), or delete a section to opt out of it:`);
	for (const c of conflicts) log(`  - ${c}`);
}

function cmdStatus(opts, log) {
	const project = projectDir(opts);
	const lock = loadLock(project);
	const rows = [];
	for (const [name, info] of Object.entries(lock.tools)) {
		const inKit = availableTools().includes(name) ? manifest(name).version : null;
		const dest = installDir(project, name);
		const modified = Object.entries(info.files).filter(([rel, h]) => hashFile(path.join(dest, rel)) !== h).map(([rel]) => rel);
		rows.push({ name, installed: info.version, kit: inKit, update: inKit && compareVersions(inKit, info.version) > 0, modified });
	}
	const templates = [];
	for (const entry of engine().entries()) {
		const rel = entry.dest ?? entry.src;
		if (entry.mode === 'managed') {
			const cur = hashFile(path.join(project, rel));
			const kit = hashText(templateText(project, rel));
			const rec = lock.templates[rel]?.hash;
			if (cur !== kit) templates.push({ file: rel, state: cur === null ? 'missing' : cur === rec ? 'update available' : 'changed locally' });
		}
	}
	if (opts.json) { console.log(JSON.stringify({ version: lock.version, latest: KIT.version, tools: rows, templates }, null, 2)); return; }
	log(`${CMD} ${lock.version} in ${project} (${toPosix(ROOT)} is ${KIT.version})`);
	for (const r of rows) {
		const notes = [];
		if (!r.kit) notes.push('not in the kit any more');
		if (r.update) notes.push(`update to ${r.kit}`);
		if (r.modified.length) notes.push(`changed locally: ${r.modified.join(', ')}`);
		log(`  ${r.name.padEnd(20)} ${r.installed.padEnd(8)} ${notes.join('; ') || 'up to date'}`);
	}
	for (const t of templates) log(`  ${t.file}: ${t.state}`);
}

function cmdList(opts, log) {
	const project = projectDir(opts);
	const lock = loadLock(project, { required: false });
	const rows = availableTools().map((name) => {
		const m = manifest(name);
		return { name, version: m.version, description: m.description, dependencies: m.dependencies ?? {}, platforms: m.platforms ?? null, installed: lock?.tools[name]?.version ?? null };
	});
	if (opts.json) { console.log(JSON.stringify(rows, null, 2)); return; }
	for (const r of rows) {
		const deps = Object.keys(r.dependencies);
		const state = r.installed ? `[installed ${r.installed}]` : '';
		log(`${r.name} ${r.version} ${state}`);
		log(`    ${r.description}`);
		if (deps.length) log(`    needs: ${Object.entries(r.dependencies).map(([d, v]) => `${d} ${v}`).join(', ')}`);
		if (r.platforms) log(`    platforms: ${r.platforms.join(', ')}`);
	}
}

function cmdNewTool(opts, log) {
	const name = opts._[0];
	if (!name || !NAME_RE.test(name)) fail(`usage: ${CMD} new-tool <snake_case_name> --description "..." [--depends a,b] [--plugin]`);
	if (availableTools().includes(name)) fail(`a tool named ${name} already exists`);
	const dir = toolSource(name);
	const deps = {};
	for (const d of String(opts.depends ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
		if (!availableTools().includes(d)) fail(`no tool named ${d} to depend on`);
		deps[d] = `^${manifest(d).version}`;
	}
	const m = {
		name,
		version: opts.version ?? '0.1.0',
		description: opts.description ?? 'TODO: one sentence on what this tool does.',
		dependencies: deps,
		ai_usage: ['TODO: when an agent should reach for this tool, and the exact command or API to use.'],
	};
	writeJson(path.join(dir, 'tool.json'), m);
	if (opts.plugin) {
		fs.writeFileSync(path.join(dir, 'plugin.cfg'), [
			'[plugin]', '', `name="${name}"`, `description="${m.description.replace(/"/g, '\\"')}"`, 'author="godot-agent-tools"', `version="${m.version}"`, 'script="plugin.gd"', '',
		].join('\n'));
		fs.writeFileSync(path.join(dir, 'plugin.gd'), [
			'@tool', 'extends EditorPlugin', '', `# ${m.description}`, '', 'func _enter_tree() -> void:', '\tpass', '', 'func _exit_tree() -> void:', '\tpass', '',
		].join('\n'));
	}
	log(`created ${toPosix(path.relative(KIT_DIR, dir))}/ with tool.json${opts.plugin ? ', plugin.cfg and plugin.gd' : ''}`);
	log(`Next: write the tool, fill in description and ai_usage, then \`${CMD} validate\`.`);
}

function cmdValidate(opts, log) {
	let bad = 0;
	for (const name of availableTools()) {
		const problems = manifestProblems(name, manifest(name));
		const cycle = dependencyCycle(name);
		if (cycle) problems.push(`dependency cycle: ${cycle.join(' -> ')}`);
		if (problems.length) {
			bad++;
			log(`${name}: ${problems.length} problem(s)`);
			for (const p of problems) log(`  - ${p}`);
		} else {
			log(`${name} ${manifest(name).version}: ok`);
		}
	}
	bad += engine().validate(log);
	if (bad) process.exitCode = 1;
}

function cmdHooks(opts, log) {
	const project = projectDir(opts);
	const lock = loadLock(project);
	for (const name of Object.keys(lock.tools)) if (availableTools().includes(name)) installHooks(project, name, opts, log);
}

function cmdDiff(opts, log) {
	const project = projectDir(opts);
	const rel = toPosix(opts._[0] ?? '');
	if (!rel) fail(`usage: ${CMD} diff <file in the project>, e.g. addons/script_check/check_scripts.gd or AGENTS.md`);
	let kitText;
	const m = rel.match(/^addons\/([^/]+)\/(.+)$/);
	if (m && availableTools().includes(m[1])) kitText = fs.readFileSync(path.join(toolSource(m[1]), m[2]), 'utf8');
	else kitText = templateText(project, rel);
	if (kitText === null) fail(`${rel} isn't a file the kit ships`);
	const kitFile = path.join(os.tmpdir(), `${CMD}-${process.pid}-${path.basename(rel)}`);
	fs.writeFileSync(kitFile, kitText);
	try {
		const out = execFileSync('git', ['diff', '--no-index', '--no-color', '--', path.join(project, rel), kitFile], { encoding: 'utf8' });
		log(out || 'same as the kit');
	} catch (e) {
		log((e.stdout ?? '').replaceAll(toPosix(kitFile), `kit/${rel}`)); // git diff exits 1 when they differ
	} finally {
		fs.rmSync(kitFile, { force: true });
	}
}

// Copies Godot's .uid sidecars from a project back into the kit, so every project shares one UID per kit script
// and scenes in the kit can reference scripts by UID
function cmdSyncUids(opts, log) {
	const project = projectDir(opts);
	const lock = loadLock(project);
	const names = opts._.length ? opts._ : Object.keys(lock.tools);
	let copied = 0;
	for (const name of names) {
		const dest = installDir(project, name);
		for (const rel of walk(dest).filter((f) => f.endsWith('.uid'))) {
			const owner = rel.slice(0, -4);
			const kitFile = path.join(toolSource(name), rel);
			if (!fs.existsSync(path.join(toolSource(name), owner)) || fs.existsSync(kitFile)) continue;
			fs.copyFileSync(path.join(dest, rel), kitFile);
			copied++;
			log(`  ${name}/${rel}`);
		}
	}
	log(`${copied} .uid file(s) copied into the kit`);
}

function cmdInstallSkills(opts, log) {
	const home = os.homedir();
	const targets = opts.dir ? [path.resolve(opts.dir)]
		: opts.codex ? [path.join(process.env.CODEX_HOME || path.join(home, '.codex'), 'skills')]
		: [path.join(home, '.claude', 'skills')];
	const source = path.join(ROOT, 'skills');
	for (const target of targets) {
		for (const name of fs.readdirSync(source)) {
			const from = path.join(source, name, 'SKILL.md');
			if (!fs.existsSync(from)) continue;
			const to = path.join(target, name, 'SKILL.md');
			if (fs.existsSync(to) && !fs.readFileSync(to, 'utf8').includes(SKILL_MARKER) && !opts.force) {
				log(`  ${name}: ${to} exists and isn't the kit's; skipped (--force to replace)`);
				continue;
			}
			let text = fs.readFileSync(from, 'utf8').replaceAll('{{ROOT}}', toPosix(ROOT));
			if (opts.codex) {
				text = text.replace(/^(allowed-tools|argument-hint):.*\n/gm, '')
					.replaceAll('install-skills`', 'install-skills --codex`');
			}
			fs.mkdirSync(path.dirname(to), { recursive: true });
			fs.writeFileSync(to, text);
			log(`  /${name} -> ${toPosix(to)}`);
		}
	}
}

function cmdGodot(opts, log) {
	const project = opts.project ? projectDir(opts) : null;
	const chosen = findGodot(project, opts);
	log(`chosen: ${chosen ?? '(none found)'}`);
	for (const c of godotCandidates()) log(`  ${c}`);
}

const HELP = `${CMD} ${KIT.version} (${toPosix(ROOT)})

usage: ${CMD} <command> [--project <dir>] ...   (or node ${toPosix(path.join(ROOT, 'bin', 'godot-agent-tools.mjs'))})

  init [--name N] [--renderer forward_plus|mobile|compatibility] [--tools a,b|all|none] [--godot PATH]
       [--no-git] [--no-layout] [--no-import]
                     set up the kit in a project, all in one go: project.godot if there is none, git with LFS,
                     the tools (default: all for this platform), the folder layout, templates, and a first headless import
  layout [--dry-run] create the kit's folder layout and dock colours where missing (never moves or recolours)
  add <tool>...      install tools and their dependencies
  remove <tool>...   uninstall tools (refuses if others depend on them, or files changed; --force)
  update [--dry-run] [--pull] [--take a,b] [--force]
                     bring tools and templates up to the kit's versions. --pull: git pull the kit first.
                     --take: use the kit's version of these despite local edits (tool, file, AGENTS.md#section).
                     --force: take every conflict
  status [--json]    installed tools, available updates, local changes
  list [--json]      tools in the kit
  diff <file>        a project file against the kit's version of it
  hooks              (re)install the git hooks of installed tools
  new-tool <name> --description "..." [--depends a,b] [--plugin]
                     scaffold tools/<name>/ in the kit
  validate           check every tool.json and the templates in the kit
  sync-uids [<tool>...]
                     copy Godot's .uid sidecars from a project's addons back into the kit
  install-skills [--codex | --dir D]
                     install the /gat-* skills (default ~/.claude/skills; --codex: $CODEX_HOME/skills;
                     --dir: any folder an agent reads SKILL.md skills from)
  godot              show which Godot executable the kit would use

Exit codes: 0 ok, 1 error, 3 update finished with conflicts to merge by hand.`;

const COMMANDS = {
	init: cmdInit, add: cmdAdd, remove: cmdRemove, update: cmdUpdate, status: cmdStatus, list: cmdList, diff: cmdDiff,
	hooks: cmdHooks, 'new-tool': cmdNewTool, validate: cmdValidate, 'sync-uids': cmdSyncUids, 'install-skills': cmdInstallSkills,
	godot: cmdGodot, layout: cmdLayout,
};

export function run(argv) {
	const [command, ...rest] = argv;
	const help = HELP;
	const commands = COMMANDS;
	if (!command || command === 'help' || command === '--help') { console.log(help); return; }
	const fn = commands[command];
	if (!fn) { console.error(`unknown command "${command}"\n\n${help}`); process.exitCode = 1; return; }
	try {
		fn(parseArgs(rest), (line) => console.log(line));
	} catch (e) {
		if (e instanceof KitError) { console.error(`${CMD}: ${e.message}`); process.exitCode = 1; }
		else throw e;
	}
}
