const refreshInterval = 60_000;
const probeTimeout = 5_000;
const concurrentProbes = 6;
const reloadMessage = 'Chrome не загрузил разрешение для проверки. Перезагрузите расширение «Рабочий стол» на chrome://extensions и откройте новую вкладку.';

function probeAddress(address) {
  if (typeof address !== 'string' || !URL.canParse(address)) return null;
  const url = new URL(address);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hostname.includes('*')) return null;
  url.search = '';
  url.hash = '';
  return url.href;
}

function hostPattern(address) {
  const { protocol, hostname } = new URL(address);
  return `${protocol}//${hostname}/*`;
}

export async function checkShortcutAvailability(address, request = fetch) {
  const url = probeAddress(address);
  if (!url) return false;
  try {
    const response = await request(url, {
      method: 'HEAD',
      credentials: 'omit',
      redirect: 'manual',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(probeTimeout)
    });
    return response.type === 'opaqueredirect' ||
      (response.status >= 200 && response.status < 400) ||
      [401, 403, 405].includes(response.status);
  } catch {
    return false;
  }
}

export function bindShortcutAvailability(button, message, permissions) {
  if (!permissions) return { setShortcuts() {}, decorate() {} };
  let entries = new Map();
  let running = false;
  let queued = false;

  function showStatus(link) {
    const available = entries.get(link.dataset.serviceCheck)?.available;
    if (available === undefined) {
      delete link.dataset.serviceStatus;
      link.removeAttribute('aria-description');
      link.title = link.href;
      return;
    }
    const description = available ? 'Сервис доступен' : 'Сервис недоступен';
    link.dataset.serviceStatus = available ? 'available' : 'unavailable';
    link.setAttribute('aria-description', description);
    link.title = `${link.href}\n${description}`;
  }

  async function refresh() {
    if (document.hidden) return;
    queued = true;
    if (running) return;
    running = true;
    try {
      while (queued && !document.hidden) {
        queued = false;
        const now = Date.now();
        const due = [...entries].filter(([, entry]) => now - entry.checkedAt >= refreshInterval);
        const grants = new Map();
        async function worker() {
          while (due.length && !document.hidden) {
            const [address, entry] = due.shift();
            if (entries.get(address) !== entry) continue;
            const pattern = hostPattern(address);
            if (!grants.has(pattern)) {
              grants.set(pattern, permissions.contains({ origins: [pattern] }).catch(() => false));
            }
            const granted = await grants.get(pattern);
            if (document.hidden || entries.get(address) !== entry) continue;
            const available = granted ? await checkShortcutAvailability(address) : undefined;
            if (entries.get(address) !== entry) continue;
            entry.checkedAt = now;
            entry.available = available;
            for (const link of document.querySelectorAll(`[data-service-check="${CSS.escape(address)}"]`)) {
              showStatus(link);
            }
          }
        }
        await Promise.all(Array.from({ length: Math.min(concurrentProbes, due.length) }, worker));
      }
    } finally {
      running = false;
    }
  }

  function permissionsChanged() {
    entries = new Map([...entries.keys()].map(address => [address, { checkedAt: -Infinity }]));
    for (const link of document.querySelectorAll('[data-service-check]')) showStatus(link);
    void refresh();
  }

  button.hidden = false;
  button.addEventListener('click', async () => {
    const origins = [...new Set([...entries.keys()].map(hostPattern))];
    if (!origins.length) return;
    const declared = chrome.runtime.getManifest().optional_host_permissions ?? [];
    if (origins.some(origin => !declared.includes(`${new URL(origin).protocol}//*/*`))) {
      message.textContent = reloadMessage;
      return;
    }
    try {
      const granted = await permissions.request({ origins });
      message.textContent = granted ? 'Доступ к адресам ярлыков разрешён.' : 'Доступ к адресам ярлыков не выдан.';
    } catch (error) {
      switch (error?.message) {
        case 'Only permissions specified in the manifest may be requested.':
          message.textContent = reloadMessage;
          break;
        case 'Permissions are blocked by enterprise policy.':
          message.textContent = 'Проверка доступности заблокирована политикой Chrome.';
          break;
        case 'Could not find an active window.':
        case 'This function must be called during a user gesture':
          message.textContent = 'Откройте настройки доски в активной вкладке Chrome и нажмите кнопку ещё раз.';
          break;
        default:
          message.textContent = 'Chrome отклонил запрос доступа. Проверьте раздел «Доступ к сайтам» на карточке расширения.';
      }
    }
  });
  permissions.onAdded.addListener(permissionsChanged);
  permissions.onRemoved.addListener(permissionsChanged);
  document.addEventListener('visibilitychange', refresh);
  setInterval(refresh, refreshInterval);

  return {
    setShortcuts(addresses) {
      const next = new Map();
      for (const address of addresses) {
        const url = probeAddress(address);
        if (url) next.set(url, entries.get(url) ?? { checkedAt: -Infinity });
      }
      entries = next;
      button.disabled = !entries.size;
      void refresh();
    },
    decorate(link) {
      const address = probeAddress(link.href);
      if (!address) return;
      link.dataset.serviceCheck = address;
      showStatus(link);
    }
  };
}
