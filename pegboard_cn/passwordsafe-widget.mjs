import { createShortcut } from './shortcuts.mjs';
import { nativePermission, requestVault, vaultTitle } from './passwordsafe.mjs';

const $ = id => document.getElementById(id);

export function bindVaultSettings({ permissions, runtime }) {
  const fieldset = $('vault-fields');
  const key = $('vault-key');
  const connect = $('vault-connect');
  const disconnect = $('vault-disconnect');
  const status = $('vault-connection-status');
  let busy = false;
  let revision = 0;

  function update(connected = false) {
    connect.disabled = busy;
    disconnect.disabled = busy || !connected;
  }
  async function run(operation, value) {
    if (busy) return;
    busy = true;
    ++revision;
    update();
    status.textContent = operation === 'connect' ? 'Проверяем подключение…' : 'Отключаем passwordSafe…';
    let connected = false;
    try {
      if (operation === 'connect') {
        if (!/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(value)) throw new Error('Проверьте формат ключа API.');
        if (!await permissions.request(nativePermission)) throw new Error('Chrome не разрешил подключение к локальному хосту.');
      }
      await requestVault(runtime, operation, operation === 'connect' ? { key: value } : {});
      connected = operation === 'connect';
      status.textContent = connected ? 'passwordSafe подключён.' : 'passwordSafe отключён.';
    } catch (error) {
      status.textContent = error.message;
      connected = (await requestVault(runtime, 'status').catch(() => null))?.connected === true;
    } finally {
      busy = false;
      update(connected);
    }
  }
  connect.addEventListener('click', () => {
    const value = key.value.trim();
    key.value = '';
    void run('connect', value);
  });
  key.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    connect.click();
  });
  disconnect.addEventListener('click', () => void run('disconnect'));
  fieldset.closest('dialog').addEventListener('close', () => {
    if (!fieldset.closest('dialog').open) key.value = '';
  });
  return visible => {
    fieldset.hidden = fieldset.disabled = !visible;
    key.value = '';
    const current = ++revision;
    if (!visible || busy) return;
    status.textContent = '';
    update();
    requestVault(runtime, 'status').then(({ connected }) => {
      if (revision !== current) return;
      update(connected);
      status.textContent = connected ? 'passwordSafe подключён.' : 'passwordSafe не подключён.';
    }).catch(() => {});
  };
}

function serviceUrl(site) {
  if (!site) return '';
  try { return createShortcut('Сервис', site).url; } catch { return ''; }
}

