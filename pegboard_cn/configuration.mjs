import { arrange, capacity, clockId, side } from './layout.mjs';
import { createFolder, folderPrefix, partitionWidgets } from './folders.mjs';
import { createShortcut, shortcutPrefix } from './shortcuts.mjs';

import { createRates, ratesMinimum, ratesPrefix } from './rates.mjs';
import { createPlayer, playerMinimum, playerPrefix } from './youtube.mjs';
import { vaultPrefix } from './passwordsafe.mjs';

const version = 1;
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validPosition = value => Number.isInteger(value) && value >= 0 && value < capacity;
const validSpan = value => Number.isInteger(value) && value >= 1 && value <= side;
const invalid = message => new RangeError(message);

function widgetType(id) {
  if (id.startsWith(ratesPrefix) && id.length > ratesPrefix.length) return 'rates';
  if (id.startsWith(playerPrefix) && id.length > playerPrefix.length) return 'player';
  if (id.startsWith(vaultPrefix) && id.length > vaultPrefix.length) return 'vault';
  if (id === clockId) return 'clock';
  if (id.startsWith(folderPrefix) && id.length > folderPrefix.length) return 'folder';
  if (id.startsWith(shortcutPrefix) && id.length > shortcutPrefix.length) return 'shortcut';
}

function details(type, item) {
  if (type === 'clock') return { format: item.format === '12' ? '12' : '24' };
  if (type === 'rates') return { pairs: item.pairs };
  if (type === 'player') return { playlistId: item.playlistId };
  if (type === 'vault') return {};
  if (type === 'folder') return { title: item.title };
  return { title: item.title, url: item.url };
}

export function exportConfiguration(items) {
  const { boardItems, contents } = partitionWidgets(items);
  const { widgets, overflow } = arrange(boardItems);
  const snapshot = (item, folderId, position) => ({
    id: item.id, ...details(widgetType(item.id), item), folderId, position,
    width: validSpan(item.width) ? item.width : 1,
    height: validSpan(item.height) ? item.height : 1,
  });
  return JSON.stringify({ version, grid: side, widgets: [
    ...widgets.map(item => snapshot(item, null, item.position)),
    ...overflow.map(item => snapshot(item, null, null)),
    ...Array.from(contents, ([folderId, children]) => children.map(item =>
      snapshot(item, folderId, validPosition(item.position) ? item.position : null))).flat(),
  ] }, null, 2);
}

export function importConfiguration(text) {
  let config;
  try { config = JSON.parse(text); } catch { throw invalid('Не удалось прочитать файл: некорректный JSON.'); }
  if (!isRecord(config) || config.version !== version || config.grid !== side || !Array.isArray(config.widgets)) {
    throw invalid('Формат или версия конфигурации не поддерживается.');
  }
  const records = new Map();
  for (const item of config.widgets) {
    if (!isRecord(item) || typeof item.id !== 'string' || records.has(item.id)) {
      throw invalid('Конфигурация содержит неверный или повторяющийся идентификатор виджета.');
    }
    const { id, folderId, position, width, height } = item;
    const type = widgetType(id);
    if (!type || !(folderId === null || (['clock', 'shortcut'].includes(type) && typeof folderId === 'string'))
      || !(position === null || validPosition(position)) || !validSpan(width) || !validSpan(height)) {
      throw invalid('Конфигурация содержит неизвестный виджет или неверное расположение.');
    }
    let data;
    if (type === 'clock' && ['12', '24'].includes(item.format)) data = { format: item.format };
    else if (type === 'rates') {
      if (width < ratesMinimum || height < ratesMinimum) throw invalid('Виджет курсов должен занимать минимум 2 × 2 клетки.');
      data = createRates(item.pairs);
    } else if (type === 'player') {
      if (width < playerMinimum || height < playerMinimum) throw invalid('Плеер должен занимать минимум 2 × 2 клетки.');
      data = createPlayer(item.playlistId);
    } else if (type === 'vault') data = {};
    else if (type === 'folder' && typeof item.title === 'string') data = createFolder(item.title);
    else if (type === 'shortcut' && typeof item.title === 'string' && typeof item.url === 'string') {
      data = createShortcut(item.title, item.url);
    } else throw invalid('Не указаны обязательные настройки виджета.');
    records.set(id, { id, ...data, folderId, position, width, height });
  }
  for (const { folderId } of records.values()) {
    if (folderId !== null && (!records.has(folderId) || widgetType(folderId) !== 'folder')) {
      throw invalid('Один из виджетов ссылается на отсутствующую папку.');
    }
  }
  // Match storage order, with the singleton clock first; this also keeps folder tile order.
  const ids = [...records.keys()].filter(id => id !== clockId).sort();
  if (records.has(clockId)) ids.unshift(clockId);
  const items = ids.map(id => records.get(id));
  const { boardItems } = partitionWidgets(items);
  const { widgets } = arrange(boardItems);
  const positions = new Map(widgets.map(item => [item.id, item.position]));
  if (boardItems.some(item => item.position !== (positions.get(item.id) ?? null))) {
    throw invalid('Позиции виджетов пересекаются, выходят за границы сетки или не соответствуют её заполнению.');
  }
  return items;
}
