import test from 'node:test';
import assert from 'node:assert/strict';
import { checkShortcutAvailability } from '../pegboard_cn/shortcut-availability.mjs';

test('probes the service path with a HEAD request and a timeout', async () => {
  const result = await checkShortcutAvailability('https://example.test:8443/app?view=full#details', async (url, options) => {
    assert.equal(url, 'https://example.test:8443/app');
    assert.equal(options.method, 'HEAD');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.ok(options.signal instanceof AbortSignal);
    return new Response(null, { status: 204 });
  });
  assert.equal(result, true);
});

test('distinguishes usable, protected and failing HTTP services', async () => {
  for (const [status, available] of [[200, true], [302, true], [401, true], [403, true], [405, true], [404, false], [500, false], [503, false]]) {
    assert.equal(await checkShortcutAvailability('http://example.test/app', async () =>
      new Response(null, { status })), available, `HTTP ${status}`);
  }
  assert.equal(await checkShortcutAvailability('https://example.test', async () =>
    ({ status: 0, type: 'opaqueredirect' })), true);
  assert.equal(await checkShortcutAvailability('https://example.test', async () => {
    throw new TypeError('Network failure');
  }), false);
  assert.equal(await checkShortcutAvailability('https://example.test', async () => {
    throw new DOMException('Timed out', 'TimeoutError');
  }), false);
});

test('skips invalid addresses and URLs with embedded credentials', async () => {
  for (const address of [undefined, '/relative', 'file:///test', 'https://user@example.test/', 'https://*.example.test/']) {
    let called = false;
    assert.equal(await checkShortcutAvailability(address, async () => { called = true; }), false);
    assert.equal(called, false);
  }
});
