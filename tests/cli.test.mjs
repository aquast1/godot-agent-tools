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
	assert.match(cli(['validate']), /gat_core .*: ok/);
});

test('every tool ships a USAGE.md, and validate refuses a tool without one', (t) => {
	const root = fileURLToPath(new URL('..', import.meta.url));
	for (const dir of ['core', ...fs.readdirSync(path.join(root, 'tools')).map((n) => `tools/${n}`)])
		assert.ok(fs.existsSync(path.join(root, dir, 'USAGE.md')), `${dir}/USAGE.md`);
	const usage = path.join(root, 'tools', 'script_check', 'USAGE.md');
	const text = fs.readFileSync(usage);
	t.after(() => fs.writeFileSync(usage, text));
	fs.rmSync(usage);
	assert.match(cli(['validate'], { status: 1 }), /script_check: .*\n.*USAGE\.md is required/);
});

test('init, add, remove, update and status', (t) => {
	const dir = project(t);
	cli(['init', '--project', dir, '--tools', 'none', '--no-git', '--no-import', '--name', 'Test Game']);
	const lock = JSON.parse(read(dir, 'godot-agent-tools.json'));
	assert.deepEqual(Object.keys(lock.tools), ['gat_core']);
	assert.match(read(dir, 'project.godot'), /config\/name="Test Game"/);
	assert.match(read(dir, 'project.godot'), /res:\/\/addons\/gat_core\/plugin\.cfg/);
	assert.ok(fs.existsSync(path.join(dir, 'addons', 'gat_core', 'USAGE.md')));
	assert.match(read(dir, '.gitignore'), /^\.godot\/$/m);
	assert.ok(fs.existsSync(path.join(dir, '.gitattributes')));
	// Nothing else: no agent instructions, workflow docs, folder layout or .claude/ unless asked for
	assert.deepEqual(fs.readdirSync(dir).filter((f) => f !== '.godot').sort(), ['.gitattributes', '.gitignore', 'addons', 'godot-agent-tools.json', 'project.godot']);

	cli(['add', 'probe_harness', '--project', dir]);
	assert.ok(fs.existsSync(path.join(dir, 'addons', 'probe_harness', 'harness.gd')));
	assert.ok(fs.existsSync(path.join(dir, 'addons', 'probe_harness', 'USAGE.md')));
	assert.match(cli(['status', '--project', dir]), /probe_harness\s+1\.2\.0\s+up to date/);

	// A local edit to a tool file blocks update until taken
	fs.appendFileSync(path.join(dir, 'addons', 'probe_harness', 'harness.gd'), '\n# local\n');
	assert.match(cli(['status', '--project', dir]), /changed locally: harness\.gd/);
	assert.match(cli(['update', '--project', dir], { status: 3 }), /addons\/probe_harness\/harness\.gd/);
	assert.match(read(dir, 'addons/probe_harness/harness.gd'), /# local/);
	cli(['update', '--project', dir, '--take', 'probe_harness']);
	assert.doesNotMatch(read(dir, 'addons/probe_harness/harness.gd'), /# local/);

	// A seeded file is the project's: edits are kept and a deleted one stays deleted
	fs.writeFileSync(path.join(dir, '.gitignore'), 'mine\n');
	fs.rmSync(path.join(dir, '.gitattributes'));
	cli(['update', '--project', dir]);
	assert.equal(read(dir, '.gitignore'), 'mine\n');
	assert.ok(!fs.existsSync(path.join(dir, '.gitattributes')));

	cli(['remove', 'probe_harness', '--project', dir]);
	assert.ok(!fs.existsSync(path.join(dir, 'addons', 'probe_harness')));
	assert.match(cli(['status', '--project', dir]), /gat_core\s+0\.1\.0\s+up to date/);
	cli(['remove', 'gat_core', '--project', dir], { status: 1 });
});

test('a tool in the lock that the repo no longer ships is reported and left alone', (t) => {
	const dir = project(t);
	cli(['init', '--project', dir, '--tools', 'script_check', '--no-git', '--no-import']);
	const file = path.join(dir, 'godot-agent-tools.json');
	const lock = JSON.parse(read(dir, 'godot-agent-tools.json'));
	lock.tools.retired_tool = { version: '0.1.0', files: { 'plugin.cfg': 'x' } };
	fs.writeFileSync(file, JSON.stringify(lock, null, '\t'));
	assert.match(cli(['status', '--project', dir]), /retired_tool\s+0\.1\.0\s+no longer in godot-agent-tools/);
	assert.match(cli(['update', '--project', dir]), /retired_tool: no longer in godot-agent-tools; left as it is/);
	assert.doesNotMatch(cli(['snippet', '--project', dir]), /retired_tool/);
	cli(['add', 'probe_harness', '--project', dir]);
	cli(['remove', 'probe_harness', '--project', dir]);
	cli(['add', 'no_such_tool', '--project', dir], { status: 1 });
	cli(['remove', 'retired_tool', '--project', dir, '--force']);
	assert.deepEqual(Object.keys(JSON.parse(read(dir, 'godot-agent-tools.json')).tools), ['gat_core', 'script_check']);
});

test('the agent snippet is short, lists the installed tools and never overwrites', (t) => {
	const dir = project(t);
	cli(['init', '--project', dir, '--tools', 'script_check,probe_harness', '--no-git', '--no-import', '--agents-snippet', 'notes/agents.md']);
	const text = read(dir, 'notes/agents.md');
	assert.ok(text.trimEnd().split('\n').length <= 25);
	assert.match(text, /\*\*gat_core\*\*[\s\S]*\*\*probe_harness\*\*[\s\S]*\*\*script_check\*\*/);
	assert.match(text, /addons\/<name>\/USAGE\.md/);
	assert.doesNotMatch(text, /android_device/);
	assert.equal(cli(['snippet', '--project', dir]), text);
	// An existing file is left alone
	fs.writeFileSync(path.join(dir, 'AGENTS.md'), 'mine\n');
	cli(['snippet', '--project', dir, '--write', 'AGENTS.md'], { status: 1 });
	assert.equal(read(dir, 'AGENTS.md'), 'mine\n');
	cli(['snippet', '--project', dir, '--write', 'notes/agents.md'], { status: 1 });
	// Every tool at once still fits
	cli(['add', ...JSON.parse(cli(['list', '--json'])).map((r) => r.name), '--project', dir]);
	assert.ok(cli(['snippet', '--project', dir]).trimEnd().split('\n').length <= 25);
});

test('Claude Code permissions only on request', (t) => {
	const dir = project(t);
	cli(['init', '--project', dir, '--tools', 'none', '--no-git', '--no-import', '--claude-permissions']);
	assert.match(read(dir, '.claude/settings.local.json'), /addons\/gat_core\/godot\.sh/);
	assert.deepEqual(JSON.parse(read(dir, 'godot-agent-tools.json')).options, { 'claude-permissions': true });
	// Per-machine and gitignored, so update recreates it
	fs.rmSync(path.join(dir, '.claude'), { recursive: true });
	cli(['update', '--project', dir]);
	assert.ok(fs.existsSync(path.join(dir, '.claude', 'settings.local.json')));
});

test('dependencies come along, and removing one that others need is refused', (t) => {
	const dir = project(t);
	cli(['init', '--project', dir, '--tools', 'precommit_checks', '--no-git', '--no-import']);
	const tools = Object.keys(JSON.parse(read(dir, 'godot-agent-tools.json')).tools);
	assert.deepEqual(tools, ['gat_core', 'precommit_checks', 'probe_harness', 'script_check']);
	assert.ok(fs.existsSync(path.join(dir, 'precommit_checks.json')));
	cli(['remove', 'script_check', '--project', dir], { status: 1 });
});

test('commands need an initialised project', (t) => {
	const dir = project(t);
	const r = spawnSync(process.execPath, [CLI, 'status', '--project', dir], { encoding: 'utf8' });
	assert.equal(r.status, 1);
	assert.match(r.stderr, /no godot-agent-tools\.json/);
});

test('new-tool writes the contributing footer, and every tool ends with it', (t) => {
	const root = fileURLToPath(new URL('..', import.meta.url));
	const footer = 'Found a problem? See CONTRIBUTING.md in the godot-agent-tools repository.';
	const name = `zz_footer_test_${process.pid}`;
	const dir = path.join(root, 'tools', name);
	t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	cli(['new-tool', name, '--description', 'Test tool.']);
	assert.equal(read(dir, 'USAGE.md').trimEnd().split('\n').at(-1), footer);
	fs.rmSync(dir, { recursive: true, force: true });
	for (const d of ['core', ...fs.readdirSync(path.join(root, 'tools')).map((n) => `tools/${n}`)])
		assert.equal(read(root, `${d}/USAGE.md`).trimEnd().split('\n').at(-1), footer, `${d}/USAGE.md`);
});
