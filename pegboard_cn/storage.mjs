import { clockId, side } from './layout.mjs';
import { folderPrefix } from './folders.mjs';
import { shortcutPrefix } from './shortcuts.mjs';

import { ratesPrefix } from './rates.mjs';
import { playerPrefix } from './youtube.mjs';
import { vaultPrefix } from './passwordsafe.mjs';

const isStoredWidget = key => [shortcutPrefix, folderPrefix, ratesPrefix, playerPrefix, vaultPrefix].some(prefix => key.startsWith(prefix));
const oldSide = 6;

function readWidget(id, record = {}) {
  let { position } = record;
  if (record.grid === undefined && Number.isInteger(position) && position >= 0 && position < oldSide ** 2) {
    // Keep the old cell's top-left corner when a cell is split into four.
    const scale = side / oldSide;
    position = (Math.floor(position / oldSide) * side + position % oldSide) * scale;
  }
  return { ...record, id, position };
}

export function dashboardStore(storage) {
  return {
    async list() {
      const state = await storage.local.get(null);
      const widgets = Object.keys(state).filter(id => isStoredWidget(id) && state[id] !== null).sort()
        .map(id => readWidget(id, state[id]));
      return [readWidget(clockId, state[clockId]), ...widgets];
    },
    async add(shortcut, placement) {
      await storage.local.set({[shortcutPrefix + crypto.randomUUID()]: { ...shortcut, ...placement, grid: side }});
    },
    async addFolder(folder, position) {
      await storage.local.set({[folderPrefix + crypto.randomUUID()]: { ...folder, position, grid: side }});
    },
    async addRates(rates, placement) {
      await storage.local.set({[ratesPrefix + crypto.randomUUID()]: { ...rates, ...placement, grid: side }});
    },
    async addPlayer(player, placement) {
      await storage.local.set({[playerPrefix + crypto.randomUUID()]: { ...player, ...placement, grid: side }});
    },
    async addVault(position) {
      await storage.local.set({[vaultPrefix + crypto.randomUUID()]: { position, grid: side }});
    },
    async saveLayout(widgets) {
      await storage.local.set(Object.fromEntries(widgets.map(({ id, ...record }) => [id, { ...record, grid: side }])));
    },
    async replace(widgets) {
      const state = await storage.local.get(null);
      const replacement = new Map([[clockId, { hidden: true, grid: side }]]);
      // Null marks removed widgets without a second storage operation or an intermediate board.
      for (const id of Object.keys(state)) {
        if (isStoredWidget(id) && state[id] !== null) replacement.set(id, null);
      }
      for (const { id, ...record } of widgets) replacement.set(id, { ...record, grid: side });
      await storage.local.set(Object.fromEntries(replacement));
    },
    async update(id, changes) {
      const state = await storage.local.get(id);
      if (id !== clockId && !state[id]) throw new RangeError('Этот виджет больше не существует.');
      const { id: ignored, ...record } = readWidget(id, state[id]);
      await storage.local.set({[id]: { ...record, ...changes, grid: side }});
    },
    async remove(id) {
      if (!isStoredWidget(id)) throw new RangeError('Этот виджет нельзя удалить.');
      await storage.local.remove(id);
    },
    onChange(refresh) {
      storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && Object.keys(changes).some(key => key === clockId || isStoredWidget(key))) refresh();
      });
    },
  };
}
