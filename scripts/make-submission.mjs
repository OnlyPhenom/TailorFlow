// Builds TailorFlow.zip, the code ZIP we submit (brief, submission item 3).
//
//   node scripts/make-submission.mjs
//
// The ZIP holds only what is needed to run the app, plus HOW-TO-RUN.md.
// Files come from the last commit (git archive), so uncommitted changes,
// node_modules and .env can never end up in it.

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Folders and files the app needs.
const KEEP = [
  /^HOW-TO-RUN\.md$/,
  /^database\/tailorflow\.sql$/,
  /^server\/(package\.json|package-lock\.json|\.env\.example)$/,
  /^server\/src\//,
  /^client\/(index\.html|package\.json|package-lock\.json|vite\.config\.js)$/,
  /^client\/src\//,
];

// Test code inside the kept folders.
const DROP = [/\.test\.jsx?$/, /^client\/src\/test\//];

export function submissionFiles(trackedFiles) {
  return trackedFiles.filter(
    (file) => KEEP.some((re) => re.test(file)) && !DROP.some((re) => re.test(file)),
  );
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function main() {
  const root = git(['rev-parse', '--show-toplevel']).trim();
  const files = submissionFiles(git(['ls-files', '-z'], root).split('\0').filter(Boolean));
  git(
    ['archive', '--format=zip', '--prefix=TailorFlow/', '-o', 'TailorFlow.zip', 'HEAD', '--', ...files],
    root,
  );
  console.log(`TailorFlow.zip: ${files.length} files from ${git(['rev-parse', '--short', 'HEAD'], root).trim()}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
