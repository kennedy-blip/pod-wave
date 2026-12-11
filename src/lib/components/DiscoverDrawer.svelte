<script>
  let { open = false, onClose, onAddFeedUrl, onGoToLibrary } = $props();
  let search = $state('');
  let feedUrl = $state('');
  let country = $state('KE');
  let results = $state([]);
  let searching = $state(false);
  let subscribing = $state('');
  let message = $state('');
  let error = $state('');

  const regions = [
    { code:'', label:'Worldwide' },
    { code:'KE', label:'Kenya' },
    { code:'ZA', label:'South Africa' },
    { code:'NG', label:'Nigeria' },
    { code:'GB', label:'United Kingdom' },
    { code:'US', label:'United States' },
    { code:'IN', label:'India' },
  ];

  function normalizeAppleResults(payload) {
    return (Array.isArray(payload?.results) ? payload.results : [])
      .filter((item) => typeof item.feedUrl === 'string' && item.feedUrl)
      .map((item) => ({
        title: item.collectionName || item.trackName || 'Podcast',
        author: item.artistName || '',
        feedUrl: item.feedUrl,
        artworkUrl: item.artworkUrl100 || item.artworkUrl60 || null,
        genres: Array.isArray(item.genres) ? item.genres : [],
      }));
  }

  async function searchAppleDirect(region) {
    const params = new URLSearchParams({
      media: 'podcast',
      entity: 'podcast',
      limit: '20',
      term: search.trim(),
    });
    if (region) params.set('country', region);
    const response = await fetch('https://itunes.apple.com/search?' + params.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error('Apple Podcasts directory returned HTTP ' + response.status);
    const payload = await response.json();
    return normalizeAppleResults(payload);
  }

  async function runSearch() {
    if (!search.trim() || searching) return;
    searching = true;
    error = '';
    message = '';
    results = [];
    try {
      const params = new URLSearchParams({ q: search.trim() });
      if (country) params.set('country', country);
      let serverError = '';
      try {
        const response = await fetch(`/api/search?${params}`, { headers: { Accept: 'application/json' } });
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.toLowerCase().includes('application/json')) {
          throw new Error(`Search API returned a non-JSON response (HTTP ${response.status}).`);
        }
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `Search failed (HTTP ${response.status})`);
        results = Array.isArray(data.results) ? data.results : [];
      } catch (serverFailure) {
        serverError = serverFailure?.message || 'Server search unavailable.';
        // The browser makes a direct request as a second route if the Vercel
        // function or its upstream connection is unavailable.
        try {
          results = await searchAppleDirect(country);
          if (!results.length && country) results = await searchAppleDirect('');
        } catch (browserFailure) {
          throw new Error('Podcast search is temporarily unavailable. Server: ' + serverError + ' Browser fallback: ' + (browserFailure?.message || 'request failed'));
        }
      }
      if (!results.length) message = 'No podcasts found. Try another search.';
    } catch (err) {
      error = err.message || 'Search is unavailable right now.';
    } finally {
      searching = false;
    }
  }

  async function subscribe(feedUrl) {
    if (!feedUrl || subscribing) return;
    subscribing = feedUrl;
    error = '';
    message = '';
    try {
      const ok = await onAddFeedUrl?.(feedUrl);
      if (ok) message = 'Added to your library. You can start listening now.';
      else error = 'We could not add this podcast. Check the feed and try again.';
    } catch (err) {
      error = err.message || 'Subscription failed.';
    } finally {
      subscribing = '';
    }
  }
</script>

