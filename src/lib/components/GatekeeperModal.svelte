<script>
  let { open = false, onClose, onSimulateShake } = $props();
  let gyroSim = $state(true);
</script>

{#if open}
  <div class="modal-backdrop" role="dialog" aria-label="Sensor Permission Gatekeeper">
    <div class="modal glass-panel">
      <div class="modal-hdr">
        <h3>Hardware & Sensor Gatekeeper</h3>
        <button class="btn" onclick={onClose}>Close</button>
      </div>

      <div class="sensor-row">
        <div>
          <strong>Gyroscope / IMU</strong>
          <div class="sub">Shake-to-extend sleep timer + specular lighting</div>
        </div>
        <div class="actions">
          <span class="badge badge-warn">{gyroSim ? 'SIMULATOR ACTIVE' : 'ACTIVE'}</span>
          <button class="btn" onclick={() => { gyroSim = true; onSimulateShake?.(); }}>Demo Shake</button>
        </div>
      </div>

      <div class="sensor-row">
        <div>
          <strong>Notifications / Alarms</strong>
          <div class="sub">Sleep-timer end + new-episode alerts</div>
        </div>
        <span class="badge">{typeof Notification !== 'undefined' && Notification.permission === 'granted' ? 'ACTIVE' : 'RESTRICTED'}</span>
      </div>

      <div class="sensor-row">
        <div>
          <strong>Durable Offline Storage</strong>
          <div class="sub">navigator.storage.persist()</div>
        </div>
        <span class="badge badge-open">ACTIVE</span>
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
    width: min(500px, 100%);
    border-radius: 24px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .modal-hdr {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .sensor-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 10px;
    border-radius: 14px;
    background: rgba(0, 0, 0, 0.22);
  }
  .sub {
    font-size: 11px;
    color: var(--text-muted);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }
</style>
