export const shortcutPrefix = 'shortcut:';

export function createShortcut(rawTitle, rawUrl) {
  const title = rawTitle.trim();
  const address = rawUrl.trim();
  if (!title || title.length > 80) throw new RangeError('Название должно содержать от 1 до 80 символов.');
  const invalid = () => new RangeError('Введите адрес сайта HTTP или HTTPS без логина и пароля.');
  if (!address || /[\s\\]/u.test(address) || address.startsWith('/')) throw invalid();
  const explicit = /^https?:\/\//i.test(address);
  if (!explicit && /^[a-z][a-z\d+.-]*:(?!\d+(?:[/?#]|$))/i.test(address)) throw invalid();
  let url;
  try { url = new URL(explicit ? address : `https://${address}`); } catch { throw invalid(); }
  if (url.username || url.password) throw invalid();
  return { title, url: url.href };
}
