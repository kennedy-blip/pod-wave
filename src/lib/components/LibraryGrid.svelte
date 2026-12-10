<script>
  import LibraryBackup from './LibraryBackup.svelte';

  let {
    subscriptions = [],
    episodes = [],
    filter = 'all',
    selectedSubscriptionId = null,
    downloadStates = {},
    onSelectSubscription,
    onSetFilter,
    onPlayLatest,
    onPlayEpisode,
    onDownloadEpisode,
    onRemoveOfflineEpisode,
    onUnsubscribe,
  } = $props();

  const filteredEpisodes = $derived(
    episodes.filter((ep) => {
      if (selectedSubscriptionId && ep.subId !== selectedSubscriptionId) return false;
      if (filter === 'unplayed') return !ep.playedReg?.value;
      if (filter === 'in-progress') return (ep.positionReg?.value || 0) > 0 && !ep.playedReg?.value;
      if (filter === 'downloaded') return ep.cached;
      return true;
    })
  );

  const selectedShow = $derived(subscriptions.find((sub) => sub.id === selectedSubscriptionId));
  const downloadedCount = $derived(episodes.filter((ep) => ep.cached).length);

  function fmtDur(sec) {
    if (!sec) return 'Episode';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m} min ${String(s).padStart(2, '0')} sec`;
  }
</script>

<section class="library-page">
  <header class="page-heading">
    <div>
      <p class="eyebrow">YOUR LISTENING SPACE</p>
      <h1>Library</h1>
      <p class="subheading">{subscriptions.length} shows <span>·</span> {episodes.length} episodes <span>·</span> {downloadedCount} saved offline</p>
    </div>
    <button class="primary-action" onclick={onPlayLatest} disabled={episodes.length === 0}>▶ Play latest</button>
  </header>

  <section class="shows-section">
    <div class="section-heading">
      <h2>Your shows</h2>
      {#if selectedSubscriptionId}
        <button class="text-action" onclick={() => onSelectSubscription?.(null)}>Show all</button>
      {/if}
    </div>
    {#if subscriptions.length === 0}
      <div class="empty-card">
        <strong>Your library is waiting.</strong>
        <p>Find a podcast in Discover and subscribe to add it here.</p>
      </div>
    {:else}
      <div class="show-list">
        {#each subscriptions as sub}
          <article class="show-card" class:active={selectedSubscriptionId === sub.id}>
            <button class="show-open" onclick={() => onSelectSubscription?.(selectedSubscriptionId === sub.id ? null : sub.id)} aria-pressed={selectedSubscriptionId === sub.id}>
              <span class="cover-placeholder">{(sub.title || 'P').slice(0, 1).toUpperCase()}</span>
              <span class="show-copy">
                <strong>{sub.title}</strong>
                <small>{sub.author || 'Podcast'} · {episodes.filter((ep) => ep.subId === sub.id).length} episodes</small>
              </span>
              <span class="show-chevron">›</span>
            </button>
            <button class="remove-show" aria-label={`Unsubscribe from ${sub.title}`} onclick={() => onUnsubscribe?.(sub.id)}>×</button>
          </article>
        {/each}
      </div>
    {/if}
  </section>

  <section class="episodes-section">
    <div class="section-heading">
      <div>
        <h2>{selectedShow ? selectedShow.title : 'Episodes'}</h2>
        <p>{selectedShow ? 'Latest episodes from this show' : 'Pick up where you left off'}</p>
      </div>
      <span class="episode-count">{filteredEpisodes.length}</span>
    </div>

    <div class="filter-row" aria-label="Filter episodes">
      {#each [{id:'all',label:'All'},{id:'unplayed',label:'Unplayed'},{id:'in-progress',label:'In progress'},{id:'downloaded',label:'Downloaded'}] as item}
        <button class="filter-chip" class:chosen={filter === item.id} onclick={() => onSetFilter?.(item.id)}>{item.label}</button>
      {/each}
    </div>

    {#if filteredEpisodes.length === 0}
      <div class="empty-card">
        <strong>{selectedShow ? 'No episodes available yet' : filter === 'downloaded' ? 'Nothing saved offline yet' : 'No episodes to show'}</strong>
        <p>{selectedShow ? 'This feed did not provide any episodes. Try refreshing it later.' : filter === 'downloaded' ? 'Use Save offline on an episode to listen without an internet connection.' : 'Subscribe to a show in Discover to start building your library.'}</p>
      </div>
    {:else}
      <div class="episode-list">
        {#each filteredEpisodes as ep}
          {@const state = downloadStates[ep.id] || {}}
          <article class="episode-card">
            <button class="episode-main" onclick={() => onPlayEpisode?.(ep)} aria-label={`Play ${ep.title}`}>
              <span class="episode-play">▶</span>
              <span class="episode-copy">
                <strong>{ep.title}</strong>
                <small>{ep.showTitle || 'Podcast'} <span>·</span> {fmtDur(ep.durationSec)}</small>
              </span>
            </button>
            <div class="episode-tools">
              {#if ep.cached}
                <span class="saved-label">✓ Offline</span>
                <button class="quiet-action" onclick={() => onRemoveOfflineEpisode?.(ep)}>Remove</button>
              {:else if state.status === 'downloading'}
                <span class="download-progress" aria-live="polite">{state.progress ? `${state.progress}%` : 'Saving…'}</span>
              {:else}
                <button class="save-action" onclick={() => onDownloadEpisode?.(ep)} disabled={!ep.enclosureUrl}>↓ Save offline</button>
              {/if}
            </div>
            {#if state.status === 'downloading'}
              <div class="progress-track"><span style={`width: ${state.progress || 2}%`}></span></div>
              <p class="download-note" aria-live="polite">{state.message}</p>
            {:else if state.status === 'error'}
              <p class="download-error" role="alert">{state.message} <button onclick={() => onDownloadEpisode?.(ep)}>Try again</button></p>
            {:else if state.status === 'complete'}
              <p class="download-note" aria-live="polite">{state.message}</p>
            {/if}
          </article>
        {/each}
      </div>
    {/if}
  </section>
</section>

<LibraryBackup />

<style>
  .library-page { width:min(1080px,100%); margin:0 auto; padding:30px clamp(18px,4vw,44px) 150px; display:flex; flex-direction:column; gap:34px; color:var(--text); }
  .page-heading,.section-heading { display:flex; align-items:center; justify-content:space-between; gap:16px; }
  .eyebrow { margin:0 0 8px; color:var(--accent); font-size:10px; font-weight:800; letter-spacing:.18em; }
  h1 { margin:0; font-size:clamp(30px,5vw,44px); letter-spacing:-.045em; }
  h2 { margin:0; font-size:18px; letter-spacing:-.02em; }
  .subheading,.section-heading p { margin:7px 0 0; color:var(--text-muted); font-size:13px; }
  .subheading span { padding:0 4px; color:var(--accent); }
  .primary-action { border:0; border-radius:12px; padding:12px 17px; background:var(--accent); color:#06201d; font-weight:800; cursor:pointer; }
  .primary-action:disabled { opacity:.45; cursor:not-allowed; }
  .shows-section,.episodes-section { display:flex; flex-direction:column; gap:14px; }
  .show-list { display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:10px; }
  .show-card,.episode-card,.empty-card { position:relative; background:var(--surface); border:1px solid var(--border); border-radius:16px; }
  .show-card { display:flex; align-items:center; padding:8px 42px 8px 8px; min-width:0; }
  .show-card.active { border-color:var(--accent); background:var(--surface-strong); }
  .show-open { width:100%; display:flex; align-items:center; gap:12px; text-align:left; border:0; padding:0; color:inherit; background:transparent; cursor:pointer; min-width:0; }
  .cover-placeholder { width:48px; height:48px; flex:0 0 48px; display:grid; place-items:center; border-radius:11px; color:#06201d; background:linear-gradient(140deg,var(--accent),#a5f3e5); font-size:22px; font-weight:900; }
  .show-copy,.episode-copy { display:flex; flex-direction:column; min-width:0; gap:5px; }
  .show-copy strong,.episode-copy strong { font-size:13px; line-height:1.35; overflow:hidden; text-overflow:ellipsis; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; }
  .show-copy small,.episode-copy small { color:var(--text-muted); font-size:11px; }
  .show-chevron { margin-left:auto; color:var(--text-muted); font-size:24px; }
  .remove-show { position:absolute; right:10px; top:50%; transform:translateY(-50%); border:0; background:transparent; color:var(--text-muted); font-size:20px; cursor:pointer; }
  .text-action,.quiet-action { border:0; background:transparent; color:var(--text-muted); cursor:pointer; font-size:12px; }
  .episode-count { min-width:30px; height:30px; display:grid; place-items:center; border-radius:10px; background:var(--surface-strong); color:var(--accent); font-size:12px; font-weight:800; }
  .filter-row { display:flex; flex-wrap:wrap; gap:7px; }
  .filter-chip { border:1px solid var(--border); background:transparent; color:var(--text-muted); border-radius:999px; padding:8px 13px; font-size:12px; cursor:pointer; }
  .filter-chip.chosen { color:var(--accent); border-color:var(--accent); background:var(--accent-soft); }
  .episode-list { display:flex; flex-direction:column; gap:9px; }
  .episode-card { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:8px 14px; padding:13px 15px; }
  .episode-main { display:flex; align-items:center; gap:12px; min-width:0; border:0; background:transparent; color:inherit; text-align:left; cursor:pointer; padding:0; }
  .episode-play { width:34px; height:34px; flex:0 0 34px; display:grid; place-items:center; border-radius:50%; background:var(--accent-soft); color:var(--accent); font-size:12px; }
  .episode-tools { display:flex; align-items:center; gap:10px; }
  .save-action { border:1px solid var(--border); background:var(--surface-strong); color:var(--text); border-radius:9px; padding:8px 10px; font-size:11px; font-weight:700; cursor:pointer; white-space:nowrap; }
  .save-action:disabled { opacity:.35; cursor:not-allowed; }
  .saved-label { color:var(--accent); font-size:11px; font-weight:800; white-space:nowrap; }
  .progress-track { grid-column:1/-1; height:4px; border-radius:99px; background:var(--border); overflow:hidden; }
  .progress-track span { display:block; height:100%; background:var(--accent); transition:width .2s ease; }
  .download-progress { color:var(--accent); font-size:11px; font-weight:800; }
  .download-note,.download-error { grid-column:1/-1; margin:0; color:var(--text-muted); font-size:11px; }
  .download-error { color:#fca5a5; }
  .download-error button { border:0; background:transparent; color:var(--accent); text-decoration:underline; cursor:pointer; }
  .empty-card { padding:24px; }
  .empty-card strong { font-size:14px; }
  .empty-card p { margin:7px 0 0; color:var(--text-muted); font-size:12px; line-height:1.6; }
  @media(max-width:600px) {
    .library-page { padding-top:22px; gap:27px; }
    .page-heading { align-items:flex-start; }
    .primary-action { padding:10px 12px; font-size:11px; }
    .episode-card { grid-template-columns:minmax(0,1fr); }
    .episode-tools { justify-content:flex-end; }
  }
</style>