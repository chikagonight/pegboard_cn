import test from 'node:test';
import assert from 'node:assert/strict';
import * as layout from '../pegboard_cn/layout.mjs';

const index = (x, y) => y * layout.side + x;
const widget = (id, x, y, width, height) => ({ id, position: index(x, y), width, height });

test('reserves the entire footprint and keeps legacy widgets one cell wide and tall', () => {
  const board = layout.arrange([widget('a', 1, 1, 3, 2), { id: 'legacy' }]);
  assert.equal(board.cells[index(3, 2)]?.id, 'a', 'the bottom-right cell must be occupied');
  assert.equal(board.cells[index(4, 2)], null);
  assert.deepEqual(board.widgets.map(({ id, width, height }) => [id, width, height]), [['legacy', 1, 1], ['a', 3, 2]]);
});

test('resize is anchored, allows independent axes and rejects collisions and bounds', () => {
  assert.equal(typeof layout.planResize, 'function', 'resize planner is missing');
  const board = layout.arrange([widget('a', 1, 1, 1, 1), widget('b', 4, 1, 1, 1)]);
  assert.deepEqual(layout.planResize(board, 'a', 3, 2), [widget('a', 1, 1, 3, 2)]);
  assert.deepEqual(layout.planResize(board, 'a', 1, 5), [widget('a', 1, 1, 1, 5)]);
  assert.equal(layout.planResize(board, 'a', 4, 2), null);
  assert.equal(layout.planResize(board, 'a', 1, 12), null);
  assert.equal(layout.planResize(board, 'a', 0, 1), null);
});

test('rearranges whole rectangles and only swaps when both placements fit', () => {
  const a = widget('a', 0, 0, 2, 2);
  const b = widget('b', 4, 1, 1, 1);
  const c = widget('c', 5, 2, 1, 1);
  const board = layout.arrange([a, b, c]);
  assert.deepEqual(layout.moveWidgets(board, 'a', index(1, 0)), [widget('a', 1, 0, 2, 2)]);
  assert.equal(layout.moveWidgets(board, 'a', index(11, 0)), null);
  assert.equal(layout.moveWidgets(board, 'a', b.position), null, 'the resized rectangle would cover a third widget');
  assert.deepEqual(layout.moveWidgets(layout.arrange([a, b]), 'a', b.position), [widget('a', 4, 1, 2, 2), widget('b', 0, 0, 1, 1)]);
});

test('finds a contiguous rectangle, not merely a free top-left cell', () => {
  assert.equal(typeof layout.findFreePosition, 'function', 'rectangle auto-placement is missing');
  const { cells } = layout.arrange([widget('a', 1, 0, 1, 1)]);
  assert.equal(layout.findFreePosition(cells, 2, 2, 0), 2);
  const full = layout.arrange([widget('wall', 0, 0, 12, 12), widget('overflow', 0, 0, 1, 1)]);
  assert.deepEqual(full.overflow.map(({ id }) => id), ['overflow']);
});
