// Template install and update: the files in templates/ (templates.json says how each is applied).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MODES = new Set(['seed', 'managed', 'blocks', 'merge-json']);
const toolsRe = () => /<!-- kit:begin tools[\s\S]*?<!-- kit:end tools -->/;
const blockRe = () => /<!-- kit:begin ([\w-]+)[^>]*-->\n?([\s\S]*?)<!-- kit:end \1 -->/g;

const normalize = (buf) => Buffer.from(buf.toString('binary').replace(/\r\n/g, '\n'), 'binary');
const hashBuf = (buf) => crypto.createHash('sha256').update(normalize(buf)).digest('hex').slice(0, 16);
const hashText = (text) => hashBuf(Buffer.from(text, 'utf8'));
const hashFile = (file) => fs.existsSync(file) ? hashBuf(fs.readFileSync(file)) : null;

function readJson(file) {
	return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, JSON.stringify(data, null, '\t') + '\n');
}

const fillPlaceholders = (text, vars) => text.replace(/\{\{(\w+)\}\}/g, (all, key) => (key in vars ? vars[key] : all));

function blocksOf(text) {
	const out = new Map();
	for (const m of text.matchAll(blockRe())) out.set(m[1], { whole: m[0], body: m[2] });
	return out;
}

const hasBlock = (text, id) => text.includes(`<!-- kit:begin ${id} -->`) || text.includes(`<!-- kit:begin ${id} `);

function appendBlock(text, block) {
	return text.replace(/\s*$/, '') + '\n\n' + block + '\n';
}

function takeSet(opts) {
	return new Set(String(opts.take ?? '').split(',').map((s) => s.trim().split(path.sep).join('/')).filter(Boolean));
}

