export const vaultPrefix = 'vault:';
export const vaultTitle = 'Пароли passwordSafe';
export const isVault = item => item.id.startsWith(vaultPrefix);
export const nativePermission = { permissions: ['nativeMessaging'] };

const errors = {
  permission: 'Разрешите подключение к локальному хосту в настройках виджета.',
  host: 'Локальный хост passwordSafe недоступен. Проверьте его регистрацию для этого расширения.',
  disconnected: 'Подключите passwordSafe в настройках виджета.',
  key: 'Проверьте формат ключа API.',
  scope: 'Для списка записей нужен ключ с доступом ко всему хранилищу.',
  tls: 'Проверьте ключ и убедитесь, что хранилище разблокировано, а импорт CSV завершён.',
  offline: 'Запустите passwordSafe и включите локальный API.',
  runtime: 'Локальному хосту нужен Python 3.14 с поддержкой TLS-PSK.',
  missing: 'Запись больше недоступна. Откройте список заново.',
  size: 'Запись превышает лимит ответа API.',
  protocol: 'Не удалось прочитать ответ локального API.',
};

export async function requestVault(runtime, operation, fields = {}) {
  let response;
  try { response = await runtime.sendMessage({ target: 'passwordsafe', operation, ...fields }); }
  catch { throw new Error(errors.host); }
  if (response?.ok !== true) throw new Error(errors[response?.error] ?? errors.protocol);
  return response;
}
