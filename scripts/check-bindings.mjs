// Offline inventory check for a deployment with at least one Bot. Never print input.
import { readFileSync } from 'node:fs';

function check(rows) {
  if (!Array.isArray(rows)) throw Error();
  const bindings = new Map();
  for (const row of rows) {
    if (typeof row?.name !== 'string' || typeof row.type !== 'string' ||
        Object.keys(row).length !== 2 || bindings.has(row.name)) throw Error();
    bindings.set(row.name, row.type);
  }
  const missing = [];
  for (const name of ['BRIDGE_POLICY', 'BRIDGE_CAPY_API_KEY']) {
    if (bindings.get(name) !== 'secret_text') missing.push(name + ' (secret_text)');
  }
  if (bindings.get('BRIDGE_RATE_LIMIT') !== 'ratelimit') missing.push('BRIDGE_RATE_LIMIT (ratelimit)');
  if (!rows.some(row => row.type === 'secret_text' && /^BRIDGE_BOT_[A-Z][A-Z0-9_]{0,39}_SHA256$/.test(row.name))) {
    missing.push('BRIDGE_BOT_<NAME>_SHA256 (secret_text)');
  }
  return missing;
}

try {
  if (process.stdin.isTTY) throw Error();
  const missing = check(JSON.parse(readFileSync(0, 'utf8')));
  if (missing.length) {
    console.error('Missing or mistyped bindings — ' + missing.join(', '));
    process.exitCode = 1;
  } else console.log('Required binding names and types found. Policy, credentials and access remain unverified.');
} catch {
  console.error('Supply a JSON array on stdin with unique binding names and types only. Omit all values.');
  process.exitCode = 1;
}
