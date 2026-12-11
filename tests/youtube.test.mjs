import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlaylist, playerReferrerRule, playerUrl } from '../pegboard_cn/youtube.mjs';
import { exportConfiguration, importConfiguration } from '../pegboard_cn/configuration.mjs';

const playlistId = 'PLExample12345';

test('normalizes YouTube playlist links and rejects invalid or misleading URLs', () => {
  for (const url of [
    `https://www.youtube.com/playlist?list=${playlistId}&si=example`,
    `https://music.youtube.com/watch?list=${playlistId}`,
    `https://youtu.be/example?list=${playlistId}`,
  ]) {
    assert.deepEqual(parsePlaylist(url), { playlistId });
  }
  for (const url of [
    `https://youtube.com.example.org/playlist?list=${playlistId}`,
    `https://user@youtube.com/playlist?list=${playlistId}`,
    `http://youtube.com/playlist?list=${playlistId}`,
    `https://youtube.com/playlist?list=${playlistId}&list=PLAnother12345`,
    'https://www.youtube.com/watch?v=example', 'https://www.youtube.com/playlist?list=WL',
  ]) {
    assert.throws(() => parsePlaylist(url), RangeError);
  }
  const embed = new URL(playerUrl(playlistId));
  assert.equal(embed.href, `https://www.youtube.com/embed?listType=playlist&list=${playlistId}`);
  const extensionId = 'abcdefghijklmnopabcdefghijklmnop';
  const rule = playerReferrerRule(extensionId);
  assert.deepEqual(rule.condition.initiatorDomains, [extensionId]);
  assert.deepEqual(rule.condition.resourceTypes, ['sub_frame']);
  const matches = url => url.startsWith(rule.condition.urlFilter.slice(1));
  assert.ok(rule.condition.urlFilter.startsWith('|'));
  const controlled = new URL(playerUrl(playlistId, extensionId));
  assert.equal(controlled.searchParams.get('enablejsapi'), '1');
  assert.ok(matches(controlled.href));
  assert.ok(matches(playerUrl(playlistId, extensionId, 'chrome-extension://' + extensionId)));
  assert.ok(!matches(embed.href));
  assert.ok(!matches('https://www.youtube.com/watch?listType=playlist&list=PLExample12345'));
  assert.ok(!matches('https://www.youtube.com.example.org/embed?listType=playlist&list=PLExample12345'));
});

test('round-trips the playlist and rejects invalid imported player settings', () => {
  const player = { id: 'youtube:test', playlistId, folderId: null, position: 0, width: 2, height: 2 };
  const exported = exportConfiguration([player]);
  assert.deepEqual(importConfiguration(exported), [player]);
  for (const changes of [{ playlistId: '#bad' }, { width: 1 }, { folderId: 'folder:test' }]) {
    const json = JSON.parse(exported);
    Object.assign(json.widgets[0], changes);
    assert.throws(() => importConfiguration(JSON.stringify(json)), RangeError);
  }
});
