import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-bindings.mjs', import.meta.url));
const check = input => spawnSync(process.execPath, [script], { input, encoding: 'utf8' });
const secret = name => ({ name, type: 'secret_text' });
const bindings = [secret('BRIDGE_CAPY_API_KEY'), secret('BRIDGE_POLICY'), secret('BRIDGE_BOT_ROBIN_SHA256'),
  { name: 'BRIDGE_RATE_LIMIT', type: 'ratelimit' }];

test('the offline inventory check rejects legacy bindings, missing secrets and a mistyped limiter', () => {
  const ok = check(JSON.stringify(bindings));
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /remain unverified/);
  for (const rows of [
    [secret('DEVIN_CAPY_API_KEY'), secret('DEVIN_CLIENTS')],
    ...bindings.map(omitted => bindings.filter(row => row !== omitted)),
    [...bindings.slice(0, -1), secret('BRIDGE_RATE_LIMIT')],
    [...bindings.slice(0, 2), secret('BRIDGE_BOT_lowercase_SHA256'), bindings[3]],
  ]) {
    const result = check(JSON.stringify(rows));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Missing or mistyped/);
  }
});

test('malformed, duplicate or value-bearing inventory entries fail without echoing input', () => {
  for (const input of ['private_fixture', JSON.stringify([...bindings, bindings[0]]),
    JSON.stringify([...bindings, { ...secret('EXTRA'), value: 'private_fixture' }])]) {
    const result = check(input);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Omit all values/);
    assert.doesNotMatch(result.stderr, /private_fixture/);
  }
});
