<script>
  let {
    rbacTier = 'Pro',
    theme = 'obsidian',
    viewMode = 'desktop',
    online = true,
    onCycleRbac,
    onCycleTheme,
    onToggleView,
    onAddFeedUrl,
    onOpenDownload,
    onOpenGatekeeper,
    onOpenAdmin,
    searchInputRef = $bindable(),
  } = $props();

  let urlInput = $state('');

  function submitFeed(e) {
    e.preventDefault();
    const val = urlInput.trim();
    if (!val) return;
    onAddFeedUrl?.(val);
    urlInput = '';
  }
</script>

<header class="hdr glass-panel">
  <div class="brand">
    <span class="logo-dot"></span>
    <span class="logo-text">POD-WAVE</span>
    <span class="badge" title="Online/Offline status">{online ? 'ONLINE' : 'OFFLINE — cached'}</span>
  </div>

  <form class="cmd-bar" onsubmit={submitFeed}>
    <input
      bind:this={searchInputRef}
      bind:value={urlInput}
      type="url"
      placeholder="Add RSS/Atom URL (/ to focus) — fetched via labelled /api/proxy"
      aria-label="Add RSS or Atom feed URL"
    />
    <button class="btn btn-accent" type="submit">Add</button>
  </form>

  <div class="hdr-actions">
    <button class="btn" onclick={onToggleView} title="Toggle Desktop / Mobile APK Frame Preview">
      {viewMode === 'desktop' ? 'Desktop' : 'Mobile APK Frame'}
    </button>
    <button class="btn" onclick={onCycleTheme} title="Switch theme">
      {theme}
    </button>
    <button class="btn" onclick={onCycleRbac} title="Switch RBAC tier">
      {rbacTier}
    </button>
    {#if rbacTier === 'Admin'}
      <button class="btn" onclick={onOpenAdmin} title="Admin Inspector">Inspector</button>
    {/if}
    <button class="btn" onclick={onOpenGatekeeper} title="Sensors & Permissions">Sensors</button>
    <button class="btn btn-accent" onclick={onOpenDownload} title="APK Download Hub">APK</button>
  </div>
</header>

<style>
  .hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 14px;
    border-radius: 16px;
    margin: 10px 14px 6px;
    z-index: 20;
    flex-wrap: wrap;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 800;
    letter-spacing: 0.06em;
    font-size: 14px;
  }
  .logo-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    box-shadow: 0 0 12px var(--accent);
  }
  .cmd-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    max-width: 440px;
  }
  .cmd-bar input {
    width: 100%;
    background: rgba(0, 0, 0, 0.22);
    border: 1px solid var(--border);
    color: var(--text);
    border-radius: 999px;
    padding: 6px 12px;
    font-size: 12px;
    outline: none;
  }
  .cmd-bar input:focus {
    border-color: var(--accent);
  }
  .hdr-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
</style>
