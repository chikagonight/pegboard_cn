import { arrange, clockId, findFreePosition } from './layout.mjs';
import { createShortcut } from './shortcuts.mjs';
import { canPlaceInFolder, createFolder, isFolder, partitionWidgets, planFolderMove } from './folders.mjs';

import { createRates, cryptoCodes, defaultPairs, fiatCodes, isRates, maxPairs, ratesMinimum, ratesTitle } from './rates.mjs';

import { isPlayer, parsePlaylist, playerDefaultHeight, playerDefaultWidth, playerMinimum, playerTitle, playlistUrl } from './youtube.mjs';
import { isVault } from './passwordsafe.mjs';
import { bindVaultSettings } from './passwordsafe-widget.mjs';

const $ = id => document.getElementById(id);

function clockSlot({ cells, widgets }, clock) {
  return widgets.some(item => item.id === clockId) ? -1
    : findFreePosition(cells, clock.width, clock.height, clock.position);
}

function bindDialog(id, save, refresh, fallback) {
  const dialog = $(id);
  const form = dialog.querySelector('form');
  const error = form.querySelector('[role=alert]');
  const submit = form.querySelector('[type=submit]');
  const cancel = form.querySelector('[data-cancel]');
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (submit.disabled) event.preventDefault(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    error.textContent = '';
    submit.disabled = cancel.disabled = true;
    try {
      await save(form.elements);
      dialog.close();
      await refresh();
    } catch (failure) {
      error.textContent = failure instanceof RangeError ? failure.message : fallback;
    } finally {
      submit.disabled = cancel.disabled = false;
    }
  });
  return fill => {
    form.reset();
    error.textContent = '';
    fill(form.elements);
    dialog.showModal();
  };
}

function bindRatePairs() {
  const list = $('rate-pairs');
  const addPair = $('add-rate-pair');
  const currencySelect = (label, selected) => {
    const select = document.createElement('select');
    select.setAttribute('aria-label', label);
    for (const [name, codes] of [['Валюты', fiatCodes], ['Криптовалюты', cryptoCodes]]) {
      const group = document.createElement('optgroup');
      group.label = name;
      for (const code of codes) group.append(new Option(code, code));
      select.append(group);
    }
    select.value = selected;
    return select;
  };
  function updateButtons() {
    addPair.disabled = list.children.length >= maxPairs;
    list.querySelectorAll('button').forEach(button => { button.disabled = list.children.length <= 1; });
  }
  function append(pair) {
    const [base, quote] = pair.split('/');
    const row = document.createElement('div');
    row.className = 'rate-pair';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', 'Убрать пару');
    remove.addEventListener('click', () => {
      const adjacent = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      updateButtons();
      adjacent?.querySelector('select').focus();
    });
    row.append(currencySelect('Базовая валюта', base), currencySelect('Валюта котировки', quote), remove);
    list.append(row);
    updateButtons();
    return row.firstElementChild;
  }
  const pairs = () => [...list.children].map(row => [...row.querySelectorAll('select')].map(select => select.value).join('/'));
  addPair.addEventListener('click', () => {
    const existing = new Set(pairs());
    const quote = [...fiatCodes, ...cryptoCodes].find(code => code !== 'USD' && !existing.has(`USD/${code}`));
    append(`USD/${quote}`).focus();
  });
  return { pairs, fill(values) {
    list.replaceChildren();
    for (const pair of values) append(pair);
  } };
}

