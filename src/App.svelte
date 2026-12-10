<script>
  import { onMount } from 'svelte';
  import { parseFeed, fnv1a32 } from './lib/engines/feedParse.js';
  import { parseOpml, exportOpml, canonicalizeFeedUrl } from './lib/engines/opml.js';
  import { formatExplanation } from './lib/engines/smartSpeed.js';
  import { STARTER_FEED_URL, STARTER_FEED_XML } from './lib/starterFeed.js';
  import { vaultGet, vaultGetAll, vaultPut, vaultDelete, updateEpisodeProgress, hlc } from './lib/db/vault.js';
  import { lwwSet } from './lib/db/crdt.js';
  import { getSyncQueue } from './lib/db/syncQueue.js';
  import { createPlayer } from './lib/audio/player.js';
  import WaveUnderlay from './lib/webgl/WaveUnderlay.svelte';
  import HeaderBar from './lib/components/HeaderBar.svelte';
  import HomeTab from './lib/components/HomeTab.svelte';
  import LibraryGrid from './lib/components/LibraryGrid.svelte';
  import NowPlaying from './lib/components/NowPlaying.svelte';
  import DiscoverDrawer from './lib/components/DiscoverDrawer.svelte';
  import StudioDrawer from './lib/components/StudioDrawer.svelte';
  import AdminInspector from './lib/components/AdminInspector.svelte';
  import DownloadHub from './lib/components/DownloadHub.svelte';
  import GatekeeperModal from './lib/components/GatekeeperModal.svelte';
  import PhoneFrame from './lib/components/PhoneFrame.svelte';

  const THEMES = ['obsidian', 'frost', 'night-booth', 'eco-glass'];
  const RBAC_TIERS = ['Standard', 'Pro', 'Admin'];

  let showIntro = $state(true);
  let theme = $state('obsidian');
  let rbacTier = $state('Pro');
  let viewMode = $state('desktop');
  let online = $state(typeof navigator !== 'undefined' ? navigator.onLine : true);
  let activeTab = $state('home'); // 'home' | 'library'
  let activeDrawer = $state(null); // 'discover' | 'studio' | 'admin' | 'download' | 'gatekeeper'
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
  let rate = $state(1.0);
  let trimEnabled = $state(true);
  let timeSavedMs = $state(0);
  let sleepRemainingMs = $state(null);
  let chapters = $state([]);
  let envelopeDbfs = $state([]);
  let syncQueueDepth = $state(0);
  let bundleCode = $state('');
  let downloadStates = $state({});
  let searchInputRef = $state(null);

  const smartSpeedExplanation = $derived(
    formatExplanation({
      currentRate: rate,
      prefShow: 1.0,
      rhoEp: 0.87,
      rhoBase: 0.85,
    })
  );

  const player = createPlayer({
    onStateChange: (s) => (playing = s === 'playing'),
    onTimeUpdate: (pos, dur, saved) => {
      positionSec = pos;
      if (dur) durationSec = dur;
      timeSavedMs = saved;
      if (currentEpisode && Math.floor(pos) % 2 === 0) {
        updateEpisodeProgress(currentEpisode.id, pos, null);
      }
    },
    onRateChange: (r) => (rate = r),
    onSleepTick: (rem) => (sleepRemainingMs = rem),
  });

  async function analyzeAudioOffThread(episodeId, url) {
    try {
      const res = await fetch(url);
      const buf = await res.arrayBuffer();
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const decoded = await ctx.decodeAudioData(buf);
      const channelData = decoded.getChannelData(0);
      const worker = new Worker(new URL('./lib/audio/envelopeWorker.js', import.meta.url), { type: 'module' });
      worker.onmessage = async (e) => {
        if (e.data.ok) {
          envelopeDbfs = e.data.envelopeDbfs || [];
          const ep = episodes.find((x) => x.id === episodeId);
          if (ep) {
            ep.silenceRegions = e.data.regions;
            ep.cached = true;
            await vaultPut('episodes', ep);
            episodes = [...episodes];
            if (currentEpisode?.id === episodeId) player.setRegions(e.data.regions);
          }
        }
        worker.terminate();
      };
      worker.postMessage({
        id: episodeId,
        channelData,
        sampleRate: decoded.sampleRate,
        durationMs: Math.round(decoded.duration * 1000),
      });
    } catch {
      // Offline or decode unsupported
    }
  }

  async function ingestFeedXml(xmlText, feedUrl) {
    const parsed = parseFeed(xmlText);
    const canon = canonicalizeFeedUrl(feedUrl);
    const subId = 'pw-' + fnv1a32(canon);
    const sub = {
      id: subId,
      xmlUrl: canon,
      title: parsed.title,
      author: parsed.author,
      license: parsed.license,
      artworkUrl: parsed.artworkUrl,
    };
    await vaultPut('subscriptions', sub);
    selectedSubscriptionId = subId;
    for (const ep of parsed.episodes) {
      const id = `${subId}:${ep.guid}`;
      const rec = {
        ...ep,
        id,
        subId,
        showTitle: parsed.title,
        license: parsed.license,
        cached: ep.enclosureUrl?.startsWith('/starter/'),
        positionReg: lwwSet(0, hlc.now()),
        playedReg: lwwSet(false, hlc.now()),
        silenceRegions: [],
      };
      await vaultPut('episodes', rec);
    }
    subscriptions = await vaultGetAll('subscriptions');
    episodes = await vaultGetAll('episodes');
    const cachedAudio = await vaultGetAll('audioCache');
    const cachedIds = new Set(cachedAudio.filter((item) => item.blob?.size > 0).map((item) => item.episodeId));
    episodes = episodes.map((ep) => ({ ...ep, cached: cachedIds.has(ep.id) }));
  }

  async function addFeedUrl(url) {
    try {
      const res = await fetch(`/api/proxy?url=${encodeURIComponent(url)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      await ingestFeedXml(xml, url);
      return true;
    } catch (err) {
      alert(`Could not fetch feed via /api/proxy: ${err.message}`);
      return false;
    }
  }

  async function downloadEpisode(ep) {
    if (!ep?.enclosureUrl || downloadStates[ep.id]?.status === 'downloading') return;
    downloadStates = { ...downloadStates, [ep.id]: { status: 'downloading', progress: 0, message: 'Connecting…' } };
    try {
      if (navigator.storage?.persist) await navigator.storage.persist().catch(() => false);
      const fetchUrl = ep.enclosureUrl.startsWith('/starter/')
        ? ep.enclosureUrl
        : `/api/proxy?url=${encodeURIComponent(ep.enclosureUrl)}`;
      const res = await fetch(fetchUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Download server returned HTTP ${res.status}`);
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('xml') || contentType.includes('json')) {
        throw new Error('The podcast host did not return an audio file.');
      }
      const total = Number(res.headers.get('content-length') || 0);
      const chunks = [];
      let received = 0;
      if (res.body?.getReader) {
        const reader = res.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          received += value.byteLength;
          downloadStates = { ...downloadStates, [ep.id]: {
            status: 'downloading',
            progress: total > 0 ? Math.min(99, Math.round(received / total * 100)) : 0,
            message: total > 0 ? `${(received / 1048576).toFixed(1)} MB of ${(total / 1048576).toFixed(1)} MB` : `${(received / 1048576).toFixed(1)} MB downloaded`,
          } };
        }
      } else {
        const buffer = await res.arrayBuffer();
        chunks.push(buffer);
        received = buffer.byteLength;
      }
      if (!received) throw new Error('The audio file was empty.');
      const blob = new Blob(chunks, { type: contentType || 'audio/mpeg' });
      await vaultPut('audioCache', { episodeId: ep.id, blob, size: blob.size, cachedAt: Date.now() });
      const saved = await vaultGet('audioCache', ep.id);
      if (!saved?.blob || saved.blob.size !== blob.size) {
        throw new Error('Offline storage verification failed. Check available device storage and retry.');
      }
      ep.cached = true;
      await vaultPut('episodes', ep);
      episodes = episodes.map((item) => item.id === ep.id ? { ...item, cached: true } : item);
      downloadStates = { ...downloadStates, [ep.id]: { status: 'complete', progress: 100, message: `${(blob.size / 1048576).toFixed(1)} MB saved for offline listening` } };
    } catch (err) {
      downloadStates = { ...downloadStates, [ep.id]: { status: 'error', progress: 0, message: err?.name === 'QuotaExceededError' ? 'Not enough device storage. Free up space and retry.' : (err?.message || 'Download failed.') } };
    }
  }

  async function removeOfflineEpisode(ep) {
    await vaultDelete('audioCache', ep.id);
    const next = { ...ep, cached: false };
    await vaultPut('episodes', next);
    episodes = episodes.map((item) => item.id === ep.id ? next : item);
    downloadStates = { ...downloadStates, [ep.id]: { status: 'idle', progress: 0, message: '' } };
  }

  async function quickOpenPodcast(title) {
    searchHistory = [title, ...searchHistory.filter((x) => x !== title)].slice(0, 8);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(title)}`);
      if (!res.ok) return;
      const data = await res.json();
      const first = (data.results || [])[0];
      if (first?.feedUrl) {
        await addFeedUrl(first.feedUrl);
        activeTab = 'library';
      }
    } catch {
      // Offline
    }
  }

  async function playEpisode(ep) {
    currentEpisode = ep;
    if (ep.showTitle) {
      listeningHistory = [ep.showTitle, ...listeningHistory.filter((x) => x !== ep.showTitle)].slice(0, 8);
    }
    const startSec = ep.positionReg?.value || 0;
    const cachedRec = await vaultGet('audioCache', ep.id);
    const src = cachedRec?.blob
      ? URL.createObjectURL(cachedRec.blob)
      : ep.enclosureUrl?.startsWith('/starter/')
        ? ep.enclosureUrl
        : `/api/proxy?url=${encodeURIComponent(ep.enclosureUrl)}`;
    await player.load(ep, src, startSec);
    await player.play();
    if (!ep.silenceRegions?.length && (cachedRec?.blob || ep.enclosureUrl?.startsWith('/starter/'))) {
      analyzeAudioOffThread(ep.id, src);
    }
  }

  function playLatest() {
    if (episodes.length > 0) playEpisode(episodes[0]);
  }

  function exportOpmlFile() {
    const xml = exportOpml(subscriptions);
    const blob = new Blob([xml], { type: 'text/xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'podwave-subscriptions.opml';
    a.click();
  }

  async function importOpmlText(xml) {
    const feeds = parseOpml(xml);
    for (const f of feeds) {
      await vaultPut('subscriptions', { id: f.subId, ...f, license: 'unknown' });
    }
    subscriptions = await vaultGetAll('subscriptions');
  }

  function exportBundle() {
    const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ v: 1, feeds: subscriptions.map((s) => s.xmlUrl) }))));
    bundleCode = `POD-WAVE://v1:${payload}`;
  }

  function importBundle(code) {
    if (!code.startsWith('POD-WAVE://v1:')) return;
    const json = decodeURIComponent(escape(atob(code.slice('POD-WAVE://v1:'.length))));
    const data = JSON.parse(json);
    if (Array.isArray(data.feeds)) {
      data.feeds.forEach((u) => addFeedUrl(u));
    }
  }

  function addChapter(title) {
    chapters = [...chapters, { startTime: positionSec, title }].sort((a, b) => a.startTime - b.startTime);
  }

  function exportChaptersJson() {
    const doc = { version: '1.2.0', chapters };
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'chapters.json';
    a.click();
  }

  onMount(async () => {
    window.addEventListener('online', () => (online = true));
    window.addEventListener('offline', () => (online = false));
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') { e.preventDefault(); player.toggle(); }
      else if (e.key === 'ArrowLeft') player.skip(-15);
      else if (e.key === 'ArrowRight') player.skip(30);
      else if (e.key === 'ArrowUp') player.setRate(rate + 0.1);
      else if (e.key === 'ArrowDown') player.setRate(rate - 0.1);
      else if (e.key === 'm' || e.key === 'M') addChapter(`Mark ${chapters.length + 1}`);
      else if (e.key === '/') { e.preventDefault(); searchInputRef?.focus(); }
    });

    subscriptions = await vaultGetAll('subscriptions');
    episodes = await vaultGetAll('episodes');
    if (subscriptions.length === 0) {
      await ingestFeedXml(STARTER_FEED_XML, STARTER_FEED_URL);
      if (episodes[0]) analyzeAudioOffThread(episodes[0].id, episodes[0].enclosureUrl);
    }
    syncQueueDepth = (await getSyncQueue()).length;
  });

  $effect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  });
