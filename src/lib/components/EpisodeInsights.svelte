<script>
  let { episode = null } = $props();
  let loading = $state(false);
  let error = $state('');
  let result = $state(null);
  let requestId = 0;

  $effect(() => {
    episode?.id;
    requestId += 1;
    loading = false;
    error = '';
    result = null;
  });

  async function generate() {
    if (loading || !episode) return;
    const thisRequest = ++requestId;
    const requestedEpisodeId = episode.id;
    const description = String(episode.description || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (description.length < 40) {
      error = 'This feed does not include enough show notes to create a reliable brief yet.';
      return;
    }
    loading = true;
    error = '';
    result = null;
    try {
      const response = await fetch('/api/episode-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: episode.title || 'Untitled episode',
          showTitle: episode.showTitle || 'Podcast',
          description: description.slice(0, 10000),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `AI brief unavailable (HTTP ${response.status})`);
      if (thisRequest === requestId && requestedEpisodeId === episode?.id) result = data;
    } catch (err) {
      if (thisRequest === requestId && requestedEpisodeId === episode?.id) {
        error = err.message || 'Could not create episode insights. Please try again.';
      }
    } finally {
      if (thisRequest === requestId) loading = false;
    }
  }
</script>

<section class="insights-card" aria-label="AI episode insights">
  <div class="insights-heading">
    <div class="insights-mark">✦</div>
    <div><p class="insights-eyebrow">POD-WAVE INTELLIGENCE</p><h3>Understand this episode</h3></div>
    <span class="ai-tag">AI</span>
  </div>
  <p class="insights-intro">Get a concise brief, key ideas and useful questions from the publisher's episode notes.</p>
  {#if !result}
    <button class="insights-button" onclick={generate} disabled={loading}>{loading ? 'Creating your brief…' : '✦ Generate episode brief'}</button>
  {:else}
    <div class="insights-result">
      <p class="summary">{result.summary}</p>
      {#if result.keyPoints?.length}
        <h4>Key ideas</h4>
        <ul>{#each result.keyPoints as point}<li>{point}</li>{/each}</ul>
      {/if}
      {#if result.topics?.length}
        <div class="topic-list">{#each result.topics as topic}<span>{topic}</span>{/each}</div>
      {/if}
      {#if result.questions?.length}
        <h4>Questions to think about</h4>
        <ul>{#each result.questions as question}<li>{question}</li>{/each}</ul>
      {/if}
      <p class="source-note">Based on publisher-provided show notes, not a full audio transcript.</p>
      <button class="regenerate" onclick={generate} disabled={loading}>Refresh brief</button>
    </div>
  {/if}
  {#if error}<p class="insights-error" role="status">{error}</p>{/if}
</section>

<style>
  .insights-card { display:flex; flex-direction:column; gap:10px; padding:14px; border:1px solid rgba(104,228,197,.2); border-radius:15px; background:linear-gradient(135deg,rgba(37,102,91,.17),rgba(20,34,47,.7)); }
  .insights-heading { display:flex; align-items:center; gap:10px; }
  .insights-mark { width:32px; height:32px; display:grid; place-items:center; border-radius:10px; background:var(--accent-soft); color:var(--accent); font-size:18px; }
  .insights-eyebrow { margin:0 0 3px; color:var(--accent); font-size:8px; font-weight:850; letter-spacing:.15em; }
  h3 { margin:0; color:var(--text); font-size:13px; }
  .ai-tag { margin-left:auto; padding:4px 7px; border:1px solid rgba(104,228,197,.28); border-radius:7px; color:var(--accent); font-size:9px; font-weight:800; }
  .insights-intro { margin:0; color:var(--text-muted); font-size:11px; line-height:1.6; }
  .insights-button { align-self:flex-start; border:0; border-radius:10px; padding:10px 13px; background:var(--accent); color:#06201d; font-size:11px; font-weight:850; cursor:pointer; }
  .insights-button:disabled { opacity:.55; cursor:wait; }
  .insights-result { display:flex; flex-direction:column; gap:8px; }
  .summary { margin:0; color:var(--text); font-size:12px; line-height:1.7; }
  h4 { margin:4px 0 0; color:var(--text); font-size:11px; }
  ul { margin:0; padding-left:18px; color:#c5d2d8; font-size:11px; line-height:1.7; }
  li+li { margin-top:3px; }
  .topic-list { display:flex; flex-wrap:wrap; gap:5px; }
  .topic-list span { padding:5px 8px; border:1px solid var(--border); border-radius:99px; color:var(--accent); font-size:9px; }
  .source-note { margin:2px 0 0; color:var(--text-muted); font-size:9px; line-height:1.5; }
  .regenerate { align-self:flex-start; padding:5px 0; border:0; background:transparent; color:var(--accent); font-size:10px; font-weight:800; cursor:pointer; }
  .insights-error { margin:0; color:#ffb2a9; font-size:10px; line-height:1.5; }
</style>
