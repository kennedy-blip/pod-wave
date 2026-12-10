<script>
  import { onMount } from 'svelte';
  let installEvent = $state(null);
  let visible = $state(false);
  let dismissed = $state(false);
  let installed = $state(false);
  let showHelp = $state(false);
  let isWindows = $state(false);

  onMount(() => {
    isWindows = /Windows/i.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    installed = standalone;
    const beforeInstall = (event) => {
      event.preventDefault();
      installEvent = event;
      if (!dismissed && !standalone) visible = true;
    };
    const installedHandler = () => { installed = true; visible = false; };
    window.addEventListener('beforeinstallprompt', beforeInstall);
    window.addEventListener('appinstalled', installedHandler);
    if (!standalone && !dismissed) {
      const timer = window.setTimeout(() => { if (!installed) visible = true; }, 1800);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener('beforeinstallprompt', beforeInstall);
        window.removeEventListener('appinstalled', installedHandler);
      };
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', beforeInstall);
      window.removeEventListener('appinstalled', installedHandler);
    };
  });

  async function install() {
    if (installEvent) {
      installEvent.prompt();
      await installEvent.userChoice;
      installEvent = null;
      visible = false;
      return;
    }
    showHelp = !showHelp;
  }
  function dismiss() { visible = false; dismissed = true; }
</script>

{#if visible && !installed}
  <aside class="install-card" aria-label="Install POD-WAVE">
    <div class="install-icon">P</div>
    <div class="install-copy">
      <strong>Install POD-WAVE{isWindows ? ' for Windows' : ''}</strong>
      <span>Open your podcasts from your desktop with an app-like experience.</span>
      {#if showHelp}
        <span class="help">In Microsoft Edge, select the three-dot menu → Apps → Install this site as an app. In Chrome, use Install POD-WAVE in the address bar or menu.</span>
      {/if}
    </div>
    <button class="install-action" onclick={install}>{installEvent ? 'Install app' : 'How to install'}</button>
    <button class="close" aria-label="Dismiss install prompt" onclick={dismiss}>×</button>
  </aside>
{/if}

<style>
  .install-card{position:fixed;z-index:80;right:22px;bottom:100px;width:min(430px,calc(100vw - 28px));display:flex;align-items:center;gap:12px;padding:15px;border:1px solid var(--border);border-radius:17px;background:rgba(17,29,40,.97);box-shadow:0 18px 60px rgba(0,0,0,.42);backdrop-filter:blur(20px)}
  .install-icon{width:42px;height:42px;flex:0 0 42px;display:grid;place-items:center;border-radius:13px;background:var(--accent);color:#06201d;font-size:23px;font-weight:950}
  .install-copy{min-width:0;display:flex;flex:1;flex-direction:column;gap:4px}.install-copy strong{font-size:12px}.install-copy span{font-size:10px;line-height:1.5;color:var(--text-muted)}.install-copy .help{color:var(--accent)}
  .install-action{border:0;border-radius:10px;padding:10px 12px;background:var(--accent);color:#06201d;font-size:10px;font-weight:850;white-space:nowrap;cursor:pointer}.close{align-self:flex-start;border:0;background:transparent;color:var(--text-muted);font-size:20px;line-height:1;cursor:pointer;padding:0 2px}
  @media(max-width:520px){.install-card{right:14px;bottom:94px;gap:9px;padding:12px}.install-action{padding:9px;font-size:9px}}
</style>