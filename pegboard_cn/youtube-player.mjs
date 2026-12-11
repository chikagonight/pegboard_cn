import { playerReferrerRule, playerUrl, playlistUrl, youtubeAccess } from './youtube.mjs';

import { connectYouTubeFrame } from './youtube-frame.mjs';

const viewportMessage = 'Увеличьте виджет, чтобы разместить встроенный плеер YouTube.';
const timeLabel = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function bindYouTubePlayer({ permissions, declarativeNetRequest, runtime }, openSettings) {
  const template = document.getElementById('player-template');
  const cards = new Map();
  const titles = new Map();
  let registration;

  function trackTitle(id) {
    if (!titles.has(id)) {
      const url = new URL('https://www.youtube.com/oembed');
      url.searchParams.set('url', `https://www.youtube.com/watch?v=${id}`);
      url.searchParams.set('format', 'json');
      const request = fetch(url.href, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(6000) })
        .then(response => response.ok ? response.json() : null)
        .then(data => typeof data?.title === 'string' ? data.title.trim().slice(0, 200) : '')
        .catch(() => { titles.delete(id); });
      titles.set(id, request);
    }
    return titles.get(id);
  }

  async function registerReferrer() {
    if (!registration) {
      registration = (async () => {
        const rule = playerReferrerRule(runtime.id);
        await declarativeNetRequest.updateSessionRules({ removeRuleIds: [rule.id], addRules: [rule] });
      })().catch(error => {
        registration = undefined;
        throw error;
      });
    }
    await registration;
  }

  permissions?.onRemoved.addListener(({ origins }) => {
    if (!origins?.length) return;
    void permissions.contains(youtubeAccess).then(granted => {
      if (granted) return;
      registration = undefined;
      for (const card of cards.values()) card.stop('Доступ к YouTube отозван.');
    }).catch(() => {});
  });

  function createCard(item) {
    const element = template.content.firstElementChild.cloneNode(true);
    const get = selector => element.querySelector(selector);
    const video = get('.player-video');
    const status = get('.player-status');
    const tracks = get('.player-tracks');
    const play = get('[data-play]');
    const playIcon = get('[data-play-icon]');
    const seek = get('[data-seek]');
    const volume = get('[data-volume]');
    const previous = get('[data-previous]');
    const next = get('[data-next]');
    const link = get('.player-link');
    const transport = [seek, volume, previous, next];
    let frame;
    let connection;
    let loading = false;
    let ready = false;
    let timer;
    let generation = 0;
    let trackIndex = -1;
    let trackCount = 0;
    let seeking = false;
    const visibleTracks = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        visibleTracks.unobserve(target);
        void trackTitle(target.dataset.video).then(title => {
          if (title && target.isConnected) {
            target.textContent = title;
            target.title = title;
          }
        });
      }
    }, { root: tracks });

    function label(value, playing = false) {
      play.title = value;
      play.setAttribute('aria-label', value);
      playIcon.setAttribute('d', playing ? 'M8 5v14m8-14v14' : 'M8 5l12 7-12 7z');
    }

    function stop(message = '') {
      generation++;
      clearTimeout(timer);
      connection?.close();
      connection = undefined;
      frame?.remove();
      frame = undefined;
      loading = ready = seeking = false;
      trackIndex = -1;
      trackCount = 0;
      visibleTracks.disconnect();
      tracks.replaceChildren();
      transport.forEach(control => { control.disabled = true; });
      play.disabled = false;
      seek.value = seek.max = 0;
      get('[data-elapsed]').textContent = get('[data-duration]').textContent = '0:00';
      label('Подключить YouTube');
      status.textContent = message;
    }

    const fits = () => video.clientWidth >= 200 && video.clientHeight >= 200;
    const resize = new ResizeObserver(() => {
      if ((frame || loading) && !fits()) stop(viewportMessage);
      else if (!loading && !frame && fits() && status.textContent === viewportMessage) status.textContent = '';
    });
    resize.observe(video);

    async function start() {
      if (loading) return;
      if (!fits()) {
        status.textContent = viewportMessage;
        return;
      }
      if (!permissions || !declarativeNetRequest || !runtime?.id) {
        status.textContent = 'Перезагрузите расширение в Chrome, чтобы подключить YouTube.';
        return;
      }
      if (frame) stop();
      const current = ++generation;
      loading = true;
      play.disabled = true;
      status.textContent = 'Загрузка плеера…';
      try {
        const granted = await permissions.request(youtubeAccess);
        if (generation !== current || !element.isConnected) return;
        if (!granted) {
          stop('Доступ к YouTube не выдан.');
          return;
        }
        await registerReferrer();
        if (generation !== current || !element.isConnected) return;
        frame = document.createElement('iframe');
        frame.title = 'Встроенное видео YouTube';
        frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frame.src = playerUrl(item.playlistId, runtime.id, location.origin);
        connection = connectYouTubeFrame(frame, receive);
        video.append(frame);
        timer = setTimeout(() => {
          if (!loading) return;
          loading = false;
          play.disabled = false;
          label('Переподключить YouTube');
          status.textContent = 'Попробуйте кнопку Play на самом видео или откройте плейлист на YouTube.';
        }, 12_000);
      } catch {
        if (generation === current) stop('Не удалось подключить YouTube. Попробуйте снова.');
      }
    }

    previous.addEventListener('click', () => connection?.previous());
    next.addEventListener('click', () => connection?.next());
    play.addEventListener('click', () => { if (ready) connection?.toggle(); else void start(); });
    get('[data-player-settings]').addEventListener('click', () => openSettings(item));
    seek.addEventListener('pointerdown', () => { seeking = true; });
    seek.addEventListener('pointerup', () => { seeking = false; });
    seek.addEventListener('pointercancel', () => { seeking = false; });
    seek.addEventListener('blur', () => { seeking = false; });
    seek.addEventListener('input', () => { get('[data-elapsed]').textContent = timeLabel(Number(seek.value)); });
    seek.addEventListener('change', () => connection?.seek(Number(seek.value)));
    volume.addEventListener('input', () => connection?.volume(Number(volume.value)));
    tracks.addEventListener('click', event => {
      const row = event.target.closest('button');
      if (row) connection?.track(Number(row.dataset.track));
    });
    link.href = playlistUrl(item.playlistId);

    function updateTrack(index) {
      if (trackIndex !== index) {
        tracks.children[trackIndex]?.firstElementChild.removeAttribute('aria-current');
        const active = tracks.children[index];
        active?.firstElementChild.setAttribute('aria-current', 'true');
        if (active && (active.offsetTop < tracks.scrollTop ||
            active.offsetTop + active.offsetHeight > tracks.scrollTop + tracks.clientHeight)) {
          tracks.scrollTop = active.offsetTop;
        }
        trackIndex = index;
      }
    }

    function receive(message) {
      const { type, state, time, duration, volume: level, index, videos, code } = message ?? {};
      if (type === 'youtube-ready') {
        clearTimeout(timer);
        loading = false;
        ready = true;
        play.disabled = volume.disabled = false;
        status.textContent = '';
        label('Воспроизвести');
      } else if (type === 'youtube-tracks' && ready && Array.isArray(videos) && videos.length <= 5000) {
        visibleTracks.disconnect();
        trackCount = videos.length;
        trackIndex = -1;
        tracks.replaceChildren(...videos.map((id, position) => {
          const row = document.createElement('li');
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.track = position;
          if (typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id)) {
            button.dataset.video = id;
            visibleTracks.observe(button);
          }
          button.textContent = `Трек ${position + 1}`;
          row.append(button);
          return row;
        }));
      } else if (type === 'youtube-state' && ready) {
        const playing = state === 1 || state === 3;
        label(playing ? 'Пауза' : 'Воспроизвести', playing);
        if (state === 1) status.textContent = '';
        if (Number.isFinite(duration) && duration >= 0) {
          seek.max = Math.floor(duration);
          seek.disabled = duration === 0;
          get('[data-duration]').textContent = timeLabel(duration);
        }
        if (!seeking && Number.isFinite(time) && time >= 0) {
          seek.value = Math.floor(time);
          get('[data-elapsed]').textContent = timeLabel(time);
        }
        if (Number.isFinite(level) && level >= 0 && level <= 100) volume.value = level;
        if (Number.isInteger(index)) {
          updateTrack(index);
          previous.disabled = index <= 0;
          next.disabled = index >= trackCount - 1;
        }
      } else if (type === 'youtube-blocked') {
        status.textContent = 'Нажмите кнопку воспроизведения на видео YouTube.';
      } else if (type === 'youtube-error') {
        if (loading || code === 153) stop(code === 153
          ? 'YouTube не распознал расширение. Откройте плейлист на YouTube.'
          : 'Не удалось загрузить плеер YouTube.');
        else status.textContent = 'YouTube не смог воспроизвести этот трек.';
      }
    }

    return {
      element,
      playlistId: item.playlistId,
      stop,
      dispose() { stop(); resize.disconnect(); },
    };
  }

  return {
    sync(items) {
      const current = new Map(items.map(item => [item.id, item.playlistId]));
      for (const [id, card] of cards) {
        if (current.get(id) === card.playlistId) continue;
        card.dispose();
        cards.delete(id);
      }
    },
    card(item) {
      if (!cards.has(item.id)) cards.set(item.id, createCard(item));
      return cards.get(item.id).element;
    },
  };
}
