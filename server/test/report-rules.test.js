// US-9.2: report sections 2 and 3 describe the system as built. Every
// constraint, trigger, function and procedure that section 3.2 names must
// exist in database/tailorflow.sql, every screen that sections 2 and 3
// point to must be a part of section 7, and each use case's CRUD must be
// one its screens perform (the table in section 7.2).

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../../', import.meta.url);

// A Windows clone with core.autocrlf checks files out with CRLF line
// endings, so lines are compared with LF only.
const readText = async (path) => (await readFile(fileURLToPath(new URL(path, ROOT)), 'utf8')).replace(/\r\n/g, '\n');

function section(report, number) {
  const start = report.indexOf(`\n## ${number}. `);
  const end = report.indexOf(`\n## ${number + 1}. `);
  assert.ok(start >= 0 && end > start, `section ${number} not found`);
  return report.slice(start, end);
}

// The rows of the markdown tables in a piece of text, as lists of cells.
const rows = (text) =>
  text
    .split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| ---'))
    .map((line) => line.slice(2, -2).split(' | '));

// Section 7's parts by number, e.g. '7.21' -> 'Order'.
function screenHeadings(report) {
  const headings = new Map();
  for (const m of section(report, 7).matchAll(/^### (7\.\d+) (.+?)(?: \(|$)/gm)) headings.set(m[1], m[2]);
  return headings;
}

// The CRUD marks of each screen in section 7.2, e.g. '7.21' -> Set {Read, Update, Delete}.
function crudByScreen(report) {
  const crud = new Map();
  const names = ['Create', 'Read', 'Update', 'Delete'];
  for (const cells of rows(section(report, 7))) {
    if (!/^7\.\d+$/.test(cells[0]) || cells.length < 8) continue;
    crud.set(cells[0], new Set(names.filter((_, i) => cells[3 + i].trim() === '✓')));
  }
  return crud;
}

// Names in backticks that look like database objects.
const DB_OBJECT = /^(chk|uq|fk|pk|trg|fn|sp|vw)_[a-z_]+$/;

test('every constraint, trigger, function and procedure named in section 3.2 is in tailorflow.sql', async () => {
  const report = await readText('docs/report.md');
  const sql = await readText('database/tailorflow.sql');
  const rules = section(report, 3).split('### 3.3')[0];
  const named = [...rules.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((name) => DB_OBJECT.test(name));
  assert.ok(named.length >= 30, `only ${named.length} names found in section 3.2`);
  const missing = [...new Set(named)].filter((name) => !new RegExp(`\\b${name}\\b`).test(sql));
  assert.deepEqual(missing, []);
});

test('every rule row names what enforces it, and the rules are numbered in order', async () => {
  const report = await readText('docs/report.md');
  const rules = rows(section(report, 3).split('### 3.2')[1].split('### 3.3')[0]).filter((cells) => /^BR\d+$/.test(cells[0]));
  assert.deepEqual(
    rules.map((cells) => cells[0]),
    rules.map((_, i) => `BR${i + 1}`),
  );
  for (const [number, , enforcedBy] of rules) assert.match(enforcedBy ?? '', /`[^`]+`/, `${number} names nothing`);
});

test('the screens that sections 2 and 3 point to are parts of section 7', async () => {
  const report = await readText('docs/report.md');
  const headings = screenHeadings(report);
  const text = section(report, 2) + section(report, 3);
  const pointers = [...text.matchAll(/\b7\.(\d+)\b/g)].map((m) => `7.${m[1]}`);
  assert.ok(pointers.length >= 25, `only ${pointers.length} pointers found`);
  const unknown = [...new Set(pointers)].filter((number) => !headings.has(number));
  assert.deepEqual(unknown, []);
});

test("each use case names its screens as section 7 does, and its CRUD is one they perform", async () => {
  const report = await readText('docs/report.md');
  const headings = screenHeadings(report);
  const crud = crudByScreen(report);
  const useCases = rows(section(report, 3).split('### 3.3')[1]).filter((cells) => /^UC\d+$/.test(cells[0]));
  assert.ok(useCases.length >= 20, `only ${useCases.length} use cases found`);
  assert.deepEqual(
    useCases.map((cells) => cells[0]),
    useCases.map((_, i) => `UC${i + 1}`),
  );
  const problems = [];
  for (const [number, , screens, crudText] of useCases) {
    const performed = new Set();
    for (const m of screens.matchAll(/([^,()]+?) \(((?:7\.\d+(?:, )?)+)\)/g)) {
      for (const part of m[2].split(', ')) {
        const heading = headings.get(part) ?? '';
        if (!heading.startsWith(m[1].trim())) problems.push(`${number}: ${part} is "${heading}", not "${m[1].trim()}"`);
        for (const type of crud.get(part) ?? []) performed.add(type);
      }
    }
    for (const type of crudText.split(', ')) {
      if (!performed.has(type)) problems.push(`${number}: ${type} is not done on ${screens}`);
    }
  }
  assert.deepEqual(problems, []);
});
