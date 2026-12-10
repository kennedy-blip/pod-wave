<script>
  import { onMount } from 'svelte';
  import { getGroqApiKey } from '../ai/keyStore.js';
  let { searchHistory = [], listeningHistory = [], subscriptions = [], onSelectPodcast } = $props();
  let country = $state('ke');
  let trends = $state([]);
  let loading = $state(false);
  let failed = $state(false);
  let recommendations = $state([]);
  let recommendationLoading = $state(false);
  let recommendationRequest = 0;

  const countries = [
    { code:'ke', label:'Kenya' }, { code:'us', label:'Worldwide' },
    { code:'ng', label:'Nigeria' }, { code:'za', label:'South Africa' },
    { code:'gb', label:'United Kingdom' }, { code:'in', label:'India' },
  ];

  $effect(() => {
    if (trends.length) void loadRecommendations(trends);
  });

  async function loadRecommendations(items) {
    const request = ++recommendationRequest;
    if (!listeningHistory.length && !subscriptions.length) { recommendations = []; recommendationLoading = false; return; }
    recommendationLoading = true;
    try {
      const apiKey = await getGroqApiKey();
      if (!apiKey) { recommendations = []; recommendationLoading = false; return; }
      const candidates = items.slice(0, 24).map((item, index) => ({ id: `trend-${index}`, title: item.title, author: item.author, genre: item.genre }));
      const response = await fetch('/api/recommendations', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-groq-api-key': apiKey }, body: JSON.stringify({
        listeningHistory: listeningHistory.slice(0, 10),
        interests: [...new Set(subscriptions.flatMap((sub) => sub.categories || []))].slice(0, 16),
        candidates,
      }) });
      if (!response.ok) throw new Error('Recommendations unavailable');
      const data = await response.json();
      if (request === recommendationRequest) recommendations = (data.picks || []).map((pick) => ({ ...items[Number(pick.id.replace('trend-', ''))], reason: pick.reason })).filter((item) => item.title);
    } catch { if (request === recommendationRequest) recommendations = []; }
    finally { if (request === recommendationRequest) recommendationLoading = false; }
  }

  async function loadTrends() {
    loading = true;
    failed = false;
    try {
      const response = await fetch(`/api/trends?country=${country}`);
      if (!response.ok) throw new Error('Trends unavailable');
      const data = await response.json();
      trends = data.results || [];
    } catch {
      failed = true;
      trends = [];
    } finally {
      loading = false;
    }
  }
  onMount(loadTrends);
</script>

