<script>
  let {
    episode = null,
    playing = false,
    positionSec = 0,
    durationSec = 0,
    rate = 1.0,
    trimEnabled = true,
    timeSavedMs = 0,
    smartSpeedExplanation = '',
    rbacTier = 'Pro',
    sleepRemainingMs = null,
    onTogglePlay,
    onSeek,
    onSkip,
    onSetRate,
    onToggleTrim,
    onStartSleep,
    onExtendSleep,
    onClearSleep,
    onDropChapter,
  } = $props();

  let expanded = $state(false);

  function fmt(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  }
</script>

{#if episode}
  <div class="mini-dock glass-panel" class:expanded>
    <div class="mini-row">
      <button class="title-btn" onclick={() => (expanded = !expanded)}>
        <span class="ep-name">{episode.title}</span>
        <span class="ep-time">{fmt(positionSec)} / {fmt(durationSec)} · {rate.toFixed(2)}×</span>
      </button>

      <div class="mini-controls">
        <button class="btn" onclick={() => onSkip?.(-15)}>-15s</button>
        <button class="btn btn-accent play-pill" onclick={onTogglePlay}>
          {playing ? '❚❚' : '▶'}
        </button>
        <button class="btn" onclick={() => onSkip?.(30)}>+30s</button>
      </div>
    </div>

    {#if expanded}
      <div class="np-body">
        <input
          type="range"
          min="0"
          max={Math.max(1, durationSec || 12)}
          step="0.1"
          value={positionSec}
          oninput={(e) => onSeek?.(Number(e.currentTarget.value))}
        />

        <div class="np-chips">
          <button class="btn" onclick={onToggleTrim}>
            Trim: {trimEnabled ? 'ON' : 'OFF'} · saved {(timeSavedMs / 1000).toFixed(1)}s
          </button>
          <button class="btn" onclick={onDropChapter}>+ Chapter Mark (M)</button>
          {#if rbacTier !== 'Standard' && smartSpeedExplanation}
            <span class="badge badge-open">{smartSpeedExplanation}</span>
          {/if}
        </div>

        <div class="np-chips">
          <span>Speed:</span>
          {#each [0.8, 1.0, 1.25, 1.5, 2.0, 2.5] as r}
            <button class="btn" class:active-r={Math.abs(rate - r) < 0.03} onclick={() => onSetRate?.(r)}>
              {r}×
            </button>
          {/each}
        </div>

        <div class="np-chips">
          <span>Sleep:</span>
          {#if sleepRemainingMs !== null}
            <span class="badge badge-warn">{Math.ceil(sleepRemainingMs / 60000)}m left</span>
            <button class="btn" onclick={onExtendSleep}>+10m (Shake)</button>
            <button class="btn" onclick={onClearSleep}>Cancel</button>
          {:else}
            {#each [5, 15, 30, 60] as m}
              <button class="btn" onclick={() => onStartSleep?.(m)}>{m}m</button>
            {/each}
          {/if}
        </div>
      </div>
    {/if}
  </div>
{/if}

<style>
  .mini-dock {
    position: fixed;
    left: 14px;
    right: 14px;
    bottom: 64px;
    border-radius: 18px;
    padding: 8px 14px;
    z-index: 30;
  }
  .mini-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .title-btn {
    background: none;
    border: none;
    color: var(--text);
    text-align: left;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .ep-name {
    font-weight: 700;
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ep-time {
    font-size: 11px;
    color: var(--text-muted);
  }
  .mini-controls {
    display: flex;
    gap: 6px;
  }
  .np-body {
    margin-top: 10px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .np-body input[type='range'] {
    width: 100%;
    accent-color: var(--accent);
  }
  .np-chips {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    font-size: 12px;
  }
  .active-r {
    border-color: var(--accent);
    color: var(--accent);
  }
</style>
