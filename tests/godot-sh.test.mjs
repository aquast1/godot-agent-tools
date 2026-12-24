import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// godot.sh is run with /bin/sh, which Windows doesn't have
const skip = process.platform === 'win32' && 'needs /bin/sh';
const wrapper = fileURLToPath(new URL('../core/godot.sh', import.meta.url));

function bin() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-bin-'));
	for (const name of ['godot', 'godot-mono']) {
		const file = path.join(dir, name);
		fs.writeFileSync(file, `#!/bin/sh\nprintf '%s\\n' ${name}\n`);
		fs.chmodSync(file, 0o755);
	}
	return dir;
}

function run(cwd, env) {
	return spawnSync('/bin/sh', [wrapper, '--version'], {
		cwd,
		env: { ...process.env, ...env, PATH: `${env.PATH}${path.delimiter}/usr/bin${path.delimiter}/bin` },
		encoding: 'utf8',
	});
}

test('a C# project uses godot-mono when GODOT is a standard build', { skip }, () => {
	const tools = bin();
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-cs-'));
	fs.writeFileSync(path.join(root, 'Game.csproj'), '<Project/>');
	const result = run(root, { PATH: tools, GODOT: path.join(tools, 'godot') });
	assert.equal(result.status, 0);
	assert.equal(result.stdout.trim(), 'godot-mono');
});

test('a project without C# keeps the GODOT it was given', { skip }, () => {
	const tools = bin();
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-std-'));
	const result = run(root, { PATH: tools, GODOT: path.join(tools, 'godot') });
	assert.equal(result.status, 0);
	assert.equal(result.stdout.trim(), 'godot');
});

test('a C# project keeps a mono GODOT', { skip }, () => {
	const tools = bin();
	const root = fs.mkdtempSync(path.join(os.tmpdir(), 'godot-keep-'));
	fs.writeFileSync(path.join(root, 'Game.csproj'), '<Project/>');
	const result = run(root, { PATH: tools, GODOT: path.join(tools, 'godot-mono') });
	assert.equal(result.status, 0);
	assert.equal(result.stdout.trim(), 'godot-mono');
});
