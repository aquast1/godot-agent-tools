// Decide whether the pre-commit hook needs to start Godot.
// Exit 0: a staged path matches a check. Exit 1: nothing matches. Exit 2: a pattern
// could not be read, so the hook starts Godot rather than skipping a check.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function readJson(file) {
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch (error) {
		if (error.code === 'ENOENT') return undefined;
		throw error;
	}
}

export function checkPatterns(root) {
	const patterns = [];
	const add = (checks) => {
		if (!Array.isArray(checks)) return;
		for (const check of checks) patterns.push(typeof check?.when === 'string' ? check.when : '.');
	};
	const config = path.join(root, 'precommit_checks.json');
	if (fs.existsSync(config)) {
		const parsed = readJson(config);
		if (!parsed || !Array.isArray(parsed.checks)) return null;
		add(parsed.checks);
	}
	const addons = path.join(root, 'addons');
	if (!fs.existsSync(addons)) return patterns;
	for (const name of fs.readdirSync(addons)) {
		const manifest = path.join(addons, name, 'tool.json');
		if (!fs.existsSync(manifest)) continue;
		add(readJson(manifest).precommit_checks);
	}
	return patterns;
}

// true: run, false: skip, null: a pattern is not valid JavaScript, so do not skip
export function needsGodot(files, patterns) {
	for (const when of patterns) {
		let re;
		try {
			re = new RegExp(when);
		} catch {
			return null;
		}
		if (files.some((file) => re.test(file))) return true;
	}
	return false;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
	try {
		const files = fs.readFileSync(0, 'utf8').split('\n').filter(Boolean);
		const patterns = checkPatterns(process.cwd());
		if (patterns === null) process.exit(2);
		const needed = needsGodot(files, patterns);
		process.exit(needed === true ? 0 : needed === false ? 1 : 2);
	} catch {
		process.exit(2);
	}
}