<section class="home-page">
  <div class="welcome">
    <p class="eyebrow">YOUR AUDIO, YOUR MOMENT</p>
    <h1>Good stories.<br/><span>Better company.</span></h1>
    <p class="welcome-copy">Discover podcasts worth your time, keep your favourites close, and listen wherever you are.</p>
  </div>

  {#if searchHistory.length || listeningHistory.length}
    <section class="home-section">
      <div class="section-title"><h2>Pick up again</h2><span>Based on your activity</span></div>
      <div class="quick-picks">
        {#each [...new Set([...listeningHistory, ...searchHistory])].slice(0,5) as title}
          <button class="quick-pick" onclick={() => onSelectPodcast?.(title)}>{title}<span>↗</span></button>
        {/each}
      </div>
    </section>
  {/if}

  {#if recommendations.length || recommendationLoading}
    <section class="home-section">
      <div class="section-title"><div><p class="eyebrow">YOUR LISTENING SIGNALS</p><h2>Picked for you</h2></div><span>AI-ranked from real catalog results</span></div>
      {#if recommendationLoading}<p class="empty-message">Finding a few good matches…</p>{:else}
        <div class="recommendation-grid">
          {#each recommendations as item}
            <button class="recommendation-card" onclick={() => onSelectPodcast?.(item.title)}>
              {#if item.artworkUrl}<img src={item.artworkUrl} alt="" />{:else}<span class="trend-cover">{(item.title||'P').slice(0,1).toUpperCase()}</span>{/if}
              <span class="recommendation-copy"><strong>{item.title}</strong><small>{item.author || item.genre || 'Podcast'}</small><em>{item.reason}</em></span><span class="trend-arrow">↗</span>
            </button>
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  <section class="home-section">
    <div class="section-title">
      <div><p class="eyebrow">FRESH FINDS</p><h2>Trending podcasts</h2></div>
      <select bind:value={country} onchange={loadTrends} aria-label="Choose podcast region">
        {#each countries as item}<option value={item.code}>{item.label}</option>{/each}
      </select>
    </div>
    {#if loading}
      <p class="empty-message">Finding podcasts…</p>
    {:else if failed}
      <p class="empty-message">Trending podcasts are unavailable right now. You can still search in Discover.</p>
    {:else if trends.length === 0}
      <p class="empty-message">No trending shows are available for this region right now.</p>
    {:else}
      <div class="trend-grid">
        {#each trends as item}
          <button class="trend-card" onclick={() => onSelectPodcast?.(item.title)}>
            {#if item.artworkUrl}<img src={item.artworkUrl} alt="" />{:else}<span class="trend-cover">{(item.title || 'P').slice(0,1).toUpperCase()}</span>{/if}
            <span class="trend-copy"><strong>{item.title}</strong><small>{item.author || item.genre || 'Podcast'}</small></span>
            <span class="trend-arrow">↗</span>
          </button>
        {/each}
      </div>
    {/if}
  </section>
</section>

<style>
  .home-page { width:min(1080px,100%); margin:0 auto; padding:clamp(26px,5vw,52px) clamp(18px,4vw,44px) 145px; display:flex; flex-direction:column; gap:40px; }
  .welcome { max-width:650px; padding:24px 0 4px; }
  .eyebrow { margin:0 0 12px; color:var(--accent); font-size:10px; font-weight:850; letter-spacing:.17em; }
  h1 { margin:0; font-size:clamp(40px,7vw,68px); line-height:1.02; letter-spacing:-.06em; }
  h1 span { color:var(--accent); }
  .welcome-copy { max-width:460px; margin:17px 0 0; color:var(--text-muted); font-size:14px; line-height:1.75; }
  .home-section { display:flex; flex-direction:column; gap:16px; }
  .section-title { display:flex; align-items:flex-end; justify-content:space-between; gap:12px; }
  .section-title h2 { margin:0; font-size:21px; letter-spacing:-.035em; }
  .section-title span { color:var(--text-muted); font-size:11px; }
  .section-title select { max-width:150px; font-size:11px; }
  .quick-picks { display:flex; flex-wrap:wrap; gap:8px; }
  .quick-pick { border:1px solid var(--border); border-radius:10px; padding:10px 13px; background:var(--surface); color:var(--text); font-size:12px; cursor:pointer; }
  .quick-pick span { margin-left:10px; color:var(--accent); }
  .recommendation-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:10px; }
  .recommendation-card { display:flex; align-items:center; gap:11px; min-width:0; padding:11px; border:1px solid rgba(104,228,197,.24); border-radius:14px; background:linear-gradient(130deg,rgba(25,67,62,.48),var(--surface)); color:var(--text); text-align:left; cursor:pointer; }
  .recommendation-card img { width:54px; height:54px; flex:0 0 54px; border-radius:10px; object-fit:cover; }
  .recommendation-copy { display:flex; flex:1; min-width:0; flex-direction:column; gap:4px; }
  .recommendation-copy strong { font-size:12px; }
  .recommendation-copy small { color:var(--text-muted); font-size:10px; }
  .recommendation-copy em { color:var(--accent); font-size:9px; line-height:1.4; font-style:normal; }
  .trend-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:10px; }
  .trend-card { display:flex; align-items:center; gap:12px; min-width:0; padding:11px; border:1px solid var(--border); border-radius:14px; background:var(--surface); color:var(--text); text-align:left; cursor:pointer; }
  .trend-card:hover { border-color:var(--accent); background:var(--surface-strong); }
  .trend-card img,.trend-cover { width:54px; height:54px; flex:0 0 54px; border-radius:10px; object-fit:cover; }
  .trend-cover { display:grid; place-items:center; background:var(--accent-soft); color:var(--accent); font-size:22px; font-weight:900; }
  .trend-copy { display:flex; flex:1; min-width:0; flex-direction:column; gap:5px; }
  .trend-copy strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:13px; }
  .trend-copy small { color:var(--text-muted); font-size:11px; }
  .trend-arrow { color:var(--accent); }
  .empty-message { margin:0; padding:20px; border:1px solid var(--border); border-radius:13px; color:var(--text-muted); font-size:12px; }
</style>