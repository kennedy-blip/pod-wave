<script>
  let { open = false, onClose } = $props();
  const apkUrl = '/api/download/podwave-bootstrap.apk';
  const sha256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
</script>

{#if open}
  <div class="modal-backdrop" role="dialog" aria-label="APK Download Hub">
    <div class="modal glass-panel">
      <div class="modal-hdr">
        <h3>APK Download Hub</h3>
        <button class="btn" onclick={onClose}>Close</button>
      </div>

      <span class="badge badge-warn">Bootstrap Package — install the CI build for the native app</span>

      <div class="meta">
        <div><strong>Package:</strong> com.podwave.app</div>
        <div><strong>Version:</strong> 1.0.0-build.57</div>
        <div><strong>SHA-256:</strong> <code>{sha256.slice(0, 24)}…</code></div>
      </div>

      <div class="qr-row">
        <svg viewBox="0 0 64 64" width="96" height="96" class="qr-svg" aria-label="Download QR">
          <rect width="64" height="64" fill="#fff" rx="6" />
          <rect x="6" y="6" width="16" height="16" fill="#000" />
          <rect x="42" y="6" width="16" height="16" fill="#000" />
          <rect x="6" y="42" width="16" height="16" fill="#000" />
          <rect x="26" y="26" width="12" height="12" fill="#000" />
          <rect x="44" y="44" width="10" height="10" fill="#000" />
        </svg>
        <a class="btn btn-accent" href={apkUrl} download="podwave-bootstrap.apk">
          Download podwave-bootstrap.apk
        </a>
      </div>
    </div>
  </div>
{/if}

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.6);
    z-index: 60;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .modal {
    width: min(460px, 100%);
    border-radius: 24px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .modal-hdr {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .meta {
    font-size: 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .qr-row {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
  }
</style>
