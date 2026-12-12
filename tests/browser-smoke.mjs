import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const source = new URL('../pegboard_cn/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', source), 'utf8'));
assert.equal(manifest.manifest_version, 3, 'Manifest V3 new-tab registration is missing');
assert.equal(manifest.chrome_url_overrides?.newtab, 'dashboard.html');
const harness = `<!doctype html><meta charset=utf-8><output id=result>WAITING</output><iframe id=app width=720 height=480></iframe>
<script type=module>
const frame = document.querySelector('#app');
const loaded = () => new Promise(resolve => frame.addEventListener('load', resolve, {once:true}));
const until = async (check) => {
  const timeout = new Error("Timed out waiting for " + check);
  for(let i=0;i<100;i++){if(check()) return; await new Promise(r=>setTimeout(r,25));}
  throw timeout;
};
try {
  localStorage.dashboard = JSON.stringify({
    'shortcut:legacy': {title:'Старый ярлык', url:'https://example.net/'},
    'shortcut:migrated': {title:'Сохранённая позиция', url:'https://example.net/moved', position:7}
  });
  let ready = loaded(); frame.src='/dashboard.html'; await ready;
  let doc = frame.contentDocument;
  const gear = () => doc.querySelector('#board-settings');
  if (!gear()?.querySelector('svg') || gear().textContent.trim()) throw Error('Missing icon-only settings button');
  await until(() => !gear().disabled);
  const settings = () => doc.querySelector('#settings-dialog');
  const openSettings = () => {
    gear().focus();
    gear().click();
    if (!settings().open) throw Error('Settings did not open');
  };
  openSettings();
  if (frame.contentWindow.updateChecks !== 0) throw Error('Opening settings checked for updates automatically');
  doc.querySelector('#check-update').click();
  const updateLink = doc.querySelector('#update-link');
  await until(() => !updateLink.hidden);
  if (!doc.querySelector('#update-status').textContent.includes('0.4.10') ||
      !doc.querySelector('#update-status').textContent.includes('pegboard_cn') ||
      !updateLink.href.endsWith('/releases/download/v0.4.10/extension_archive.zip') ||
      frame.contentWindow.updateChecks !== 1) throw Error('The update menu did not offer the newer release archive');
  frame.contentWindow.latestReleaseMissing = true;
  doc.querySelector('#check-update').click();
  await until(() => doc.querySelector('#update-status').textContent.includes('пока нет доступной версии'));
  if (!updateLink.hidden || !doc.querySelector('#update-status').textContent.includes('0.4.9')) throw Error('Empty releases did not clear the download or show the installed version');
  doc.querySelector('#close-settings').click();
  const toggleLayout = () => {
    openSettings();
    doc.querySelector('#edit-layout').click();
    if (settings().open) throw Error('Settings obscure the board after changing layout mode');
  };
  if (!/^\\d{2}:\\d{2}$/.test(doc.querySelector('#clock').textContent)) throw Error('Clock missing');
  if (!doc.querySelector('#date').textContent) throw Error('Date missing');
  const checkGrid = () => {
    const board = doc.querySelector('#board');
    if (!board?.contains(doc.querySelector('#clock'))) throw Error('Clock-and-date widget is not on the board');
    const view = frame.contentWindow;
    const { gridTemplateColumns, gridTemplateRows } = view.getComputedStyle(board);
    const bounds = board.getBoundingClientRect();
    for (const [tracks, extent] of [[gridTemplateColumns, view.innerWidth], [gridTemplateRows, view.innerHeight]]) {
      const sizes = tracks.split(' ').map(parseFloat);
      if (sizes.length !== 12 || sizes.some(size => Math.abs(size - extent / 12) > 0.1)) throw Error('Expected twelve equal viewport tracks per axis');
    }
    if (bounds.width !== view.innerWidth || bounds.height !== view.innerHeight || doc.documentElement.scrollHeight !== view.innerHeight || doc.documentElement.scrollWidth !== view.innerWidth) throw Error('Board does not fit the viewport');
    const rowInset = widget => widget.getBoundingClientRect().top - bounds.top
      - (Number(widget.style.gridRowStart) - 1) * bounds.height / 12;
    const first = board.querySelector('.widget[data-position="1"]');
    const lower = board.querySelector('.widget[data-position="26"]');
    if (first && lower && Math.abs(rowInset(first) - rowInset(lower)) > 1) throw Error('The first row still reserves space for the settings button');
    const button = gear().getBoundingClientRect();
    if (!gear().contains(doc.elementFromPoint(button.x + button.width / 2, button.y + button.height / 2))) throw Error('The floating settings button is covered');
  };
  checkGrid();
  frame.width = 373; frame.height = 281;
  checkGrid();
  frame.width = 720; frame.height = 480;
  const legacy = () => doc.querySelector('#board a[href="https://example.net/"]');
  const added = () => doc.querySelector('#board a[href="https://example.org/docs"]');
  if (!legacy()) throw Error('Legacy shortcut missing');
  const migrated = () => doc.querySelector('#board a[href="https://example.net/moved"]');
  if (legacy().dataset.serviceStatus || frame.contentWindow.serviceChecks.length) throw Error('Service was checked before permission');
  openSettings();
  const declaredHosts = frame.contentWindow.optionalHostPermissions;
  frame.contentWindow.optionalHostPermissions = [];
  doc.querySelector('#enable-availability').click();
  if (!doc.querySelector('#availability-message').textContent.includes('chrome://extensions') ||
      frame.contentWindow.requestedServiceOrigins) throw Error('Stale manifest did not offer reload before requesting permissions');
  frame.contentWindow.optionalHostPermissions = declaredHosts;
  frame.contentWindow.permissionRequestError = 'Permissions are blocked by enterprise policy.';
  doc.querySelector('#enable-availability').click();
  await until(() => doc.querySelector('#availability-message').textContent.includes('политикой Chrome'));
  frame.contentWindow.permissionRequestError = '';
  doc.querySelector('#enable-availability').click();
  await until(() => legacy().dataset.serviceStatus === 'available' && migrated().dataset.serviceStatus === 'unavailable');
  if (frame.contentWindow.requestedServiceOrigins.join(',') !== 'https://example.net/*') throw Error('Host permission was not limited to shortcut addresses');
  if (!legacy().title.includes('Сервис доступен') || migrated().getAttribute('aria-description') !== 'Сервис недоступен') throw Error('Missing textual service status');
  const dot = link => frame.contentWindow.getComputedStyle(link, '::before');
  if (dot(legacy()).content === 'none' || dot(legacy()).backgroundColor === dot(migrated()).backgroundColor) throw Error('Missing two distinct service dot colors');
  frame.contentWindow.revokeServicePermissions();
  await until(() => !legacy().dataset.serviceStatus && !migrated().dataset.serviceStatus);
  doc.querySelector('#close-settings').click();
  openSettings();
  doc.querySelector('#close-settings').click();
  if (settings().open || doc.activeElement !== gear()) throw Error('Closing settings did not return focus to the gear');
  openSettings();
  doc.querySelector('#add-widget').click();
  const form=doc.querySelector('#shortcut-form');
  if (settings().open || !form.closest('dialog').open || form.elements.widgetType.value !== 'shortcut' || !form.elements.widgetType.querySelector('[value="clock"]').disabled) throw Error('Add widget did not open with shortcut fields and prevent duplicate clocks');
  form.elements.title.value='<b>Документы</b>'; form.elements.url.value='javascript:alert(1)'; form.requestSubmit();
  await until(() => doc.querySelector('#form-error').textContent.length > 0);
  form.elements.url.value='example.org/docs'; form.requestSubmit();
  await until(added);
  if(doc.querySelector('#board b')) throw Error('Shortcut title treated as HTML');
  toggleLayout();
  if (!doc.querySelector('#board.editing .move-handle')) throw Error('Settings did not enter layout mode');
  const view = frame.contentWindow;
  const tile = node => node.closest('.widget');
  const clock = () => doc.querySelector('#clock');
  const cell = node => tile(node).style.gridRowStart + ':' + tile(node).style.gridColumnStart;
  const drag = (node, row, col) => {
    const dataTransfer = new view.DataTransfer();
    const board = doc.querySelector('#board');
    const rect = board.getBoundingClientRect();
    const handle = tile(node).querySelector('button');
    const event = type => new view.DragEvent(type, {bubbles:true, cancelable:true, dataTransfer,
      clientX:rect.left + (col - .5) * rect.width / 12, clientY:rect.top + (row - .5) * rect.height / 12});
    handle.dispatchEvent(event('dragstart'));
    board.dispatchEvent(event('dragover'));
    board.dispatchEvent(event('drop'));
    handle.dispatchEvent(event('dragend'));
  };
  const originalClock = cell(clock());
  if (cell(doc.querySelector('#board a[href="https://example.net/moved"]')) !== '3:3') throw Error('6×6 position did not migrate');
  drag(clock(), 12, 12);
  await until(() => cell(clock()) === '12:12');
  if (cell(legacy()) !== '1:2') throw Error('Moving the clock displaced a legacy shortcut');
  drag(added(), 12, 12);
  await until(() => cell(added()) === '12:12' && cell(clock()) === '1:3');
  drag(added(), 13, 13);
  if (cell(added()) !== '12:12' || originalClock !== '1:1') throw Error('Invalid drop or initial clock position');
  const handle = tile(clock()).querySelector('button');
  handle.dispatchEvent(new view.KeyboardEvent('keydown', {key:'ArrowDown', bubbles:true, cancelable:true}));
  await until(() => cell(clock()) === '2:3');
  toggleLayout();
  if (doc.querySelector('#board.editing, .move-handle')) throw Error('Settings did not exit layout mode');
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(added);
  const link=added();
  if(link.querySelector('.title').textContent!=='<b>Документы</b>' || link.href!=='https://example.org/docs') throw Error('Shortcut not persisted');
  if (cell(clock()) !== '2:3' || cell(link) !== '12:12' || cell(legacy()) !== '1:2') throw Error('Widget positions not persisted');
  if (doc.querySelector('.widget-actions')) throw Error('Widget actions visible outside edit mode');
  toggleLayout();
  const action = (node, name) => tile(node).querySelector('button[aria-label="'+name+'"]');
  for (const node of [clock(), added()]) {
    const buttons = ['Изменить', 'Удалить'].map(name => action(node, name));
    if (buttons.some(button => !button?.querySelector('svg') || button.textContent.trim())) throw Error('Missing icon-only widget actions');
    const card = tile(node).getBoundingClientRect();
    const [left, right] = buttons.map(button => button.getBoundingClientRect());
    if (Math.abs((left.left+right.right)/2 - (card.left+card.right)/2) > 1 || Math.abs(card.bottom - right.bottom) > 3) throw Error('Widget actions are not centered at the bottom');
    if (buttons.some((button,i) => {const r=[left,right][i];return !button.contains(doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})) throw Error('Move handle covers an action');
  }
  action(added(), 'Изменить').click();
  const editForm = doc.querySelector('#shortcut-form');
  if (editForm.elements.title.value !== '<b>Документы</b>' || editForm.elements.url.value !== 'https://example.org/docs') throw Error('Editor did not prefill the shortcut');
  editForm.elements.title.value = 'Обновлённый ярлык'; editForm.elements.url.value = 'example.org/new'; editForm.requestSubmit();
  await until(() => doc.querySelector('#board a[href="https://example.org/new"]'));
  if (cell(doc.querySelector('#board a[href="https://example.org/new"]')) !== '12:12') throw Error('Editing moved the shortcut');
  action(clock(), 'Изменить').click();
  const clockForm = doc.querySelector('#clock-form');
  clockForm.elements.format.value = '12'; clockForm.requestSubmit();
  await until(() => /[AP]M/i.test(clock().textContent));
  action(clock(), 'Удалить').click();
  doc.querySelector('#delete-confirm').click();
  await until(() => !clock());
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument;
  await until(() => !gear().disabled);
  if (clock()) throw Error('Deleted clock reappeared after reload');
  openSettings();
  doc.querySelector('#add-widget').click();
  const addForm = doc.querySelector('#shortcut-form');
  const selectType = type => {
    addForm.elements.widgetType.value = type;
    addForm.elements.widgetType.dispatchEvent(new view.Event('change', {bubbles:true}));
  };
  selectType('clock');
  if (!addForm.elements.title.matches(':disabled') || addForm.elements.clockFormat.matches(':disabled') || addForm.elements.clockFormat.value !== '12') throw Error('Changing widget type did not show the saved clock settings');
  selectType('shortcut');
  if (addForm.elements.title.matches(':disabled') || !addForm.elements.clockFormat.matches(':disabled')) throw Error('Changing back did not restore shortcut fields');
  selectType('clock');
  addForm.requestSubmit();
  await until(clock);
  if (cell(clock()) !== '2:3' || !/[AP]M/i.test(clock().textContent)) throw Error('Clock restore lost saved position or format');
  const state = JSON.parse(localStorage.dashboard);
  for (let i=0; i<143; i++) state['shortcut:extra'+i] = {title:'Дополнительный '+i, url:'https://example.net/'+i};
  localStorage.dashboard = JSON.stringify(state);
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument;
  await until(() => doc.querySelectorAll('#board .widget').length === 144);
  openSettings();
  if (!doc.querySelector('#add-widget').disabled || cell(clock()) !== '2:3') throw Error('Full board did not preserve the clock or disable adding');
  doc.querySelector('#show-overflow').click();
  if (!doc.querySelector('#overflow-dialog').open || doc.querySelectorAll('#overflow-list a').length !== 3) throw Error('Overflow shortcuts are not available');
  doc.querySelector('#overflow-dialog').close();
  checkGrid();
  toggleLayout();
  const updated = () => doc.querySelector('#board a[href="https://example.org/new"]');
  if (updated()?.querySelector('.title').textContent !== 'Обновлённый ярлык') throw Error('Edited shortcut did not persist');
  action(updated(), 'Удалить').click();
  doc.querySelector('#delete-cancel').click();
  if (!updated()) throw Error('Cancel deleted a shortcut');
  action(updated(), 'Удалить').click();
  doc.querySelector('#delete-confirm').click();
  await until(() => !updated());
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument;
  await until(() => doc.querySelectorAll('#board .widget').length === 144);
  if (updated() || doc.querySelector('#show-overflow').textContent !== 'Ещё 2') throw Error('Deletion did not persist or release a cell');

  localStorage.dashboard = JSON.stringify({
    'widget:clock': {position:14, grid:12},
    'shortcut:resizable': {position:65, grid:12, title:'Размер ярлыка', url:'https://example.org/resizable'},
    'shortcut:blocker': {position:17, grid:12, title:'Сосед', url:'https://example.org/blocker'}
  });
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument;
  await until(() => doc.querySelectorAll('#board .widget').length === 3);
  if (doc.querySelector('.resize-handle')) throw Error('Resize handle visible outside edit mode');
  toggleLayout();
  const resizable = () => doc.querySelector('#board a[href="https://example.org/resizable"] .title');
  const size = node => [tile(node).style.gridColumnEnd, tile(node).style.gridRowEnd].join('/');
  const resizeKey = async (node, key, expected) => {
    const handle = tile(node()).querySelector('.resize-handle');
    if (!handle) throw Error('Resize handle missing');
    handle.focus();
    handle.dispatchEvent(new view.KeyboardEvent('keydown', {key, bubbles:true, cancelable:true}));
    await until(() => size(node()) === expected);
  };
  const font = node => parseFloat(view.getComputedStyle(node).fontSize);
  const clockBefore = font(clock());
  const shortcutBefore = font(resizable());
  await resizeKey(clock, 'ArrowRight', 'span 2/span 1');
  await resizeKey(clock, 'ArrowRight', 'span 3/span 1');
  await resizeKey(clock, 'ArrowDown', 'span 3/span 2');
  await resizeKey(clock, 'ArrowRight', 'span 3/span 2');
  await until(() => doc.querySelector('#status').textContent.includes('занят'));
  await resizeKey(resizable, 'ArrowDown', 'span 1/span 2');
  await resizeKey(resizable, 'ArrowRight', 'span 2/span 2');
  if (font(clock()) <= clockBefore || font(resizable()) <= shortcutBefore) throw Error('Widget content did not grow with the card');
  if (cell(clock()) !== '2:3' || cell(resizable()) !== '6:6') throw Error('Resize moved the top-left anchor');
  checkGrid();
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument;
  await until(() => doc.querySelectorAll('#board .widget').length === 3);
  if (size(clock()) !== 'span 3/span 2' || size(resizable()) !== 'span 2/span 2') throw Error('Widget sizes did not persist');
  toggleLayout();
  await resizeKey(clock, 'ArrowLeft', 'span 2/span 2');
  await resizeKey(clock, 'ArrowUp', 'span 2/span 1');
  toggleLayout();
  openSettings();
  doc.querySelector('#add-widget').click();
  const widgetForm = () => doc.querySelector('#shortcut-form');
  const chooseType = type => {
    widgetForm().elements.widgetType.value = type;
    widgetForm().elements.widgetType.dispatchEvent(new view.Event('change', {bubbles:true}));
  };
  if (!widgetForm().elements.widgetType.querySelector('[value="folder"]')) throw Error('Folder widget type is missing');
  chooseType('folder');
  if (!widgetForm().elements.url.matches(':disabled') || widgetForm().elements.folderTitle.matches(':disabled')) throw Error('Folder must ask for a name, not a URL');
  widgetForm().elements.folderTitle.value = '   '; widgetForm().requestSubmit();
  await until(() => doc.querySelector('#form-error').textContent.length > 0);
  widgetForm().elements.folderTitle.value = '  <b>Работа</b>  '; widgetForm().requestSubmit();
  const folder = () => doc.querySelector('#board button[data-folder]');
  await until(folder);
  if (folder().querySelector('.title').textContent !== '<b>Работа</b>' || folder().querySelector('b')) throw Error('Folder name was not trimmed or rendered as text');
  folder().focus(); folder().click();
  const folderDialog = () => doc.querySelector('#folder-dialog');
  const folderGrid = () => doc.querySelector('#folder-list');
  if (!folderDialog()?.open || doc.querySelector('#folder-heading').textContent !== '<b>Работа</b>') throw Error('Folder did not open with its name');
  const checkSlots = (count, canAdd = true) => {
    const grid = folderGrid();
    const cells = [...grid.children].map(node => node.getBoundingClientRect());
    if (cells.length !== count || cells.some(cell => cell.width < 80 || Math.abs(cell.width - cell.height) > 1)) throw Error('Expected only '+count+' real square tiles, got '+cells.length);
    if (Boolean(grid.querySelector('#folder-add')) !== canAdd || doc.querySelector('#folder-move')) throw Error('Add must be a tile in view mode only');
  };
  checkSlots(1);
  if (folderDialog().getBoundingClientRect().width > 300) throw Error('An empty folder should open in a compact dialog');
  frame.width = 373; frame.height = 281;
  checkSlots(1);
  frame.width = 720; frame.height = 480;
  doc.querySelector('#folder-close').click();
  if (folderDialog().open || doc.activeElement !== folder()) throw Error('Closing the folder did not return focus');
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(folder);
  if (folder().querySelector('.title').textContent !== '<b>Работа</b>') throw Error('Folder did not persist');
  folder().click();
  const addInside = () => {
    const button = doc.querySelector('#folder-add');
    if (!button) throw Error('Folder has no Add widget action');
    button.click();
    if (!widgetForm().closest('dialog').open || !folderDialog().open) throw Error('Adding a widget did not keep the folder open');
    if (!widgetForm().elements.widgetType.querySelector('[value="folder"]').disabled) throw Error('Nested folders are not supported');
  };
  const inside = () => doc.querySelector('#folder-list a[href="https://example.org/folder-only"]');
  addInside();
  widgetForm().elements.title.value = 'Внутри папки';
  widgetForm().elements.url.value = 'example.org/folder-only';
  widgetForm().requestSubmit();
  await until(inside);
  checkSlots(2);
  if (doc.querySelector('#board a[href="https://example.org/folder-only"]')) throw Error('Folder contents leaked onto the board');
  doc.querySelector('#folder-close').click();
  openSettings();
  doc.querySelector('#enable-availability').click();
  await until(() => frame.contentWindow.serviceChecks.includes('https://example.org/folder-only'));
  doc.querySelector('#close-settings').click();
  folder().click();
  await until(() => inside()?.dataset.serviceStatus === 'available');
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(folder);
  folder().click();
  if (!inside()?.textContent.includes('Внутри папки')) throw Error('Folder contents did not persist');
  addInside();
  if (!widgetForm().elements.widgetType.querySelector('[value="clock"]').disabled) throw Error('Folder permits a duplicate clock');
  widgetForm().querySelector('[data-cancel]').click();
  const folderId = folder().dataset.folder;
  addInside();
  chooseType('move');
  widgetForm().elements.widget.value = 'widget:clock';
  widgetForm().requestSubmit();
  await until(() => doc.querySelector('#folder-list #clock'));
  if (doc.querySelector('#board #clock')) throw Error('Moving the clock left a duplicate on the board');
  const editFolder = () => doc.querySelector('#folder-edit');
  const returnButtons = () => [...folderGrid().querySelectorAll('[data-return]')];
  if (editFolder()?.getAttribute('aria-pressed') !== 'false' || returnButtons().length) throw Error('Return crosses must not be shown in view mode');
  editFolder().click();
  if (editFolder().getAttribute('aria-pressed') !== 'true' || returnButtons().length !== 2 || returnButtons().some(button => !button.querySelector('svg'))) throw Error('Edit mode must reveal a cross on each widget');
  checkSlots(2, false);
  editFolder().click();
  if (returnButtons().length) throw Error('Switching off edit mode did not hide the crosses');
  editFolder().click();
  doc.querySelector('#folder-list [data-return="widget:clock"]').click();
  await until(() => doc.querySelector('#board #clock') && !doc.querySelector('#folder-list #clock'));
  if (size(clock()) !== 'span 2/span 1') throw Error('Moving the clock lost its size');
  const moveOut = () => inside()?.closest('li')?.querySelector('[data-return]');
  if (!moveOut()) throw Error('Folder cannot return a shortcut to the board');
  doc.querySelector('#folder-close').click();
  toggleLayout();
  action(folder(), 'Изменить').click();
  if (widgetForm().elements.folderTitle.value !== '<b>Работа</b>') throw Error('Folder editor did not prefill the name');
  widgetForm().elements.folderTitle.value = 'Проекты'; widgetForm().requestSubmit();
  await until(() => folder().textContent.trim() === 'Проекты');
  action(folder(), 'Удалить').click();
  doc.querySelector('#delete-confirm').click();
  await until(() => doc.querySelector('#delete-form [role=alert]').textContent.includes('Переместите'));
  doc.querySelector('#delete-cancel').click();
  toggleLayout();
  folder().click();
  if (editFolder().getAttribute('aria-pressed') !== 'false' || returnButtons().length) throw Error('Reopening the folder did not reset its mode');
  editFolder().click();
  moveOut().click();
  const boardShortcut = () => doc.querySelector('#board a[href="https://example.org/folder-only"]');
  await until(() => boardShortcut() && !inside());
  checkSlots(0, false);
  doc.querySelector('#folder-close').click();
  toggleLayout();
  action(folder(), 'Удалить').click(); doc.querySelector('#delete-confirm').click();
  await until(() => !folder());
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(boardShortcut);
  if (folder() || JSON.parse(localStorage.dashboard)[folderId]) throw Error('Empty folder deletion did not persist');
  const fullBoard = {
    'widget:clock': {hidden:true, format:'12'},
    'folder:full': {title:'Папка на полной доске', position:0, grid:12},
    'folder:other': {title:'Другая папка', position:1, grid:12}
  };
  for (let i=2; i<144; i++) fullBoard['shortcut:full'+i] = {title:'Ярлык '+i, url:'https://example.net/'+i, position:i, grid:12};
  localStorage.dashboard = JSON.stringify(fullBoard);
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(folder);
  doc.querySelector('[data-folder="folder:full"]').click();
  addInside();
  chooseType('clock');
  if (widgetForm().elements.widgetType.selectedOptions[0].disabled) throw Error('Hidden clock must be available inside a folder on a full board');
  widgetForm().requestSubmit();
  await until(() => /[AP]M/i.test(doc.querySelector('#folder-list #clock')?.textContent));
  editFolder().click();
  doc.querySelector('#folder-list [data-return="widget:clock"]').click();
  await until(() => doc.querySelector('#folder-error').textContent.includes('нет свободного места'));
  if (doc.querySelector('#board #clock') || !doc.querySelector('#folder-list #clock')) throw Error('Failed return changed the clock location');
  doc.querySelector('#folder-close').click();
  doc.querySelector('[data-folder="folder:other"]').click();
  if (folderGrid().querySelector('.widget')) throw Error('Widgets from one folder appeared in another');
  const crowdedFolder = {'folder:legacy': {title:'Большая папка', position:1, grid:12},
    'widget:clock': {position:24, grid:12, width:2, height:2, format:'12'}};
  for (let i=0; i<40; i++) crowdedFolder['shortcut:crowded'+i] = {title:'Ярлык '+i, url:'https://example.net/'+i, folderId:'folder:legacy', grid:12};
  localStorage.dashboard = JSON.stringify(crowdedFolder);
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(folder);
  folder().click();
  const checkCrowded = () => {
    checkSlots(41);
    const grid = folderGrid();
    if (grid.querySelectorAll('a').length !== 40 || grid.scrollHeight <= grid.clientHeight) throw Error('Large folders must keep every widget and scroll');
    grid.scrollTop = grid.scrollHeight;
    if (grid.lastElementChild.getBoundingClientRect().bottom > grid.getBoundingClientRect().bottom + 1) throw Error('Scrolling does not reach Add');
    grid.scrollTop = 0;
    return [...grid.children].filter(tile => tile.offsetTop === grid.firstElementChild.offsetTop).length;
  };
  const wideColumns = checkCrowded();
  frame.width = 373; frame.height = 281;
  if (checkCrowded() >= wideColumns) throw Error('The folder grid must use fewer columns at narrower widths');
  frame.width = 720; frame.height = 480;
  doc.querySelector('#folder-close').click();
  openSettings();
  doc.querySelector('#add-widget').click();
  const iconPage = location.origin + '/site/path?tab=about#test';
  widgetForm().elements.title.value = 'Сайт с иконкой';
  widgetForm().elements.url.value = iconPage;
  widgetForm().requestSubmit();
  const directIcon = () => doc.querySelector('#board a[href="'+iconPage+'"] img');
  await until(() => doc.querySelector('#board a[href="'+iconPage+'"]'));
  if (!directIcon()) throw Error('New shortcut has no favicon image');
  const boardLink = directIcon().closest('a');
  if (boardLink.title !== iconPage || boardLink.querySelector('.title').textContent !== 'Сайт с иконкой') throw Error('Board shortcut must show the full service URL in the tooltip without changing its label');
  await until(() => directIcon()?.naturalWidth === 3);
  if (new URL(directIcon().currentSrc).pathname !== '/favicon.ico' || directIcon().alt !== '') throw Error('Shortcut icon must use the site root and not repeat its accessible label');
  const checkIconBounds = img => {
    const card = img.closest('a');
    const icon = img.getBoundingClientRect();
    const title = card.querySelector('.title').getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    if (!icon.width || Math.abs(icon.width - icon.height) > 1 || icon.top < bounds.top || icon.bottom > title.top || title.bottom > bounds.bottom) throw Error('Favicon must fit above the shortcut title');
  };
  checkIconBounds(directIcon());
  frame.width = 373; frame.height = 281;
  checkIconBounds(directIcon());
  frame.width = 720; frame.height = 480;
  folder().click();
  const cachedPage = 'https://example.net/0';
  const cachedIcon = () => folderGrid().querySelector('a[href="'+cachedPage+'"] img');
  await until(() => cachedIcon()?.naturalWidth === 5);
  const folderLink = cachedIcon().closest('a');
  if (folderLink.title !== cachedPage || folderLink.querySelector('.title').textContent !== 'Ярлык 0') throw Error('Folder shortcut must show the service URL in the tooltip without changing its label');
  if (cachedIcon().getBoundingClientRect().width < 54) throw Error('A folder shortcut should display a favicon at least 54 px wide at 720×480');
  frame.width = 373; frame.height = 281;
  checkIconBounds(cachedIcon());
  if (cachedIcon().getBoundingClientRect().width < 48) throw Error('A folder favicon should remain prominent at 373×281');
  frame.width = 720; frame.height = 480;
  const cacheUrl = new URL(cachedIcon().currentSrc);
  if (cacheUrl.pathname !== '/_favicon/' || cacheUrl.searchParams.get('pageUrl') !== cachedPage || cacheUrl.searchParams.get('size') !== '128') throw Error('Missing direct icon must fall back to a larger Chrome favicon');
  checkIconBounds(cachedIcon());
  const missingIcon = () => folderGrid().querySelector('a[href="https://example.net/1"] img');
  await until(() => missingIcon()?.naturalWidth > 0);
  if (!missingIcon().currentSrc.endsWith('/icons/shortcut-fallback.svg')) throw Error('Missing Chrome favicon must use the bundled placeholder');
  const beforeContents = [...folderGrid().querySelectorAll('a')].map(link => link.href);
  doc.querySelector('#folder-close').click();
  const before = [cell(clock()), size(clock()), cell(folder()), cell(directIcon()), size(directIcon())].join('|');
  let exported;
  let downloadName;
  view.URL.createObjectURL = blob => { exported = blob; return 'blob:fixture'; };
  view.URL.revokeObjectURL = () => {};
  view.HTMLAnchorElement.prototype.click = function () { downloadName = this.download; };
  openSettings();
  const exportButton = doc.querySelector('#export-config');
  const importButton = doc.querySelector('#import-config');
  if (exportButton?.textContent !== 'Экспорт конфигурации' || importButton?.textContent !== 'Импорт конфигурации' || !settings().contains(exportButton) || !settings().contains(importButton)) throw Error('Missing configuration actions in board settings');
  exportButton.click();
  await until(() => exported && downloadName);
  const exportedText = await exported.text();
  if (exported.type !== 'application/json' || !downloadName.endsWith('.json') || JSON.parse(exportedText).widgets.length !== 43) throw Error('Download does not contain all active widgets');
  localStorage.dashboard = JSON.stringify({'widget:clock':{hidden:true}, 'shortcut:old':{title:'Старый', url:'https://example.net/old'}, unrelated:'keep'});
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(() => doc.querySelector('[data-id="shortcut:old"]'));
  const pick = text => {
    openSettings();
    let input;
    const win = frame.contentWindow;
    win.HTMLInputElement.prototype.click = function () { input = this; };
    doc.querySelector('#import-config').click();
    if (input?.type !== 'file' || !input.accept.split(',').includes('.json')) throw Error('Import did not invoke the JSON file picker');
    const files = new win.DataTransfer();
    files.items.add(new win.File([text], 'dashboard.json', {type:'application/json'}));
    input.files = files.files;
    input.dispatchEvent(new win.Event('change'));
  };
  pick(exportedText);
  await until(() => doc.querySelector('#import-dialog')?.open);
  doc.querySelector('#import-dialog [data-cancel]').click();
  if (!doc.querySelector('[data-id="shortcut:old"]')) throw Error('Cancelling import replaced the board');
  if (settings().open) doc.querySelector('#close-settings').click();
  pick(exportedText);
  await until(() => doc.querySelector('#import-dialog').open);
  doc.querySelector('#import-dialog [type=submit]').click();
  await until(() => folder() && directIcon() && !doc.querySelector('[data-id="shortcut:old"]'));
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(folder);
  if ([cell(clock()), size(clock()), cell(folder()), cell(directIcon()), size(directIcon())].join('|') !== before) throw Error('Import did not restore rendered positions and sizes after reload');
  if (JSON.parse(localStorage.dashboard).unrelated !== 'keep') throw Error('Import changed unrelated storage');
  folder().click();
  const restored = [...folderGrid().querySelectorAll('a')].map(link => link.href);
  if (restored.length !== 40 || restored.join('|') !== beforeContents.join('|')) throw Error('Import did not restore ordered folder contents');
  doc.querySelector('#folder-close').click();
  const saved = localStorage.dashboard;
  pick('{');
  await until(() => doc.querySelector('#config-error')?.textContent.includes('JSON'));
  if (doc.querySelector('#import-dialog').open || localStorage.dashboard !== saved) throw Error('Invalid JSON changed saved board');
  const fixture = {
    'folder:text': {title:'Резервные копии', position:0, grid:12},
    'shortcut:text': {title:'Удалённый доступ', url:iconPage, position:1, grid:12},
    'shortcut:long': {title:'Видеонаблюдение'.repeat(5), url:iconPage, position:2, grid:12, height:3, width:2},
  };
  localStorage.dashboard = JSON.stringify(fixture);
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(folder);
  const textCard = id => doc.querySelector('[data-id="'+id+'"] .card');
  const checkTextFits = card => {
    const bounds = card.getBoundingClientRect();
    const controls = card.parentElement.querySelector('.widget-actions')?.getBoundingClientRect();
    const bottom = controls ? controls.top : bounds.bottom;
    for (const child of card.children) {
      if (child.matches('.host') && frame.contentWindow.getComputedStyle(child).display === 'none') continue;
      const rect = child.getBoundingClientRect();
      if (!rect.height || rect.top < bounds.top || rect.bottom > bottom + .5) throw Error('Widget contents cross the vertical boundary: '+card.title);
    }
  };
  frame.width = 1600; frame.height = 1080;
  const largeShortcut = textCard('shortcut:long');
  if (Math.abs(largeShortcut.querySelector('img').getBoundingClientRect().width - 120) > 1) throw Error('A large shortcut must support a 120 px favicon (3× the old 40 px maximum)');
  if (!largeShortcut.querySelector('.host').getBoundingClientRect().height) throw Error('A large shortcut should still display the host');
  checkTextFits(largeShortcut);
  frame.width = 720; frame.height = 480;
  const label = folder().querySelector('.title');
  if (label.scrollWidth > label.clientWidth || label.scrollHeight > label.clientHeight || label.getBoundingClientRect().height < parseFloat(frame.contentWindow.getComputedStyle(label).lineHeight) * 1.8) throw Error('Compact folder should display both words of its name on two lines');
  for (const editing of [false, true]) {
    if (editing) toggleLayout();
    for (const [width, height] of [[720,480], [373,281], [720,960], [1600,360]]) {
      frame.width = width; frame.height = height;
      for (const id of Object.keys(fixture)) checkTextFits(textCard(id));
    }
  }
  frame.width = 720; frame.height = 480;
  toggleLayout();
  openSettings();
  doc.querySelector('#add-widget').click();
  const rateForm = doc.querySelector('#shortcut-form');
  rateForm.elements.widgetType.value = 'rates';
  rateForm.elements.widgetType.dispatchEvent(new view.Event('change', {bubbles:true}));
  const rateCard = () => doc.querySelector('#board .rates-card');
  const pairs = () => [...doc.querySelectorAll('#rate-pairs .rate-pair')];
  if (pairs().length !== 3 || doc.querySelector('#rates-fields').hidden) throw Error('Rate pair settings did not open');
  rateForm.requestSubmit();
  await until(() => rateCard()?.querySelector('.rates-access:not([hidden])'));
  const dimensions = size(rateCard());
  if (tile(rateCard()).style.gridColumnEnd !== 'span 2' || tile(rateCard()).style.gridRowEnd !== 'span 2') throw Error('Rates widget did not start at 2×2');
  const access = rateCard().querySelector('.rates-access');
  if (access.getBoundingClientRect().bottom > rateCard().getBoundingClientRect().bottom) throw Error('Access button is clipped');
  if (frame.contentWindow.rateRequests.length) throw Error('Rates were fetched before permission');
  access.click();
  const displayedRate = pair => [...rateCard().querySelectorAll('dt')].find(label => label.textContent === pair)?.nextElementSibling.textContent;
  const number = pair => Number(displayedRate(pair)?.replace(/\\s/g, '').replace(',', '.'));
  await until(() => number('USD/RUB') === 100 && number('EUR/RUB') === 110 && number('BTC/USD') === 50000);
  if (frame.contentWindow.rateRequests.length !== 2) throw Error('Providers were not shared across pairs');
  toggleLayout();
  const rateResize = tile(rateCard()).querySelector('.resize-handle');
  for (const key of ['ArrowLeft', 'ArrowUp']) rateResize.dispatchEvent(new view.KeyboardEvent('keydown', {key, bubbles:true, cancelable:true}));
  await until(() => doc.querySelector('#status').textContent.length > 0);
  if (size(rateCard()) !== dimensions) throw Error('Keyboard resized the rates widget below its minimum');
  action(rateCard(), 'Изменить').click();
  if (pairs()[2].querySelector('select').value !== 'BTC') throw Error('Rates settings did not prefill the saved pairs');
  pairs()[2].querySelectorAll('select')[1].value = 'RUB';
  doc.querySelector('#add-rate-pair').click();
  pairs().at(-1).querySelector('select').value = 'ETH';
  rateForm.requestSubmit();
  await until(() => number('BTC/RUB') === 5000000 && number('ETH/EUR') === 1818.182);
  const position = cell(rateCard());
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(rateCard);
  if (cell(rateCard()) !== position || size(rateCard()) !== dimensions || displayedRate('BTC/RUB') === undefined) throw Error('Rates settings or geometry did not survive reload');
  toggleLayout();
  action(rateCard(), 'Удалить').click();
  doc.querySelector('#delete-confirm').click();
  await until(() => !rateCard());
  toggleLayout();
  openSettings();
  doc.querySelector('#add-widget').click();
  const playerForm = doc.querySelector('#shortcut-form');
  playerForm.elements.widgetType.value = 'player';
  playerForm.elements.widgetType.dispatchEvent(new view.Event('change', {bubbles:true}));
  const playlist = playerForm.elements.playlist;
  playlist.value = 'https://example.net/playlist?list=PLExample12345';
  playerForm.requestSubmit();
  await until(() => doc.querySelector('#form-error').textContent.includes('YouTube'));
  playlist.value = 'https://music.youtube.com/playlist?list=PLExample12345&si=example';
  playerForm.requestSubmit();
  frame.height = 600;
  const playerCard = () => doc.querySelector('#board .player-card');
  const playerFrame = () => playerCard()?.querySelector('.player-video iframe');
  const playerButton = () => playerCard().querySelector('[data-play]');
  const command = name => playerCard().querySelector('[data-' + name + ']');
  const rows = () => [...playerCard().querySelectorAll('.player-tracks button')];
  await until(playerCard);
  if (playerFrame() || doc.querySelector('#player-dialog')) throw Error('The board must have an inline player that connects on demand');
  view.denyPermissions = true;
  playerButton().click();
  await until(() => playerCard().querySelector('.player-status').textContent.includes('не выдан'));
  if (playerFrame()) throw Error('YouTube loaded after denial');
  view.denyPermissions = false;
  playerButton().click();
  try {
    await until(() => rows().length === 3);
  } catch (error) {
    throw Error(error.message + ' / ' + playerCard().querySelector('.player-status').textContent + ' / frame: ' + Boolean(playerFrame()));
  }
  await until(() => rows()[0].textContent === 'Первый тестовый трек');
  const startedFrame = playerFrame();
  const embed = new URL(new URL(startedFrame.src).searchParams.get('src'));
  if (embed.origin !== 'https://www.youtube.com' || embed.searchParams.get('list') !== 'PLExample12345' ||
      embed.searchParams.get('enablejsapi') !== '1' || embed.searchParams.get('autoplay') ||
      embed.searchParams.get('si')) throw Error('Unexpected YouTube embed URL');
  const { width: playerWidth, height: playerHeight } = startedFrame.getBoundingClientRect();
  if (playerWidth !== 200 || playerHeight !== 200) throw Error('Expected compact 200×200 YouTube viewport');
  const rule = view.playerRules[0];
  if (rule.condition.initiatorDomains[0] !== view.chrome.runtime.id || rule.condition.resourceTypes.join() !== 'sub_frame' ||
      !embed.href.startsWith(rule.condition.urlFilter.slice(1)) ||
      'https://www.youtube.com/watch?v=test'.startsWith(rule.condition.urlFilter.slice(1))) throw Error('YouTube rule does not match only embedded player requests');
  playerButton().click();
  await until(() => playerButton().title === 'Пауза');
  command('next').click();
  await until(() => rows()[1].hasAttribute('aria-current'));
  command('previous').click();
  await until(() => rows()[0].hasAttribute('aria-current'));
  rows()[2].click();
  await until(() => rows()[2].hasAttribute('aria-current'));
  command('seek').value = '78';
  command('seek').dispatchEvent(new view.Event('change', {bubbles:true}));
  await until(() => playerCard().querySelector('[data-elapsed]').textContent === '1:18');
  command('volume').value = '46';
  command('volume').dispatchEvent(new view.Event('input', {bubbles:true}));
  await until(() => playerCard().querySelector('[data-duration]').textContent === '3:00');
  playerButton().click();
  await until(() => playerButton().title === 'Воспроизвести');
  toggleLayout();
  if (playerFrame() !== startedFrame) throw Error('Layout mode recreated the running iframe');
  toggleLayout();
  command('player-settings').click();
  if (playlist.value !== 'https://www.youtube.com/playlist?list=PLExample12345') throw Error('Player settings did not prefill the saved playlist');
  playlist.value = 'https://youtu.be/example?list=PLReplacement123';
  playerForm.requestSubmit();
  await until(() => !playerFrame());
  ready=loaded(); frame.contentWindow.location.reload(); await ready;
  doc=frame.contentDocument; await until(playerCard);
  playerButton().click();
  await until(() => playerFrame()?.src.includes('PLReplacement123'));
  openSettings();
  doc.querySelector('#add-widget').click();
  const vaultForm = doc.querySelector('#shortcut-form');
  vaultForm.elements.widgetType.value = 'vault';
  vaultForm.elements.widgetType.dispatchEvent(new frame.contentWindow.Event('change'));
  vaultForm.requestSubmit();
  const vaultTile = () => doc.querySelector('#board .vault-card');
  await until(vaultTile);
  const vaultPopup = doc.querySelector('#vault-dialog');
  const vaultStatus = doc.querySelector('#vault-status');
  const vaultRows = () => [...doc.querySelectorAll('#vault-records tr')];
  vaultTile().click();
  await until(() => vaultStatus.textContent.includes('Подключите passwordSafe'));
  doc.querySelector('#vault-settings').click();
  doc.querySelector('#vault-key').value = 'a'.repeat(32) + '.' + 'b'.repeat(64);
  doc.querySelector('#vault-connect').click();
  await until(() => doc.querySelector('#vault-connection-status').textContent === 'passwordSafe подключён.');
  if (doc.querySelector('#vault-key').value) throw Error('The key input was not cleared');
  vaultForm.requestSubmit();
  await until(() => !vaultForm.closest('dialog').open);
  vaultTile().click();
  await until(() => vaultRows().length === 2);
  if (frame.contentWindow.vaultOffsets.join() !== '0,1' || frame.contentWindow.vaultPasswordReads !== 0 ||
      doc.querySelector('#vault-records b')) throw Error('The vault did not load metadata as text across both pages');
  const vaultSearch = doc.querySelector('#vault-search');
  vaultSearch.value = 'ВТОРАЯ';
  vaultSearch.dispatchEvent(new frame.contentWindow.Event('input'));
  if (vaultRows().length !== 1) throw Error('Vault search did not filter the list');
  vaultRows()[0].querySelector('button').click();
  if (!doc.querySelector('#vault-visit').disabled) throw Error('An unsafe service URL can be opened');
  doc.querySelector('#vault-clear').click();
  vaultRows()[0].querySelector('button').click();
  doc.querySelector('#vault-copy-login').click();
  await until(() => vaultStatus.textContent === 'Логин скопирован.');
  doc.querySelector('#vault-copy-password').click();
  await until(() => vaultStatus.textContent === 'Пароль скопирован.');
  if (frame.contentWindow.vaultPasswordReads !== 1 || frame.contentWindow.clipboardWrites.length !== 2 ||
      doc.querySelector('#vault-visit').disabled) throw Error('Vault row actions did not use the selected entry');
  vaultPopup.close();
  await until(() => vaultRows().length === 0);
  document.querySelector('#result').textContent='PASS';
} catch(error) { document.querySelector('#result').textContent='FAIL: '+error.message; }
await fetch('/result', {method:'POST', body:document.querySelector('#result').textContent});
</script>`;
const bridge = `window.updateChecks = 0;
window.optionalHostPermissions = ['http://*/*', 'https://*/*'];
window.serviceChecks = [];
window.rateRequests = [];
window.vaultOffsets = [];
window.vaultPasswordReads = 0;
window.clipboardWrites = [];
let vaultConnected = false;
Object.defineProperty(navigator, 'clipboard', {value: {
  async writeText(value) { if (value !== 'test login') throw Error('Wrong login'); window.clipboardWrites.push('login'); },
  async write(items) { if (await (await items[0].getType('text/plain')).text() !== 'test password') throw Error('Wrong password'); window.clipboardWrites.push('password'); }
}});
const serviceOrigins = new Set();
const permissionAdded = new Set(), permissionRemoved = new Set();
const permissions = {
  async contains({origins}) { return origins.every(origin => serviceOrigins.has(origin)); },
  async request({origins, permissions}) {
    if (permissions?.join() === 'nativeMessaging') return true;
    if (window.permissionRequestError) throw Error(window.permissionRequestError);
    if (window.denyPermissions) return false;
    window.requestedServiceOrigins = origins;
    for (const origin of origins) serviceOrigins.add(origin);
    for (const notify of permissionAdded) notify({origins});
    return true;
  },
  onAdded: {addListener: listener => permissionAdded.add(listener)},
  onRemoved: {addListener: listener => permissionRemoved.add(listener)}
};
window.revokeServicePermissions = () => {
  const origins = [...serviceOrigins];
  serviceOrigins.clear();
  for (const notify of permissionRemoved) notify({origins});
};
window.fetch = async (url, options) => {
  if (options?.method === 'HEAD') {
    if (!serviceOrigins.has(new URL(url).origin + '/*')) throw Error('Missing host grant');
    window.serviceChecks.push(url);
    return new Response(null, {status: url.endsWith('/moved') ? 503 : 204});
  }
  if (new URL(url).pathname === '/oembed') {
    const video = new URL(url).searchParams.get('url');
    return Response.json({title:video.endsWith('ExampleVid1') ? 'Первый тестовый трек' : 'Тестовый трек'});
  }
  if (['www.cbr.ru', 'api.coinbase.com'].includes(new URL(url).hostname)) {
    if (!serviceOrigins.has(new URL(url).origin + '/*')) throw Error('Missing rate provider grant');
    window.rateRequests.push(url);
    if (new URL(url).hostname === 'api.coinbase.com') {
      return Response.json({data:{currency:'USD', rates:{BTC:'0.00002', ETH:'0.0005'}}});
    }
    return new Response('<ValCurs Date="11.12.2026"><Valute><CharCode>USD</CharCode><Nominal>1</Nominal><Value>100,0000</Value></Valute><Valute><CharCode>EUR</CharCode><Nominal>10</Nominal><Value>1100,0000</Value></Valute></ValCurs>');
  }
  if (url !== 'https://api.github.com/repos/chikagonight/pegboard_cn/releases/latest') throw Error('Unexpected request: ' + url);
  window.updateChecks++;
  if (window.latestReleaseMissing) return new Response(null, {status:404});
  return Response.json({tag_name:'v0.4.10', assets:[{name:'extension_archive.zip'}]});
};
Object.defineProperty(window, 'chrome', {value: {permissions, declarativeNetRequest: {
async updateSessionRules({addRules}) { window.playerRules = addRules ?? []; }
}, runtime: {
id: 'abcdefghijklmnopabcdefghijklmnop',
getManifest: () => ({version:'0.4.9', optional_host_permissions: window.optionalHostPermissions}),
getURL: path => new URL(path, location.origin).href,
async sendMessage(message) {
  switch (message.operation) {
    case 'status': return {ok:true, connected:vaultConnected};
    case 'connect': vaultConnected = message.key?.length === 97; return {ok:vaultConnected};
    case 'list':
      if (!vaultConnected) return {ok:false, error:'disconnected'};
      window.vaultOffsets.push(message.offset);
      return message.offset === 0
        ? {ok:true, records:[{id:'one', name:'<b>Первая</b>', site:'https://example.test/', login:'test login'}], next_offset:1}
        : {ok:true, records:[{id:'two', name:'Вторая', site:'javascript:alert(1)', login:''}], next_offset:null};
    case 'password':
      window.vaultPasswordReads++;
      return message.id === 'one' ? {ok:true, password:'test password'} : {ok:false, error:'missing'};
  }
}}, storage: {local: {
async get(key) { const state=JSON.parse(localStorage.dashboard ?? '{}'); return key===null ? state : {[key]:state[key]}; },
async set(items) { localStorage.dashboard=JSON.stringify({...JSON.parse(localStorage.dashboard ?? '{}'), ...items}); },
async remove(key) { const state=JSON.parse(localStorage.dashboard ?? '{}'); delete state[key]; localStorage.dashboard=JSON.stringify(state); }
}, onChanged: {addListener() {}}}}});`;
const youtubeFixture = `const playlist = ['ExampleVid1', 'ExampleVid2', 'ExampleVid3'];
let index = 0, currentTime = 0, volume = 100, playerState = 5;
const publish = (event, id, type) => event.source.postMessage(JSON.stringify({
  id, event: type, info: { playlist, playlistIndex: index, currentTime, volume, playerState, duration: volume === 46 ? 180 : 240 },
}), event.origin);
window.addEventListener('message', event => {
  if (event.source !== parent || event.origin !== location.origin) return;
  const message = JSON.parse(event.data);
  if (message.event === 'listening') {
    publish(event, message.id, 'initialDelivery');
    return;
  }
  if (message.event !== 'command') return;
  const value = message.args[0];
  switch (message.func) {
    case 'nextVideo': index++; currentTime = 0; playerState = 1; break;
    case 'previousVideo': index--; currentTime = 0; playerState = 1; break;
    case 'playVideoAt': index = value; currentTime = 0; playerState = 1; break;
    case 'playVideo': playerState = 1; break;
    case 'pauseVideo': playerState = 2; break;
    case 'seekTo': currentTime = value; break;
    case 'setVolume': volume = value; break;
    default: return;
  }
  publish(event, message.id, 'infoDelivery');
});`;
const result = Promise.withResolvers();
const server = createServer(async (req, res) => {
  try {
    if (req.url === '/result' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      res.writeHead(204).end();
      result.resolve(body);
      return;
    }
    if (req.url === '/') return res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(harness);
    if (req.url === '/youtube-fixture.js') return res.writeHead(200, {'Content-Type':'text/javascript'}).end(youtubeFixture);
    if (req.url === '/bridge.js') return res.writeHead(200, {'Content-Type':'text/javascript'}).end(bridge);
    if (req.url === '/favicon.ico' && !req.headers.referer) {
      return res.writeHead(200, {'Content-Type':'image/svg+xml'}).end('<svg xmlns="http://www.w3.org/2000/svg" width="3" height="3"><path d="M0 0h3v3H0z"/></svg>');
    }
    const request = new URL(req.url, 'http://127.0.0.1');
    if (request.pathname === '/_favicon/' && request.searchParams.get('pageUrl') === 'https://example.net/0') {
      return res.writeHead(200, {'Content-Type':'image/svg+xml'}).end('<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"><path d="M0 0h5v5H0z"/></svg>');
    }
    if (req.url === '/icons/shortcut-fallback.svg') {
      const icon = await readFile(new URL('icons/shortcut-fallback.svg', source));
      return res.writeHead(200, {'Content-Type':'image/svg+xml'}).end(icon);
    }
    const name = request.pathname.slice(1);
    if (!/^[\w.-]+\.(html|css|mjs)$/.test(name)) return res.writeHead(404).end();
    const fixture = ['youtube-frame.html', 'youtube-frame.css'].includes(name);
    let data = await readFile(new URL(name, fixture ? new URL('./fixtures/', import.meta.url) : source), 'utf8');
    if (name === 'youtube-frame.mjs') data = data.replace("'https://www.youtube.com'", 'location.origin');
    if (name === 'youtube-player.mjs') data = data.replace(
      'frame.src = playerUrl(item.playlistId, runtime.id, location.origin);',
      "frame.src = '/youtube-frame.html?src=' + encodeURIComponent(playerUrl(item.playlistId, runtime.id, location.origin));");

    const types = {html:'text/html; charset=utf-8', css:'text/css', mjs:'text/javascript'};
    const csp = "script-src 'self' 'unsafe-inline'; object-src 'none'; img-src 'self'; frame-src 'self'";
    res.writeHead(200, {'Content-Type':types[name.split('.').at(-1)],
      'Content-Security-Policy': csp});
    res.end(name === 'dashboard.html' ? data.replace('<head>', '<head><script src="/bridge.js"></script>') : data);
  } catch { res.writeHead(404).end(); }
});
const profile = await mkdtemp(join(tmpdir(), 'dashboard-chrome-'));
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  const child = spawn(process.env.CHROME_BIN || 'google-chrome', ['--headless', '--disable-gpu', '--disable-background-networking', '--enable-logging=stderr', '--no-first-run', `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`], {stdio:['ignore', 'ignore', 'pipe']});
  let stderr = '';
  child.stderr.on('data', data => stderr += data);
  child.on('error', result.reject);
  child.on('close', code => result.reject(new Error(`Chrome exited with code ${code}\n${stderr}`)));
  const timer = setTimeout(() => result.reject(new Error('Chrome did not report a smoke-test result')), 25000);
  try {
    const outcome = await result.promise;
    const diagnostics = stderr.split('\n').filter(line => line.includes('CONSOLE') && !line.includes('favicon.ico')).slice(-20).join('\n');
    assert.equal(outcome, 'PASS', `${outcome}\n${diagnostics}`);
    assert.ok(manifest.permissions?.includes('favicon'), 'Manifest must allow the Chrome favicon fallback');
    console.log('PASS: Chrome verified board and folders, service indicators, vertical text fitting, favicons, currency rates, YouTube, passwordSafe and JSON import/export (test APIs).');
  } finally {
    clearTimeout(timer);
    child.kill();
  }
} finally { server.close(); }
