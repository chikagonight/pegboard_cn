import { isRates, ratesMinimum } from './rates.mjs';
import { isPlayer, playerMinimum } from './youtube.mjs';

export const side = 12;
export const capacity = side ** 2;
export const clockId = 'widget:clock';

function footprint(position, width, height) {
  if (!Number.isInteger(position) || position < 0 || position >= capacity) return null;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) return null;
  if (position % side + width > side || Math.floor(position / side) + height > side) return null;
  const cells = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) cells.push(position + y * side + x);
  }
  return cells;
}

const span = value => Number.isInteger(value) && value >= 1 && value <= side ? value : 1;

export function findFreePosition(cells, width = 1, height = 1, preferred) {
  const fits = position => footprint(position, width, height)?.every(index => cells[index] === null);
  if (fits(preferred)) return preferred;
  return cells.findIndex((item, position) => item === null && fits(position));
}

export function minimumSpan(item) {
  if (isRates(item)) return ratesMinimum;
  if (isPlayer(item)) return playerMinimum;
  return 1;
}

export function arrange(items) {
  const cells = Array(capacity).fill(null);
  const widgets = [];
  const unplaced = [];
  const occupy = (widget, area) => {
    widgets.push(widget);
    for (const index of area) cells[index] = widget;
  };
  for (const item of items) {
    if (item.hidden) continue;
    const minimum = minimumSpan(item);
    const widget = { ...item, width: Math.max(minimum, span(item.width)), height: Math.max(minimum, span(item.height)) };
    const area = footprint(widget.position, widget.width, widget.height);
    if (area?.every(index => cells[index] === null)) occupy(widget, area);
    else unplaced.push(widget);
  }
  const overflow = [];
  for (const item of unplaced) {
    const position = findFreePosition(cells, item.width, item.height);
    if (position === -1) overflow.push(item);
    else occupy({ ...item, position }, footprint(position, item.width, item.height));
  }
  widgets.sort((a, b) => a.position - b.position);
  return { cells, widgets, overflow };
}

export function moveWidgets({ cells, widgets }, id, target) {
  const source = widgets.find(widget => widget.id === id);
  if (!source) return null;
  const area = footprint(target, source.width, source.height);
  if (!area) return null;
  if (source.position === target) return [];
  const moved = { ...source, position: target };
  if (area.every(index => !cells[index] || cells[index] === source)) return [moved];

  const other = cells[target];
  if (!other || other === source || other.position !== target) return null;
  const otherArea = footprint(source.position, other.width, other.height);
  const isFree = index => !cells[index] || cells[index] === source || cells[index] === other;
  if (!otherArea?.every(index => isFree(index) && !area.includes(index)) || !area.every(isFree)) return null;
  return [moved, { ...other, position: source.position }];
}

export function planResize({ cells, widgets }, id, width, height) {
  const widget = widgets.find(item => item.id === id);
  if (!widget || width < minimumSpan(widget) || height < minimumSpan(widget)) return null;
  const area = footprint(widget.position, width, height);
  if (!area?.every(index => !cells[index] || cells[index] === widget)) return null;
  if (widget.width === width && widget.height === height) return [];
  return [{ ...widget, width, height }];
}
