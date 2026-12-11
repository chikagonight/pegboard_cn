const repository = 'chikagonight/pegboard_cn';
const releasePage = `https://github.com/${repository}/releases`;
const archiveName = 'extension_archive.zip';
const versionPattern = /^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){0,3}$/;

function versionParts(version) {
  if (typeof version !== 'string' || !versionPattern.test(version)) return null;
  const parts = version.split('.').map(Number);
  return parts.some(part => part > 65535) ? null : parts;
}

export async function checkForUpdate(installedVersion, request = fetch) {
  const response = await request(`https://api.github.com/repos/${repository}/releases/latest`, {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-cache',
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub HTTP ${response.status}`);

  const release = await response.json();
  const tag = release?.tag_name;
  const version = typeof tag === 'string' ? tag.replace(/^v/i, '') : null;
  const latest = versionParts(version);
  const installed = versionParts(installedVersion);
  if (!latest || !installed) throw new Error('Invalid release or installed version');

  for (let index = 0; index < 4; index++) {
    const difference = (latest[index] ?? 0) - (installed[index] ?? 0);
    if (difference < 0) break;
    if (difference > 0) {
      const hasArchive = release.assets?.some(asset => asset?.name === archiveName);
      return {
        version,
        downloadUrl: hasArchive ? `${releasePage}/download/${tag}/${archiveName}` : null,
        url: `${releasePage}/tag/${tag}`,
      };
    }
  }
  return { version };
}

export function bindReleaseUpdates(button, status, link) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    link.hidden = true;
    status.textContent = 'Проверяем обновления…';

    try {
      const installedVersion = chrome.runtime.getManifest().version;
      const release = await checkForUpdate(installedVersion);
      if (!release) {
        status.textContent = `В GitHub Releases пока нет доступной версии. Установлена версия ${installedVersion}.`;
      } else if (release.url) {
        link.href = release.downloadUrl ?? release.url;
        link.textContent = release.downloadUrl ? 'Обновить — скачать ZIP' : 'Открыть релиз на GitHub';
        link.hidden = false;
        status.textContent = release.downloadUrl
          ? `Доступна версия ${release.version}. Из ZIP скопируйте содержимое pegboard_cn в текущую папку расширения и нажмите «Обновить» на chrome://extensions.`
          : `Доступна версия ${release.version}. Архив обновления к релизу не приложен.`;
      } else {
        status.textContent = `Обновлений нет. Установлена версия ${installedVersion}.`;
      }
    } catch {
      status.textContent = 'Не удалось проверить обновления. Повторите попытку позже.';
    } finally {
      button.disabled = false;
    }
  });
}
