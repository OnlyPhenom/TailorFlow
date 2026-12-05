// US-0.3, criterion 5: all SQL uses parameters ($1, $2); no SQL is built
// by pasting values into the text. This scans every file in src/, so it
// also checks the routes that later stories add.

import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));

async function sourceFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return sourceFiles(path);
      return entry.name.endsWith('.js') ? [path] : [];
    }),
  );
  return files.flat();
}

// query(`... ${value} ...`)  or  query('...' + value), whether it is
// called as query(), db.query() or client.query(). \b keeps out names
// that only end in "query", such as runSubquery().
const PASTED_INTO_SQL = [/\bquery\(\s*`[^`]*\$\{/, /\bquery\(\s*(['"])(?:(?!\1).)*\1\s*\+/];

test('no query in src/ pastes values into the SQL text', async () => {
  const files = await sourceFiles(SRC);
  assert.ok(files.length > 0, 'no source files found');

  const offenders = [];
  for (const file of files) {
    const code = await readFile(file, 'utf8');
    if (PASTED_INTO_SQL.some((pattern) => pattern.test(code))) offenders.push(file);
  }
  assert.deepEqual(offenders, [], `SQL built from strings in: ${offenders.join(', ')}`);
});

test('the scan does catch pasted values (checks the check itself)', () => {
  const bad = ['db.query(`SELECT * FROM customer WHERE id = ${id}`)', "db.query('SELECT ' + column)"];
  for (const code of bad) {
    assert.ok(
      PASTED_INTO_SQL.some((pattern) => pattern.test(code)),
      `not caught: ${code}`,
    );
  }
  assert.ok(!PASTED_INTO_SQL.some((p) => p.test("db.query('SELECT * FROM customer WHERE id = $1', [id])")));
});

// The routes call the query() helper from db.js directly, with no dot in
// front, so the scan must catch that form too.
test('the scan also catches query() called without a dot, and leaves safe code alone', () => {
  const bad = [
    'query(`SELECT * FROM customer WHERE id = ${id}`)',
    "query('SELECT ' + column)",
    'const { rows } = await query(\n  `SELECT ${column}\n   FROM customer`,\n  [],\n);',
    'client.query(`SELECT ${x}`)',
  ];
  for (const code of bad) {
    assert.ok(PASTED_INTO_SQL.some((pattern) => pattern.test(code)), `not caught: ${code}`);
  }

  const safe = [
    "query('SELECT * FROM customer WHERE id = $1', [id])",
    'query(`SELECT name\n FROM customer WHERE phone LIKE \'%\' || $1 || \'%\'`, [digits])',
    'export function query(text, params) {',
    'runSubquery(`${x}`)',
  ];
  for (const code of safe) {
    assert.ok(!PASTED_INTO_SQL.some((pattern) => pattern.test(code)), `wrongly caught: ${code}`);
  }
});