</script>

<svg width="0" height="0" style="position:absolute">
  <defs>
    <filter id="podwave-goo">
      <feGaussianBlur in="SourceGraphic" stdDeviation="10" result="blur" />
      <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 21 -9" result="goo" />
      <feComposite in="SourceGraphic" in2="goo" operator="atop" />
    </filter>
    <filter id="podwave-grain">
      <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" stitchTiles="stitch" />
    </filter>
  </defs>
</svg>

<PhoneFrame enabled={viewMode === 'mobile'}>
  <WaveUnderlay {playing} unplayedCount={episodes.length} {theme} />
  <div class="grain-overlay" style="filter: url(#podwave-grain);"></div>

  {#if showIntro}
    <div
      class="intro-splash"
      onclick={() => (showIntro = false)}
      onkeydown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          showIntro = false;
        }
      }}
      role="button"
      tabindex="0"
    >
      <div class="intro-logo">POD-WAVE</div>
      <div class="intro-sub">Tap to skip</div>
    </div>
  {/if}

  <div class="depth-surface" class:pushed={activeDrawer !== null}>
    <HeaderBar
      {rbacTier}
      {theme}
      {viewMode}
      {online}
      bind:searchInputRef
      onCycleRbac={() => (rbacTier = RBAC_TIERS[(RBAC_TIERS.indexOf(rbacTier) + 1) % RBAC_TIERS.length])}
      onCycleTheme={() => (theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length])}
      onToggleView={() => (viewMode = viewMode === 'desktop' ? 'mobile' : 'desktop')}
      onAddFeedUrl={addFeedUrl}
      onOpenDownload={() => (activeDrawer = 'download')}
      onOpenGatekeeper={() => (activeDrawer = 'gatekeeper')}
      onOpenAdmin={() => (activeDrawer = 'admin')}
    />

    {#if activeTab === 'home'}
      <HomeTab
        {searchHistory}
        {listeningHistory}
        onSelectPodcast={quickOpenPodcast}
      />
    {:else}
      <LibraryGrid
        {subscriptions}
        {episodes}
        {filter}
        {selectedSubscriptionId}
        onSelectSubscription={(id) => (selectedSubscriptionId = id)}
        onSetFilter={(f) => (filter = f)}
        onPlayLatest={playLatest}
        onPlayEpisode={playEpisode}
        onDownloadEpisode={downloadEpisode}
        onUnsubscribe={async (id) => {
          await vaultDelete('subscriptions', id);
          subscriptions = await vaultGetAll('subscriptions');
        }}
      />
    {/if}
  </div>

  <NowPlaying
    episode={currentEpisode}
    {playing}
    {positionSec}
    {durationSec}
    {rate}
    {trimEnabled}
    {timeSavedMs}
    {smartSpeedExplanation}
    {rbacTier}
    {sleepRemainingMs}
    onTogglePlay={() => player.toggle()}
    onSeek={(s) => player.seek(s)}
    onSkip={(d) => player.skip(d)}
    onSetRate={(r) => player.setRate(r)}
    onToggleTrim={() => { trimEnabled = !trimEnabled; player.setTrim(trimEnabled); }}
    onStartSleep={(m) => player.startSleepTimer(m)}
    onExtendSleep={() => player.extendSleepTimer(10)}
    onClearSleep={() => player.clearSleepTimer()}
    onDropChapter={() => addChapter(`Mark ${chapters.length + 1}`)}
  />

  <nav class="bottom-dock glass-panel gooey-dock">
    <button class="btn" onclick={() => { activeTab = 'home'; activeDrawer = null; }}>Home</button>
    <button class="btn" onclick={() => { activeTab = 'library'; activeDrawer = null; }}>Library</button>
    <button class="btn" onclick={() => (activeDrawer = 'discover')}>Discover</button>
    <button class="btn" onclick={() => (activeDrawer = 'studio')}>Studio</button>
  </nav>

  <DiscoverDrawer
    open={activeDrawer === 'discover'}
    {subscriptions}
    {bundleCode}
    onClose={() => (activeDrawer = null)}
    onAddFeedUrl={addFeedUrl}
    onImportOpml={importOpmlText}
    onExportOpml={exportOpmlFile}
    onExportBundle={exportBundle}
    onImportBundle={importBundle}
  />

  <StudioDrawer
    open={activeDrawer === 'studio'}
    episode={currentEpisode}
    {chapters}
    {timeSavedMs}
    {syncQueueDepth}
    onClose={() => (activeDrawer = null)}
    onAddChapter={addChapter}
    onExportChapters={exportChaptersJson}
    onExportClip={(i, o) => alert(`Clip queued (${i}s–${o}s) for open-licensed audio.`)}
  />

  <AdminInspector
    open={activeDrawer === 'admin'}
    {syncQueueDepth}
    {envelopeDbfs}
    onClose={() => (activeDrawer = null)}
  />

  <DownloadHub open={activeDrawer === 'download'} onClose={() => (activeDrawer = null)} />

  <GatekeeperModal
    open={activeDrawer === 'gatekeeper'}
    onClose={() => (activeDrawer = null)}
    onSimulateShake={() => player.extendSleepTimer(10)}
  />
</PhoneFrame>

<style>
  .intro-splash {
    position: fixed;
    inset: 0;
    z-index: 90;
    background: var(--bg);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
  }
  .intro-logo {
    font-size: 32px;
    font-weight: 900;
    letter-spacing: 0.14em;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    -webkit-background-clip: text;
    color: transparent;
  }
  .intro-sub {
    font-size: 12px;
    color: var(--text-muted);
  }
  .bottom-dock {
    position: fixed;
    bottom: 10px;
    left: 50%;
    transform: translateX(-50%);
    border-radius: 999px;
    padding: 6px 10px;
    display: flex;
    gap: 8px;
    z-index: 35;
  }
</style>
