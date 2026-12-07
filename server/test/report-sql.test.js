// US-9.6: report section 7 covers every screen and every SQL query. The
// SQL in src/ is compared with the SQL blocks of section 7 in
// docs/report.md, so a query added or changed later without updating the
// report fails here.

import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const DOCS = fileURLToPath(new URL('../../docs/', import.meta.url));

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

// A Windows clone with core.autocrlf checks the docs out with CRLF line
// endings, so lines are compared with LF only.
const readText = async (path) => (await readFile(path, 'utf8')).replace(/\r\n/g, '\n');

const flat = (sql) => sql.replace(/\s+/g, ' ').trim();

// The SQL text of every query(...) and client.query(...) call in the code.
function sqlIn(code) {
  const found = [];
  for (const match of code.matchAll(/\bquery\(\s*(['`])/g)) {
    const start = match.index + match[0].length;
    found.push(flat(code.slice(start, code.indexOf(match[1], start))));
  }
  return found;
}

// Section 7 of the report, and the SQL of its ```sql blocks.
function section7(report) {
  const start = report.indexOf('\n## 7. ');
  const end = report.indexOf('\n## 8. ', start);
  assert.ok(start >= 0 && end > start, 'report section 7 not found');
  return report.slice(start, end);
}
const sqlBlocks = (section) => [...section.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => flat(m[1])).join('\n');

// What is missing from section 7: SQL from the code, or a query number from the catalogue.
function missingFrom(section, statements, numbers) {
  const blocks = sqlBlocks(section);
  return [
    ...statements.filter((sql) => !blocks.includes(sql)),
    ...numbers.filter((n) => !section.includes(`**Query ${n}** (`)).map((n) => `query ${n}`),
  ];
}

async function sources() {
  const report = await readText(join(DOCS, 'report.md'));
  const catalogue = await readText(join(DOCS, 'sql-queries.md'));
  const numbers = [...catalogue.matchAll(/^\| (\d+) \|/gm)].map((m) => Number(m[1]));
  const statements = [];
  for (const file of await sourceFiles(SRC)) statements.push(...sqlIn(await readText(file)));
  return { section: section7(report), numbers, statements };
}

test('every SQL statement in src/ is shown in report section 7, and every numbered query has its entry', async () => {
  const { section, numbers, statements } = await sources();
  assert.ok(statements.length >= 60, `only ${statements.length} statements found`);
  assert.equal(numbers.length, new Set(numbers).size, 'a query number is used twice in docs/sql-queries.md');
  assert.deepEqual(missingFrom(section, statements, numbers), []);
});

test('every screen in docs/screens.md has its own part of section 7', async () => {
  const screens = await readText(join(DOCS, 'screens.md'));
  const addresses = [...screens.matchAll(/^\| (`[^`]+`|any other address) \|/gm)].map((m) => m[1]);
  assert.ok(addresses.length >= 20, `only ${addresses.length} screens found`);
  const { section } = await sources();
  const headings = [...section.matchAll(/^### 7\.\d+ .*$/gm)].map((m) => m[0]);
  for (const address of addresses) {
    assert.ok(
      headings.some((heading) => heading.endsWith(`(${address})`)),
      `no part of section 7 for ${address}`,
    );
  }
});

test('the check notices a missing or changed query (checks the check itself)', () => {
  const section = '## 7. Screens\n\n- **Query 1** (Read).\n\n  ```sql\n  SELECT 1\n  FROM   customer\n  ```\n';
  assert.deepEqual(missingFrom(section, ['SELECT 1 FROM customer'], [1]), []);
  assert.deepEqual(missingFrom(section, ['SELECT 1 FROM worker'], [1]), ['SELECT 1 FROM worker']);
  assert.deepEqual(missingFrom(section, [], [1, 2]), ['query 2']);
  assert.deepEqual(sqlIn("await client.query('SELECT 1', []); query(`SELECT\n  2`)"), ['SELECT 1', 'SELECT 2']);
});
