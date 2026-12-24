#!/usr/bin/env node
// godot-agent-tools CLI: installs the tools and templates into Godot projects and keeps them up to date.
import { run } from '../lib/cli.mjs';

run(process.argv.slice(2));
