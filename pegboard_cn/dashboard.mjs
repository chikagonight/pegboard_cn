import { arrange, clockId, side } from './layout.mjs';
import { bindBoardInteraction, place } from './board-interaction.mjs';
import { dashboardStore } from './storage.mjs';
import { bindWidgetEditing } from './widget-editing.mjs';
import { isFolder, partitionWidgets, planFolderMove } from './folders.mjs';
import { bindConfigurationActions } from './configuration-actions.mjs';
import { bindReleaseUpdates } from './release-updates.mjs';
import { bindShortcutAvailability } from './shortcut-availability.mjs';
import { shortcutPrefix } from './shortcuts.mjs';

import { isRates, ratesTitle } from './rates.mjs';
import { bindRatesCards } from './rates-card.mjs';

import { isPlayer, playerTitle, playlistUrl } from './youtube.mjs';
import { bindYouTubePlayer } from './youtube-player.mjs';
import { isVault, vaultTitle } from './passwordsafe.mjs';
import { bindVaultPopup } from './passwordsafe-widget.mjs';

const $ = id => document.getElementById(id);
const timeFormat = new Intl.DateTimeFormat('ru-RU', {hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const timeFormat12 = new Intl.DateTimeFormat('en-GB', {hour:'2-digit', minute:'2-digit', hourCycle:'h12'});
const dateFormat = new Intl.DateTimeFormat('ru-RU', {weekday:'long', day:'numeric', month:'long'});
function renderClock() {
  const clock = $('clock');
  if (!clock) return;
  const now = new Date();
  const time = timeFormat.format(now);
  clock.dateTime = time;
  clock.textContent = clock.dataset.format === '12' ? timeFormat12.format(now).toUpperCase() : time;
  $('date').textContent = dateFormat.format(now);
}
setInterval(renderClock, 1000);

const store = dashboardStore(chrome.storage);
const board = $('board');
board.style.setProperty('--grid-side', side);
const gear = $('board-settings');
const settings = $('settings-dialog');
const add = $('add-widget');
const edit = $('edit-layout');
const overflowButton = $('show-overflow');
const widgetEditing = bindWidgetEditing(store, refreshBoard);
bindConfigurationActions(store, refreshBoard);
bindReleaseUpdates($('check-update'), $('update-status'), $('update-link'));
const availability = bindShortcutAvailability($('enable-availability'), $('availability-message'), chrome.permissions);
const rates = bindRatesCards(chrome.permissions);
const youtubePlayer = bindYouTubePlayer(chrome, item => widgetEditing.openWidget(item));
const vaultButton = bindVaultPopup(chrome.runtime, item => {
  if ($('overflow-dialog').open) $('overflow-dialog').close();
  widgetEditing.openWidget(item);
});
let revision = 0;
let layout;
let savedClock;
let savedFolders;
let folderContents;
let openFolderId;
const folderDialog = $('folder-dialog');
const folderList = $('folder-list');
const folderEdit = $('folder-edit');
const folderError = $('folder-error');

let editingFolder = false;
let movingFolderWidget = false;
let editing = false;
let savingLayout = false;

function shortcutIcon(page) {
  const image = document.createElement('img');
  image.className = 'shortcut-icon';
  image.alt = '';
  image.referrerPolicy = 'no-referrer';
  image.loading = 'lazy';
  const sources = [new URL('/favicon.ico', page).href];
  if (chrome.runtime?.getURL) {
    const cached = new URL(chrome.runtime.getURL('/_favicon/'));
    cached.searchParams.set('pageUrl', page.href);
    cached.searchParams.set('size', '128');
    sources.push(cached.href);
  }
  sources.push(new URL('./icons/shortcut-fallback.svg', import.meta.url).href);
  let index = 0;
  image.addEventListener('error', () => {
    if (++index < sources.length) image.src = sources[index];
  });
  image.src = sources[index];
  return image;
}

function shortcutLink(item, card = false) {
  const link = document.createElement('a');
  link.href = item.url;
  const page = new URL(item.url);
  link.title = page.href;
  availability.decorate(link);
  if (!card) {
    link.append(shortcutIcon(page), ' ', item.title);
    return link;
  }
  link.className = 'card';
  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = item.title;
  const host = document.createElement('span');
  host.className = 'host';
  host.textContent = page.host;
  link.append(shortcutIcon(page), title, host);
  return link;
}

function clockCard(item) {
  const content = $('clock-template').content.cloneNode(true);
  content.querySelector('time').dataset.format = item.format === '12' ? '12' : '24';
  return content;
}

function renderFolder() {
  const folder = savedFolders.get(openFolderId);
  if (!folder) {
    if (folderDialog.open) folderDialog.close();
    return;
  }
  const items = folderContents.get(openFolderId);
  $('folder-heading').textContent = folder.title;
  // Keep the width stable when transfer mode hides the Add tile.
  folderDialog.style.setProperty('--folder-tiles', items.length + 1);
  const active = document.activeElement;
  const listHadFocus = folderList.contains(active);
  const focusedIndex = [...folderList.children].indexOf(active?.closest('li'));
  const tiles = document.createDocumentFragment();
  for (const item of items) {
    const entry = document.createElement('li');
    const tile = document.createElement('div');
    tile.className = 'widget';
    tile.append(item.id === clockId ? clockCard(item) : shortcutLink(item, true));
    entry.append(tile);
    if (editingFolder) {
      const link = tile.querySelector('a');
      if (link) link.inert = true;
      const move = $('folder-return-template').content.firstElementChild.cloneNode(true);
      move.dataset.return = item.id;
      move.title = `На доску: ${widgetName(item)}`;
      move.setAttribute('aria-label', move.title);
      entry.append(move);
    }
    tiles.append(entry);
  }
  if (!editingFolder) {
    const entry = document.createElement('li');
    const addButton = document.createElement('button');
    addButton.type = 'button';
    addButton.id = 'folder-add';
    addButton.textContent = '+';
    addButton.title = 'Добавить виджет в папку';
    addButton.setAttribute('aria-label', addButton.title);
    entry.append(addButton);
    tiles.append(entry);
  }
  folderList.replaceChildren(tiles);
  if (listHadFocus) {
    const target = active.id === 'folder-add' ? $('folder-add')
      : folderList.children[focusedIndex]?.querySelector(editingFolder ? '[data-return]' : 'a');
    (target ?? folderEdit).focus({ preventScroll: true });
  }
  renderClock();
}

function widgetName(item) {
  if (item.id === clockId) return 'Часы и дата';
  if (isRates(item)) return ratesTitle;
  if (isPlayer(item)) return playerTitle;
  if (isVault(item)) return vaultTitle;
  return item.title;
}

async function returnFolderWidget(id) {
  if (!id || !editingFolder || movingFolderWidget) return;
  const folderId = openFolderId;
  movingFolderWidget = true;
  folderError.textContent = '';
  try {
    const placement = planFolderMove(await store.list(), id, folderId, false);
    await store.update(id, placement);
    await refreshBoard();
  } catch (failure) {
    if (folderDialog.open && openFolderId === folderId) folderError.textContent = failure instanceof RangeError
      ? failure.message : 'Не удалось переместить виджет. Попробуй ещё раз.';
  } finally {
    movingFolderWidget = false;
  }
}

folderDialog.addEventListener('close', () => {
  if (folderDialog.open) return;
  if (document.activeElement === document.body || folderDialog.contains(document.activeElement)) {
    const target = document.querySelector(`[data-folder="${CSS.escape(openFolderId)}"]:not([tabindex="-1"])`);
    (target ?? gear).focus({ preventScroll: true });
  }
  openFolderId = undefined;
  folderList.replaceChildren();
});
folderEdit.addEventListener('click', () => {
  editingFolder = !editingFolder;
  folderEdit.setAttribute('aria-pressed', editingFolder);
  folderError.textContent = '';
  renderFolder();
});
folderList.addEventListener('click', event => {
  if (event.target.closest('#folder-add')) widgetEditing.openAdd(layout, savedClock, openFolderId);
  else returnFolderWidget(event.target.closest('[data-return]')?.dataset.return);
});

function folderButton(item, card = false) {
  const button = $('folder-template').content.firstElementChild.cloneNode(true);
  button.dataset.folder = item.id;
  button.title = button.querySelector('.title').textContent = item.title;
  if (!card) {
    button.className = '';
    button.textContent = item.title;
  }
  button.addEventListener('click', () => {
    openFolderId = item.id;
    folderError.textContent = '';
    editingFolder = false;
    folderEdit.setAttribute('aria-pressed', 'false');
    renderFolder();
    folderList.scrollTop = 0;
    folderDialog.showModal();
  });
  return button;
}

function renderBoard({ cells, widgets, overflow }) {
  resetInteractions();
  rates.reset();
  const active = document.activeElement;
  const focusedId = active?.closest('.widget')?.dataset.id;
  let nextFocus;
  youtubePlayer.sync(widgets);
  const mountedPlayers = new Map([...board.querySelectorAll('.player-widget')].map(widget => [widget.dataset.id, widget]));
  const rendered = widgets.map(item => {
    const { position } = item;
    const player = isPlayer(item);
    const vault = isVault(item);
    const widget = mountedPlayers.get(item.id) ?? document.createElement('div');
    widget.className = player ? 'widget player-widget' : 'widget';
    widget.dataset.id = item.id;
    widget.dataset.position = position;
    place(widget, item);
    const isClock = item.id === clockId;
    const content = isClock ? clockCard(item)
      : isRates(item) ? rates.card(item)
        : player ? youtubePlayer.card(item)
          : vault ? vaultButton(item, true)
            : isFolder(item) ? folderButton(item, true) : shortcutLink(item, true);
    if (editing && !isClock && !player) {
      if (isRates(item) || vault) content.inert = true;
      else content.tabIndex = -1;
    }
    for (const child of [...widget.children]) {
      if (child !== content) child.remove();
    }
    if (content.parentNode !== widget) widget.append(content);
    if (editing) {
      const handle = document.createElement('button');
      handle.type = 'button';
      handle.className = 'move-handle';
      handle.draggable = true;
      const name = widgetName(item);
      handle.setAttribute('aria-label', `Переместить: ${name}`);
      handle.title = 'Перетащите или используйте клавиши со стрелками';
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '⠿';
      handle.append(icon);
      widget.append(handle);
      widget.append($('widget-actions-template').content.cloneNode(true));
      const resize = document.createElement('button');
      resize.type = 'button';
      resize.className = 'resize-handle';
      resize.setAttribute('aria-label', `Размер: ${name}, ${item.width} × ${item.height}. Изменить стрелками`);
      resize.title = 'Перетащите угол или используйте стрелки, чтобы изменить размер';
      resize.textContent = '↘';
      widget.append(resize);
      if (item.id === focusedId && (!player || !content.contains(active))) {
        nextFocus = active.classList.contains('resize-handle') ? resize
          : [...widget.querySelectorAll('[data-action]')].find(button => button.dataset.action === active.dataset.action) ?? handle;
      }
    } else if (item.id === focusedId && !isClock) {
      nextFocus = isRates(item) ? content.querySelector(active.matches('button') ? 'button' : 'dl')
        : player ? (content.contains(active) ? active : content.querySelector('[data-player-settings]')) : content;
    }
    return widget;
  });
  const retained = new Set(rendered);
  for (const child of [...board.children]) {
    if (!retained.has(child)) child.remove();
  }
  let reference = board.firstChild;
  for (const widget of rendered) {
    if (widget === reference) reference = reference.nextSibling;
    else if (widget.parentNode === board && board.moveBefore) board.moveBefore(widget, reference);
    else board.insertBefore(widget, reference);
  }
  if (focusedId && !nextFocus && !active.isConnected) nextFocus = gear;
  nextFocus?.focus({ preventScroll: true });
  renderClock();
  const hiddenWidgets = overflow.filter(item => item.id !== clockId);
  $('overflow-list').replaceChildren(...hiddenWidgets.map(item => {
    const li = document.createElement('li');
    if (isRates(item) || isPlayer(item) || isVault(item)) {
      li.className = 'card-overflow';
      const actions = document.createElement('div');
      actions.className = 'actions';
      const controls = $('widget-actions-template').content.cloneNode(true);
      for (const button of controls.querySelectorAll('button')) {
        button.addEventListener('click', () => {
          $('overflow-dialog').close();
          if (button.dataset.action === 'delete') widgetEditing.confirmDelete(item, item.position);
          else widgetEditing.openWidget(item);
        });
        actions.append(button);
      }
      if (isPlayer(item)) {
        const link = document.createElement('a');
        link.href = playlistUrl(item.playlistId);
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = playerTitle;
        li.append(link, actions);
      } else li.append(isVault(item) ? vaultButton(item) : rates.card(item), actions);
    } else li.append(isFolder(item) ? folderButton(item) : shortcutLink(item));
    return li;
  }));
  rates.refresh();
  overflowButton.hidden = !hiddenWidgets.length;
  overflowButton.textContent = `Ещё ${hiddenWidgets.length}`;
  add.disabled = !cells.includes(null);
  add.textContent = add.disabled ? 'Добавить виджет — нет места' : 'Добавить виджет';
  gear.disabled = false;
}

async function refreshBoard() {
  const current = ++revision;
  try {
    const items = await store.list();
    if (current !== revision) return;
    savedClock = items.find(item => item.id === clockId);
    const { boardItems, contents } = partitionWidgets(items);
    savedFolders = new Map(boardItems.filter(isFolder).map(folder => [folder.id, folder]));
    folderContents = contents;
    layout = arrange(boardItems);
    availability.setShortcuts(items.filter(item => item.id.startsWith(shortcutPrefix)).map(item => item.url));
    renderBoard(layout);
    if (folderDialog.open) renderFolder();
    $('status').textContent = '';
  } catch {
    if (current === revision) $('status').textContent = 'Не удалось прочитать виджеты. Попробуй обновить вкладку.';
  }
}

gear.addEventListener('click', () => settings.showModal());
edit.addEventListener('click', () => {
  settings.close();
  editing = !editing;
  gear.toggleAttribute('data-editing', editing);
  edit.textContent = editing ? 'Завершить раскладку' : 'Изменить раскладку';
  board.classList.toggle('editing', editing);
  renderBoard(layout);
});

async function saveLayoutChange(plan) {
  if (!editing || savingLayout) return;
  savingLayout = true;
  try {
    const { boardItems: items } = partitionWidgets(await store.list());
    const current = arrange(items);
    const changes = plan(current);
    if (!changes) {
      $('status').textContent = 'Место занято или размер недопустим.';
      return;
    }
    if (!changes.length) return;
    const changed = new Set(changes.map(item => item.id));
    const savedPositions = new Map(items.map(item => [item.id, item.position]));
    // Keep automatically placed neighbours anchored when a widget frees up cells.
    await store.saveLayout([...changes, ...current.widgets.filter(item =>
      !changed.has(item.id) && item.position !== savedPositions.get(item.id))]);
    await refreshBoard();
  } catch {
    $('status').textContent = 'Не удалось сохранить раскладку. Попробуй ещё раз.';
  } finally {
    savingLayout = false;
  }
}

const resetInteractions = bindBoardInteraction(board, { getLayout: () => layout, commit: saveLayoutChange });

overflowButton.addEventListener('click', () => {
  settings.close();
  $('overflow-dialog').showModal();
});
add.addEventListener('click', () => {
  settings.close();
  widgetEditing.openAdd(layout, savedClock);
});
board.addEventListener('click', event => {
  const button = event.target.closest('.widget-actions button');
  if (!editing || !button) return;
  const position = Number(button.closest('.widget').dataset.position);
  const item = layout.cells[position];
  if (button.dataset.action === 'delete') widgetEditing.confirmDelete(item, position);
  else if (item.id === clockId) widgetEditing.openClock(item);
  else widgetEditing.openWidget(item);
});
store.onChange(refreshBoard);
refreshBoard();
