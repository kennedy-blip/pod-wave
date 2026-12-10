<script>
  let {
    subscriptions = [],
    episodes = [],
    filter = 'all',
    selectedSubscriptionId = null,
    onSelectSubscription,
    onSetFilter,
    onPlayLatest,
    onPlayEpisode,
    onDownloadEpisode,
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

  function fmtDur(sec) {
    if (!sec) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }
</script>

<section class="lib-wrap">
  <div class="hero-row">
    <button class="btn btn-accent play-pill hero-play" onclick={onPlayLatest}>
      ▶ PLAY LATEST
    </button>
    <div class="filter-pills">
      {#each ['all', 'unplayed', 'in-progress', 'downloaded'] as f}
        <button class="btn" class:active-f={filter === f} onclick={() => onSetFilter?.(f)}>
          {f}
        </button>
      {/each}
    </div>
  </div>

  <div class="sub-strip">
    {#each subscriptions as sub}
      <div class="sub-card glass-panel squish-card" class:selected={selectedSubscriptionId === sub.id}>
        <button class="sub-select" onclick={() => onSelectSubscription?.(selectedSubscriptionId === sub.id ? null : sub.id)} aria-pressed={selectedSubscriptionId === sub.id}>
          <span class="sub-top">
            <strong>{sub.title}</strong>
            <span class="badge" class:badge-open={sub.license === 'open'}>
              {sub.license === 'open' ? 'OPEN LICENSE' : 'UNKNOWN — personal use'}
            </span>
          </span>
          <span class="sub-meta">
            <span>{sub.author || 'RSS Feed'}</span>
            <span>{episodes.filter((ep) => ep.subId === sub.id).length} episodes · {selectedSubscriptionId === sub.id ? 'Selected' : 'View episodes'}</span>
          </span>
        </button>
        <button class="btn-link" onclick={() => onUnsubscribe?.(sub.id)}>Unsubscribe</button>
      </div>
    {/each}
  </div>

  <div class="ep-list">
    {#if selectedSubscriptionId && filteredEpisodes.length === 0}
      <div class="empty-state glass-panel">No episodes were found in this feed. Try refreshing the subscription or checking its RSS feed.</div>
    {:else if filteredEpisodes.length === 0}
      <div class="empty-state glass-panel">No episodes yet. Subscribe to a podcast or choose another feed.</div>
    {/if}
    {#each filteredEpisodes as ep}
      <div class="ep-row glass-panel squish-card">
        <div class="ep-info">
          <div class="ep-title">{ep.title}</div>
          <div class="ep-sub">
            <span>{ep.showTitle}</span>
            <span>· {fmtDur(ep.durationSec)}</span>
            {#if ep.cached}
              <span class="badge badge-open">cached for offline listening</span>
            {/if}
            {#if ep.silenceRegions?.length}
              <span class="badge">{ep.silenceRegions.length} silence spans</span>
            {/if}
          </div>
        </div>
        <div class="ep-actions">
          {#if !ep.cached}
            <button class="btn" onclick={() => onDownloadEpisode?.(ep)}>Download</button>
          {/if}
          <button class="btn btn-accent play-pill" onclick={() => onPlayEpisode?.(ep)}>
            ▶ Play
          </button>
        </div>
      </div>
    {/each}
  </div>
</section>

<style>
  .lib-wrap {
    padding: 8px 14px 120px;
    overflow-y: auto;
    height: calc(100vh - 130px);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .hero-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .hero-play {
    padding: 12px 24px;
    font-size: 15px;
    box-shadow: 0 8px 28px rgba(94, 234, 212, 0.25);
  }
  .filter-pills {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .active-f {
    border-color: var(--accent);
    color: var(--accent);
  }
  .sub-strip {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 10px;
  }
  .sub-card {
    padding: 12px;
    border-radius: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .sub-top,
  .sub-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    font-size: 12px;
  }
  .sub-card.selected { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .sub-select { display: flex; flex-direction: column; gap: 8px; width: 100%; padding: 0; text-align: left; color: inherit; background: transparent; border: 0; cursor: pointer; }
  .sub-select .sub-top, .sub-select .sub-meta { width: 100%; }
  .empty-state { padding: 18px; border-radius: 14px; color: var(--text-muted); font-size: 13px; }
  .btn-link {
    background: none;
    border: none;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 11px;
    text-decoration: underline;
  }
  .ep-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .ep-row {
    padding: 12px 14px;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .ep-title {
    font-weight: 600;
    font-size: 14px;
    margin-bottom: 4px;
  }
  .ep-sub {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--text-muted);
    flex-wrap: wrap;
  }
  .ep-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
</style>