export function bindWidgetEditing(store, refresh) {
  const widgetTypeLabel = $('widget-type-label');
  const shortcutFields = $('shortcut-fields');
  const clockFields = $('clock-fields');
  const folderFields = $('folder-fields');
  const playerFields = $('player-fields');
  const rateFields = $('rates-fields');
  const ratePairs = bindRatePairs();
  const showVaultSettings = bindVaultSettings(chrome);
  const moveFields = $('move-fields');
  const widgetType = $('shortcut-form').elements.widgetType;
  const showFields = () => {
    const showClock = widgetType.value === 'clock';
    const showFolder = widgetType.value === 'folder';
    const showPlayer = widgetType.value === 'player';
    playerFields.disabled = playerFields.hidden = !showPlayer;
    const showRates = widgetType.value === 'rates';
    const showVault = widgetType.value === 'vault';
    showVaultSettings(showVault);
    rateFields.disabled = rateFields.hidden = !showRates;
    const showMove = widgetType.value === 'move';
    clockFields.disabled = clockFields.hidden = !showClock;
    folderFields.disabled = folderFields.hidden = !showFolder;
    moveFields.disabled = moveFields.hidden = !showMove;
    shortcutFields.disabled = shortcutFields.hidden = showClock || showFolder || showMove || showRates || showPlayer || showVault;
  };
  widgetType.addEventListener('change', showFields);
  let editedId;
  let destinationFolder;
  let removal;
  const openShortcut = bindDialog('shortcut-dialog', async fields => {
    if (fields.widgetType.value === 'move') {
      const id = fields.widget.value;
      const placement = planFolderMove(await store.list(), id, destinationFolder, true);
      return store.update(id, placement);
    }
    if (fields.widgetType.value === 'clock') {
      const items = await store.list();
      const { boardItems, contents } = partitionWidgets(items);
      const clock = items.find(item => item.id === clockId);
      if (!clock.hidden) throw new RangeError('Часы уже добавлены.');
      if (destinationFolder && !contents.has(destinationFolder)) throw new RangeError('Эта папка больше не существует.');
      const placement = destinationFolder ? { folderId: destinationFolder }
        : { folderId: null, position: clockSlot(arrange(boardItems), clock) };
      if (placement.position === -1) throw new RangeError('На сетке нет свободного места для часов.');
      return store.update(clockId, { ...placement, hidden: false, format: fields.clockFormat.value });
    }
    const type = fields.widgetType.value;
    if (type === 'vault') {
      if (editedId) return;
      if (destinationFolder) throw new RangeError('Этот виджет можно добавить только на доску.');
      const { boardItems } = partitionWidgets(await store.list());
      const position = findFreePosition(arrange(boardItems).cells, 1, 1);
      if (position === -1) throw new RangeError('На сетке больше нет свободных ячеек.');
      return store.addVault(position);
    }
    if (type === 'rates' || type === 'player') {
      const player = type === 'player';
      const widget = player ? parsePlaylist(fields.playlist.value) : createRates(ratePairs.pairs());
      if (editedId) return store.update(editedId, widget);
      if (destinationFolder) throw new RangeError('Этот виджет можно добавить только на доску.');
      const minimum = player ? playerMinimum : ratesMinimum;
      const { boardItems } = partitionWidgets(await store.list());
      const { cells } = arrange(boardItems);
      let width = player ? playerDefaultWidth : minimum;
      let height = player ? playerDefaultHeight : minimum;
      let position = findFreePosition(cells, width, height);
      if (position === -1 && player) {
        width = height = minimum;
        position = findFreePosition(cells, width, height);
      }
      if (position === -1) throw new RangeError(`На сетке нет свободного места размером ${minimum} × ${minimum} клетки.`);
      const placement = { position, width, height };
      return player ? store.addPlayer(widget, placement) : store.addRates(widget, placement);
    }
    const folderType = fields.widgetType.value === 'folder';
    const widget = folderType ? createFolder(fields.folderTitle.value) : createShortcut(fields.title.value, fields.url.value);
    if (editedId) return store.update(editedId, widget);
    const { boardItems, contents } = partitionWidgets(await store.list());
    if (destinationFolder) {
      if (folderType) throw new RangeError('Вложенные папки не поддерживаются.');
      if (!contents.has(destinationFolder)) throw new RangeError('Эта папка больше не существует.');
      return store.add(widget, { folderId: destinationFolder });
    }
    const position = arrange(boardItems).cells.indexOf(null);
    if (position === -1) throw new RangeError('На сетке больше нет свободных ячеек.');
    if (folderType) return store.addFolder(widget, position);
    await store.add(widget, { position });
  }, refresh, 'Не удалось сохранить виджет. Попробуй ещё раз.');

  const openClock = bindDialog('clock-dialog', fields => store.update(clockId, { format: fields.format.value }),
    refresh, 'Не удалось сохранить настройки часов.');
  const openDelete = bindDialog('delete-dialog', async () => {
    if (removal.id === clockId) return store.update(clockId, { hidden: true, position: removal.position });
    if (isFolder(removal) && (partitionWidgets(await store.list()).contents.get(removal.id)?.length ?? 0) > 0) {
      throw new RangeError('Переместите виджеты на доску перед удалением папки.');
    }
    return store.remove(removal.id);
  }, refresh, 'Не удалось удалить виджет. Попробуй ещё раз.');

  return {
    openAdd(layout, clock, folderId = null) {
      editedId = undefined;
      destinationFolder = folderId;
      openShortcut(fields => {
        $('dialog-heading').textContent = folderId ? 'Добавить виджет в папку' : 'Добавить виджет';
        widgetTypeLabel.hidden = widgetType.disabled = false;
        $('folder-option').disabled = Boolean(folderId);
        const vault = $('vault-option');
        vault.hidden = Boolean(folderId);
        vault.disabled = vault.hidden || !layout.cells.includes(null);
        for (const [type, name, minimum] of [['rates', ratesTitle, ratesMinimum], ['player', playerTitle, playerMinimum]]) {
          const option = $(`${type}-option`);
          option.hidden = Boolean(folderId);
          option.disabled = Boolean(folderId) || findFreePosition(layout.cells, minimum, minimum) === -1;
          option.textContent = option.disabled ? `${name} (нет места ${minimum} × ${minimum})` : name;
        }
        ratePairs.fill(defaultPairs);
        const moveOption = $('move-option');
        moveOption.disabled = moveOption.hidden = !folderId;
        if (folderId) {
          const candidates = [...layout.widgets, ...layout.overflow].filter(canPlaceInFolder);
          const placeholder = new Option('Выберите виджет', '', true, true);
          placeholder.disabled = true;
          fields.widget.replaceChildren(placeholder, ...candidates.map(item =>
            new Option(item.id === clockId ? 'Часы и дата' : item.title, item.id)));
          moveOption.disabled = !candidates.length;
        }
        const clockOption = $('clock-option');
        clockOption.disabled = !clock.hidden || (!folderId && clockSlot(layout, clock) === -1);
        clockOption.textContent = !clock.hidden ? 'Часы и дата (уже добавлены)'
          : clockOption.disabled ? 'Часы и дата (нет места)' : 'Часы и дата';
        fields.clockFormat.value = clock.format === '12' ? '12' : '24';
        showFields();
      });
    },
    openWidget(item) {
      editedId = item.id;
      destinationFolder = null;
      const folder = isFolder(item);
      const rates = isRates(item);
      const player = isPlayer(item);
      const vault = isVault(item);
      const type = folder ? 'folder' : rates ? 'rates' : player ? 'player' : vault ? 'vault' : 'shortcut';
      openShortcut(fields => {
        $('dialog-heading').textContent = vault ? 'Подключение passwordSafe' : folder ? 'Переименовать папку' : rates ? 'Настроить курсы валют' : player ? 'Настроить плеер YouTube' : 'Изменить ярлык';
        widgetTypeLabel.hidden = widgetType.disabled = true;
        if (rates || player || vault) {
          const option = $(`${type}-option`);
          option.hidden = option.disabled = false;
        }
        fields.widgetType.value = type;
        showFields();
        if (rates) ratePairs.fill(item.pairs);
        else if (player) fields.playlist.value = playlistUrl(item.playlistId);
        else if (folder) fields.folderTitle.value = item.title;
        else if (!vault) {
          fields.title.value = item.title;
          fields.url.value = item.url;
        }
      });
    },
    openClock(item) {
      openClock(fields => { fields.format.value = item.format === '12' ? '12' : '24'; });
    },
    confirmDelete(item, position) {
      removal = { id: item.id, position };
      openDelete(() => {
        $('delete-description').textContent = item.id === clockId
          ? 'Часы исчезнут с панели. Их можно вернуть через «Добавить виджет».'
          : isFolder(item) ? `Папка «${item.title}» будет удалена, если она пустая.`
            : isRates(item) ? 'Виджет курсов валют будет удалён с доски.'
              : isPlayer(item) ? 'Плеер YouTube будет удалён с доски.'
              : isVault(item) ? 'Виджет passwordSafe будет удалён с доски.'
              : `Ярлык «${item.title}» будет удалён с панели.`;
      });
    },
  };
}
