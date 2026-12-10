<script>
  import { onMount } from 'svelte';
  import { getGroqApiKey, hasGroqApiKey, saveGroqApiKey, removeGroqApiKey } from '../ai/keyStore.js';

  let apiKey=$state('');
  let connected=$state(false);
  let reveal=$state(false);
  let busy=$state(false);
  let status=$state('');
  let statusKind=$state('info');

  onMount(async()=>{
    connected=await hasGroqApiKey();
  });

  async function testAndSave(){
    const value=apiKey.trim();
    if(!value){status='Enter your Groq API key first.';statusKind='error';return;}
    busy=true;status='Checking the key with Groq…';statusKind='info';
    try{
      const response=await fetch('/api/ai-connection',{method:'POST',headers:{'Content-Type':'application/json','x-groq-api-key':value},body:'{}'});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||'Groq could not verify this key.');
      await saveGroqApiKey(value);
      apiKey='';connected=true;status='Groq is connected. Your key is encrypted and stored in this browser.';statusKind='success';
    }catch(error){status=error.message||'Could not connect to Groq.';statusKind='error';}
    finally{busy=false;}
  }

  async function disconnect(){
    if(!confirm('Remove the Groq key saved in this browser? AI features will stop working until another key is connected.'))return;
    busy=true;
    try{await removeGroqApiKey();apiKey='';connected=false;status='The saved Groq key was removed from this browser.';statusKind='success';}
    catch(error){status=error.message||'Could not remove the saved key.';statusKind='error';}
    finally{busy=false;}
  }

  function replaceKey(){apiKey='';connected=false;status='Enter and test the replacement key. Your current key remains saved unless the new key succeeds.';statusKind='info';}

  async function checkConnection(){
    busy=true;status='Testing saved connection…';statusKind='info';
    try{
      const key=await getGroqApiKey();
      if(!key)throw new Error('No usable Groq key is saved. Add it again.');
      const response=await fetch('/api/ai-connection',{method:'POST',headers:{'Content-Type':'application/json','x-groq-api-key':key},body:'{}'});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||'Groq connection test failed.');
      status='Connection successful. Groq is ready for AI features.';statusKind='success';
    }catch(error){status=error.message||'Connection test failed.';statusKind='error';}
    finally{busy=false;}
  }
</script>

