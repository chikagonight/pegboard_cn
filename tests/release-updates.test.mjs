import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkForUpdate } from '../pegboard_cn/release-updates.mjs';

const releaseResponse = (tag_name, assets = []) => async () => Response.json({ tag_name, assets });
const releasePage = 'https://github.com/chikagonight/pegboard_cn/releases';

test('compares numeric versions and constructs the download URL for the release archive', async () => {
  const request = releaseResponse('v0.4.10', [{
    name: 'extension_archive.zip', browser_download_url: 'https://example.net/wrong.zip',
  }]);
  assert.deepEqual(await checkForUpdate('0.4.9', request), {
    version: '0.4.10',
    downloadUrl: `${releasePage}/download/v0.4.10/extension_archive.zip`,
    url: `${releasePage}/tag/v0.4.10`,
  });
});

test('does not offer an older or equivalent release', async () => {
  assert.deepEqual(await checkForUpdate('1.0', releaseResponse('v0.9.9')), { version: '0.9.9' });
  assert.deepEqual(await checkForUpdate('1.0', releaseResponse('v1.0.0')), { version: '1.0.0' });
});

test('opens the release page when its update archive is missing', async () => {
  assert.deepEqual(await checkForUpdate('1.0', releaseResponse('1.1')), {
    version: '1.1', downloadUrl: null, url: `${releasePage}/tag/1.1`,
  });
});

test('handles unavailable releases, API errors and invalid tags', async () => {
  assert.equal(await checkForUpdate('1.0', async () => new Response(null, { status: 404 })), null);
  await assert.rejects(checkForUpdate('1.0', async () => new Response(null, { status: 429 })), /429/);
  await assert.rejects(checkForUpdate('1.0', releaseResponse('v1.1/../latest')), /Invalid release/);
});
