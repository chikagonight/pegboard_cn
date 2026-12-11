import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, planResize } from '../pegboard_cn/layout.mjs';
import { planFolderMove } from '../pegboard_cn/folders.mjs';
import { exportConfiguration, importConfiguration } from '../pegboard_cn/configuration.mjs';
import { calculateRate } from '../pegboard_cn/rates-feed.mjs';

const widget = { id: 'rates:test', position: 0, width: 2, height: 2, folderId: null, pairs: ['USD/RUB', 'BTC/RUB'] };

test('rates require a 2×2 footprint and stay on the board', () => {
  const board = arrange([{ ...widget, width: 1, height: 1 }]);
  assert.deepEqual(board.widgets, [widget]);
  assert.equal(board.cells[13].id, widget.id);
  assert.equal(planResize(board, widget.id, 2, 1), null);
  assert.equal(planResize(board, widget.id, 1, 2), null);
  assert.equal(planResize(board, widget.id, 3, 2)[0].width, 3);
  assert.throws(() => planFolderMove([widget, { id: 'folder:test' }], widget.id, 'folder:test', true), RangeError);
});

test('export and import preserve rates, and import validates dimensions, placement and pairs', () => {
  const json = exportConfiguration([widget]);
  assert.deepEqual(importConfiguration(json), [widget]);
  for (const invalid of [{ width: 1 }, { folderId: 'folder:test' }, { pairs: ['USD/RUB', 'USD/RUB'] },
    { pairs: [] }, { pairs: ['BTC/BTC'] }, { pairs: ['USD/XYZ'] }]) {
    const config = JSON.parse(json);
    Object.assign(config.widgets[0], invalid);
    assert.throws(() => importConfiguration(JSON.stringify(config)), RangeError);
  }
  const overflow = exportConfiguration([{ id: 'folder:full', title: 'Папка', position: 0, width: 12, height: 12 }, widget]);
  assert.equal(importConfiguration(overflow).find(item => item.id === widget.id).position, null);
});

test('uses the relevant quotes for fiat, crypto and cross-rates', () => {
  const fiat = { RUB: 1, USD: 100, EUR: 125 };
  const crypto = { USD: 1, BTC: 50000, ETH: 2000 };
  assert.equal(calculateRate('EUR/USD', fiat), 1.25);
  assert.equal(calculateRate('USD/BTC', undefined, crypto), 0.00002);
  assert.equal(calculateRate('BTC/ETH', undefined, crypto), 25);
  assert.equal(calculateRate('BTC/RUB', fiat, crypto), 5000000);
  assert.equal(calculateRate('BTC/EUR', fiat, crypto), 40000);
  assert.equal(calculateRate('BTC/RUB', undefined, crypto), undefined);
});
