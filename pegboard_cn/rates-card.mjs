import { ratesTitle } from './rates.mjs';
import { createRateFeed } from './rates-feed.mjs';

export function bindRatesCards(permissions) {
  let cards = [];
  const feed = createRateFeed(permissions, render);

  function render() {
    for (const { pairs, rows, access, status } of cards) {
      const readings = pairs.map(feed.describe);
      readings.forEach((reading, index) => {
        rows[index].value.textContent = reading.value;
        rows[index].entry.title = reading.source;
      });
      const needsAccess = readings.some(reading => reading.needsAccess);
      access.hidden = !needsAccess;
      status.textContent = readings.some(reading => reading.stale) ? 'Последние доступные данные'
        : needsAccess ? '' : readings.some(reading => reading.pending) ? 'Загрузка…'
          : readings.some(reading => reading.failed) ? 'Часть котировок недоступна' : '';
    }
  }

  function refresh() {
    void feed.refresh(cards.flatMap(card => card.pairs));
  }

  permissions?.onAdded.addListener(refresh);
  permissions?.onRemoved.addListener(refresh);
  document.addEventListener('visibilitychange', refresh);
  setInterval(refresh, 60_000);

  return {
    reset() { cards = []; },
    refresh() {
      render();
      refresh();
    },
    card({ pairs }) {
      const card = document.createElement('section');
      card.className = 'card rates-card';
      const heading = document.createElement('h2');
      heading.textContent = ratesTitle;
      const list = document.createElement('dl');
      list.tabIndex = 0;
      list.setAttribute('aria-label', 'Котировки валютных пар');
      const rows = pairs.map(pair => {
        const entry = document.createElement('div');
        const name = document.createElement('dt');
        name.textContent = pair;
        const value = document.createElement('dd');
        entry.append(name, value);
        list.append(entry);
        return { entry, value };
      });
      const status = document.createElement('p');
      status.className = 'rates-status';
      status.setAttribute('role', 'status');
      const access = document.createElement('button');
      access.type = 'button';
      access.className = 'rates-access';
      access.textContent = 'Включить котировки';
      access.title = 'Разрешить доступ к Банку России и Coinbase для выбранных пар';
      access.hidden = true;
      access.addEventListener('click', async () => {
        access.disabled = true;
        try {
          if (!(await feed.access(pairs))) status.textContent = 'Доступ к котировкам отклонён';
        } catch {
          status.textContent = 'Chrome не выдал доступ к котировкам';
        } finally {
          access.disabled = false;
        }
      });
      card.append(heading, list, status, access);
      cards.push({ pairs, rows, access, status });
      return card;
    },
  };
}