export function createTemplateEngine(deps) {
	const root = deps.root;

	const dir = path.join(root, 'templates');

	function entries() {
		return (readJson(path.join(dir, 'templates.json')).files ?? []).map((entry) => ({ ...entry, dir }));
	}

	function varsFor(project) {
		return {
			PROJECT_NAME: deps.projectName(project),
			KIT_VERSION: deps.kitVersion(),
			UPDATE_COMMAND: `${deps.commandName()} update`,
		};
	}

	function readEntry(entry, vars) {
		return fillPlaceholders(fs.readFileSync(path.join(entry.dir, entry.src), 'utf8'), vars);
	}

	function hashesOf(text) {
		const blocks = {};
		for (const [id, block] of blocksOf(text)) blocks[id] = id === 'tools' ? 'generated' : hashText(block.body);
		return blocks;
	}

	function mergeJson(cur, add) {
		if (Array.isArray(cur) && Array.isArray(add)) return [...cur, ...add.filter((x) => !cur.some((y) => JSON.stringify(y) === JSON.stringify(x)))];
		if (cur && add && typeof cur === 'object' && typeof add === 'object' && !Array.isArray(cur) && !Array.isArray(add)) {
			const out = { ...cur };
			for (const [k, v] of Object.entries(add)) out[k] = k in cur ? mergeJson(cur[k], v) : v;
			return out;
		}
		return cur;
	}

	function applyOne(project, entry, lock, vars, opts) {
		const dest = path.join(project, entry.dest ?? entry.src);
		const rel = entry.dest ?? entry.src;
		const kitText = readEntry(entry, vars);
		const exists = fs.existsSync(dest);
		const report = { file: rel, action: 'unchanged', conflicts: [] };
		if (!exists && lock.templates[rel] && !entry.always) return report;
		const write = (text) => {
			if (opts.dryRun) return;
			fs.mkdirSync(path.dirname(dest), { recursive: true });
			fs.writeFileSync(dest, text);
		};
		if (entry.mode === 'seed') {
			if (!exists) {
				write(kitText);
				report.action = 'created';
				if (!opts.dryRun) lock.templates[rel] = { seeded: true };
			}
			return report;
		}
		if (entry.mode === 'merge-json') {
			const kitJson = JSON.parse(kitText);
			const cur = exists ? readJson(dest) : {};
			const merged = mergeJson(cur, kitJson);
			if (!exists || JSON.stringify(merged) !== JSON.stringify(cur)) {
				if (!opts.dryRun) writeJson(dest, merged);
				report.action = exists ? 'merged' : 'created';
			}
			if (!opts.dryRun) lock.templates[rel] = { merged: true };
			return report;
		}
		if (entry.mode === 'managed') {
			const kitHash = hashText(kitText);
			const recorded = lock.templates[rel];
			if (!exists) {
				write(kitText);
				report.action = 'created';
			} else {
				const cur = hashFile(dest);
				if (cur !== kitHash) {
					if ((recorded && cur === recorded.hash) || opts.take.has(rel)) { write(kitText); report.action = 'updated'; }
					else { report.action = 'conflict'; report.conflicts.push(rel); }
				}
			}
			if (report.action !== 'conflict' && !opts.dryRun) lock.templates[rel] = { hash: kitHash };
			return report;
		}
		throw new Error(`templates.json: unknown mode "${entry.mode}" for ${entry.src}`);
	}

	// AGENTS.md: each kit:begin/kit:end section is updated on its own. A section edited locally is reported, not
	// overwritten; a section deleted after install stays deleted; a new section in the kit is appended.
	function applyBlocks(project, entry, lock, vars, opts) {
		const rel = entry.dest ?? entry.src;
		const dest = path.join(project, rel);
		const kitText = readEntry(entry, vars);
		const blocks = blocksOf(kitText);
		const exists = fs.existsSync(dest);
		const report = { file: rel, action: 'unchanged', conflicts: [] };
		if (!exists && lock.templates[rel] && !entry.always) return report;
		const write = (text) => {
			if (opts.dryRun) return;
			fs.mkdirSync(path.dirname(dest), { recursive: true });
			fs.writeFileSync(dest, text.endsWith('\n') ? text : text + '\n');
		};
		if (!exists) {
			let text = kitText;
			if (blocks.has('tools')) text = text.replace(toolsRe(), () => deps.toolsBlock(lock));
			write(text);
			report.action = 'created';
			if (!opts.dryRun) lock.templates[rel] = { blocks: hashesOf(text) };
			return report;
		}
		let text = fs.readFileSync(dest, 'utf8').replace(/\r\n/g, '\n');
		const original = text;
		const recorded = lock.templates[rel]?.blocks ?? {};
		const next = { ...recorded };
		const curBlocks = blocksOf(text);
		for (const [id, block] of blocks) {
			if (id === 'tools') continue;
			const kitHash = hashText(block.body);
			const cur = curBlocks.get(id);
			if (!cur) {
				if (hasBlock(text, id) || id in recorded) continue; // unparseable markers, or deleted on purpose
				text = appendBlock(text, block.whole);
				next[id] = kitHash;
				continue;
			}
			const curHash = hashText(cur.body);
			if (curHash === kitHash) { next[id] = kitHash; continue; }
			const safe = (recorded[id] && curHash === recorded[id]) || opts.take.has(rel) || opts.take.has(`${rel}#${id}`);
			if (!safe) {
				report.conflicts.push(`${rel} section "${id}"`);
				continue;
			}
			text = text.replace(cur.whole, () => block.whole);
			next[id] = kitHash;
		}
		if (blocks.has('tools')) {
			const tools = deps.toolsBlock(lock);
			if (toolsRe().test(text)) text = text.replace(toolsRe(), () => tools);
			else if (!('tools' in recorded)) text = appendBlock(text, tools);
			next.tools = 'generated';
		}
		if (text !== original) { write(text); report.action = 'updated'; }
		if (report.conflicts.length) report.action = report.action === 'updated' ? 'updated (with conflicts)' : 'conflict';
		if (!opts.dryRun) lock.templates[rel] = { blocks: next };
		return report;
	}

	function applyTemplates(project, lock, opts, log) {
		const vars = varsFor(project);
		const options = { dryRun: !!opts['dry-run'], take: takeSet(opts) };
		const conflicts = [];
		for (const entry of entries()) {
			const report = entry.mode === 'blocks'
				? applyBlocks(project, entry, lock, vars, options)
				: applyOne(project, entry, lock, vars, options);
			if (report.action !== 'unchanged') log(`  ${report.file}: ${report.action}`);
			conflicts.push(...report.conflicts);
		}
		return conflicts;
	}

	function refreshToolsBlock(project, lock, log) {
		for (const entry of entries().filter((e) => e.mode === 'blocks')) {
			const rel = entry.dest ?? entry.src;
			const file = path.join(project, rel);
			if (!fs.existsSync(file)) continue;
			const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
			if (!toolsRe().test(text)) continue;
			const next = text.replace(toolsRe(), () => deps.toolsBlock(lock));
			if (next !== text) { fs.writeFileSync(file, next); log(`  ${rel}: tools section regenerated`); }
		}
	}

	function templateText(project, rel) {
		const entry = entries().find((e) => (e.dest ?? e.src) === rel);
		if (!entry) return null;
		let text = readEntry(entry, varsFor(project));
		if (entry.mode === 'blocks' && toolsRe().test(text)) {
			try { text = text.replace(toolsRe(), () => deps.toolsBlock(deps.loadLock(project))); } catch { /* diff still shows the section text */ }
		}
		return text;
	}

	function validate(log) {
		let bad = 0;
		for (const entry of entries()) {
			if (!fs.existsSync(path.join(dir, entry.src))) { bad++; log(`templates: ${entry.src} is listed but missing`); }
			if (!MODES.has(entry.mode)) { bad++; log(`templates: ${entry.src} has unknown mode ${entry.mode}`); }
		}
		return bad;
	}

	return { applyTemplates, refreshToolsBlock, templateText, validate, entries };
}
