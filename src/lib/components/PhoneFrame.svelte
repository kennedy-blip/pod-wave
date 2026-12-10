<script>
  let { enabled = false, children } = $props();
</script>

{#if enabled}
  <div class="phone-stage">
    <div class="phone-bezel">
      <div class="phone-notch"></div>
      <div class="phone-screen">
        {@render children?.()}
      </div>
    </div>
  </div>
{:else}
  {@render children?.()}
{/if}

<style>
  .phone-stage {
    width: 100vw;
    height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at 50% 30%, #161d2e, #06080e);
  }
  .phone-bezel {
    width: 390px;
    height: 820px;
    max-height: 94vh;
    border-radius: 44px;
    border: 6px solid #232b3e;
    background: var(--bg);
    position: relative;
    overflow: hidden;
    box-shadow: 0 28px 80px rgba(0, 0, 0, 0.65);
  }
  .phone-notch {
    width: 120px;
    height: 22px;
    background: #141925;
    border-radius: 0 0 14px 14px;
    margin: 0 auto;
    position: relative;
    z-index: 100;
  }
  .phone-screen {
    width: 100%;
    height: calc(100% - 22px);
    overflow: hidden;
    position: relative;
  }
</style>
