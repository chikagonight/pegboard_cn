import { arrange, clockId, findFreePosition } from './layout.mjs';
import { createShortcut } from './shortcuts.mjs';
import { createFolder, isFolder, partitionWidgets, planFolderMove } from './folders.mjs';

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

export function bindWidgetEditing(store, refresh) {
  const widgetTypeLabel = $('widget-type-label');
  const shortcutFields = $('shortcut-fields');
  const clockFields = $('clock-fields');
  const folderFields = $('folder-fields');
  const moveFields = $('move-fields');
  const widgetType = $('shortcut-form').elements.widgetType;
  const showFields = () => {
    const showClock = widgetType.value === 'clock';
    const showFolder = widgetType.value === 'folder';
    const showMove = widgetType.value === 'move';
    clockFields.disabled = clockFields.hidden = !showClock;
    folderFields.disabled = folderFields.hidden = !showFolder;
    moveFields.disabled = moveFields.hidden = !showMove;
    shortcutFields.disabled = shortcutFields.hidden = showClock || showFolder || showMove;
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
        const moveOption = $('move-option');
        moveOption.disabled = moveOption.hidden = !folderId;
        if (folderId) {
          const candidates = [...layout.widgets, ...layout.overflow].filter(item => !isFolder(item));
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
      openShortcut(fields => {
        $('dialog-heading').textContent = folder ? 'Переименовать папку' : 'Изменить ярлык';
        widgetTypeLabel.hidden = widgetType.disabled = true;
        fields.widgetType.value = folder ? 'folder' : 'shortcut';
        showFields();
        if (folder) fields.folderTitle.value = item.title;
        else {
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
            : `Ярлык «${item.title}» будет удалён с панели.`;
      });
    },
  };
}
