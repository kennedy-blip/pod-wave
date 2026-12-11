<script>
  import EpisodeInsights from './EpisodeInsights.svelte';

  let {
    episode = null,
    artworkUrl = null,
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
  const progress = $derived(durationSec > 0 ? Math.min(100, positionSec / durationSec * 100) : 0);
</script>

{#if episode}
  <section class="player-shell" class:expanded aria-label="Audio player">
    <div class="player-progress"><span style={`width:${progress}%`}></span></div>
    <div class="player-main">
      <button class="track-info" onclick={() => (expanded = !expanded)} aria-expanded={expanded} aria-label="Show player details">
        {#if artworkUrl}
          <img class="track-art" src={artworkUrl} alt="" />
        {:else}
          <span class="track-art art-fallback">♫</span>
        {/if}
        <span class="track-copy">
          <strong>{episode.title}</strong>
          <small>{episode.showTitle || 'Podcast'} <span>·</span> {fmt(positionSec)} / {fmt(durationSec)}</small>
        </span>
        {#if playing}<span class="live-bars" aria-label="Playing"><i></i><i></i><i></i><i></i></span>{/if}
      </button>
      <div class="player-actions">
        <button class="skip-button" onclick={() => onSkip?.(-15)} aria-label="Back 15 seconds">−15</button>
        <button class="play-button" onclick={onTogglePlay} aria-label={playing ? 'Pause' : 'Play'}>{playing ? 'Ⅱ' : '▶'}</button>
        <button class="skip-button" onclick={() => onSkip?.(30)} aria-label="Forward 30 seconds">+30</button>
      </div>
    </div>
    {#if expanded}
      <div class="expanded-player">
        <div class="hero-track">
          {#if artworkUrl}<img src={artworkUrl} alt="" />{:else}<div class="hero-art-fallback">♫</div>{/if}
          <div><p class="player-kicker">NOW PLAYING</p><h2>{episode.title}</h2><p>{episode.showTitle || 'Podcast'}</p></div>
        </div>
        <input class="seek-slider" type="range" min="0" max={Math.max(1,durationSec || 1)} step="1" value={positionSec} oninput={(event) => onSeek?.(Number(event.currentTarget.value))} aria-label="Playback position" />
        <div class="time-labels"><span>{fmt(positionSec)}</span><span>{fmt(durationSec)}</span></div>
        <div class="detail-row"><span>Playback speed</span><div class="speed-options">{#each [1,1.25,1.5,1.75,2] as speed}<button class:chosen={Math.abs(rate-speed)<.02} onclick={() => onSetRate?.(speed)}>{speed}×</button>{/each}</div></div>
        <div class="detail-row"><span>Sleep timer</span>
          {#if sleepRemainingMs !== null}
            <strong>{Math.ceil(sleepRemainingMs/60000)} min left</strong><button class="timer-action" onclick={onExtendSleep}>+10 min</button><button class="timer-action" onclick={onClearSleep}>Cancel</button>
          {:else}
            {#each [15,30,45,60] as minutes}<button class="timer-action" onclick={() => onStartSleep?.(minutes)}>{minutes} min</button>{/each}
          {/if}
        </div>
        <EpisodeInsights episode={episode} {positionSec} onSeek={onSeek} />
      </div>
    {/if}
  </section>
{/if}

<style>
  .player-shell { position:fixed; z-index:30; left:50%; transform:translateX(-50%); bottom:82px; width:min(820px,calc(100% - 28px)); overflow:hidden; border:1px solid rgba(173,218,215,.17); border-radius:19px; background:linear-gradient(125deg,rgba(19,36,47,.98),rgba(11,23,33,.98)); box-shadow:0 18px 58px rgba(0,0,0,.48),0 0 34px rgba(64,180,158,.07); color:var(--text); backdrop-filter:blur(24px); }
  .player-progress { height:3px; background:rgba(255,255,255,.07); }
  .player-progress span { display:block; height:100%; background:linear-gradient(90deg,#4bc9ad,#a2f5df); box-shadow:0 0 12px var(--glow); transition:width .25s linear; }
  .player-main { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 13px; }
  .track-info { display:flex; align-items:center; gap:11px; min-width:0; flex:1; padding:0; border:0; background:transparent; color:inherit; text-align:left; cursor:pointer; }
  .track-art { width:43px; height:43px; flex:0 0 43px; border-radius:11px; object-fit:cover; box-shadow:0 5px 18px rgba(0,0,0,.25); }
  .art-fallback,.hero-art-fallback { display:grid; place-items:center; background:linear-gradient(145deg,#1c665e,#183347); color:#a3f4df; font-size:22px; }
  .track-copy { display:flex; flex-direction:column; min-width:0; gap:5px; }
  .track-copy strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:12px; }
  .track-copy small { color:var(--text-muted); font-size:10px; }
  .track-copy small span { color:var(--accent); padding:0 3px; }
  .live-bars { display:flex; align-items:flex-end; gap:2px; height:17px; margin-left:2px; }
  .live-bars i { display:block; width:3px; border-radius:5px; background:var(--accent); animation:wave .8s ease-in-out infinite alternate; }
  .live-bars i:nth-child(1) { height:7px; }.live-bars i:nth-child(2) { height:15px; animation-delay:.2s; }.live-bars i:nth-child(3) { height:10px; animation-delay:.4s; }.live-bars i:nth-child(4) { height:13px; animation-delay:.1s; }
  @keyframes wave { to { height:4px; opacity:.55; } }
  .player-actions { display:flex; align-items:center; gap:7px; }
  .skip-button,.play-button { border:0; cursor:pointer; }
  .skip-button { padding:8px 7px; background:transparent; color:var(--text-muted); font-size:11px; font-weight:800; }
  .play-button { width:39px; height:39px; border-radius:50%; background:linear-gradient(145deg,#9af2d9,#55d5b5); color:#06201d; font-size:15px; font-weight:900; box-shadow:0 5px 18px rgba(104,228,197,.18); }
  .expanded-player { max-height:min(72vh,690px); overflow-y:auto; padding:8px 18px 18px; display:flex; flex-direction:column; gap:12px; border-top:1px solid var(--border); }
  .hero-track { display:flex; align-items:center; gap:13px; padding:8px 0 2px; }
  .hero-track img,.hero-art-fallback { width:62px; height:62px; flex:0 0 62px; border-radius:13px; object-fit:cover; }
  .hero-track h2 { margin:0; font-size:15px; line-height:1.3; letter-spacing:-.02em; }
  .hero-track p:not(.player-kicker) { margin:4px 0 0; color:var(--text-muted); font-size:11px; }
  .player-kicker { margin:0 0 5px; color:var(--accent); font-size:9px; font-weight:800; letter-spacing:.16em; }
  .seek-slider { width:100%; padding:0; accent-color:var(--accent); }
  .time-labels { display:flex; justify-content:space-between; margin-top:-9px; color:var(--text-muted); font-size:10px; }
  .detail-row { display:flex; align-items:center; flex-wrap:wrap; gap:7px; color:var(--text-muted); font-size:11px; }
  .detail-row>span { margin-right:auto; color:var(--text); font-weight:700; }
  .speed-options { display:flex; gap:4px; }
  .speed-options button,.timer-action { border:1px solid var(--border); border-radius:8px; padding:6px 8px; background:var(--surface-strong); color:var(--text-muted); font-size:10px; cursor:pointer; }
  .speed-options button.chosen { border-color:var(--accent); color:var(--accent); background:var(--accent-soft); }
  @media(max-width:480px) { .player-shell { bottom:78px; } .track-copy { max-width:45vw; } .expanded-player { padding:8px 12px 14px; } .skip-button { padding:8px 4px; } }
  @media(prefers-reduced-motion:reduce) { .live-bars i { animation:none; } }
</style>