{#if open}
  <div class="discover-backdrop" role="presentation" onclick={(event) => event.target === event.currentTarget && onClose?.()}>
    <section class="discover-panel" role="dialog" aria-modal="true" aria-label="Discover podcasts">
      <header class="drawer-header">
        <div><p class="eyebrow">FIND YOUR NEXT LISTEN</p><h2>Discover podcasts</h2></div>
        <button class="close-button" onclick={onClose} aria-label="Close discover">×</button>
      </header>

      <form class="search-form" onsubmit={(event) => { event.preventDefault(); runSearch(); }}>
        <input bind:value={search} type="search" placeholder="Search shows, topics or creators" aria-label="Search podcasts" />
        <select bind:value={country} aria-label="Search region">
          {#each regions as region}<option value={region.code}>{region.label}</option>{/each}
        </select>
        <button class="search-button" type="submit" disabled={searching}>{searching ? 'Searching…' : 'Search'}</button>
      </form>

      {#if error}<p class="feedback error" role="alert">{error}</p>{/if}
      {#if message}
        <div class="feedback success" role="status">
          <span>{message}</span>
          {#if message.startsWith('Added')}<button onclick={onGoToLibrary}>Open Library</button>{/if}
        </div>
      {/if}

      <div class="results">
        {#each results as item}
          <article class="result-card">
            {#if item.artworkUrl}<img src={item.artworkUrl} alt="" />{:else}<span class="result-cover">{(item.title || 'P').slice(0,1).toUpperCase()}</span>{/if}
            <div class="result-copy"><strong>{item.title}</strong><small>{item.author || 'Podcast'}</small></div>
            <button class="subscribe-button" onclick={() => subscribe(item.feedUrl)} disabled={!item.feedUrl || !!subscribing}>{subscribing === item.feedUrl ? 'Adding…' : 'Add'}</button>
          </article>
        {/each}
      </div>

      <div class="manual-add">
        <div><h3>Add by RSS link</h3><p>Have a podcast feed URL? Paste it here.</p></div>
        <form onsubmit={(event) => { event.preventDefault(); if (feedUrl.trim()) subscribe(feedUrl.trim()); }}>
          <input bind:value={feedUrl} type="url" placeholder="https://example.com/podcast.xml" aria-label="Podcast RSS feed URL" />
          <button class="search-button" type="submit" disabled={!!subscribing}>Add feed</button>
        </form>
      </div>
    </section>
  </div>
{/if}

<style>
  .discover-backdrop { position:fixed; inset:0; z-index:50; display:flex; justify-content:flex-end; background:rgba(2,8,13,.72); backdrop-filter:blur(5px); }
  .discover-panel { width:min(560px,100%); height:100%; overflow-y:auto; padding:clamp(20px,4vw,34px); background:#101a24; border-left:1px solid var(--border); color:var(--text); display:flex; flex-direction:column; gap:22px; }
  .drawer-header { display:flex; align-items:center; justify-content:space-between; gap:14px; }
  .eyebrow { margin:0 0 7px; color:var(--accent); font-size:10px; font-weight:800; letter-spacing:.16em; }
  h2 { margin:0; font-size:25px; letter-spacing:-.04em; }
  .close-button { width:36px; height:36px; border:1px solid var(--border); border-radius:11px; background:var(--surface-strong); color:var(--text); font-size:23px; cursor:pointer; }
  .search-form { display:grid; grid-template-columns:minmax(0,1fr) auto auto; gap:8px; }
  .search-form input { width:100%; }
  .search-form select { max-width:140px; }
  .search-button,.subscribe-button { border:0; border-radius:10px; padding:10px 13px; background:var(--accent); color:#06201d; font-size:12px; font-weight:800; cursor:pointer; white-space:nowrap; }
  button:disabled { opacity:.5; cursor:not-allowed; }
  .results { display:flex; flex-direction:column; gap:8px; }
  .result-card { display:flex; align-items:center; gap:12px; padding:10px; border:1px solid var(--border); border-radius:13px; background:var(--surface); }
  .result-card img,.result-cover { width:48px; height:48px; flex:0 0 48px; border-radius:9px; object-fit:cover; }
  .result-cover { display:grid; place-items:center; background:var(--accent-soft); color:var(--accent); font-weight:900; font-size:20px; }
  .result-copy { display:flex; flex:1; min-width:0; flex-direction:column; gap:4px; }
  .result-copy strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:13px; }
  .result-copy small { color:var(--text-muted); font-size:11px; }
  .feedback { padding:11px 13px; border-radius:10px; font-size:12px; }
  .feedback.success { display:flex; justify-content:space-between; align-items:center; gap:12px; background:var(--accent-soft); color:var(--accent); }
  .feedback.success button { border:0; background:transparent; color:var(--accent); text-decoration:underline; font-weight:800; cursor:pointer; }
  .feedback.error { background:rgba(248,113,113,.1); color:#fca5a5; }
  .manual-add { margin-top:auto; padding-top:20px; border-top:1px solid var(--border); }
  .manual-add h3 { margin:0; font-size:14px; }
  .manual-add p { margin:5px 0 12px; color:var(--text-muted); font-size:12px; }
  .manual-add form { display:flex; gap:8px; }
  .manual-add input { flex:1; width:100%; }
  @media(max-width:480px) { .search-form { grid-template-columns:1fr 1fr; } .search-form input { grid-column:1/-1; } .search-form select { max-width:none; } }
</style>