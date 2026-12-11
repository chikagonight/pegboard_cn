import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const path = new URL('../pegboard_cn/shortcuts.mjs', import.meta.url);
const api = existsSync(path) ? await import(path) : {};

test('adds a shortcut with a trimmed title and HTTPS by default', () => {
  assert.equal(typeof api.createShortcut, 'function', 'shortcut creation is not implemented');
  assert.deepEqual(api.createShortcut(' Документы ', ' example.org/docs '), {
    title: 'Документы', url: 'https://example.org/docs',
  });
});

test('allows explicit HTTP for internal sites', () => {
  assert.equal(api.createShortcut('Портал', 'http://intranet:8080/').url, 'http://intranet:8080/');
});

test('rejects executable schemes, embedded credentials and invalid fields', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,test', 'file:///etc/hosts', 'https://user:pass@example.org', 'not a url', '']) {
    assert.throws(() => api.createShortcut('Тест', url), RangeError, url);
  }
  assert.throws(() => api.createShortcut(' ', 'https://example.org'), RangeError);
});
