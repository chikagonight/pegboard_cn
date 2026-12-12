import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportConfiguration, importConfiguration } from '../pegboard_cn/configuration.mjs';
import { arrange, capacity, clockId, side } from '../pegboard_cn/layout.mjs';
import { dashboardStore } from '../pegboard_cn/storage.mjs';

const folder = { id: 'folder:work', title: 'Работа', position: 3 };
const shortcut = (id, fields = {}) => ({ id: `shortcut:${id}`, title: id, url: 'https://example.org/', ...fields });

test('snapshots rendered positions, retains overflow and does not export hidden clocks', () => {
  const items = [{ id: clockId, hidden: true }, folder,
    shortcut('backup', { folderId: folder.id }),
    ...Array.from({ length: capacity }, (_, i) => shortcut(String(i).padStart(3, '0')))];
  const data = exportConfiguration(items);
  const restored = importConfiguration(data);
  assert.equal(restored.length, capacity + 2);
  assert.ok(!restored.some(item => item.id === clockId));
  assert.equal(restored.find(item => item.id === 'shortcut:backup').folderId, folder.id);
  assert.equal(restored.find(item => item.id === 'shortcut:000').position, 0);
  assert.deepEqual(arrange(restored.filter(item => item.folderId === null)).overflow.map(item => item.id), ['shortcut:143']);
  assert.equal(exportConfiguration(restored), data);
});

const placed = { ...shortcut('work'), position: 1, folderId: null, width: 1, height: 1 };
for (const [description, widgets, error] of [
  ['duplicate widget IDs', [placed, placed], /повторяющийся/],
  ['missing folders', [{ ...placed, folderId: 'folder:gone' }], /отсутствующую папку/],
  ['overlapping widgets', [placed, { ...placed, id: 'shortcut:overlap' }], /пересекаются/],
  ['rectangles outside the grid', [{ ...placed, position: side - 1, width: 2 }], /границы сетки/],
  ['unsafe link schemes', [{ ...placed, url: 'javascript:alert(1)' }], /HTTP или HTTPS/],
]) {
  test(`rejects ${description}`, () => {
    assert.throws(() => importConfiguration(JSON.stringify({ version: 1, grid: side, widgets })), error);
  });
}

test('an empty board import replaces only board records in a single storage write', async () => {
  const state = { unrelated: 'keep', 'shortcut:old': { title: 'Старый', url: 'https://example.org/' } };
  const writes = [];
  const store = dashboardStore({ local: {
    async get() { return { ...state }; },
    async set(changes) { writes.push(changes); Object.assign(state, changes); },
  } });
  await store.replace(importConfiguration(exportConfiguration([{ id: clockId, hidden: true }])));
  assert.equal(writes.length, 1);
  assert.equal(state.unrelated, 'keep');
  assert.deepEqual(arrange(await store.list()).widgets, []);
});
test('exports and restores only the passwordSafe widget placement', () => {
  const widget = { id: 'vault:test', position: 21, width: 3, height: 2, folderId: null };
  const state = JSON.parse(exportConfiguration([{ ...widget, unrelated: 'discarded' }]));
  assert.deepEqual(state.widgets, [widget]);
  assert.deepEqual(importConfiguration(JSON.stringify(state)), [widget]);
});
