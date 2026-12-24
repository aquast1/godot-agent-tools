import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkPatterns, needsGodot } from '../tools/precommit_checks/hooks/match.mjs';

function project() {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'precommit-'));
	fs.mkdirSync(path.join(root, 'addons', 'gat_core'), { recursive: true });
	fs.writeFileSync(path.join(root, 'precommit_checks.json'), JSON.stringify({
		checks: [{ name: 'scripts', when: '\\.gd$' }],
	}));
	fs.mkdirSync(path.join(root, 'addons', 'some_tool'), { recursive: true });
	fs.writeFileSync(path.join(root, 'addons', 'gat_core', 'tool.json'), JSON.stringify({}));
	fs.writeFileSync(path.join(root, 'addons', 'some_tool', 'tool.json'), JSON.stringify({
		precommit_checks: [{ name: 'levels', when: '^(project\\.godot|levels/)' }],
	}));
	return root;
}

test('a staged script or a tool-declared check runs, and a json-only commit does not', () => {
	const root = project();
	const patterns = checkPatterns(root);
	assert.equal(needsGodot(['addons/gat_core/tool.json'], patterns), false);
	assert.equal(needsGodot(['game/room/room.gd'], patterns), true);
	assert.equal(needsGodot(['levels/one.tscn'], patterns), true);
	assert.equal(needsGodot(['README.md'], patterns), false);
	assert.equal(needsGodot([], patterns), false);
});

test('a pattern node cannot compile does not skip the hook', () => {
	assert.equal(needsGodot(['a.gd'], ['(?<']), null);
});

test('the hook script skips when nothing matches and runs when something does', () => {
	const root = project();
	const script = fileURLToPath(new URL('../tools/precommit_checks/hooks/match.mjs', import.meta.url));
	const run = (files) => spawnSync(process.execPath, [script], { cwd: root, input: files, encoding: 'utf8' });
	assert.equal(run('docs/notes.md\n').status, 1);
	assert.equal(run('game/city/street.gd\n').status, 0);
});
