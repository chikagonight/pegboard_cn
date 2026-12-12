import { arrange, findFreePosition } from './layout.mjs';

import { isRates } from './rates.mjs';
import { isPlayer } from './youtube.mjs';
import { isVault } from './passwordsafe.mjs';

export const folderPrefix = 'folder:';
export const isFolder = item => item.id.startsWith(folderPrefix);
export const canPlaceInFolder = item => !isFolder(item) && !isRates(item) && !isPlayer(item) && !isVault(item);

export function createFolder(rawTitle) {
  const title = rawTitle.trim();
  if (!title || title.length > 80) throw new RangeError('Название папки должно содержать от 1 до 80 символов.');
  return { title };
}

export function partitionWidgets(items) {
  const contents = new Map(items.filter(isFolder).map(folder => [folder.id, []]));
  const boardItems = items.filter(item => {
    const children = contents.get(item.folderId);
    // Missing folders must not make their former contents inaccessible.
    if (!children || !canPlaceInFolder(item)) return true;
    if (!item.hidden) children.push(item);
    return false;
  });
  return { boardItems, contents };
}

export function planFolderMove(items, id, folderId, intoFolder) {
  const { boardItems, contents } = partitionWidgets(items);
  const children = contents.get(folderId);
  if (!children) throw new RangeError('Эта папка больше не существует.');
  const item = (intoFolder ? boardItems : children).find(widget => widget.id === id && !widget.hidden && canPlaceInFolder(widget));
  if (!item) throw new RangeError('Этот виджет больше нельзя переместить.');
  if (intoFolder) return { folderId };
  const position = findFreePosition(arrange(boardItems).cells, item.width, item.height, item.position);
  if (position === -1) throw new RangeError('На сетке нет свободного места для этого виджета.');
  return { folderId: null, position };
}
