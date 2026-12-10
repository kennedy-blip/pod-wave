<script>
  let {
    open = false,
    subscriptions = [],
    onClose,
    onAddFeedUrl,
    onImportOpml,
    onExportOpml,
    onImportBundle,
    onExportBundle,
    bundleCode = '',
  } = $props();

  let url = $state('');
  let searchQ = $state('');
  let country = $state('');
  let searchResults = $state([]);
  let searching = $state(false);
  let subscribingFeedUrl = $state('');
  let subscribeMessage = $state('');
  let searchErr = $state('');
  let opmlText = $state('');
  let bundleInput = $state('');

  const COUNTRIES = [
    { code: '', label: 'Worldwide' },
    { code: 'KE', label: 'Kenya (Africa)' },
    { code: 'NG', label: 'Nigeria (Africa)' },
    { code: 'ZA', label: 'South Africa (Africa)' },
    { code: 'US', label: 'United States (N. America)' },
    { code: 'CA', label: 'Canada (N. America)' },
    { code: 'GB', label: 'United Kingdom (Europe)' },
    { code: 'DE', label: 'Germany (Europe)' },
    { code: 'FR', label: 'France (Europe)' },
    { code: 'IN', label: 'India (Asia)' },
    { code: 'JP', label: 'Japan (Asia)' },
    { code: 'BR', label: 'Brazil (S. America)' },
    { code: 'AU', label: 'Australia (Oceania)' },
  ];

  async function subscribeFeed(feedUrl) {
    if (!feedUrl || subscribingFeedUrl) return;
    subscribingFeedUrl = feedUrl;
    subscribeMessage = '';
    try {
      const added = await onAddFeedUrl?.(feedUrl);
      subscribeMessage = added === false ? 'Could not subscribe. Check the feed URL and try again.' : 'Subscribed successfully. Open Library and select the show to view its episodes.';
    } catch (error) {
      subscribeMessage = `Subscription failed: ${error.message}`;
    } finally {
      subscribingFeedUrl = '';
    }
  }

  async function runSearch() {
    const q = searchQ.trim();
    if (!q) return;
    searching = true;
    searchErr = '';
    try {
      const params = new URLSearchParams({ q });
      if (country) params.set('country', country);
      const res = await fetch(`/api/search?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      searchResults = data.results || [];
    } catch (e) {
      searchErr = e.message;
    } finally {
      searching = false;
    }
  }
</script>

{#if open}
  <div class="drawer-backdrop" role="dialog" aria-label="Discover and Add">
    <div class="drawer glass-panel">
      <div class="drawer-hdr">
        <h3>Discover & Add</h3>
        <button class="btn" onclick={onClose}>Close</button>
      </div>
      <p class="hint">
        Your feeds, fetched for you — no catalog provided. Network requests use labelled <code>/api/proxy</code> (20 MB cap, SSRF-guarded).
      </p>

      <div class="section">
        <h4>Search Public RSS Directory</h4>
        <div class="row">
          <select bind:value={country} aria-label="Filter by country or region">
            {#each COUNTRIES as c}
              <option value={c.code}>{c.label}</option>
            {/each}
          </select>
          <input bind:value={searchQ} type="search" placeholder="Search any podcast..." onkeydown={(e) => e.key === 'Enter' && runSearch()} />
          <button class="btn btn-accent" onclick={runSearch} disabled={searching}>
            {searching ? 'Searching…' : 'Search'}
          </button>
        </div>
        {#if searchErr}
          <span class="badge badge-warn">{searchErr}</span>
        {/if}
        {#if searchResults.length > 0}
          <div class="search-list">
            {#each searchResults as item}
              <div class="search-item">
                <div class="search-meta">
                  <strong>{item.title}</strong>
                  <span>{item.author}</span>
                </div>
                <button class="btn btn-accent" onclick={() => subscribeFeed(item.feedUrl)} disabled={!!subscribingFeedUrl}>{subscribingFeedUrl === item.feedUrl ? 'Subscribing…' : 'Subscribe'}</button>
              </div>
            {/each}
          </div>
        {/if}
        {#if subscribeMessage}
          <span class="badge" role="status">{subscribeMessage}</span>
        {/if}
      </div>

      <div class="section">
        <h4>Subscribe by RSS / Atom URL</h4>
        <div class="row">
          <input bind:value={url} type="url" placeholder="https://example.com/feed.xml" />
          <button class="btn btn-accent" onclick={() => { if (url.trim()) { subscribeFeed(url.trim()); url = ''; } }} disabled={!!subscribingFeedUrl}>{subscribingFeedUrl ? 'Subscribing…' : 'Subscribe'}</button>
        </div>
      </div>

      <div class="section">
        <h4>OPML 2.0 Import / Export</h4>
        <div class="row">
          <button class="btn" onclick={onExportOpml}>Export OPML ({subscriptions.length} feeds)</button>
        </div>
        <textarea bind:value={opmlText} rows="3" placeholder="Paste OPML XML here..."></textarea>
        <button class="btn" onclick={() => { if (opmlText.trim()) { onImportOpml?.(opmlText); opmlText = ''; } }}>Import OPML</button>
      </div>

      <div class="section">
        <h4>POD-WAVE://v1: Bundle Codes</h4>
        <div class="row">
          <button class="btn" onclick={onExportBundle}>Generate Bundle Code</button>
        </div>
        {#if bundleCode}
          <code class="code-box">{bundleCode}</code>
        {/if}
        <div class="row">
          <input bind:value={bundleInput} type="text" placeholder="Paste POD-WAVE://v1:... code" />
          <button class="btn" onclick={() => { if (bundleInput.trim()) { onImportBundle?.(bundleInput.trim()); bundleInput = ''; } }}>Import Code</button>
        </div>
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
  .hint {
    font-size: 12px;
    color: var(--text-muted);
    margin: 0;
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
  input,
  select,
  textarea {
    flex: 1;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid var(--border);
    color: var(--text);
    border-radius: 12px;
    padding: 8px 10px;
    font-size: 12px;
  }
  .code-box {
    font-size: 11px;
    word-break: break-all;
    background: rgba(0, 0, 0, 0.35);
    padding: 8px;
    border-radius: 10px;
  }
  .search-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 220px;
    overflow-y: auto;
  }
  .search-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 12px;
    background: rgba(0, 0, 0, 0.25);
  }
  .search-meta {
    display: flex;
    flex-direction: column;
    font-size: 12px;
    min-width: 0;
  }
  .search-meta span {
    font-size: 11px;
    color: var(--text-muted);
  }
</style>
