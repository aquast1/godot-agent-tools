// Template install and update: the few files in templates/ a project needs for the tools to work (templates.json
// says how each is applied). Modes: seed (copied once, then the project's) and merge-json (missing entries added,
// nothing removed). An entry with `optional` is applied only when the project opted in (lock.options[optional]).
import fs from 'node:fs';
import path from 'node:path';

const MODES = new Set(['seed', 'merge-json']);

function readJson(file) {
	return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, JSON.stringify(data, null, '\t') + '\n');
}

const fillPlaceholders = (text, vars) => text.replace(/\{\{(\w+)\}\}/g, (all, key) => (key in vars ? vars[key] : all));

function mergeJson(cur, add) {
	if (Array.isArray(cur) && Array.isArray(add)) return [...cur, ...add.filter((x) => !cur.some((y) => JSON.stringify(y) === JSON.stringify(x)))];
	if (cur && add && typeof cur === 'object' && typeof add === 'object' && !Array.isArray(cur) && !Array.isArray(add)) {
		const out = { ...cur };
		for (const [k, v] of Object.entries(add)) out[k] = k in cur ? mergeJson(cur[k], v) : v;
		return out;
	}
	return cur;
}

export function createTemplateEngine(deps) {
	const dir = path.join(deps.root, 'templates');

	function entries() {
		return readJson(path.join(dir, 'templates.json')).files ?? [];
	}

	// Entries this project gets: every non-optional one, plus the optional ones it opted into
	function activeEntries(lock) {
		return entries().filter((e) => !e.optional || lock.options?.[e.optional]);
	}

	function varsFor(project) {
		return { PROJECT_NAME: deps.projectName(project), UPDATE_COMMAND: `${deps.commandName()} update` };
	}

	function readEntry(entry, vars) {
		return fillPlaceholders(fs.readFileSync(path.join(dir, entry.src), 'utf8'), vars);
	}

	function applyOne(project, entry, lock, vars, opts) {
		const rel = entry.dest ?? entry.src;
		const dest = path.join(project, rel);
		const text = readEntry(entry, vars);
		const exists = fs.existsSync(dest);
		const report = { file: rel, action: 'unchanged' };
		// Deleted after install: the project opted out, unless it's a per-machine file to recreate
		if (!exists && lock.templates[rel] && !entry.always) return report;
		if (entry.mode === 'seed') {
			if (!exists) {
				if (!opts.dryRun) {
					fs.mkdirSync(path.dirname(dest), { recursive: true });
					fs.writeFileSync(dest, text);
					lock.templates[rel] = { seeded: true };
				}
				report.action = 'created';
			}
			return report;
		}
		if (entry.mode === 'merge-json') {
			const cur = exists ? readJson(dest) : {};
			const merged = mergeJson(cur, JSON.parse(text));
			if (!exists || JSON.stringify(merged) !== JSON.stringify(cur)) {
				if (!opts.dryRun) writeJson(dest, merged);
				report.action = exists ? 'merged' : 'created';
			}
			if (!opts.dryRun) lock.templates[rel] = { merged: true };
			return report;
		}
		throw new Error(`templates.json: unknown mode "${entry.mode}" for ${entry.src}`);
	}

	function applyTemplates(project, lock, opts, log) {
		const vars = varsFor(project);
		const options = { dryRun: !!opts['dry-run'] };
		for (const entry of activeEntries(lock)) {
			const report = applyOne(project, entry, lock, vars, options);
			if (report.action !== 'unchanged') log(`  ${report.file}: ${report.action}`);
		}
	}

	function templateText(project, rel) {
		const entry = entries().find((e) => (e.dest ?? e.src) === rel);
		return entry ? readEntry(entry, varsFor(project)) : null;
	}

	function optionNames() {
		return [...new Set(entries().map((e) => e.optional).filter(Boolean))];
	}

	function validate(log) {
		let bad = 0;
		for (const entry of entries()) {
			if (!fs.existsSync(path.join(dir, entry.src))) { bad++; log(`templates: ${entry.src} is listed but missing`); }
			if (!MODES.has(entry.mode)) { bad++; log(`templates: ${entry.src} has unknown mode ${entry.mode}`); }
		}
		return bad;
	}

	return { applyTemplates, templateText, optionNames, validate, entries };
}
