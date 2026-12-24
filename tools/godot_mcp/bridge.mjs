#!/usr/bin/env node
// godot_mcp's MCP server (stdio, no dependencies): exposes the open Godot editor's godot_mcp plugin as tools.
// Register it with an agent as `node addons/godot_mcp/bridge.mjs` (the project's .mcp.json for Claude Code). It finds
// the project from its own location and reaches the editor at the port and token in .godot/godot_mcp/endpoint.json,
// one TCP connection per call. The editor must be open with the plugin enabled.

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENDPOINT = path.join(PROJECT, '.godot', 'godot_mcp', 'endpoint.json');
const DEFAULT_SHOT = path.join(PROJECT, '.godot', 'godot_mcp', 'screenshot.png');
const VERSION = '0.1.0';

const owner = { type: 'string', description: 'A short id you pick for yourself and reuse on every call (e.g. your agent name), which marks the game as yours.' };
const TOOLS = [
	{
		name: 'status',
		description: 'Whether a game is running from the editor, which scene, who started it (an owner id or the user) and whether its godot_mcp agent is connected.',
		inputSchema: { type: 'object', properties: {} },
	},
	{
		name: 'play',
		description: 'Runs the game from the open editor (the main scene, or `scene`) and waits until it is up. Refused while any game runs. The game is then yours: only you can change it with eval, step_time and time_scale, and stop it.',
		inputSchema: { type: 'object', properties: { owner, scene: { type: 'string', description: 'A res:// scene to run instead of the main scene.' } }, required: ['owner'] },
	},
	{
		name: 'stop',
		description: 'Stops the game you started. A game the user started is theirs: stop it with force only if they asked.',
		inputSchema: { type: 'object', properties: { owner, force: { type: 'boolean' } }, required: ['owner'] },
	},
	{
		name: 'eval',
		description: 'Evaluates one Godot Expression in the running game, with the current scene as `self`: property reads, method calls, `get_node("%Name")`, autoloads by name, plus `root`, `scene` and `tree`. No assignment (use obj.set("prop", value)) and no await. Returns the value; nodes come back as <Class /root/path>.',
		inputSchema: { type: 'object', properties: { expression: { type: 'string' }, owner }, required: ['expression'] },
	},
	{
		name: 'screenshot',
		description: "Captures the running game's window as a PNG and returns it, scaled to at most max_size pixels on its longest side (default 1280; 0 for full size).",
		inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Where to save it (relative to the project); default .godot/godot_mcp/screenshot.png' }, max_size: { type: 'integer' } } },
	},
	{
		name: 'errors',
		description: "The running game's errors and warnings (with script backtraces) since the last call or the last play, then clears them. Kept after the game stops, so a crash's errors can still be read.",
		inputSchema: { type: 'object', properties: {} },
	},
	{
		name: 'step_time',
		description: "Fast-forwards the running game by `seconds` of game time, at `scale` times normal speed (default 10), then restores the time scale. Returns game and real seconds taken and frames. Things that don't use delta or timers don't speed up.",
		inputSchema: { type: 'object', properties: { seconds: { type: 'number' }, scale: { type: 'number' }, owner }, required: ['seconds'] },
	},
	{
		name: 'time_scale',
		description: "Sets the running game's Engine.time_scale (1 is normal speed) and returns the old value.",
		inputSchema: { type: 'object', properties: { scale: { type: 'number' }, owner }, required: ['scale'] },
	},
];

function callEditor(command, args, timeoutMs) {
	return new Promise((resolve, reject) => {
		let endpoint;
		try {
			endpoint = JSON.parse(fs.readFileSync(ENDPOINT, 'utf8'));
		} catch {
			reject(new Error(`the Godot editor isn't open on ${PROJECT} with the godot_mcp plugin enabled (no ${path.relative(PROJECT, ENDPOINT)})`));
			return;
		}
		const socket = net.connect(endpoint.port, '127.0.0.1');
		let buffer = '';
		const timer = setTimeout(() => { socket.destroy(); reject(new Error(`the editor didn't answer ${command} within ${timeoutMs / 1000} s`)); }, timeoutMs);
		socket.on('connect', () => socket.write(JSON.stringify({ token: endpoint.token, id: 1, command, args }) + '\n'));
		socket.on('data', (chunk) => {
			buffer += chunk.toString('utf8');
			const newline = buffer.indexOf('\n');
			if (newline < 0) return;
			clearTimeout(timer);
			socket.end();
			resolve(JSON.parse(buffer.slice(0, newline)));
		});
		socket.on('error', (err) => {
			clearTimeout(timer);
			reject(new Error(`can't reach the Godot editor at port ${endpoint.port} (${err.code ?? err.message}): is it still open with godot_mcp enabled?`));
		});
	});
}

const text = (value) => ({ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) });

async function callTool(name, args) {
	if (!TOOLS.some((t) => t.name === name)) return { isError: true, content: [text(`unknown tool ${name}`)] };
	if (name === 'screenshot') args = { ...args, path: path.resolve(PROJECT, args.path ?? DEFAULT_SHOT) };
	const timeout = name === 'step_time' ? (Number(args.seconds) || 0) * 1000 + 60_000 : name === 'play' ? 100_000 : 40_000;
	let reply;
	try {
		reply = await callEditor(name, args, timeout);
	} catch (err) {
		return { isError: true, content: [text(err.message)] };
	}
	if (!reply.ok) return { isError: true, content: [text(reply.error)] };
	if (name === 'screenshot') {
		const shot = reply.result;
		return { content: [
			text(`${path.relative(PROJECT, shot.path)} (${shot.width}×${shot.height})`),
			{ type: 'image', data: fs.readFileSync(shot.path).toString('base64'), mimeType: 'image/png' },
		] };
	}
	return { content: [text(reply.result)] };
}

async function handle(message) {
	const { id, method, params } = message;
	switch (method) {
		case 'initialize':
			return {
				protocolVersion: params?.protocolVersion ?? '2025-06-18',
				capabilities: { tools: {} },
				serverInfo: { name: 'godot_mcp', version: VERSION },
				instructions: 'Controls the game run from the open Godot editor of this project. play and stop need an owner id (any short id you reuse); status says who owns the running game.',
			};
		case 'ping':
			return {};
		case 'tools/list':
			return { tools: TOOLS };
		case 'tools/call':
			return callTool(params.name, params.arguments ?? {});
		default:
			if (id === undefined) return undefined; // a notification
			throw Object.assign(new Error(`method not found: ${method}`), { code: -32601 });
	}
}

function send(message) {
	process.stdout.write(JSON.stringify(message) + '\n');
}

let input = '';
process.stdin.on('data', (chunk) => {
	input += chunk.toString('utf8');
	let newline;
	while ((newline = input.indexOf('\n')) >= 0) {
		const line = input.slice(0, newline).trim();
		input = input.slice(newline + 1);
		if (!line) continue;
		let message;
		try {
			message = JSON.parse(line);
		} catch {
			send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
			continue;
		}
		handle(message).then(
			(result) => { if (message.id !== undefined && result !== undefined) send({ jsonrpc: '2.0', id: message.id, result }); },
			(err) => { if (message.id !== undefined) send({ jsonrpc: '2.0', id: message.id, error: { code: err.code ?? -32603, message: err.message } }); },
		);
	}
});
