import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const extension = new URL('../pegboard_cn/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', extension), 'utf8'));
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

for (const size of [16, 32, 48, 128]) {
  test(`manifest registers a ${size}×${size} PNG icon`, async () => {
    const path = manifest.icons?.[size];
    assert.match(path ?? '', /^icons\/[\w-]+\.png$/, 'icon is missing from the manifest');
    const data = await readFile(new URL(path, extension));
    assert.deepEqual(data.subarray(0, 8), pngSignature);
    assert.equal(data.toString('ascii', 12, 16), 'IHDR');
    assert.equal(data.readUInt32BE(16), size, 'incorrect width');
    assert.equal(data.readUInt32BE(20), size, 'incorrect height');
  });
}
