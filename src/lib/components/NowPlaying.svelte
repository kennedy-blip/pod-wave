<script>
  let {
    episode = null,
    playing = false,
    positionSec = 0,
    durationSec = 0,
    rate = 1,
    sleepRemainingMs = null,
    onTogglePlay,
    onSeek,
    onSkip,
    onSetRate,
    onStartSleep,
    onExtendSleep,
    onClearSleep,
  } = $props();
  let expanded = $state(false);

  function fmt(value) {
    const seconds = Math.max(0, Math.floor(value || 0));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }
</script>

{#if episode}
  <section class="player-bar" class:expanded aria-label="Audio player">
    <div class="player-main">
      <button class="track-info" onclick={() => (expanded = !expanded)} aria-expanded={expanded}>
        <span class="playing-indicator">{playing ? '♫' : '♪'}</span>
        <span class="track-copy"><strong>{episode.title}</strong><small>{episode.showTitle || 'Podcast'} · {fmt(positionSec)} / {fmt(durationSec)}</small></span>
      </button>
      <div class="player-actions">
        <button class="skip-button" onclick={() => onSkip?.(-15)} aria-label="Back 15 seconds">−15</button>
        <button class="play-button" onclick={onTogglePlay} aria-label={playing ? 'Pause' : 'Play'}>{playing ? 'Ⅱ' : '▶'}</button>
        <button class="skip-button" onclick={() => onSkip?.(30)} aria-label="Forward 30 seconds">+30</button>
      </div>
    </div>
    {#if expanded}
      <div class="player-details">
        <input type="range" min="0" max={Math.max(1,durationSec || 1)} step="1" value={positionSec} oninput={(event) => onSeek?.(Number(event.currentTarget.value))} aria-label="Playback position" />
        <div class="detail-row"><span>Playback speed</span><div class="speed-options">{#each [1,1.25,1.5,1.75,2] as speed}<button class:chosen={Math.abs(rate-speed)<.02} onclick={() => onSetRate?.(speed)}>{speed}×</button>{/each}</div></div>
        <div class="detail-row"><span>Sleep timer</span>
          {#if sleepRemainingMs !== null}
            <strong>{Math.ceil(sleepRemainingMs/60000)} min left</strong><button class="timer-action" onclick={onExtendSleep}>+10 min</button><button class="timer-action" onclick={onClearSleep}>Cancel</button>
          {:else}
            {#each [15,30,45,60] as minutes}<button class="timer-action" onclick={() => onStartSleep?.(minutes)}>{minutes} min</button>{/each}
          {/if}
        </div>
      </div>
    {/if}
  </section>
{/if}

<style>
  .player-bar { position:fixed; z-index:30; left:50%; transform:translateX(-50%); bottom:82px; width:min(760px,calc(100% - 28px)); padding:10px 13px; border:1px solid var(--border); border-radius:15px; background:rgba(17,27,37,.97); box-shadow:0 14px 42px rgba(0,0,0,.38); color:var(--text); backdrop-filter:blur(18px); }
  .player-main { display:flex; align-items:center; justify-content:space-between; gap:12px; }
  .track-info { display:flex; align-items:center; gap:10px; min-width:0; padding:0; border:0; background:transparent; color:inherit; text-align:left; cursor:pointer; }
  .playing-indicator { width:35px; height:35px; flex:0 0 35px; display:grid; place-items:center; border-radius:10px; background:var(--accent-soft); color:var(--accent); font-size:18px; }
  .track-copy { display:flex; flex-direction:column; min-width:0; gap:4px; }
  .track-copy strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:12px; }
  .track-copy small { color:var(--text-muted); font-size:10px; }
  .player-actions { display:flex; align-items:center; gap:7px; }
  .skip-button,.play-button { border:0; cursor:pointer; }
  .skip-button { padding:8px 7px; background:transparent; color:var(--text-muted); font-size:11px; font-weight:800; }
  .play-button { width:37px; height:37px; border-radius:50%; background:var(--accent); color:#06201d; font-size:15px; font-weight:900; }
  .player-details { padding:13px 2px 2px; display:flex; flex-direction:column; gap:13px; }
  .player-details input { width:100%; padding:0; accent-color:var(--accent); }
  .detail-row { display:flex; align-items:center; flex-wrap:wrap; gap:7px; color:var(--text-muted); font-size:11px; }
  .detail-row>span { margin-right:auto; color:var(--text); font-weight:700; }
  .speed-options { display:flex; gap:4px; }
  .speed-options button,.timer-action { border:1px solid var(--border); border-radius:8px; padding:6px 8px; background:var(--surface-strong); color:var(--text-muted); font-size:10px; cursor:pointer; }
  .speed-options button.chosen { border-color:var(--accent); color:var(--accent); }
  @media(max-width:480px) { .player-bar { bottom:78px; } .track-copy { max-width:48vw; } }
</style>