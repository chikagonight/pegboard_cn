const youtubeOrigin = 'https://www.youtube.com';

export function connectYouTubeFrame(frame, receive) {
  const id = crypto.randomUUID();
  const events = ['onStateChange', 'onError', 'onAutoplayBlocked'];
  let ready = false;
  let listening;
  let player = {};
  let playlistKey;

  function send(message) {
    frame.contentWindow?.postMessage(JSON.stringify({ ...message, id, channel: 'widget' }), youtubeOrigin);
  }

  function command(func, ...args) {
    send({ event: 'command', func, args });
  }

  function startListening() {
    send({ event: 'listening' });
  }

  function start() {
    if (ready) return;
    ready = true;
    clearInterval(listening);
    for (const event of events) command('addEventListener', event);
    receive({ type: 'youtube-ready' });
  }

  function publish() {
    if (Array.isArray(player.playlist)) {
      const key = player.playlist.join(',');
      if (key !== playlistKey) {
        playlistKey = key;
        receive({ type: 'youtube-tracks', videos: player.playlist });
      }
    }
    const { playerState: state, currentTime: time, duration, volume, muted, playlistIndex: index } = player;
    receive({ type: 'youtube-state', state, time, duration, volume: muted ? 0 : volume, index });
  }

  function onMessage(event) {
    if (event.origin !== youtubeOrigin || event.source !== frame.contentWindow || typeof event.data !== 'string') return;
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message?.id !== id) return;
    if (message.event === 'onReady' || message.event === 'initialDelivery') start();
    switch (message.event) {
      case 'initialDelivery':
      case 'infoDelivery':
        if (message.info && typeof message.info === 'object') {
          player = { ...player, ...message.info };
          if (ready) publish();
        }
        break;
      case 'onStateChange':
        player.playerState = message.info;
        if (ready) publish();
        break;
      case 'onError':
        receive({ type: 'youtube-error', code: message.info });
        break;
      case 'onAutoplayBlocked':
        receive({ type: 'youtube-blocked' });
        break;
    }
  }

  frame.addEventListener('load', startListening);
  window.addEventListener('message', onMessage);
  listening = setInterval(() => {
    if (!frame.contentDocument) startListening();
  }, 250);

  return {
    toggle() { command([1, 3].includes(player.playerState) ? 'pauseVideo' : 'playVideo'); },
    previous() { command('previousVideo'); },
    next() { command('nextVideo'); },
    seek(value) { command('seekTo', value, true); },
    volume(value) {
      command('setVolume', value);
      if (value > 0 && player.muted) command('unMute');
    },
    track(index) { command('playVideoAt', index); },
    close() {
      clearInterval(listening);
      frame.removeEventListener('load', startListening);
      window.removeEventListener('message', onMessage);
    },
  };
}
