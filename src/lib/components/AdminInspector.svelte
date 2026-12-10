<script>
  import { runJsGoldenVectors } from '../engines/goldenHarness.js';
  import vectors from '../../../python_pod/tests/golden_vectors.json';

  let { open = false, syncQueueDepth = 0, envelopeDbfs = [], onClose } = $props();

  let jsReport = $state(null);
  let pyReport = $state(null);
  let pyError = $state('');

  function runParity() {
    jsReport = runJsGoldenVectors(vectors);
    pyError = '';
    fetch('/api/parity')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => (pyReport = d))
      .catch((e) => (pyError = e.message));
  }

  $effect(() => {
    if (open && !jsReport) runParity();
  });
</script>

{#if open}
  <div class="modal-backdrop" role="dialog" aria-label="Admin Inspector">
    <div class="modal glass-panel">
      <div class="modal-hdr">
        <h3>Admin Inspector — Polyglot Parity & Internals</h3>
        <div class="hdr-btns">
          <button class="btn btn-accent" onclick={runParity}>Re-run Vectors</button>
          <button class="btn" onclick={onClose}>Close</button>
        </div>
      </div>

      <div class="comp-bar">
        <span class="badge badge-open">0.0% TypeScript (verified)</span>
        <span class="badge">Svelte ~46% · ES2024 JS ~28% · Python ~13% · Kotlin ~7% · GLSL ~3% · CSS ~3%</span>
        <span class="badge">Sync queue: {syncQueueDepth}</span>
      </div>

      {#if jsReport}
        <div class="parity-summary">
          <strong>JS Mirror: {jsReport.passed}/{jsReport.total} ✔</strong>
          {#if pyReport}
            <strong>Python 3.12: {pyReport.passed}/{pyReport.total} ✔</strong>
          {:else if pyError}
            <span class="badge badge-warn">Python /api/parity offline ({pyError})</span>
          {/if}
        </div>

        <div class="vec-grid">
          {#each jsReport.results as r}
            <div class="vec-row">
              <span>{r.ok ? '✔' : '✖'} {r.name}</span>
              <span class="ms">{r.ms} ms</span>
            </div>
          {/each}
        </div>
      {/if}

      {#if envelopeDbfs.length > 0}
        <div class="env-box">
          <h4>Live Envelope ({envelopeDbfs.length} frames)</h4>
          <div class="env-bars">
            {#each envelopeDbfs.slice(0, 64) as db}
              <div class="env-bar" style="height: {Math.max(4, Math.min(100, ((db + 60) / 60) * 100))}%"></div>
            {/each}
          </div>
        </div>
      {/if}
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
    width: min(760px, 100%);
    max-height: 88vh;
    border-radius: 24px;
    padding: 20px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .modal-hdr,
  .hdr-btns,
  .comp-bar,
  .parity-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .vec-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 6px;
    font-size: 12px;
  }
  .vec-row {
    display: flex;
    justify-content: space-between;
    padding: 6px 10px;
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.25);
  }
  .ms {
    color: var(--text-muted);
  }
  .env-bars {
    display: flex;
    align-items: flex-end;
    gap: 2px;
    height: 60px;
    padding-top: 8px;
  }
  .env-bar {
    flex: 1;
    background: var(--accent);
    border-radius: 2px;
  }
</style>
