export const playerPrefix = 'youtube:';
export const playerTitle = 'Плеер YouTube';
export const playerMinimum = 2;
export const playerDefaultWidth = 4;
export const playerDefaultHeight = 7;
export const isPlayer = item => item.id.startsWith(playerPrefix);

const youtube = 'https://www.youtube.com';
const error = () => new RangeError('Вставьте ссылку на плейлист YouTube с параметром list.');
const playlistIdPattern = /^[A-Za-z0-9_-]{10,120}$/;

export function createPlayer(playlistId) {
  if (typeof playlistId !== 'string' || !playlistIdPattern.test(playlistId)) throw error();
  return { playlistId };
}

export function parsePlaylist(rawUrl) {
  const url = URL.canParse(rawUrl) && new URL(rawUrl);
  const supportedHosts = ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'];
  if (!url || url.protocol !== 'https:' || !supportedHosts.includes(url.hostname) ||
    url.username || url.password || url.port || url.searchParams.getAll('list').length !== 1) throw error();
  return createPlayer(url.searchParams.get('list'));
}

export function playlistUrl(playlistId) {
  const url = new URL('/playlist', youtube);
  url.searchParams.set('list', createPlayer(playlistId).playlistId);
  return url.href;
}

export const playerReferrer = extensionId => `https://pegboard-cn.${extensionId}/`;
function playerQuery(extensionId) {
  const params = new URLSearchParams();
  if (extensionId) {
    params.set('widget_referrer', playerReferrer(extensionId));
    params.set('enablejsapi', '1');
  }
  params.set('listType', 'playlist');
  return params;
}

export function playerUrl(playlistId, extensionId, origin) {
  const url = new URL('/embed', youtube);
  const params = playerQuery(extensionId);
  params.set('list', createPlayer(playlistId).playlistId);
  if (extensionId && origin) params.set('origin', origin);
  url.search = params.toString();
  return url.href;
}

export function playerReferrerRule(extensionId) {
  return {
    id: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [{ header: 'Referer', operation: 'set', value: playerReferrer(extensionId) }],
    },
    condition: {
      initiatorDomains: [extensionId],
      urlFilter: `|${youtube}/embed?${playerQuery(extensionId)}&list=`,
      resourceTypes: ['sub_frame'],
    },
  };
}

export const youtubeAccess = { origins: [youtube + '/*'] };
