<script>
  import { onMount } from 'svelte';
  import { parseFeed, fnv1a32 } from './lib/engines/feedParse.js';
  import { canonicalizeFeedUrl } from './lib/engines/opml.js';
  import { STARTER_FEED_URL, STARTER_FEED_XML } from './lib/starterFeed.js';
  import { vaultGet, vaultGetAll, vaultPut, vaultDelete, updateEpisodeProgress, hlc } from './lib/db/vault.js';
  import { lwwSet } from './lib/db/crdt.js';
  import { createPlayer } from './lib/audio/player.js';
  import HeaderBar from './lib/components/HeaderBar.svelte';
  import HomeTab from './lib/components/HomeTab.svelte';
  import LibraryGrid from './lib/components/LibraryGrid.svelte';
  import NowPlaying from './lib/components/NowPlaying.svelte';
  import DiscoverDrawer from './lib/components/DiscoverDrawer.svelte';
  import SettingsTab from './lib/components/SettingsTab.svelte';
  import InstallPrompt from './lib/components/InstallPrompt.svelte';

  let online = $state(typeof navigator !== 'undefined' ? navigator.onLine : true);
  let activeTab = $state('home');
  let activeDrawer = $state(null);
  let filter = $state('all');
  let selectedSubscriptionId = $state(null);
  let searchHistory = $state([]);
  let listeningHistory = $state([]);
  let subscriptions = $state([]);
  let episodes = $state([]);
  let currentEpisode = $state(null);
  let playing = $state(false);
  let positionSec = $state(0);
  let durationSec = $state(0);
  let rate = $state(1);
  let sleepRemainingMs = $state(null);
  let downloadStates = $state({});
  const currentArtwork = $derived(
    subscriptions.find((item) => item.id === currentEpisode?.subId)?.artworkUrl || null
  );

  const player = createPlayer({
    onStateChange: (state) => (playing = state === 'playing'),
    onTimeUpdate: (position, duration) => {
      positionSec = position;
      if (duration) durationSec = duration;
      if (currentEpisode && Math.floor(position) % 5 === 0) {
        updateEpisodeProgress(currentEpisode.id, position, null);
      }
    },
    onRateChange: (nextRate) => (rate = nextRate),
    onSleepTick: (remaining) => (sleepRemainingMs = remaining),
  });

  async function refreshLibrary() {
    subscriptions = await vaultGetAll('subscriptions');
    const [storedEpisodes, audioCache] = await Promise.all([
      vaultGetAll('episodes'),
      vaultGetAll('audioCache'),
    ]);
    const cachedIds = new Set(audioCache.filter((item) => item.blob?.size > 0).map((item) => item.episodeId));
    episodes = storedEpisodes.map((ep) => ({
      ...ep,
      cached: cachedIds.has(ep.id) || ep.enclosureUrl?.startsWith('/starter/'),
    }));
  }

  async function ingestFeedXml(xmlText, feedUrl) {
    const parsed = parseFeed(xmlText);
    const canonicalUrl = canonicalizeFeedUrl(feedUrl);
    const subId = 'pw-' + fnv1a32(canonicalUrl);
    await vaultPut('subscriptions', {
      id: subId,
      xmlUrl: canonicalUrl,
      title: parsed.title || 'Untitled podcast',
      author: parsed.author,
      license: parsed.license,
      artworkUrl: parsed.artworkUrl,
      categories: parsed.categories || [],
    });
    selectedSubscriptionId = subId;
    for (const episode of parsed.episodes) {
      const id = `${subId}:${episode.guid}`;
      const previous = await vaultGet('episodes', id);
      await vaultPut('episodes', {
        ...episode,
        id,
        subId,
        showTitle: parsed.title || 'Podcast',
        license: parsed.license,
        cached: previous?.cached || episode.enclosureUrl?.startsWith('/starter/') || false,
        positionReg: previous?.positionReg || lwwSet(0, hlc.now()),
        playedReg: previous?.playedReg || lwwSet(false, hlc.now()),
        silenceRegions: previous?.silenceRegions || [],
      });
    }
    await refreshLibrary();
  }

  function discoverFeedLinks(html, pageUrl) {
    const links = [];
    const tags = String(html || '').match(/<link\b[^>]*>/gi) || [];
    for (const tag of tags) {
      const attrs = {};
      for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
        attrs[match[1].toLowerCase()] = (match[2] ?? match[3] ?? match[4] ?? '')
          .replace(/&amp;/gi, '&').replace(/&#x2f;/gi, '/').replace(/&#47;/g, '/');
      }
      const rel = (attrs.rel || '').toLowerCase().split(/\s+/);
      const type = (attrs.type || '').toLowerCase();
      if (!rel.includes('alternate') || !/(rss|atom|xml)/.test(type) || !attrs.href) continue;
      try {
        const candidate = new URL(attrs.href, pageUrl);
        if (candidate.protocol === 'http:' || candidate.protocol === 'https:') links.push(candidate.href);
      } catch { /* Ignore malformed feed-discovery links. */ }
    }
    return [...new Set(links)].slice(0, 4);
  }

  async function fetchFeedText(feedUrl) {
    const response = await fetch(`/api/proxy?url=${encodeURIComponent(feedUrl)}`, {
      headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' },
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`Feed provider returned HTTP ${response.status}`);
    if (response.headers.get('x-podwave-proxy') !== 'feed-proxy') {
      throw new Error('POD-WAVE feed proxy did not respond. The deployed API route is returning the app webpage instead of fetching the podcast feed. Refresh the app after the API deployment completes.');
    }
    return await response.text();
  }

  async function addFeedUrl(url) {
    try {
      let xmlText = await fetchFeedText(url);
      try {
        // Validate before writing anything to the local library.
        parseFeed(xmlText);
      } catch (initialError) {
        const looksLikeHtml = /^\s*(?:<!doctype\s+html|<html\b)/i.test(xmlText) ||
          /unsupported feed root:\s*html/i.test(initialError?.message || '');
        if (!looksLikeHtml) throw initialError;

        const discovered = discoverFeedLinks(xmlText, url);
        if (!discovered.length) {
          throw new Error('This address returned a webpage, not a podcast feed, and it does not advertise an RSS/Atom feed. Try the podcast RSS feed URL.');
        }

        let resolved = false;
        let lastError = initialError;
        for (const candidate of discovered) {
          try {
            const candidateText = await fetchFeedText(candidate);
            parseFeed(candidateText);
            xmlText = candidateText;
            url = candidate;
            resolved = true;
            break;
          } catch (candidateError) {
            lastError = candidateError;
          }
        }
        if (!resolved) {
          throw new Error('The podcast webpage advertised a feed, but the feed could not be read. ' + (lastError?.message || 'Try another RSS URL.'));
        }
      }
      await ingestFeedXml(xmlText, url);
      return true;
    } catch (error) {
      alert(`Could not add this podcast: ${error.message}`);
      return false;
    }
  }

  async function downloadEpisode(episode) {
    if (!episode?.enclosureUrl || downloadStates[episode.id]?.status === 'downloading') return;
    downloadStates = { ...downloadStates, [episode.id]: { status: 'downloading', progress: 0, message: 'Connecting to podcast host…' } };
    try {
      if (navigator.storage?.persist) await navigator.storage.persist().catch(() => false);
      const source = episode.enclosureUrl.startsWith('/starter/')
        ? episode.enclosureUrl
        : `/api/proxy?url=${encodeURIComponent(episode.enclosureUrl)}`;
      const response = await fetch(source, { cache: 'no-store' });
      if (!response.ok) throw new Error(`The audio host returned HTTP ${response.status}`);
      const type = (response.headers.get('content-type') || 'audio/mpeg').toLowerCase();
      if (/text\/html|xml|json/.test(type)) throw new Error('The podcast host returned a webpage instead of audio.');
      const total = Number(response.headers.get('content-length') || 0);
      const chunks = [];
      let received = 0;
      if (response.body?.getReader) {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          received += value.byteLength;
          downloadStates = { ...downloadStates, [episode.id]: {
            status: 'downloading',
            progress: total ? Math.min(99, Math.round(received / total * 100)) : 0,
            message: total
              ? `${(received / 1048576).toFixed(1)} of ${(total / 1048576).toFixed(1)} MB`
              : `${(received / 1048576).toFixed(1)} MB received`,
          } };
        }
      } else {
        const buffer = await response.arrayBuffer();
        chunks.push(buffer);
        received = buffer.byteLength;
      }
      if (!received) throw new Error('The audio file was empty.');
      const blob = new Blob(chunks, { type });
      const estimate = await navigator.storage?.estimate?.().catch(() => null);
      if (estimate?.quota && estimate.quota - estimate.usage < blob.size * 1.1) {
        throw new Error('Device storage is almost full. Free up space and retry.');
      }
      await vaultPut('audioCache', { episodeId: episode.id, blob, size: blob.size, cachedAt: Date.now() });
      const saved = await vaultGet('audioCache', episode.id);
      if (!saved?.blob || saved.blob.size !== blob.size) throw new Error('The saved audio could not be verified. Check device storage and retry.');
      const next = { ...episode, cached: true };
      await vaultPut('episodes', next);
      episodes = episodes.map((item) => item.id === episode.id ? next : item);
      downloadStates = { ...downloadStates, [episode.id]: { status: 'complete', progress: 100, message: `${(blob.size / 1048576).toFixed(1)} MB saved on this device` } };
    } catch (error) {
      downloadStates = { ...downloadStates, [episode.id]: {
        status: 'error',
        progress: 0,
        message: error?.name === 'QuotaExceededError' ? 'Not enough device storage. Free up space and try again.' : (error?.message || 'Download failed.'),
      } };
    }
  }

  async function removeOfflineEpisode(episode) {
    await vaultDelete('audioCache', episode.id);
    const next = { ...episode, cached: episode.enclosureUrl?.startsWith('/starter/') || false };
    await vaultPut('episodes', next);
    episodes = episodes.map((item) => item.id === episode.id ? next : item);
    downloadStates = { ...downloadStates, [episode.id]: { status: 'idle', progress: 0, message: '' } };
  }

  async function quickOpenPodcast(title) {
    searchHistory = [title, ...searchHistory.filter((item) => item !== title)].slice(0, 8);
    await vaultPut('settings', { key: 'searchHistory', value: searchHistory });
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(title)}`);
      if (!response.ok) return;
      const data = await response.json();
      const match = (data.results || [])[0];
      if (match?.feedUrl && await addFeedUrl(match.feedUrl)) activeTab = 'library';
    } catch {
      // Search suggestions are unavailable offline.
    }
  }

  async function playEpisode(episode) {
    currentEpisode = episode;
    if (episode.showTitle) {
      listeningHistory = [episode.showTitle, ...listeningHistory.filter((item) => item !== episode.showTitle)].slice(0, 8);
      await vaultPut('settings', { key: 'listeningHistory', value: listeningHistory });
    }
    const cached = await vaultGet('audioCache', episode.id);
    if (!cached?.blob && !navigator.onLine && !episode.enclosureUrl?.startsWith('/starter/')) {
      alert('This episode is not saved offline. Connect to the internet and choose Save offline first.');
      return;
    }
    const source = cached?.blob
      ? URL.createObjectURL(cached.blob)
      : episode.enclosureUrl?.startsWith('/starter/')
        ? episode.enclosureUrl
        : `/api/proxy?url=${encodeURIComponent(episode.enclosureUrl)}`;
    await player.load(episode, source, episode.positionReg?.value || 0);
    await player.play();
  }

  function playLatest() {
    const latest = episodes[0];
    if (latest) playEpisode(latest);
  }

  async function unsubscribe(id) {
    await vaultDelete('subscriptions', id);
    const related = episodes.filter((episode) => episode.subId === id);
    for (const episode of related) {
      await vaultDelete('episodes', episode.id);
      await vaultDelete('audioCache', episode.id);
    }
    if (selectedSubscriptionId === id) selectedSubscriptionId = null;
    await refreshLibrary();
  }

  onMount(() => {
    const setOnline = () => (online = true);
    const setOffline = () => (online = false);
    const onKeydown = (event) => {
      if (event.target?.tagName === 'INPUT' || event.target?.tagName === 'TEXTAREA') return;
      if (event.code === 'Space') { event.preventDefault(); player.toggle(); }
      else if (event.key === 'ArrowLeft') player.skip(-15);
      else if (event.key === 'ArrowRight') player.skip(30);
    };
    window.addEventListener('online', setOnline);
    window.addEventListener('offline', setOffline);
    window.addEventListener('keydown', onKeydown);
    (async () => {
      await refreshLibrary();
      const [savedSearches, savedListening] = await Promise.all([
        vaultGet('settings', 'searchHistory'), vaultGet('settings', 'listeningHistory'),
      ]);
      searchHistory = Array.isArray(savedSearches?.value) ? savedSearches.value : [];
      listeningHistory = Array.isArray(savedListening?.value) ? savedListening.value : [];
      if (subscriptions.length === 0) await ingestFeedXml(STARTER_FEED_XML, STARTER_FEED_URL);
    })();
    return () => {
      window.removeEventListener('online', setOnline);
      window.removeEventListener('offline', setOffline);
      window.removeEventListener('keydown', onKeydown);
    };
  });
</script>

<div class="app-shell">
  <HeaderBar {online} onOpenDiscover={() => (activeDrawer = 'discover')} onOpenSettings={() => { activeTab = 'settings'; activeDrawer = null; }} />

  <main class="main-content">
    {#if activeTab === 'home'}
      <HomeTab {searchHistory} {listeningHistory} {subscriptions} onSelectPodcast={quickOpenPodcast} />
    {:else if activeTab === 'settings'}
      <SettingsTab />
    {:else}
      <LibraryGrid
        {subscriptions}
        {episodes}
        {filter}
        {selectedSubscriptionId}
        {downloadStates}
        onSelectSubscription={(id) => (selectedSubscriptionId = id)}
        onSetFilter={(value) => (filter = value)}
        onPlayLatest={playLatest}
        onPlayEpisode={playEpisode}
        onDownloadEpisode={downloadEpisode}
        onRemoveOfflineEpisode={removeOfflineEpisode}
        onUnsubscribe={unsubscribe}
      />
    {/if}
  </main>

  <NowPlaying
    episode={currentEpisode}
    artworkUrl={currentArtwork}
    {playing}
    {positionSec}
    {durationSec}
    {rate}
    {sleepRemainingMs}
    onTogglePlay={() => player.toggle()}
    onSeek={(value) => player.seek(value)}
    onSkip={(value) => player.skip(value)}
    onSetRate={(value) => player.setRate(value)}
    onStartSleep={(minutes) => player.startSleepTimer(minutes)}
    onExtendSleep={() => player.extendSleepTimer(10)}
    onClearSleep={() => player.clearSleepTimer()}
  />

  <nav class="bottom-dock" aria-label="Main navigation">
    <button class="nav-item" class:active={activeTab === 'home' && !activeDrawer} onclick={() => { activeTab = 'home'; activeDrawer = null; }}>Home</button>
    <button class="nav-item" class:active={activeTab === 'library' && !activeDrawer} onclick={() => { activeTab = 'library'; activeDrawer = null; }}>Library</button>
    <button class="nav-item" class:active={activeTab === 'settings' && !activeDrawer} onclick={() => { activeTab = 'settings'; activeDrawer = null; }}>Settings</button>
    <button class="nav-item" class:active={activeDrawer === 'discover'} onclick={() => (activeDrawer = 'discover')}>Discover</button>
  </nav>

  <InstallPrompt />

  <DiscoverDrawer
    open={activeDrawer === 'discover'}
    onClose={() => (activeDrawer = null)}
    onAddFeedUrl={addFeedUrl}
    onGoToLibrary={() => { activeTab = 'library'; activeDrawer = null; }}
  />
</div>

<style>
  .app-shell { min-height:100vh; height:100dvh; display:flex; flex-direction:column; background:var(--bg); color:var(--text); }
  .main-content { flex:1; min-height:0; overflow-y:auto; padding-bottom:120px; }
  .bottom-dock { position:fixed; z-index:35; bottom:max(12px,env(safe-area-inset-bottom)); left:50%; transform:translateX(-50%); width:min(390px,calc(100% - 28px)); display:flex; gap:6px; padding:7px; border:1px solid var(--border); border-radius:18px; background:rgba(13,20,30,.88); box-shadow:0 18px 48px rgba(0,0,0,.34); backdrop-filter:blur(22px); }
  .nav-item { flex:1; border:0; border-radius:12px; padding:11px 12px; background:transparent; color:#aab8c9; font-size:13px; font-weight:700; cursor:pointer; transition:background .2s ease,color .2s ease; }
  .nav-item.active { color:#061b19; background:var(--accent); box-shadow:0 5px 18px rgba(100,227,194,.18); }
</style>
