// US-9.9: the submitted ZIP has only the files needed to run the app,
// plus HOW-TO-RUN.md, and every file the app imports is in it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import { submissionFiles } from '../../scripts/make-submission.mjs';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const files = submissionFiles(tracked);
const inZip = new Set(files);

test('the ZIP has the run guide, the SQL script and what each part needs to start', () => {
  for (const file of [
    'HOW-TO-RUN.md',
    'database/tailorflow.sql',
    'server/package.json',
    'server/package-lock.json',
    'server/.env.example',
    'server/src/index.js',
    'server/src/app.js',
    'server/src/db.js',
    'client/index.html',
    'client/package.json',
    'client/package-lock.json',
    'client/vite.config.js',
    'client/src/main.jsx',
    'client/src/App.jsx',
    'client/src/styles.css',
  ]) {
    assert.ok(inZip.has(file), `${file} is missing from the ZIP`);
  }
});

test('every app source file goes in, and nothing outside the app does', () => {
  const source = tracked.filter(
    (f) => /^(server|client)\/src\//.test(f) && !/\.test\.jsx?$/.test(f) && !f.startsWith('client/src/test/'),
  );
  assert.deepEqual(files.filter((f) => /^(server|client)\/src\//.test(f)), source);
  const outside = files.filter(
    (f) =>
      /\.test\.jsx?$/.test(f) ||
      /(^|\/)test\//.test(f) ||
      /^(docs|scripts|\.github)\//.test(f) ||
      /^(README\.md|\.gitignore|\.gitattributes|database\/rule_checks\.sql)$/.test(f) ||
      /(^|\/)(node_modules|dist)\//.test(f) ||
      /(^|\/)\.env$/.test(f),
  );
  assert.deepEqual(outside, []);
});

test('every relative import in the ZIP points to a file in the ZIP', async () => {
  const missing = [];
  for (const file of files.filter((f) => /\.(js|jsx|mjs)$/.test(f))) {
    const text = await readFile(join(root, file), 'utf8');
    for (const [, spec] of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = normalize(join(dirname(file), spec)).replace(/\\/g, '/');
      const candidates = [target, `${target}.js`, `${target}.jsx`, `${target}/index.js`];
      if (!candidates.some((c) => inZip.has(c))) missing.push(`${file} imports ${spec}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('index.html loads a script that is in the ZIP', async () => {
  const html = await readFile(join(root, 'client/index.html'), 'utf8');
  const [, src] = html.match(/<script[^>]*src="\/([^"]+)"/);
  assert.ok(inZip.has(`client/${src}`), `client/${src} is missing from the ZIP`);
});

test('no committed file has a name followed by an ERP, because the repo is public', async () => {
  const found = [];
  for (const file of tracked.filter((f) => !/package-lock\.json$/.test(f))) {
    const text = await readFile(join(root, file), 'utf8').catch(() => '');
    for (const line of text.split(/\r?\n/)) {
      if (/[A-Z][a-z]+ \(\d{5}\)/.test(line)) found.push(`${file}: ${line.trim().slice(0, 60)}`);
    }
  }
  assert.deepEqual(found, []);
});
