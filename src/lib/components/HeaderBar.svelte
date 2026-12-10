<script>
  let { online = true, onOpenDiscover, onOpenSettings } = $props();
</script>

<header class="topbar">
  <a class="brand" href="/" aria-label="POD-WAVE home">
    <span class="brand-mark">P</span>
    <span><strong>POD-WAVE</strong><small>Listen to what moves you.</small></span>
  </a>
  <div class="topbar-actions">
    <span class="connection" class:offline={!online}><i></i>{online ? 'Online' : 'Offline'}</span>
    <button class="settings-button" onclick={onOpenSettings} aria-label="Open settings">⚙ Settings</button>
    <button class="discover-button" onclick={onOpenDiscover}>Find podcasts <span>↗</span></button>
  </div>
</header>

<style>
  .topbar { width:min(1080px,100%); margin:0 auto; padding:20px clamp(18px,4vw,44px); display:flex; align-items:center; justify-content:space-between; gap:16px; border-bottom:1px solid var(--border); }
  .brand { display:flex; align-items:center; gap:11px; color:var(--text); text-decoration:none; }
  .brand-mark { width:38px; height:38px; display:grid; place-items:center; border-radius:12px; background:var(--accent); color:#06201d; font-weight:950; font-size:20px; }
  .brand strong,.brand small { display:block; }
  .brand strong { font-size:14px; letter-spacing:.1em; }
  .brand small { margin-top:3px; color:var(--text-muted); font-size:11px; }
  .topbar-actions { display:flex; align-items:center; gap:14px; }
  .connection { display:flex; align-items:center; gap:7px; color:var(--text-muted); font-size:11px; font-weight:700; }
  .connection i { width:7px; height:7px; border-radius:50%; background:#34d399; }
  .connection.offline i { background:#fbbf24; }
  .settings-button { border:1px solid var(--border); border-radius:10px; padding:10px 12px; background:var(--surface-strong); color:var(--text); font-size:12px; font-weight:750; cursor:pointer; }
  .discover-button { border:0; border-radius:10px; padding:10px 14px; background:var(--accent); color:#06201d; font-size:12px; font-weight:800; cursor:pointer; }
  .discover-button span { margin-left:8px; }
  @media(max-width:480px) { .topbar { padding-top:14px; padding-bottom:14px; } .brand small { display:none; } .connection { display:none; } .topbar-actions { gap:6px; } .settings-button,.discover-button { padding:9px 10px; font-size:10px; } }
</style>