import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Runs the CLI against throwaway projects in the temp folder, without Godot (--no-import) or git (--no-git).
const CLI = fileURLToPath(new URL('../bin/godot-agent-tools.mjs', import.meta.url));

function cli(args, { status = 0 } = {}) {
	const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, GODOT: '' } });
	assert.equal(r.status, status, `${args.join(' ')}\n${r.stdout}\n${r.stderr}`);
	return r.stdout;
}

function project(t) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gat-cli-'));
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	return dir;
}

const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');

test('validate passes on the repo', () => {
	assert.match(cli(['validate']), /kit_core .*: ok/);
});

test('init, add, remove, update and status', (t) => {
	const dir = project(t);
	cli(['init', '--project', dir, '--tools', 'none', '--no-git', '--no-import', '--name', 'Test Game']);
	const lock = JSON.parse(read(dir, 'godot-agent-tools.json'));
	assert.deepEqual(Object.keys(lock.tools), ['kit_core']);
	assert.ok(lock.templates['AGENTS.md']);
	assert.match(read(dir, 'project.godot'), /config\/name="Test Game"/);
	assert.match(read(dir, 'project.godot'), /res:\/\/addons\/kit_core\/plugin\.cfg/);
	assert.match(read(dir, 'AGENTS.md'), /Test Game is a Godot 4 game/);
	assert.match(read(dir, 'AGENTS.md'), /## Agent tools[\s\S]*\*\*kit_core\*\*/);
	assert.ok(fs.existsSync(path.join(dir, 'game', '.gitkeep')));
	assert.ok(fs.existsSync(path.join(dir, '.claude', 'settings.local.json')));

	cli(['add', 'probe_harness', '--project', dir]);
	assert.ok(fs.existsSync(path.join(dir, 'addons', 'probe_harness', 'harness.gd')));
	assert.match(read(dir, 'AGENTS.md'), /\*\*probe_harness\*\*/);

	// A local edit to a tool file blocks update until taken
	fs.appendFileSync(path.join(dir, 'addons', 'probe_harness', 'harness.gd'), '\n# local\n');
	assert.match(cli(['status', '--project', dir]), /changed locally: harness\.gd/);
	cli(['update', '--project', dir], { status: 3 });
	cli(['update', '--project', dir, '--take', 'probe_harness']);
	assert.doesNotMatch(read(dir, 'addons/probe_harness/harness.gd'), /# local/);

	// A local edit to an AGENTS.md section is reported, and kept
	const agents = read(dir, 'AGENTS.md').replace('Prefer text `.tscn`', 'Prefer TEXT `.tscn`');
	fs.writeFileSync(path.join(dir, 'AGENTS.md'), agents);
	assert.match(cli(['update', '--project', dir], { status: 3 }), /section "version-control"/);
	assert.match(read(dir, 'AGENTS.md'), /Prefer TEXT/);

	// A deleted section stays deleted
	fs.writeFileSync(path.join(dir, 'AGENTS.md'), read(dir, 'AGENTS.md').replace(/<!-- kit:begin tracking-work -->[\s\S]*?<!-- kit:end tracking-work -->\n/, ''));
	cli(['update', '--project', dir, '--take', 'AGENTS.md#version-control']);
	assert.doesNotMatch(read(dir, 'AGENTS.md'), /kit:begin tracking-work/);
	assert.doesNotMatch(read(dir, 'AGENTS.md'), /Prefer TEXT/);

	cli(['remove', 'probe_harness', '--project', dir]);
	assert.ok(!fs.existsSync(path.join(dir, 'addons', 'probe_harness')));
	assert.doesNotMatch(read(dir, 'AGENTS.md'), /\*\*probe_harness\*\*/);
	assert.match(cli(['status', '--project', dir]), /kit_core\s+0\.1\.0\s+up to date/);
});

test('dependencies come along, and removing one that others need is refused', (t) => {
	const dir = project(t);
	cli(['init', '--project', dir, '--tools', 'precommit_checks', '--no-git', '--no-import', '--no-layout']);
	const tools = Object.keys(JSON.parse(read(dir, 'godot-agent-tools.json')).tools);
	assert.deepEqual(tools, ['kit_core', 'precommit_checks', 'probe_harness', 'script_check']);
	assert.ok(fs.existsSync(path.join(dir, 'precommit_checks.json')));
	cli(['remove', 'script_check', '--project', dir], { status: 1 });
});

test('commands need an initialised project', (t) => {
	const dir = project(t);
	const r = spawnSync(process.execPath, [CLI, 'status', '--project', dir], { encoding: 'utf8' });
	assert.equal(r.status, 1);
	assert.match(r.stderr, /no godot-agent-tools\.json/);
});
