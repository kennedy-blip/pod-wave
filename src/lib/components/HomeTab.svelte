<script>
  import { onMount } from 'svelte';

  let {
    searchHistory = [],
    listeningHistory = [],
    onSelectPodcast,
  } = $props();

  let country = $state('us');
  let trends = $state([]);
  let loading = $state(false);

  const COUNTRIES = [
    { code: 'us', label: 'Worldwide / US' },
    { code: 'ke', label: 'Kenya' },
    { code: 'ng', label: 'Nigeria' },
    { code: 'za', label: 'South Africa' },
    { code: 'gb', label: 'United Kingdom' },
    { code: 'in', label: 'India' },
    { code: 'de', label: 'Germany' },
    { code: 'jp', label: 'Japan' },
    { code: 'br', label: 'Brazil' },
    { code: 'au', label: 'Australia' },
  ];

  async function loadTrends() {
    loading = true;
    try {
      const res = await fetch(`/api/trends?country=${country}`);
      if (res.ok) {
        const data = await res.json();
        trends = data.results || [];
      }
    } catch {
      // Offline
    } finally {
      loading = false;
    }
  }

  onMount(loadTrends);
</script>

<section class="home-wrap">
  {#if searchHistory.length > 0 || listeningHistory.length > 0}
    <div class="block">
      <h3>Suggested For You</h3>
      <div class="chip-row">
        {#each [...new Set([...searchHistory, ...listeningHistory])].slice(0, 6) as term}
          <button class="btn" onclick={() => onSelectPodcast?.(term)}>{term}</button>
        {/each}
      </div>
    </div>
  {/if}

  <div class="block">
    <div class="hdr-row">
      <h3>Daily Trends</h3>
      <select bind:value={country} onchange={loadTrends} aria-label="Trends country">
        {#each COUNTRIES as c}
          <option value={c.code}>{c.label}</option>
        {/each}
      </select>
    </div>

    {#if loading}
      <p class="muted">Loading daily trends…</p>
    {:else}
      <div class="trend-grid">
        {#each trends as item}
          <button class="trend-card glass-panel squish-card" onclick={() => onSelectPodcast?.(item.title)}>
            {#if item.artworkUrl}
              <img src={item.artworkUrl} alt={item.title} class="art" />
            {/if}
            <div class="t-meta">
              <strong>{item.title}</strong>
              <span>{item.author}</span>
              {#if item.genre}<span class="badge">{item.genre}</span>{/if}
            </div>
          </button>
        {/each}
      </div>
    {/if}
  </div>
</section>

<style>
  .home-wrap {
    padding: 8px 14px 120px;
    overflow-y: auto;
    height: calc(100vh - 130px);
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .block {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .block h3 {
    margin: 0;
    font-size: 16px;
  }
  .hdr-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  select {
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid var(--border);
    color: var(--text);
    border-radius: 12px;
    padding: 6px 10px;
    font-size: 12px;
  }
  .chip-row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .trend-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 10px;
  }
  .trend-card {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px;
    border-radius: 16px;
    text-align: left;
    cursor: pointer;
    color: var(--text);
  }
  .art {
    width: 52px;
    height: 52px;
    border-radius: 10px;
    object-fit: cover;
    flex-shrink: 0;
  }
  .t-meta {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 12px;
    min-width: 0;
  }
  .t-meta strong {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .t-meta span {
    font-size: 11px;
    color: var(--text-muted);
  }
  .muted {
    font-size: 12px;
    color: var(--text-muted);
  }
</style>
