import { exportConfiguration, importConfiguration } from './configuration.mjs';

export function bindConfigurationActions(store, refresh) {
  const settings = document.getElementById('settings-dialog');
  const importButton = document.getElementById('import-config');
  const exportButton = document.getElementById('export-config');
  const input = document.getElementById('config-file');
  const error = document.getElementById('config-error');
  const dialog = document.getElementById('import-dialog');
  const form = dialog.querySelector('form');
  const submit = form.querySelector('[type=submit]');
  const cancel = form.querySelector('[data-cancel]');
  const importError = form.querySelector('[role=alert]');
  let pending;

  function busy(value) {
    importButton.disabled = exportButton.disabled = value;
  }

  settings.addEventListener('close', () => { error.textContent = ''; });
  importButton.addEventListener('click', () => {
    error.textContent = '';
    input.value = '';
    input.click();
  });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    busy(true);
    try {
      if (!/\.json$/i.test(file.name)) throw new RangeError('Выберите файл с расширением .json.');
      const widgets = importConfiguration(await file.text());
      if (!settings.open) return;
      pending = widgets;
      importError.textContent = '';
      dialog.showModal();
    } catch (failure) {
      error.textContent = failure instanceof RangeError ? failure.message : 'Не удалось прочитать файл конфигурации.';
    } finally {
      input.value = '';
      busy(false);
    }
  });
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (!dialog.open) pending = undefined; });
  dialog.addEventListener('cancel', event => { if (submit.disabled) event.preventDefault(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!dialog.open || !pending || submit.disabled) return;
    submit.disabled = cancel.disabled = true;
    importError.textContent = '';
    try {
      await store.replace(pending);
      dialog.close();
      settings.close();
      await refresh();
    } catch {
      importError.textContent = 'Не удалось сохранить конфигурацию. Текущая доска не заменена.';
    } finally {
      submit.disabled = cancel.disabled = false;
    }
  });
  exportButton.addEventListener('click', async () => {
    error.textContent = '';
    busy(true);
    try {
      const text = exportConfiguration(await store.list());
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'dashboard-config.json';
      try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    } catch {
      error.textContent = 'Не удалось экспортировать конфигурацию.';
    } finally {
      busy(false);
    }
  });
}
