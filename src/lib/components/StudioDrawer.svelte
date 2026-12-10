<script>
  let {
    open = false,
    episode = null,
    chapters = [],
    timeSavedMs = 0,
    syncQueueDepth = 0,
    onClose,
    onAddChapter,
    onExportChapters,
    onExportClip,
  } = $props();

  let chapterTitle = $state('');
  let clipIn = $state(0);
  let clipOut = $state(10);

  const clipAllowed = $derived(episode?.license === 'open' || episode?.userImported);
</script>

{#if open}
  <div class="drawer-backdrop" role="dialog" aria-label="Studio and Stats">
    <div class="drawer glass-panel">
      <div class="drawer-hdr">
        <h3>Studio & Stats</h3>
        <button class="btn" onclick={onClose}>Close</button>
      </div>

      <div class="section">
        <h4>Chapter Forge (Podcasting 2.0 chapters.json)</h4>
        <div class="row">
          <input bind:value={chapterTitle} type="text" placeholder="Chapter title at current position" />
          <button class="btn btn-accent" onclick={() => { onAddChapter?.(chapterTitle || 'Chapter'); chapterTitle = ''; }}>+ Mark</button>
        </div>
        <div class="chap-list">
          {#each chapters as ch}
            <div class="chap-item">{ch.startTime.toFixed(1)}s — {ch.title}</div>
          {/each}
        </div>
        <button class="btn" onclick={onExportChapters}>Export chapters.json</button>
      </div>

      <div class="section">
        <h4>Clip Studio (≤ 90 s)</h4>
        {#if clipAllowed}
          <span class="badge badge-open">Open-licensed / user-imported — export enabled</span>
          <div class="row">
            <input bind:value={clipIn} type="number" min="0" step="0.5" placeholder="In (s)" />
            <input bind:value={clipOut} type="number" min="1" step="0.5" placeholder="Out (s)" />
            <button class="btn btn-accent" onclick={() => onExportClip?.(clipIn, clipOut)}>Export Clip</button>
          </div>
        {:else}
          <span class="badge badge-warn">Clip export disabled: feed license is unknown (open-licensed or imported audio only)</span>
        {/if}
      </div>

      <div class="section">
        <h4>Listening Stats & Sync Queue</h4>
        <div class="stat-line">Silence trimmed: {(timeSavedMs / 1000).toFixed(1)} s</div>
        <div class="stat-line">Sync queue depth: {syncQueueDepth}</div>
      </div>
    </div>
  </div>
{/if}

<style>
  .drawer-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    z-index: 40;
    display: flex;
    justify-content: flex-end;
    padding: 14px;
  }
  .drawer {
    width: min(460px, 100%);
    height: 100%;
    border-radius: 24px;
    padding: 18px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .drawer-hdr {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .section h4 {
    margin: 0;
    font-size: 13px;
  }
  .row {
    display: flex;
    gap: 8px;
  }
  input {
    flex: 1;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid var(--border);
    color: var(--text);
    border-radius: 12px;
    padding: 8px 10px;
    font-size: 12px;
  }
  .chap-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: var(--text-muted);
  }
  .stat-line {
    font-size: 13px;
  }
</style>