<section class="settings-page">
  <header class="settings-heading">
    <p class="eyebrow">YOUR POD-WAVE</p>
    <h1>Settings</h1>
    <p>Manage your AI connection, listening preferences and local data.</p>
  </header>

  <section class="settings-card">
    <div class="card-heading"><span class="provider-mark">✦</span><div><h2>AI provider</h2><p>Bring your own Groq API key. Your key is used only for your requests.</p></div><span class:connected class="connection-pill">{connected?'Connected':'Not connected'}</span></div>
    {#if connected}
      <div class="connected-panel">
        <strong>Groq account connected</strong>
        <p>Your key is encrypted in this browser. It is not included in library backups and is not stored by the POD-WAVE server.</p>
        <div class="button-row"><button class="primary-button" onclick={checkConnection} disabled={busy}>{busy?'Checking…':'Test connection'}</button><button class="reveal-button" onclick={replaceKey} disabled={busy}>Replace key</button><button class="danger-button" onclick={disconnect} disabled={busy}>Remove key</button></div>
      </div>
    {:else}
      <label for="groq-key">Groq API key</label>
      <div class="key-entry"><input id="groq-key" type={reveal?'text':'password'} bind:value={apiKey} autocomplete="off" spellcheck="false" placeholder="Paste your Groq API key"/><button class="reveal-button" onclick={()=>reveal=!reveal} type="button">{reveal?'Hide':'Show'}</button></div>
      <p class="helper">Create a key in your Groq console. Never share it in chats or public repositories.</p>
      <button class="primary-button" onclick={testAndSave} disabled={busy||!apiKey.trim()}>{busy?'Connecting…':'Test and save key'}</button>
    {/if}
    {#if status}<p class="status-message" class:error={statusKind==='error'} class:success={statusKind==='success'} role="status">{status}</p>{/if}
  </section>

  <section class="settings-card">
    <div class="card-heading"><span class="provider-mark">◷</span><div><h2>AI usage and privacy</h2><p>Understand how the connection works.</p></div></div>
    <ul class="privacy-list">
      <li>Your API key is encrypted with a non-exportable browser encryption key and saved in this browser's IndexedDB.</li>
      <li>For AI requests, the browser sends the key over HTTPS to the POD-WAVE API, which forwards it to Groq for that request only.</li>
      <li>The POD-WAVE server does not save the key. Request rate limits still apply.</li>
      <li>Browser encryption protects stored data at rest, but cannot protect against malicious browser extensions, compromised devices or injected scripts.</li>
      <li>Your key is device/browser-specific. Add it again on another device. It is excluded from library backups.</li>
    </ul>
  </section>

  <section class="settings-card">
    <div class="card-heading"><span class="provider-mark">♫</span><div><h2>Listening and storage</h2><p>Offline audio and your listening library are stored locally on this device.</p></div></div>
    <p class="helper">Use the Library tab to export or restore your listening backup. Offline audio files are not included in backups.</p>
  </section>
</section>

<style>
  .settings-page{width:min(900px,100%);margin:0 auto;padding:36px clamp(18px,4vw,44px) 150px;display:flex;flex-direction:column;gap:18px}
  .settings-heading{padding:10px 0 12px}.eyebrow{margin:0 0 8px;color:var(--accent);font-size:10px;font-weight:850;letter-spacing:.16em}
  h1{margin:0;font-size:clamp(32px,5vw,46px);letter-spacing:-.05em}.settings-heading>p:last-child{margin:10px 0 0;color:var(--text-muted);font-size:13px}
  .settings-card{display:flex;flex-direction:column;gap:15px;padding:19px;border:1px solid var(--border);border-radius:17px;background:rgba(17,29,40,.86)}
  .card-heading{display:flex;align-items:center;gap:12px}.provider-mark{width:38px;height:38px;display:grid;place-items:center;flex:0 0 38px;border-radius:12px;background:var(--accent-soft);color:var(--accent);font-size:19px}
  h2{margin:0;font-size:14px}.card-heading p{margin:4px 0 0;color:var(--text-muted);font-size:11px;line-height:1.5}.connection-pill{margin-left:auto;padding:5px 9px;border:1px solid var(--border);border-radius:99px;color:var(--text-muted);font-size:10px;white-space:nowrap}.connection-pill.connected{color:var(--accent);border-color:rgba(104,228,197,.3)}
  label{font-size:11px;font-weight:750}.key-entry{display:flex;gap:8px}.key-entry input{flex:1;width:100%;font-size:12px}.reveal-button{padding:0 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-strong);color:var(--text);font-size:11px;cursor:pointer}
  .helper{margin:0;color:var(--text-muted);font-size:10px;line-height:1.6}.primary-button,.danger-button{width:fit-content;border:0;border-radius:10px;padding:10px 14px;background:var(--accent);color:#06201d;font-size:11px;font-weight:850;cursor:pointer}.danger-button{border:1px solid rgba(248,113,113,.25);background:rgba(127,29,29,.22);color:#fca5a5}.primary-button:disabled,.danger-button:disabled{opacity:.5;cursor:not-allowed}
  .connected-panel{display:flex;flex-direction:column;gap:8px;padding:13px;border:1px solid var(--border);border-radius:12px;background:var(--surface)}.connected-panel strong{font-size:12px}.connected-panel p{margin:0;color:var(--text-muted);font-size:10px;line-height:1.6}.button-row{display:flex;gap:8px;flex-wrap:wrap}
  .status-message{margin:0;padding:10px;border:1px solid var(--border);border-radius:10px;color:var(--text-muted);font-size:11px;line-height:1.5}.status-message.success{color:var(--accent);border-color:rgba(104,228,197,.25)}.status-message.error{color:#fca5a5;border-color:rgba(248,113,113,.25)}
  .privacy-list{margin:0;padding-left:19px;color:var(--text-muted);font-size:11px;line-height:1.8}.privacy-list li+li{margin-top:5px}
</style>
