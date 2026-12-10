export function createPlayer(callbacks = {}) {
  const audio = new Audio();
  audio.preload = 'auto';
  if ('preservesPitch' in audio) audio.preservesPitch = true;

  let currentEpisode = null;
  let trimEnabled = true;
  let silenceRegions = [];
  let timeSavedMs = 0;
  let sleepTimerId = null;
  let sleepFadeId = null;
  let sleepEndAtMs = null;

  function updateMediaSession() {
    if (!('mediaSession' in navigator) || !currentEpisode) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentEpisode.title || 'POD-WAVE',
      artist: currentEpisode.showTitle || 'Podcast',
      album: 'POD-WAVE',
    });
    navigator.mediaSession.setActionHandler('play', () => play());
    navigator.mediaSession.setActionHandler('pause', () => pause());
    navigator.mediaSession.setActionHandler('seekbackward', () => skip(-15));
    navigator.mediaSession.setActionHandler('seekforward', () => skip(30));
    navigator.mediaSession.setActionHandler('seekto', (d) => {
      if (d.seekTime != null) seek(d.seekTime);
    });
  }

  audio.addEventListener('timeupdate', () => {
    const posMs = audio.currentTime * 1000;
    if (trimEnabled && silenceRegions.length > 0) {
      for (const [s, e] of silenceRegions) {
        if (posMs >= s && posMs < e - 40) {
          const skipped = e - posMs;
          timeSavedMs += Math.round(skipped);
          audio.currentTime = e / 1000;
          callbacks.onTrimSkip?.(timeSavedMs, [s, e]);
          break;
        }
      }
    }
    callbacks.onTimeUpdate?.(audio.currentTime, audio.duration || 0, timeSavedMs);
  });

  audio.addEventListener('play', () => callbacks.onStateChange?.('playing'));
  audio.addEventListener('pause', () => callbacks.onStateChange?.('paused'));
  audio.addEventListener('ended', () => callbacks.onEnded?.());

  async function load(episode, srcUrl, startSec = 0) {
    currentEpisode = episode;
    silenceRegions = episode.silenceRegions || [];
    audio.src = srcUrl;
    audio.currentTime = Math.max(0, startSec);
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    updateMediaSession();
  }

  async function play() {
    try {
      await audio.play();
    } catch {
      // Autoplay blocked until user gesture
    }
  }

  function pause() {
    audio.pause();
  }

  function toggle() {
    if (audio.paused) return play();
    pause();
  }

  function seek(sec) {
    const dur = Number.isFinite(audio.duration) ? audio.duration : Infinity;
    audio.currentTime = Math.max(0, Math.min(dur, sec));
  }

  function skip(deltaSec) {
    seek(audio.currentTime + deltaSec);
  }

  function setRate(rate) {
    const r = Math.max(0.5, Math.min(3.0, rate));
    audio.playbackRate = r;
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    callbacks.onRateChange?.(r);
  }

  function setTrim(enabled) {
    trimEnabled = Boolean(enabled);
  }

  function setRegions(regions) {
    silenceRegions = regions || [];
  }

  function clearSleepTimer() {
    if (sleepTimerId) clearTimeout(sleepTimerId);
    if (sleepFadeId) clearInterval(sleepFadeId);
    sleepTimerId = null;
    sleepFadeId = null;
    sleepEndAtMs = null;
    audio.volume = 1.0;
    callbacks.onSleepTick?.(null);
  }

  function startSleepTimer(minutes) {
    clearSleepTimer();
    const totalMs = minutes * 60_000;
    sleepEndAtMs = Date.now() + totalMs;
    const fadeStartMs = Math.min(10_000, totalMs * 0.2);

    sleepFadeId = setInterval(() => {
      if (!sleepEndAtMs) return;
      const rem = sleepEndAtMs - Date.now();
      callbacks.onSleepTick?.(Math.max(0, rem));
      if (rem <= fadeStartMs && rem > 0) {
        const frac = rem / fadeStartMs;
        audio.volume = Math.max(0.05, Math.pow(frac, 2));
      }
      if (rem <= 0) {
        pause();
        clearSleepTimer();
      }
    }, 250);
  }

  function extendSleepTimer(extraMinutes = 10) {
    if (!sleepEndAtMs) return;
    const remMin = Math.max(1, (sleepEndAtMs - Date.now()) / 60_000) + extraMinutes;
    startSleepTimer(remMin);
  }

  return {
    audio,
    load,
    play,
    pause,
    toggle,
    seek,
    skip,
    setRate,
    setTrim,
    setRegions,
    startSleepTimer,
    extendSleepTimer,
    clearSleepTimer,
    getTimeSavedMs: () => timeSavedMs,
  };
}