export function bindVaultPopup(runtime, openSettings) {
  const dialog = $('vault-dialog');
  const query = $('vault-search');
  const clear = $('vault-clear');
  const rows = $('vault-records');
  const status = $('vault-status');
  const copyLogin = $('vault-copy-login');
  const copyPassword = $('vault-copy-password');
  const visit = $('vault-visit');
  let activeWidget;
  let records = [];
  let selected;
  let loading = false;
  let loadError = '';
  let copying = false;
  let revision = 0;

  function updateActions() {
    copyLogin.disabled = copying || !selected?.login;
    copyPassword.disabled = copying || !selected;
    visit.disabled = !selected?.url;
    clear.disabled = !query.value;
  }
  function selectRecord(record) {
    selected = record;
    for (const row of rows.rows) {
      const active = row.dataset.id === record.id;
      const button = row.cells[0].firstElementChild;
      button.tabIndex = active ? 0 : -1;
      button.setAttribute('aria-pressed', String(active));
    }
    status.textContent = '';
    updateActions();
  }
  function render() {
    const term = query.value.trim().toLocaleLowerCase();
    const visible = records.filter(record => [record.name, record.site, record.login]
      .some(value => value.toLocaleLowerCase().includes(term)));
    if (!visible.includes(selected)) selected = undefined;
    const contents = document.createDocumentFragment();
    for (const record of visible) {
      const row = contents.appendChild(document.createElement('tr'));
      row.dataset.id = record.id;
      const button = row.insertCell().appendChild(document.createElement('button'));
      button.type = 'button';
      button.textContent = record.name || 'Без названия';
      button.tabIndex = (selected ?? visible[0]) === record ? 0 : -1;
      button.setAttribute('aria-pressed', String(record === selected));
      row.insertCell().textContent = record.site || '—';
      row.addEventListener('click', () => {
        button.focus({ preventScroll: true });
        selectRecord(record);
      });
    }
    rows.replaceChildren(contents);
    status.textContent = loadError || (loading ? 'Загрузка записей…'
      : visible.length ? '' : term ? 'Ничего не найдено.' : 'В хранилище нет записей.');
    updateActions();
  }

  async function open(item) {
    if (dialog.open) return;
    activeWidget = item;
    query.value = '';
    records = [];
    selected = undefined;
    loading = true;
    loadError = '';
    copying = false;
    const current = ++revision;
    render();
    dialog.showModal();
    try {
      const loaded = new Map();
      let offset = 0;
      do {
        const page = await requestVault(runtime, 'list', { offset, limit: 100 });
        if (!dialog.open || revision !== current) return;
        if (page.next_offset !== null && (!Number.isSafeInteger(page.next_offset) || page.next_offset <= offset)) {
          throw new Error('Не удалось прочитать страницу записей.');
        }
        for (const record of page.records) loaded.set(record.id, { ...record, url: serviceUrl(record.site) });
        offset = page.next_offset;
      } while (offset !== null);
      records = [...loaded.values()];
      loading = false;
      render();
    } catch (error) {
      if (!dialog.open || revision !== current) return;
      loading = false;
      loadError = error.message;
      render();
    }
  }

  query.addEventListener('input', render);
  rows.addEventListener('keydown', event => {
    const row = event.target.closest('tr');
    const next = event.key === 'ArrowDown' ? row?.nextElementSibling
      : event.key === 'ArrowUp' ? row?.previousElementSibling : null;
    if (!next) return;
    event.preventDefault();
    const button = next.cells[0].firstElementChild;
    button.click();
    button.scrollIntoView({ block: 'nearest' });
  });
  clear.addEventListener('click', () => {
    query.value = '';
    query.dispatchEvent(new Event('input'));
    query.focus();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    ++revision;
    activeWidget = selected = undefined;
    query.value = '';
    records = [];
    rows.replaceChildren();
    status.textContent = '';
  });
  $('vault-settings').addEventListener('click', () => {
    const item = activeWidget;
    dialog.close();
    openSettings(item);
  });

  async function copy(password) {
    if (!selected || copying) return;
    const current = revision;
    const record = selected;
    copying = true;
    updateActions();
    let apiError;
    try {
      if (password) {
        const content = requestVault(runtime, 'password', { id: record.id }).then(response => {
          if (!dialog.open || revision !== current) throw new Error();
          return new Blob([response.password], { type: 'text/plain' });
        }, error => { apiError = error; throw error; });
        // Chrome grants clipboard access during the click, before the native response arrives.
        void content.catch(() => {});
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': content })]);
      } else {
        await navigator.clipboard.writeText(record.login);
      }
      if (dialog.open && revision === current) status.textContent = password ? 'Пароль скопирован.' : 'Логин скопирован.';
    } catch {
      if (dialog.open && revision === current) status.textContent = apiError?.message ?? 'Не удалось записать в буфер обмена.';
    } finally {
      if (revision === current) {
        copying = false;
        updateActions();
      }
    }
  }
  copyLogin.addEventListener('click', () => void copy(false));
  copyPassword.addEventListener('click', () => void copy(true));
  visit.addEventListener('click', () => {
    if (selected?.url) window.open(selected.url, '_blank', 'noopener,noreferrer');
  });

  return (item, card = false) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = vaultTitle;
    button.setAttribute('aria-label', vaultTitle);
    button.setAttribute('aria-haspopup', 'dialog');
    if (card) {
      button.className = 'card vault-card';
      const mark = button.appendChild(document.createElement('span'));
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = '****';
    } else button.textContent = vaultTitle;
    button.addEventListener('click', () => void open(item));
    return button;
  };
}
