#!/usr/bin/env node
// Stoppar commits som innehåller provmaterial (PDF:er eller filer under content/).
// Provmaterial från UHR används för personligt bruk och får inte spridas via Git.
import { execSync } from 'node:child_process';

const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean);
const bad = files.filter(
  (f) => f.toLowerCase().endsWith('.pdf') || (f.startsWith('content/') && f !== 'content/README.md'),
);
if (bad.length) {
  console.error('Provmaterial får inte versioneras i Git:\n' + bad.map((f) => '  ' + f).join('\n'));
  process.exit(1);
}
console.log('OK – inget provmaterial i Git.');
